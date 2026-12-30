// Client activity: when quotes and invoices are opened, emails sent from HQ through Gmail and the client's
// replies, and the follow-ups due (unopened quotes, quotes about to expire, invoices past due).
let hqAct = null, hqActLoading = false, hqActAt = 0;
async function loadActivity(force = false) {
  if (hqActLoading || (!force && hqAct && Date.now() - hqActAt < 120000)) return hqAct;
  hqActLoading = true;
  try {
    const r = await fetch("/api/activity");
    if (r.ok) {
      const before = JSON.stringify(hqAct);
      hqAct = await r.json();
      hqActAt = Date.now();
      if (JSON.stringify(hqAct) !== before) render();
    }
  } catch {}
  hqActLoading = false;
  return hqAct;
}
// First load shortly after the app opens, then every 2 minutes while the tab is open.
setTimeout(() => loadActivity(true), 400);
setInterval(() => document.visibilityState === "visible" && loadActivity(true), 120000);

const actAgo = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 2) return "just now";
  if (m < 60) return m + " min ago";
  if (m < 1440) return Math.round(m / 60) + " h ago";
  return fmtDay(iso.slice(0, 10), { day: "numeric", month: "short" });
};
// Tags for a job card: opened (or not yet) and whether the client has replied.
function activityTags(j) {
  if (!hqAct) return "";
  const v = hqAct.views?.[String(j.id)] || {}, m = hqAct.mail?.[String(j.id)];
  const kind = (j.acceptedAt || j.invoiceSentAt) && j.invoiceNo ? "invoice" : "quote";
  const sent = kind === "invoice" ? j.invoiceSentAt : j.quoteSentAt;
  const seen = v[kind];
  const out = [];
  if (seen) out.push(`<button class="tag info act-tag" onclick="event.stopPropagation();openActivity(${j.id})" title="Opened ${seen.visits} time${seen.visits === 1 ? "" : "s"}, last on ${esc(seen.device)}${seen.place ? " in " + esc(seen.place) : ""}">👁 Opened ${seen.visits > 1 ? seen.visits + "× · " : ""}${actAgo(seen.last)}</button>`);
  else if (sent && !(kind === "invoice" && j.paidAt) && !(kind === "quote" && j.acceptedAt)) out.push(`<button class="tag warning act-tag" onclick="event.stopPropagation();openActivity(${j.id})">Not opened yet</button>`);
  if (m?.replied) out.push(`<button class="tag success act-tag" onclick="event.stopPropagation();openActivity(${j.id})">✉ Replied ${actAgo(m.lastIn)}</button>`);
  return out.join("");
}

// One line for the job card, next to "Quote sent" / "Accepted": when the client first opened the quote
// or invoice (day and time), and how often since. Clicking it shows every visit.
function openedLine(j, kind) {
  if (!hqAct) return "";
  const v = hqAct.views?.[String(j.id)]?.[kind];
  const at = (iso) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Europe/London" }).replace(",", "");
  const what = kind === "invoice" ? "Invoice" : "Quote";
  if (!v) return (kind === "invoice" ? j.invoiceSentAt : j.quoteSentAt) ? ` · <span class="opened-no">${what} not opened yet</span>` : "";
  return ` · <a href="#" class="opened-yes" onclick="openActivity(${j.id});return false">👁 ${what} opened ${esc(at(v.first))}${v.visits > 1 ? ` · ${v.visits} times, last ${esc(at(v.last))}` : ""}</a>`;
}

