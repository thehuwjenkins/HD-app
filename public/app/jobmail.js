// Job cards: a progress timeline and one "Actions" menu instead of a row of buttons.
// Job page: an Email tab with the whole conversation for that job (read from Gmail) and a reply box.

// ---------- Timeline ----------
function jobTimeline(j) {
  const st = stageOf(j);
  const at = STAGES.indexOf(st);
  const day = (iso) => (iso ? fmtDay(String(iso).slice(0, 10), { day: "numeric", month: "short" }) : "");
  const steps = [
    { label: "Enquiry", done: true },
    { label: "Quote sent", done: !!j.quoteSentAt || at >= 1, when: j.quoteSentAt },
    { label: "Booked", done: !!j.acceptedAt || at >= 2, when: j.acceptedAt },
    { label: "Out", done: at >= 3 },
    { label: "Back", done: at >= 4 },
    { label: "Invoiced", done: !!j.invoiceSentAt || at >= 5, when: j.invoiceSentAt },
    { label: "Paid", done: !!j.paidAt, when: j.paidAt },
  ];
  const last = steps.reduce((n, s, i) => (s.done ? i : n), 0);
  return `<ol class="job-timeline" aria-label="Job progress">${steps
    .map((s, i) => `<li class="${s.done ? "done" : ""}${i === last ? " now" : ""}"><span class="dot"></span><span class="lbl">${s.label}</span>${s.done && s.when ? `<span class="when">${esc(day(s.when))}</span>` : ""}</li>`)
    .join("")}</ol>`;
}

