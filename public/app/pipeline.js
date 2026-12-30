// Pipeline: one column per stage. Move a job forward or back with the arrow buttons.
function pipeline() {
  const today = todayKey();
  const cols = STAGES.map((st, i) => {
    const list = db.jobs
      .filter((j) => stageOf(j) === st && !j.lostAt)
      .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
    const total = list.reduce((s, j) => s + jobValue(j), 0);
    const cards = list
      .map((j) => {
        const issues = st === "invoiced" || st === "returned" ? [] : jobShortages(j);
        const late = st === "booked" && (jobDays(j)?.[0] || "9") < today;
        return `<div class="board-card"><b>${esc(j.title)}</b><span class="muted">${esc(j.client || "No client")}</span><span class="muted">${esc(fmtRange(j))}</span><span class="muted">${money(jobValue(j))}</span>${issues.length ? `<span class="tag warning">${issues.length} shortage(s)</span>` : ""}${late ? '<span class="tag warning">Start date passed</span>' : ""}${jobStatusTags(j)}${bookingTag(j)}${isLate(j) ? '<span class="tag danger-tag">Late return</span>' : ""}
        <div class="moves"><button class="btn small ghost" ${i === 0 ? "disabled" : ""} onclick="moveStage(${j.id},-1)" aria-label="Move ${esc(j.title)} back to ${i ? STAGE_LABELS[STAGES[i - 1]] : ""}">←</button><button class="btn small secondary" onclick="openJob(${j.id})">Open</button><button class="btn small ghost" ${i === STAGES.length - 1 ? "disabled" : ""} onclick="moveStage(${j.id},1)" aria-label="Move ${esc(j.title)} on to ${STAGE_LABELS[STAGES[i + 1]] || ""}">→</button></div></div>`;
      })
      .join("");
    return `<section class="board-col" data-stage="${st}"><h2><button class="col-link" onclick="showJobs('${st}')" title="Show these jobs in the Jobs list">${STAGE_LABELS[st]}</button> <small>${list.length} · ${money(total)}</small></h2>${cards || '<p class="hint">None</p>'}</section>`;
  });
  const month = db.jobs.filter((j) => (j.start || "").startsWith(today.slice(0, 7)) && ["booked", "out", "returned", "invoiced"].includes(stageOf(j)));
  return `<div class="toolbar">${canWrite("jobs") ? `<button class="btn" onclick="newJob()">+ New job</button>` : ""}<span class="hint">${me.money ? `${money(month.reduce((s, j) => s + jobValue(j), 0))} booked for ${fmtDay(today, { month: "long" })} (excluding VAT, not payments received). ` : ""}Booked and Out on hire reserve stock. Moving a job to Booked checks for shortages first.</span></div><div class="board">${cols.join("")}</div>`;
}

