// Job cards: a progress timeline and one "Actions" menu instead of a row of buttons.
// Emails: the whole conversation for a job (read from Gmail) and a reply box, shown on the job page.

// ---------- Timeline ----------
function jobTimeline(j) {
  if (j.invoiceOnly) return paymentLine(j);
  const at = Math.min(STAGES.indexOf(stageOf(j)), 4); // an invoiced job's kit is back: money has its own line
  const day = (iso) => (iso ? fmtDay(String(iso).slice(0, 10), { day: "numeric", month: "short" }) : "");
  const steps = [
    { label: "Enquiry", done: true },
    { label: "Quote sent", done: at >= 1, when: j.quoteSentAt },
    { label: "Booked", done: at >= 2, when: j.acceptedAt },
    { label: "Out", done: at >= 3, when: j.hiredOutAt },
    { label: "Back", done: at >= 4, when: j.returnedAt },
  ];
  return `<ol class="job-timeline" aria-label="Job progress">${steps
    .map((s, i) => `<li class="${s.done ? "done" : ""}${i === at ? " now" : ""}"><span class="dot"></span><span class="lbl">${s.label}</span>${s.done && s.when ? `<span class="when">${esc(day(s.when))}</span>` : ""}</li>`)
    .join("")}</ol>${paymentLine(j)}`;
}
// Where the money stands, kept apart from where the kit is.
function paymentLine(j) {
  const d = (s) => esc(fmtDay(String(s).slice(0, 10), { day: "numeric", month: "short" }));
  let cls = "", text = "Not invoiced yet";
  if (me.money && j.invoiceNo) {
    const ps = payStatus(j), n = ps.nextDue, today = todayKey();
    const what = n && { full: "", deposit: "Deposit ", balance: "Balance " }[n.kind] + money(n.amount) + " " + (n.kind === "deposit" || ps.dueNow ? "due now" : n.date < today ? "overdue since " + d(n.date) : "due by " + d(n.date));
    cls = ps.fully ? "success" : !j.invoiceSentAt || (n && n.date < today) ? "warning" : "";
    text = `${esc(j.invoiceNo)} · ${j.invoiceSentAt ? "sent " + d(j.invoiceSentAt) : "not sent"} · ${n ? what : esc(ps.status)}`;
  } else if (j.invoiceNo) text = `${esc(j.invoiceNo)} · ${j.paidAt ? "paid" : j.invoiceSentAt ? "sent" : "not sent"}`;
  return `<div class="pay-line"><span class="muted">Payment</span> <span class="tag ${cls}">${text}</span></div>`;
}