// ---------- Actions menu ----------
function jobActionsMenu(j) {
  const next = canWrite("jobs") ? nextActions(j) : "";
  // Anything already offered as the next step isn't repeated further down.
  const b = (label, fn, cls = "") => (next.includes(`onclick="${fn}"`) ? "" : `<button class="btn small ${cls}" onclick="${fn}">${label}</button>`);
  const groups = [
    next && ["Next step", next],
    ["Client", (me.money && !j.acceptedAt ? b("Send quote", `sendToClient(${j.id},'quote')`) : "") + (me.owner ? b(j.invoiceNo ? "Send invoice " + esc(j.invoiceNo) : "Send invoice", `sendToClient(${j.id},'invoice')`) : "") + b("✉ Emails", `openJobEmail(${j.id})`) + b("Activity (opened, replies)", `openActivity(${j.id})`) + (me.money && j.invoiceNo ? b("Payments", `openPayments(${j.id})`) : "")],
    ["Kit", b("Picking list", `printJob(${j.id})`) + b("Van pack", `openLoadPlanner(${j.id})`) + b(shortages(j, db).length ? "⚠ Sort shortage" : "Cross-hire", `sortShortage(${j.id})`) + (canWrite("jobs") ? b("Book out", `openBooking(${j.id},'out')`) + b("Book in", `openBooking(${j.id},'in')`) : "")],
    ["Job", b("Open / edit job", `editJob(${j.id})`) + (() => { const pl = db.plans.find((x) => x.jobId === j.id); return pl ? b("Event plan", `openPlan(${pl.id})`) : b("Plan event", `planDialog(${j.id})`); })() + b("Crew", `crewInviteEditor(${j.id})`) + driveButtons("job:" + j.id, `saveJobToDrive(${j.id})`) + b("Duplicate", `duplicateJob(${j.id})`) + (canWrite("jobTemplates") ? b("Save as template", `templateFromJob(${j.id})`) : "")],
    ["", b("Delete job", `deleteJob(${j.id})`, "danger")],
  ].filter((g) => g && g[1]);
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

// ---------- Email tab on the job page ----------
let jobEditorTab = "job";
const jobEmailCache = {};
function jobTabsBar(j) {
  const n = jobMailCount(j);
  return `<div class="jw-tabs" role="tablist"><button type="button" role="tab" class="${jobEditorTab === "job" ? "on" : ""}" onclick="jobTab('job')">Job &amp; kit</button><button type="button" role="tab" class="${jobEditorTab === "email" ? "on" : ""}" onclick="jobTab('email')">✉ Email${n ? ` <span class="count">${n}</span>` : ""}</button></div>`;
}
function jobEmailSection() {
  const c = jobEmailCache[editingJob];
  if (jobEditorTab === "email" && (!c || Date.now() - (c.at || 0) > 60000)) setTimeout(() => loadJobEmail(editingJob), 0);
  return `<section class="jw-email panel" id="jobEmail">${jobEmailCache[editingJob] ? jobEmailHtml(editingJob, jobEmailCache[editingJob]) : '<p class="muted">Loading emails…</p>'}</section>`;
}
// Switch tabs without redrawing the form, so unsaved changes on the job stay put.
function jobTab(t) {
  jobEditorTab = t;
  $("jobForm")?.classList.toggle("show-email", t === "email");
  document.querySelectorAll(".jw-tabs button").forEach((b, i) => b.classList.toggle("on", (i === 1) === (t === "email")));
  if (t === "email") loadJobEmail(editingJob);
  window.scrollTo(0, 0);
}
function openJobEmail(id) {
  editJob(id);
  jobTab("email");
}
let jobEmailLoading = null;
async function loadJobEmail(id, force = false) {
  if (id == null || (jobEmailLoading === id && !force)) return;
  jobEmailLoading = id;
  try {
    const r = await fetch("/api/mail/thread?id=" + encodeURIComponent(id));
    if (!r.ok) throw Error(await r.text());
    jobEmailCache[id] = { ...(await r.json()), at: Date.now() };
  } catch (e) {
    jobEmailCache[id] = { error: e.message, messages: [] };
  }
  jobEmailLoading = null;
  const el = $("jobEmail");
  if (el && editingJob === id) {
    const draft = { to: $("jmTo")?.value, subject: $("jmSubject")?.value, body: $("jmBody")?.value };
    el.innerHTML = jobEmailHtml(id, jobEmailCache[id]);
    if (draft.body) { $("jmBody").value = draft.body; if (draft.to) $("jmTo").value = draft.to; if (draft.subject) $("jmSubject").value = draft.subject; }
    const list = el.querySelector(".mail-thread");
    if (list) list.scrollTop = list.scrollHeight;
  }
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
  const reply = me.owner && d.reply
    ? `<div class="mail-reply"><h3>Reply</h3><div class="mail-reply-row"><label><span class="muted">To</span><input class="field" id="jmTo" value="${esc(d.reply.to || j.email || "")}"></label><label><span class="muted">Subject</span><input class="field" id="jmSubject" value="${esc(d.reply.subject || "Re: " + (j.title || ""))}"></label></div><textarea class="field" id="jmBody" rows="5" placeholder="Write your reply…"></textarea><div class="toolbar" style="margin:8px 0 0"><button type="button" class="btn" id="jmSend" onclick="sendJobReply(${id})">Send reply</button><span class="hint" style="margin:0">Sends from ${esc((db.company || {}).sendFrom || d.account || "your Google account")} in the same email thread, so the client sees one conversation.</span></div></div>`
    : "";
  return `<div class="line" style="border:0;padding-top:0"><h3 style="margin:0">Emails · ${esc(j.title || "")}</h3>${tools}</div>${note}${(d.messages || []).length ? `<div class="mail-thread">${msgs}</div>` : d.error ? "" : empty}${reply}`;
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
    const r = await fetch("/api/mail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId: id, kind: "other", thread: true, to: $("jmTo").value.trim(), subject: $("jmSubject").value, body }) });
    if (!r.ok) throw Error(await r.text());
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Send reply";
    return alert("Not sent: " + e.message);
  }
  $("jmBody").value = "";
  toast("Reply sent");
  await loadJobEmail(id, true);
  if (typeof loadActivity === "function") loadActivity(true);
}