// The job's activity: every visit to the client link, and the email conversation.
async function openActivity(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  $("actDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "actDialog";
  root.innerHTML = `<div class="panel"><p class="muted">Loading activity…</p></div>`;
  document.body.appendChild(root);
  let d;
  try {
    const r = await fetch("/api/activity/job?id=" + encodeURIComponent(id));
    if (!r.ok) throw Error(await r.text());
    d = await r.json();
  } catch (e) {
    root.innerHTML = `<div class="panel"><p class="danger">Could not load activity: ${esc(e.message)}</p><button class="btn secondary" onclick="$('actDialog').remove()">Close</button></div>`;
    return;
  }
  const items = [
    ...d.views.map((v) => ({ at: v.first, html: `<b>👁 ${v.kind === "invoice" ? "Invoice" : "Quote"} opened</b><div class="muted">${esc(v.device || "")}${v.place ? " · " + esc(v.place) : ""}${v.hits > 1 ? " · looked " + v.hits + " times in this visit, until " + hqWhen(v.last) : ""}</div>` })),
    ...d.mail.map((m) => ({ at: m.at, html: `<b>${m.direction === "in" ? "✉ Reply from " + esc(m.fromAddr) : "➜ Sent to " + esc(m.toAddr)}</b> <span class="tag">${esc(m.kind === "reply" ? "reply" : m.kind)}</span><div>${esc(m.subject)}</div><div class="muted">${esc(m.snippet)}</div>` })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const gmailSearch = "https://mail.google.com/mail/u/0/#search/" + encodeURIComponent('"' + j.title + '"');
  root.innerHTML = `<div class="panel act-dialog"><div class="line"><h2 style="margin:0">Activity · ${esc(j.title)}</h2><button class="btn small ghost" onclick="$('actDialog').remove()">Close</button></div>
    <p class="hint">A view is counted when the client's quote or invoice page has been on their screen for a few seconds. Your own previews aren't counted. Replies are picked up from Gmail every 10 minutes.</p>
    <div class="toolbar">${me.owner ? `<button class="btn small" onclick="$('actDialog').remove();sendToClient(${id},'reminder')">Send a reminder</button><button class="btn small secondary" onclick="checkMailNow(this,${id})">Check for replies now</button>` : ""}<a class="btn small secondary" href="${esc(gmailSearch)}" target="_blank" rel="noopener">Open in Gmail</a></div>
    ${items.length ? items.map((x) => `<div class="line act-row"><div>${x.html}</div><div class="muted" style="white-space:nowrap">${hqWhen(x.at)}</div></div>`).join("") : '<p class="muted">Nothing yet. Activity shows here once the quote or invoice is sent.</p>'}
  </div>`;
}
async function checkMailNow(btn, id) {
  btn.disabled = true;
  btn.textContent = "Checking…";
  try {
    const r = await fetch("/api/mail/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) throw Error(await r.text());
    const d = await r.json();
    toast(d.added ? d.added + " new email" + (d.added === 1 ? "" : "s") + " found" : "No new replies");
    await loadActivity(true);
    if (id) openActivity(id);
  } catch (e) {
    alert("Could not check Gmail: " + e.message);
    btn.disabled = false;
  }
}

// Send through Gmail from the owner's address (used by the send dialog).
async function sendViaGmailApi(id, kind) {
  const btn = $("sendGmailBtn");
  const payload = { jobId: id, kind, to: $("sendTo").value.trim(), subject: $("sendSubject").value, body: $("sendBody").value };
  if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
  try {
    const r = await fetch("/api/mail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (!r.ok) throw Error(await r.text());
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = "Send now"; }
    return alert("Not sent: " + e.message);
  }
  markSent(id, kind === "reminder" ? "reminder" : kind, payload.to);
  toast(kind === "reminder" ? "Reminder sent" : kind === "quote" ? "Quote sent. You'll see here when it's opened." : "Invoice sent. You'll see here when it's opened.");
  loadActivity(true);
}

// Invoices waiting to be sent: created, or due because the job is booked or accepted.
const invoiceToSend = (j) => !j.lostAt && !j.invoiceSentAt && !j.paidAt && (!!j.invoiceNo || !!j.acceptedAt || ["booked", "out", "returned", "invoiced"].includes(stageOf(j))) && !(me.money && payStatus(j).total <= 0);
// Money that should be in by now (or tomorrow) on an invoice that's been sent: {kind, amount, date}, or null.
function moneyDue(j, today = todayKey()) {
  if (!me.money || j.lostAt || !j.invoiceNo || !j.invoiceSentAt) return null;
  const n = payStatus(j).nextDue;
  return n && n.date <= addDays(today, 1) ? n : null;
}
// Follow-ups due, most pressing first: invoices not sent, money owed, jobs whose dates have passed, then quotes
// not opened after 3 days or about to expire. A reminder keeps that one off the list for 3 days.
function followUps(today = todayKey()) {
  const out = [];
  const add = (order, j, why, text) => out.push({ order, j, why, text });
  const d = (s) => fmtDay(s, { day: "numeric", month: "short" });
  for (const j of db.jobs) {
    if (j.lostAt) continue;
    const v = hqAct?.views?.[String(j.id)] || {};
    if (me.money && invoiceToSend(j)) add(0, j, "unsent", `${j.invoiceNo ? "Invoice " + j.invoiceNo : "Invoice"} not sent · ${money(payStatus(j).due)}`);
    const past = datesPassed(j, today);
    if (past) add(2, j, "past", `Dates passed ${d(jobDays(j)[1] || jobDays(j)[0])} · still at ${STAGE_LABELS[stageOf(j)]}`);
    const r = hqAct?.mail?.[String(j.id)]?.lastReminder;
    if (r && Date.now() - Date.parse(r) < 3 * 86400000) continue;
    const n = moneyDue(j, today);
    if (n) {
      const what = { full: "", deposit: "Deposit ", balance: "Balance " }[n.kind] + money(n.amount);
      const when = n.date < today ? (n.kind === "deposit" ? "owed since " : "overdue since ") + d(n.date) : n.date === today ? "due today" : "due tomorrow";
      add(1, j, n.date < today ? "overdue" : "due", `Invoice ${j.invoiceNo} · ${what} ${when}${hqAct && !v.invoice ? " · not opened" : ""}`);
    }
    if (!past && j.quoteSentAt && !j.acceptedAt && ["quote", "enquiry"].includes(stageOf(j))) {
      const sent = j.quoteSentAt.slice(0, 10), expires = addDays(sent, 30), days = Math.round((Date.parse(today) - Date.parse(sent)) / 86400000);
      if (expires < today) continue;
      if (hqAct && !v.quote && days >= 3) add(3, j, "unopened", `Quote not opened · sent ${days} days ago`);
      else if (addDays(today, 5) >= expires) add(3, j, "expiring", `Quote expires ${d(expires)}${v.quote ? " · opened " + v.quote.visits + "×" : ""}`);
    }
  }
  return out.sort((a, b) => a.order - b.order);
}
function followUpPanel() {
  if (!me.owner) return "";
  const list = followUps(), max = 12;
  const act = (f) => f.why === "unsent" ? `<button class="btn small" onclick="sendToClient(${f.j.id},'invoice')">Send invoice</button>` : f.why === "past" ? `<div class="toolbar">${pastActions(f.j)}</div>` : `<button class="btn small" onclick="sendToClient(${f.j.id},'reminder','${f.why}')">Send reminder</button>`;
  return panel("Follow-ups", list.length
    ? list.slice(0, max).map((f) => `<div class="line${f.why === "past" ? " fu-past" : ""}"><div><a href="#" onclick="openJob(${(parentJob(f.j) || f.j).id});return false"><b>${esc(f.j.title)}</b></a><div class="muted">${esc(f.j.client || "")}${f.j.client ? " · " : ""}${esc(f.text)}</div></div>${act(f)}</div>`).join("") + (list.length > max ? `<p class="muted">and ${list.length - max} more</p>` : "")
    : '<p class="muted">Nothing to chase. Invoices to send, money owed, jobs whose dates have passed and quotes waiting on a client show here.</p>');
}
// The reminder wording for each kind of follow-up.
function reminderText(j, why, link, c, co) {
  const hi = "Hello" + (c.name ? " " + c.name.split(" ")[0] : "") + ",";
  const total = money(quoteSummary(j, { vatRegistered: !!db.company?.vatNumber }).gross);
  const n = payStatus(j).nextDue;
  const owed = n?.kind === "deposit" ? `has a deposit of ${money(n.amount)} to pay to secure your booking`
    : n && n.amount < payStatus(j).total ? `has a balance of ${money(n.amount)} ${why === "overdue" ? "now overdue" : "due very soon"}`
    : payStatus(j).dueNow ? "is due now" : why === "overdue" ? "is now overdue" : "is due very soon";
  if (j.invoiceNo && (j.acceptedAt || j.invoiceSentAt))
    return {
      subject: `Re: Invoice ${j.invoiceNo}: ${j.title}`,
      body: `${hi}\n\nA quick reminder that invoice ${j.invoiceNo} for ${j.title} (${total}) ${owed}. You can view it and pay here:\n${link}\n\nPlease use ${j.invoiceNo} as the payment reference. If it's already been paid, thank you, and please ignore this email.\n\nKind regards,\n${co}`,
    };
  const expires = j.quoteSentAt ? fmtDay(addDays(j.quoteSentAt.slice(0, 10), 30), { day: "numeric", month: "long" }) : "";
  return {
    subject: `Re: Quotation: ${j.title}`,
    body:
      why === "expiring"
        ? `${hi}\n\nJust a reminder that your quotation for ${j.title} (${total}) is valid until ${expires}. If you'd like to go ahead, you can accept it online here:\n${link}\n\nHappy to adjust anything or answer any questions.\n\nKind regards,\n${co}`
        : `${hi}\n\nI just wanted to check our quotation for ${j.title} reached you. You can view it and accept it online here:\n${link}\n\nIf anything needs changing, just reply to this email.\n\nKind regards,\n${co}`,
  };
}