// ---------- Actions menu ----------
// The groups of buttons for a job. On the job's own page they show in full, without the "open" button.
function jobActionGroups(j, onPage = false) {
  const next = !onPage && canWrite("jobs") ? nextActions(j) : "";
  // Anything already offered as the next step isn't repeated further down.
  const b = (label, fn, cls = onPage ? "secondary" : "") => (next.includes(`onclick="${fn}"`) ? "" : `<button class="btn small ${cls}" onclick="${fn}">${label}</button>`);
  const groups = [
    next && ["Next step", next],
    ["Client", (me.money && !j.acceptedAt ? b("Send quote", `sendToClient(${j.id},'quote')`) : "") + (me.owner ? b(j.invoiceNo ? "Send invoice " + esc(j.invoiceNo) : "Send invoice", `sendToClient(${j.id},'invoice')`) : "") + b("✉ Emails", `openJobEmail(${j.id})`) + b("Activity (opened, replies)", `openActivity(${j.id})`) + (me.money && j.invoiceNo ? b("Payments", `openPayments(${j.id})`) : "")],
    ["Kit", b("Picking list", `printPickingList(${j.id})`) + b("Van pack", `openLoadPlanner(${j.id})`) + b(shortages(j, db).length ? "⚠ Sort shortage" : "Cross-hire", `sortShortage(${j.id})`) + (canWrite("jobs") ? b("Book out", `openBooking(${j.id},'out')`) + b("Book in", `openBooking(${j.id},'in')`) : "")],
    ["Job", (onPage ? "" : b("Open job page", `openJob(${j.id})`)) + (canWrite("jobs") ? b("Edit job &amp; kit", `editJob(${j.id})`) : "") + (() => { const pl = db.plans.find((x) => x.jobId === j.id); return pl ? b("Event plan", `openPlan(${pl.id})`) : b("Plan event", `planDialog(${j.id})`); })() + b("Crew", `crewInviteEditor(${j.id})`) + driveButtons("job:" + j.id, `saveJobToDrive(${j.id})`) + b("Duplicate", `duplicateJob(${j.id})`) + (canWrite("jobTemplates") ? b("Save as template", `templateFromJob(${j.id})`) : "")],
    ["", b("Delete job", `deleteJob(${j.id})`, "danger")],
  ].filter((g) => g && g[1]);
  return groups;
}
// On the job's own page the menu leaves out the main button and "Open job page".
function jobActionsMenu(j, main = null) {
  const drop = main ? [main.fn, `openJob(${j.id})`] : [];
  const groups = jobActionGroups(j)
    .map(([h, html]) => [h, drop.reduce((s, fn) => s.split("<button").filter((x) => !x.includes(`onclick="${fn}"`)).join("<button"), html)])
    .filter(([, html]) => html.includes("<"));
  return `<details class="actions-menu"><summary class="btn small">Actions ▾</summary><div class="menu" onclick="if(event.target.closest('button,a'))this.parentElement.open=false">${groups
    .map(([h, html]) => `<div class="menu-group">${h ? `<div class="menu-head">${h}</div>` : ""}${html}</div>`)
    .join("")}${j.acceptedAt && stageOf(j) === "quote" && j.needsBooking ? `<p class="hint">${esc(j.needsBooking)}</p>` : ""}</div></details>`;
}
// One menu open at a time; a click anywhere else closes it.
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.actions-menu[open]").forEach((d) => !d.contains(e.target) && (d.open = false));
});
document.addEventListener("keydown", (e) => e.key === "Escape" && document.querySelectorAll("details.actions-menu[open]").forEach((d) => (d.open = false)));

function jobMailCount(j) {
  const m = typeof hqAct !== "undefined" && hqAct?.mail?.[String(j.id)];
  return m ? (m.sent || 0) + (m.received || 0) : 0;
}