// Move a job one stage forward (+1) or back (-1), keeping its stock reservation in step.
function moveStage(id, dir) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  moveTo(id, STAGES[STAGES.indexOf(stageOf(j)) + dir]);
}
// ---------- Jobs whose dates have passed ----------
// Still at enquiry, quote or booked after the last day: HQ asks what happened. (Kit still out is a late return.)
function datesPassed(j, today = todayKey()) {
  const end = jobDays(j)?.[1] || jobDays(j)?.[0];
  return !!end && end < today && !j.lostAt && !j.invoiceOnly && !isQuoteOnly(j) && ["enquiry", "quote", "booked"].includes(stageOf(j));
}
function pastActions(j) {
  const b = (label, fn, cls = "") => `<button class="btn small ${cls}" onclick="${fn}">${label}</button>`;
  const booked = stageOf(j) === "booked";
  return b(booked ? "It's finished" : "It went ahead", `wentAhead(${j.id})`) + b("Change the dates", `editJob(${j.id})`, "secondary") + b("Didn't go ahead", `didntGoAhead(${j.id})`, "secondary");
}
const pastNote = (j) => (datesPassed(j) ? `<p class="load-warn">The dates have passed and this job is still at ${esc(STAGE_LABELS[stageOf(j)])}. Did it go ahead?</p>` : "");
function wentAhead(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  const next = stagedJob(j, "returned");
  // Nobody recorded when the quote went or the kit moved, so don't invent today's date for them.
  for (const f of ["quoteSentAt", "hiredOutAt", "returnedAt", "invoicedAt"]) if (!j[f]) delete next[f];
  Object.assign(j, next);
  save();
  render();
  toast(`<b>${esc(j.title)}</b> marked as finished.${j.invoiceSentAt ? "" : " Invoice " + esc(j.invoiceNo) + " is ready to send."}`);
}
function didntGoAhead(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  if (j.invoiceNo && !confirm(`${j.title} has invoice ${j.invoiceNo}${j.invoiceSentAt ? ", which has been sent" : ""}. HQ will stop chasing it. The invoice and any payments stay on the job.\n\nMark as didn't go ahead?`)) return;
  if (stageOf(j) === "booked") Object.assign(j, { stage: "quote", booking: "Draft" }); // frees the kit
  j.lostAt = new Date().toISOString();
  save();
  render();
  toast(`<b>${esc(j.title)}</b> marked as didn't go ahead. It's kept under All jobs.`);
}
function reopenJob(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  delete j.lostAt;
  save();
  render();
}
// When each step happened, recorded on the job.
const STAGE_STAMP = { quote: "quoteSentAt", booked: "acceptedAt", out: "hiredOutAt", returned: "returnedAt", invoiced: "invoicedAt" };
// What moving a job to a stage means, wherever it happens (next-step buttons, pipeline arrows, the job
// editor's Stage box): stamp the date, and when it's booked, record the acceptance and create the invoice.
// A job returned after its invoice was already sent goes straight to Invoiced.
function stagedJob(j, to) {
  const from = stageOf(j);
  if (to === "returned" && j.invoiceSentAt) to = "invoiced";
  const next = { ...j, stage: to, booking: STAGE_BOOKING[to] };
  delete next.lostAt;
  const now = new Date().toISOString();
  if (STAGES.indexOf(to) > STAGES.indexOf(from))
    for (const s of STAGES.slice(STAGES.indexOf(from) + 1, STAGES.indexOf(to) + 1)) if (STAGE_STAMP[s] && !next[STAGE_STAMP[s]]) next[STAGE_STAMP[s]] = now;
  if (["booked", "out", "returned", "invoiced"].includes(to)) {
    next.acceptedBy ||= "Marked by " + (me.email || "HD Events");
    next.acceptedVia ||= "manual";
    if (!next.invoiceNo) {
      next.invoiceNo = nextInvoiceNo(db.jobs, numbersGiven);
      next.invoiceDate = todayKey();
    }
    delete next.needsBooking;
  }
  return next;
}
function moveTo(id, to) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j || !to || to === stageOf(j)) return false;
  const next = stagedJob(j, to);
  if (next.booking === "Reserved" && j.booking !== "Reserved") {
    const [from, until] = bounds(next);
    if (!(until > from)) return alert("Set the job's allocation start and return date before booking it.");
    if (!next.kit.length) return alert("Add equipment to the job before booking it.");
    const short = shortages(next, db);
    if (short.length) setTimeout(() => toast(`<b>${esc(j.title)}</b> booked with a shortage: ${short.map((x) => `${x.short} × ${esc(x.name)}`).join(", ")}. Source ${short.length > 1 ? "them" : "it"} elsewhere; it shows on the job until sorted.`), 50);
  }
  Object.assign(j, next);
  delete j.lostAt;
  save();
  render();
  return true;
}
// Small status tags: where the job is in the quote → invoice flow.
function jobStatusTags(j) {
  const d = (s) => (s ? fmtDay(String(s).slice(0, 10), { day: "numeric", month: "short" }) : "");
  const st = stageOf(j);
  return [
    st === "quote" && j.acceptedAt ? `<span class="tag success">Accepted ${d(j.acceptedAt)}: book it</span>` : st === "quote" && j.quoteSentAt ? `<span class="tag">Quote sent ${d(j.quoteSentAt)}</span>` : "",
    typeof activityTags === "function" ? activityTags(j) : "",
    j.invoiceNo && me.money && (j.invoiceSentAt || (j.payments || []).length || j.paidAt) ? paymentTag(j) : j.paidAt ? `<span class="tag success">${esc(j.invoiceNo || "Invoice")} paid</span>` : j.invoiceNo ? `<span class="tag ${j.invoiceSentAt ? "" : "warning"}">${esc(j.invoiceNo)}${j.invoiceSentAt ? " sent · awaiting payment" : " not sent"}</span>` : "",
  ].join("");
}
// Record payment of the invoice: opens the job's payments, with the balance ready to record.
function markPaid(id) {
  openPayments(id);
}
// Open the Jobs list showing one stage (or "all" / "active").
function showJobs(filter) {
  jobEditorOpen = false;
  openJobId = null;
  jobFilter = filter;
  jobQuery = "";
  editingJob = null;
  go("Jobs");
  window.scrollTo(0, 0);
}
// ---------- The one main button for a job ----------
// Everything else sits in the Actions menu. Null when there's nothing left to do (or nothing this person can do).
function nextStep(j) {
  if (!canWrite("jobs")) return null;
  const st = stageOf(j), id = j.id, s = (label, fn) => ({ label, fn });
  if (j.lostAt) return s("Reopen job", `reopenJob(${id})`);
  if (datesPassed(j)) return s("What happened?", `openJob(${id})`); // the job page asks
  const invoice = !me.owner ? null : !j.invoiceSentAt && !j.paidAt ? s("Send invoice", `sendToClient(${id},'invoice')`) : !payStatus(j).fully && payStatus(j).total > 0 ? s("Record payment", `openPayments(${id})`) : null;
  if (st === "enquiry") return !(j.kit || []).length ? s("Build quote", `editJob(${id})`) : me.money ? s("Send quote", `sendToClient(${id},'quote')`) : s("Mark quote as sent", `moveTo(${id},'quote')`);
  if (st === "quote") return j.acceptedAt ? s("Book it", `acceptJob(${id})`) : me.money && j.quoteSentAt ? s("Chase quote", `sendToClient(${id},'reminder','${addDays(todayKey(), 5) >= addDays(j.quoteSentAt.slice(0, 10), 30) ? "expiring" : "unopened"}')`) : s("Mark as accepted", `acceptJob(${id})`);
  if (st === "booked") return j.pickPrintedAt || (jobDays(j)?.[0] || "9") <= todayKey() || bookingProgress(j) ? s("Book out", `openBooking(${id},'out')`) : s("Print picking list", `printPickingList(${id})`);
  if (st === "out") return s("Book in", `openBooking(${id},'in')`);
  if (st === "returned") return bookingProgress(j)?.still ? s("Book in missing kit", `openBooking(${id},'in')`) : invoice || s("Mark as invoiced", `moveTo(${id},'invoiced')`);
  return invoice;
}
// Printing the picking list for a booked job moves its main button on to "Book out".
function printPickingList(id) {
  const j = db.jobs.find((x) => x.id === id);
  printJob(id);
  if (!j || !canWrite("jobs") || stageOf(j) !== "booked" || j.pickPrintedAt) return;
  j.pickPrintedAt = new Date().toISOString();
  save();
  render();
}
// ---------- Next action on each job ----------
function nextActions(j) {
  const st = stageOf(j);
  const b = (label, fn, cls = "") => `<button class="btn small ${cls}" onclick="${fn}">${label}</button>`;
  const owner = me.owner,
    canMoney = me.money;
  if (j.lostAt) return b("Reopen job", `reopenJob(${j.id})`, "secondary");
  if (datesPassed(j)) return pastActions(j);
  if (st === "quote" && j.acceptedAt)
    return b("Client accepted: book it", `acceptJob(${j.id})`) + (owner && !j.invoiceSentAt ? b(j.invoiceNo ? "Send invoice " + esc(j.invoiceNo) : "Send invoice", `sendToClient(${j.id},'invoice')`, "secondary") : "") + `<span class="hint" style="margin:0">${esc(j.needsBooking || "")}</span>`;
  return (
    {
      enquiry: (canMoney ? b("Send quote", `sendToClient(${j.id},'quote')`) : "") + b("Mark quote as sent", `moveTo(${j.id},'quote')`, canMoney ? "secondary" : ""),
      quote: b("Mark as accepted", `acceptJob(${j.id})`) + (canMoney ? b("Resend quote", `sendToClient(${j.id},'quote')`, "secondary") : ""),
      booked: b("Print picking list", `printPickingList(${j.id})`) + b("Book out", `openBooking(${j.id},'out')`) + (owner ? b("Send invoice", `sendToClient(${j.id},'invoice')`, "secondary") : ""),
      out: b("Book in", `openBooking(${j.id},'in')`) + b("Book out the rest", `openBooking(${j.id},'out')`, "secondary") + (owner && !j.invoiceSentAt ? b("Send invoice", `sendToClient(${j.id},'invoice')`, "secondary") : ""),
      returned: (bookingProgress(j)?.still ? b("Book in missing kit", `openBooking(${j.id},'in')`, "secondary") : "") + (owner ? b("Send invoice", `sendToClient(${j.id},'invoice')`) : "") + b("Mark as invoiced", `moveTo(${j.id},'invoiced')`, owner ? "secondary" : ""),
      invoiced: owner && j.invoiceSentAt && !j.paidAt ? b("Record payment", `markPaid(${j.id})`) : owner && !j.invoiceSentAt ? b("Send invoice", `sendToClient(${j.id},'invoice')`) : "",
    }[st] || ""
  );
}
// Accepting (by Huw, or the client online) books the job, creates the invoice and readies the picking list.
function acceptJob(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  if (!moveTo(id, "booked")) return; // stock or dates need sorting first (moveTo explains)
  toast(`<b>${esc(j.title)}</b> booked. Invoice ${esc(j.invoiceNo)} created and the picking list is ready.`);
}
function clientLink(j) {
  return location.origin + "/q/" + j.quoteToken;
}
function ensureQuoteLink(j) {
  if (!j.quoteToken) {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    j.quoteToken = [...bytes].map((x) => x.toString(16).padStart(2, "0")).join("");
    save();
  }
  return clientLink(j);
}
// The "email the client" window: To, subject and message filled in, with the client's link.
// Quote layout chosen in the send dialog: saved on the job straight away (the client's link uses it).
function setQuoteStyle(id, style) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  j.quoteStyle = style;
  save();
}
function sendToClient(id, kind, why = "") {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  // Once the client has accepted, their link shows the invoice, so any "send quote" becomes "send invoice".
  if (kind === "quote" && j.acceptedAt && j.invoiceNo) kind = "invoice";
  if (!driveInfo && !driveLoading) loadDrive().then(() => $("sendDialog") && sendToClient(id, kind, why)); // to offer "Send now" through Gmail
  if (kind === "invoice" && !j.invoiceNo) {
    if (!j.acceptedAt && ["enquiry", "quote"].includes(stageOf(j)) && !confirm(`${j.title} hasn't been accepted yet. Normally the invoice is created when the quote is accepted.\n\nCreate invoice ${nextInvoiceNo(db.jobs, numbersGiven)} now anyway?`)) return;
    j.invoiceNo = nextInvoiceNo(db.jobs, numbersGiven);
    j.invoiceDate = todayKey();
    save();
  }
  const link = ensureQuoteLink(j);
  const c = db.clients.find((x) => String(x.id) === String(j.clientId)) || {};
  const co = db.company?.name || "HD Events";
  const total = money(quoteSummary(j, { vatRegistered: !!db.company?.vatNumber }).gross);
  if (kind === "invoice" && !bankText(db.company || {}) && !confirm("Your bank details aren't set up yet, so this invoice won't show how to pay by bank transfer.\n\nAdd them under Branding › Bank details for invoices. Send anyway?")) return;
  let subject = kind === "quote" ? `Quotation ${quoteRef(j)}: ${j.title}` : `Invoice ${j.invoiceNo}: ${j.title}`;
  let body =
    kind === "quote"
      ? `Hello${c.name ? " " + c.name.split(" ")[0] : ""},\n\nThank you for your enquiry. Your quotation for ${j.title}${j.start ? " (" + fmtRange(j) + ")" : ""} is ready: ${total}.\n\nYou can view it, save it as a PDF and accept it online here:\n${link}\n\nAny questions, just reply to this email.\n\nKind regards,\n${co}`
      : `Hello${c.name ? " " + c.name.split(" ")[0] : ""},\n\nThank you for booking with us. Your invoice ${j.invoiceNo} for ${j.title} (${total}) is here, with payment details:\n${link}\n\nPlease use ${j.invoiceNo} as the payment reference.\n\nKind regards,\n${co}`;
  if (kind === "reminder") ({ subject, body } = reminderText(j, why || (j.invoiceNo && (j.acceptedAt || j.invoiceSentAt) ? "overdue" : "unopened"), link, c, co));
  const viaGmail = driveInfo?.gmailSend;
  $("sendDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "sendDialog";
  root.innerHTML = `<div class="panel send-dialog"><div class="line"><h2 style="margin:0">${kind === "quote" ? "Send quote" : kind === "reminder" ? "Send reminder" : "Send invoice"} · ${esc(j.title)}</h2><button class="btn small ghost" onclick="$('sendDialog').remove()">Close</button></div>
    ${c.email ? "" : `<p class="load-warn">This client has no email address yet. Type it below, or add it under CRM.</p>`}
    <div class="form" style="margin-top:12px">
      <label class="wide"><span class="muted">To</span><input class="field" id="sendTo" type="email" value="${esc(c.email || "")}" placeholder="client@example.com"></label>
      <label class="wide"><span class="muted">Subject</span><input class="field" id="sendSubject" value="${esc(subject)}"></label>
      ${kind !== "reminder" && me.money ? `<div class="wide quote-style-bar"><span class="muted">Client sees</span><div class="seg">${QUOTE_STYLES.map(([v, , short]) => `<label><input type="radio" name="sendQuoteStyle" value="${v}" ${v === (j.quoteStyle || db.company?.quoteStyle || "category") ? "checked" : ""} onchange="setQuoteStyle(${j.id},this.value)"><span>${esc(short)}</span></label>`).join("")}</div><button type="button" class="btn small secondary" onclick="printQuote(${j.id})">👁 View quote</button></div>` : ""}
      <label class="wide"><span class="muted">Message</span><textarea class="field" id="sendBody" rows="11">${esc(body)}</textarea></label>
    </div>
    ${viaGmail ? `<p class="hint">Sends from <b>${esc(driveInfo.account)}</b> through Gmail; it appears in your Sent folder and the client's replies show on this job.</p>` : me.owner && driveInfo?.connected ? `<p class="hint">To send straight from HQ, reconnect Google under Branding and allow Gmail.</p>` : ""}
    <p class="hint">The link opens a page with the ${kind === "quote" || (kind === "reminder" && !((j.acceptedAt || j.invoiceSentAt) && j.invoiceNo)) ? "quote, which the client can save as a PDF and accept online. When they accept, the job is booked, the invoice is created and the picking list is ready, automatically." : "invoice and your bank details. The client can save it as a PDF."}</p>
    <div class="toolbar">
      ${viaGmail ? `<button class="btn" id="sendGmailBtn" onclick="sendViaGmailApi(${id},'${kind}')">Send now</button>` : ""}
      <button class="btn ${viaGmail ? "secondary" : ""}" onclick="sendVia('gmail',${id},'${kind}')">Open in Gmail</button>
      <button class="btn secondary" onclick="sendVia('mailto',${id},'${kind}')">Open in email app</button>
      <button class="btn secondary" onclick="copySend()">Copy message</button>
      <a class="btn secondary" href="${esc(link)}?preview=1" target="_blank" rel="noopener">Preview client page</a>
      <button class="btn ghost" onclick="${kind === "quote" ? "printQuote" : "printInvoice"}(${id})">Print / PDF</button>
    </div></div>`;
  document.body.appendChild(root);
}
function sendVia(how, id, kind) {
  const to = $("sendTo").value.trim(),
    su = $("sendSubject").value,
    body = $("sendBody").value;
  const url =
    how === "gmail"
      ? "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(to) + "&su=" + encodeURIComponent(su) + "&body=" + encodeURIComponent(body)
      : "mailto:" + encodeURIComponent(to) + "?subject=" + encodeURIComponent(su) + "&body=" + encodeURIComponent(body);
  if (how === "gmail") window.open(url, "_blank", "noopener");
  else location.href = url;
  markSent(id, kind, to);
  toast(kind === "quote" ? "Quote ready to send in your email. Marked as Quote sent." : kind === "reminder" ? "Reminder ready to send in your email." : "Invoice ready to send in your email.");
}
// After sending (from HQ or the user's email app): remember the address, stamp the job, move it on.
function markSent(id, kind, to) {
  const j = db.jobs.find((x) => x.id === id);
  const c = db.clients.find((x) => String(x.id) === String(j.clientId));
  if (c && to && !c.email) c.email = to;
  if (kind === "quote" && !j.acceptedAt) {
    j.quoteSentAt = new Date().toISOString(); // the quote is valid for 30 days from sending
    if (stageOf(j) === "enquiry") moveTo(id, "quote");
  }
  if (kind === "invoice") {
    j.invoiceSentAt = new Date().toISOString();
    if (stageOf(j) === "returned") moveTo(id, "invoiced");
  }
  save();
  render();
  $("sendDialog")?.remove();
}
async function copySend() {
  const text = "To: " + $("sendTo").value + "\nSubject: " + $("sendSubject").value + "\n\n" + $("sendBody").value;
  try {
    await navigator.clipboard.writeText(text);
    toast("Message copied");
  } catch {
    $("sendBody").select();
  }
}