// ---------- Emails on the job page ----------
const jobEmailCache = {};
const jobReplyDrafts = {}; // a reply being typed survives the page redrawing
const jobEmailStale = (id) => !jobEmailCache[id] || Date.now() - (jobEmailCache[id].at || 0) > 60000;
function keepJobReply(id) {
  jobReplyDrafts[id] = { to: $("jmTo").value, subject: $("jmSubject").value, body: $("jmBody").value };
}
function openJobEmail(id) {
  openJob(id, "emails");
}
let jobEmailLoading = null;
async function loadJobEmail(id, force = false) {
  if (id == null || (jobEmailLoading === id && !force)) return;
  jobEmailLoading = id;
  try {
    const get = async (jobId) => {
      const r = await fetch("/api/mail/thread?id=" + encodeURIComponent(jobId));
      if (!r.ok) throw Error(await r.text());
      return { ...(await r.json()), jobId };
    };
    // The job's own emails, plus those sent with its other quotes, as one conversation.
    const j = db.jobs.find((x) => x.id === id);
    const others = j ? extraQuotes(j).filter((q) => q.quoteSentAt || q.invoiceSentAt || jobMailCount(q)) : [];
    const all = await Promise.all([get(id), ...others.map((q) => get(q.id))]);
    const seen = new Set();
    const messages = all.flatMap((d) => d.messages || []).filter((m) => !m.id || (!seen.has(m.id) && seen.add(m.id))).sort((a, b) => a.at.localeCompare(b.at));
    // A reply carries on the conversation that was written in last.
    const last = (d) => (d.messages || []).at(-1)?.at || "";
    const newest = all.reduce((a, b) => (last(b) > last(a) ? b : a));
    jobEmailCache[id] = { ...all[0], messages, reply: newest.reply, replyJob: newest.jobId, at: Date.now(), others: jobEmailCache[id]?.others };
  } catch (e) {
    jobEmailCache[id] = { error: e.message, messages: [], at: Date.now() };
  }
  jobEmailLoading = null;
  if ($("jpMailCount") && openJobId === id) $("jpMailCount").textContent = jobEmailLabel(id);
  const el = $("jobEmail");
  if (el && openJobId === id) {
    el.innerHTML = jobEmailHtml(id, jobEmailCache[id]);
    const list = el.querySelector(".mail-thread");
    if (list) list.scrollTop = list.scrollHeight;
  }
}
// The number on the Emails button is the number of emails listed below it.
function jobEmailLabel(id) {
  const n = jobEmailCache[id]?.messages?.length;
  return "Emails" + (n ? ` (${n})` : "");
}
// The client's other conversations, looked up only when asked for.
async function loadOtherEmails(id) {
  const el = $("otherEmails");
  if (!el) return;
  el.innerHTML = '<p class="muted">Looking in Gmail…</p>';
  let others;
  try {
    const r = await fetch("/api/mail/other?id=" + encodeURIComponent(id));
    if (!r.ok) throw Error(await r.text());
    others = (await r.json()).threads;
  } catch (e) {
    others = { error: e.message };
  }
  jobEmailCache[id] = { ...(jobEmailCache[id] || { messages: [] }), others };
  if ($("otherEmails") && openJobId === id) $("otherEmails").innerHTML = otherEmailsHtml(id);
}
function otherEmailsHtml(id) {
  const list = jobEmailCache[id]?.others;
  if (!list) return `<button type="button" class="btn small secondary" onclick="loadOtherEmails(${id})">Other emails with this client</button>`;
  if (list.error) return `<p class="danger">Could not look up emails: ${esc(list.error)}</p>`;
  return `<h3>Other emails with this client</h3><p class="hint">These aren't counted on this job.</p>${list
    .map((t) => `<div class="line"><div><b>${esc(t.subject)}</b><div class="muted">${esc(mailName(t.from).name)} · ${esc(hqWhen(t.at))} · ${t.count} email${t.count === 1 ? "" : "s"}${t.jobId ? " · on " + esc(t.jobTitle) : t.deletedJob ? " · from a deleted job" : ""}</div><div class="muted">${esc(t.snippet)}</div></div><div class="toolbar">${t.jobId ? `<button type="button" class="btn small secondary" onclick="openJob(${t.jobId},'emails')">Open that job</button>` : me.owner ? `<button type="button" class="btn small secondary" onclick="attachEmail(this,${id},'${esc(t.id)}')">Move to this job</button>` : ""}<a class="btn small ghost" href="https://mail.google.com/mail/u/0/#all/${esc(t.id)}" target="_blank" rel="noopener">Open in Gmail</a></div></div>`)
    .join("") || '<p class="empty">No other emails with this client in the last year.</p>'}`;
}
async function attachEmail(btn, id, threadId) {
  btn.disabled = true;
  try {
    const r = await fetch("/api/mail/attach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId: id, threadId }) });
    if (!r.ok) throw Error(await r.text());
  } catch (e) {
    btn.disabled = false;
    return alert("Not moved: " + e.message);
  }
  if (jobEmailCache[id]?.others) jobEmailCache[id].others = jobEmailCache[id].others.filter((t) => t.id !== threadId);
  toast("Conversation moved to this job");
  await loadJobEmail(id, true);
  if (typeof loadActivity === "function") loadActivity(true);
}
const mailName = (s) => {
  const m = String(s || "").match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  return m ? { name: m[1].trim() || m[2], addr: m[2] } : { name: String(s || ""), addr: String(s || "") };
};
function jobEmailHtml(id, d) {
  const j = db.jobs.find((x) => x.id === id) || {};
  const gmailSearch = "https://mail.google.com/mail/u/0/#search/" + encodeURIComponent('"' + (j.title || "") + '"');
  const tools = `<div class="toolbar" style="margin:0"><button type="button" class="btn small secondary" onclick="refreshJobEmail(this,${id})">Check for new emails</button><a class="btn small ghost" href="${esc(gmailSearch)}" target="_blank" rel="noopener">Open in Gmail</a></div>`;
  let prevSubject = "";
  const msgs = (d.messages || [])
    .map((m) => {
      const f = mailName(m.from);
      const subj = String(m.subject || "").replace(/^\s*((re|fw|fwd)\s*:\s*)+/i, "");
      const showSubj = subj && subj !== prevSubject;
      prevSubject = subj || prevSubject;
      return `<div class="mail-msg ${m.direction === "in" ? "in" : "out"}"><div class="mail-head"><b title="${esc(f.addr)}">${esc(m.direction === "in" ? f.name : "You (" + f.addr + ")")}</b><span class="muted">${esc(hqWhen(m.at))}</span></div>${m.direction === "out" && m.to ? `<div class="muted mail-to">To ${esc(m.to)}</div>` : ""}${showSubj ? `<div class="mail-sub">${esc(m.subject)}</div>` : ""}<div class="mail-body">${esc(m.body || "")}${m.short ? "…" : ""}</div>${(m.files || []).length ? `<div class="mail-files">${m.files.map((x) => `<span class="tag">📎 ${esc(x)}</span>`).join(" ")}</div>` : ""}${m.quoted ? `<details class="mail-quoted"><summary>Show earlier text</summary><div class="mail-body">${esc(m.quoted)}</div></details>` : ""}</div>`;
    })
    .join("");
  const note = d.error
    ? `<p class="danger">Could not load emails: ${esc(d.error)}</p>`
    : d.gmailError
    ? `<p class="load-warn">Couldn't read Gmail: ${esc(d.gmailError)}${me.owner ? " · Use <b>Test Google connection</b> under Branding → Google Workspace." : ""}</p>`
    : !d.live && (d.messages || []).length
      ? `<p class="hint">Showing the first line of each email. To see them in full here, reconnect Google under Branding and allow Gmail.</p>`
      : "";
  const empty = `<p class="empty">No emails on this job yet. Send the quote from HQ (Actions › Send quote, using <b>Send now</b>) and the whole conversation with the client will show here.</p>${me.money ? `<button type="button" class="btn small" onclick="sendToClient(${id},'quote')">Send quote</button>` : ""}`;
  const draft = jobReplyDrafts[id] || {};
  const reply = me.owner && d.reply
    ? `<div class="mail-reply" oninput="keepJobReply(${id})"><h3>Reply</h3><div class="mail-reply-row"><label><span class="muted">To</span><input class="field" id="jmTo" value="${esc(draft.to ?? (d.reply.to || j.email || ""))}"></label><label><span class="muted">Subject</span><input class="field" id="jmSubject" value="${esc(draft.subject ?? (d.reply.subject || "Re: " + (j.title || "")))}"></label></div><textarea class="field" id="jmBody" rows="5" placeholder="Write your reply…">${esc(draft.body || "")}</textarea><div class="toolbar" style="margin:8px 0 0"><button type="button" class="btn" id="jmSend" onclick="sendJobReply(${id})">Send reply</button><span class="hint" style="margin:0">Sends from ${esc((db.company || {}).sendFrom || d.account || "your Google account")} in the same email thread, so the client sees one conversation.</span></div></div>`
    : "";
  return `<div class="line" style="border:0;padding-top:0"><h3 style="margin:0">Emails</h3>${tools}</div>${note}${(d.messages || []).length ? `<div class="mail-thread">${msgs}</div>` : d.error ? "" : empty}${reply}${j.clientId && (d.live || d.others) ? `<div id="otherEmails" class="other-emails">${otherEmailsHtml(id)}</div>` : ""}`;
}
async function refreshJobEmail(btn, id) {
  btn.disabled = true;
  btn.textContent = "Checking…";
  try { await fetch("/api/mail/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); } catch {}
  await loadJobEmail(id, true);
  if (typeof loadActivity === "function") loadActivity(true);
}
async function sendJobReply(id) {
  const body = $("jmBody").value;
  if (!body.trim()) return alert("Write your reply first.");
  const btn = $("jmSend");
  btn.disabled = true;
  btn.textContent = "Sending…";
  try {
    const r = await fetch("/api/mail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId: jobEmailCache[id]?.replyJob || id, kind: "other", thread: true, to: $("jmTo").value.trim(), subject: $("jmSubject").value, body }) });
    if (!r.ok) throw Error(await r.text());
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Send reply";
    return alert("Not sent: " + e.message);
  }
  delete jobReplyDrafts[id];
  if ($("jmBody")) $("jmBody").value = "";
  toast("Reply sent");
  await loadJobEmail(id, true);
  if (typeof loadActivity === "function") loadActivity(true);
}
