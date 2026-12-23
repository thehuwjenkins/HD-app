// One page per job: progress, every action, all its quotes and invoices, documents, crew and emails.
// A job can have several quotes. The job itself is the main quote; each extra quote is stored as a job
// with parentJobId, so it has its own number, client link, acceptance, kit booking and invoice.
let openJobId = null;
let jobFrom = "Jobs", // the page the job was opened from, and how far down it was
  jobFromScroll = 0;

const parentJob = (j) => (j?.parentJobId ? db.jobs.find((x) => x.id === j.parentJobId) || null : null);
const extraQuotes = (j) => db.jobs.filter((x) => x.parentJobId === j.id);
const jobFamily = (j) => [j, ...extraQuotes(j)];
// An extra quote nobody has booked yet: kept off calendars and day lists, where its main job already shows.
const isQuoteOnly = (j) => !!parentJob(j) && ["enquiry", "quote"].includes(stageOf(j));

// ---------- Opening and leaving ----------
function noteJobOrigin() {
  if (tab === "Jobs" && (openJobId || jobEditorOpen)) return; // already inside a job
  jobFrom = tab;
  jobFromScroll = window.scrollY;
}
// The phone's or browser's Back button leaves the job rather than HQ.
function pushJobState(id) {
  if (history.state?.hqJob !== id) history[history.state?.hqJob ? "replaceState" : "pushState"]({ hqJob: id }, "");
}
function openJob(id, section) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  noteJobOrigin();
  const root = parentJob(j) || j;
  openJobId = root.id;
  jobEditorOpen = false;
  editingJob = null;
  jobFromTemplate = null;
  draftKit = [];
  pushJobState(root.id);
  go("Jobs");
  if (section) jobJump(section);
  else window.scrollTo(0, 0);
}
function jobJump(section) {
  $("jp-" + section)?.scrollIntoView({ block: "start" });
}
function closeJobPage() {
  if (history.state?.hqJob) history.back(); // popstate below does the rest
  else leaveJobPage();
}
function leaveJobPage() {
  openJobId = null;
  jobEditorOpen = false;
  editingJob = null;
  draftKit = [];
  document.querySelectorAll("body > .modal").forEach((m) => m.remove());
  go(jobFrom);
  window.scrollTo(0, jobFromScroll);
}
window.addEventListener("popstate", (e) => {
  if (tab !== "Jobs" || !openJobId) return;
  if (jobEditorOpen && !confirm("Leave this job without saving your changes?")) return pushJobState(openJobId);
  closeKitBrowser();
  if (e.state?.hqJob && db.jobs.some((j) => j.id === e.state.hqJob)) return openJob(e.state.hqJob);
  leaveJobPage();
});

// ---------- The page ----------
function jobPage(j) {
  const w = canWrite("jobs");
  const quotes = jobFamily(j);
  const docCount = jobDocCount(j);
  const mail = quotes.reduce((n, q) => n + jobMailCount(q), 0);
  const plan = db.plans.find((p) => p.jobId === j.id);
  const c = db.clients.find((x) => String(x.id) === String(j.clientId));
  const project = j.projectId && projectOf(j.projectId);
  const issues = jobShortages(j);
  const tile = (l, v) => `<div><span class="muted">${l}</span><b>${v}</b></div>`;
  const invoiced = quotes.filter((q) => q.invoiceNo);
  const fact = (l, v) => (v ? `<div class="jp-fact"><span class="muted">${l}</span><div>${v}</div></div>` : "");
  const back = jobFrom === "Projects" && project ? esc(project.name) : jobFrom === "Jobs" ? "All jobs" : esc(jobFrom);
  setTimeout(() => openJobId === j.id && $("jobEmail") && jobEmailStale(j.id) && loadJobEmail(j.id), 0);
  return `<div class="job-page" data-stage="${stageOf(j)}">
  <div class="toolbar jp-back"><button class="btn small ghost" onclick="closeJobPage()">← ${back}</button></div>
  <section class="panel jp-head">
    <div class="jp-title"><div><h2>${esc(j.title)}</h2><div class="muted">${[j.quoteNo && esc(j.quoteNo), esc(j.client || "No client"), esc(fmtRange(j)), esc(j.venue || "")].filter(Boolean).join(" · ")}</div></div>${stageTag(j)}</div>
    ${jobTimeline(j)}
    ${j.autoEmail && !j.autoEmail.ok ? `<p class="load-warn">Automatic email not sent: ${esc(j.autoEmail.error)}</p>` : ""}
    ${issues.length ? `<p><a href="#" class="tag warning" onclick="sortShortage(${j.id});return false">⚠ Short: ${issues.map((x) => `${x.short} × ${esc(x.name)}`).join(", ")} · sort it</a></p>` : ""}
    ${w ? `<div class="toolbar jp-next">${nextActions(j)}<button class="btn small secondary" onclick="editJob(${j.id})">Edit job &amp; kit</button></div>` : ""}
    ${me.money ? `<div class="job-tiles">${tile(quotes.length > 1 ? "All quotes" : "Quote", money(quotes.reduce((s, q) => s + invoiceTotal(q), 0)))}${invoiced.length ? tile("Invoiced", money(invoiced.reduce((s, q) => s + invoiceTotal(q), 0))) + tile("Still to pay", money(invoiced.reduce((s, q) => s + payStatus(q).due, 0))) : ""}</div>` : ""}
  </section>
  <nav class="jp-jump" aria-label="Parts of this job">${[["quotes", `Quotes (${quotes.length})`], ["docs", `Documents${docCount ? ` (${docCount})` : ""}`], ["emails", `Emails${mail ? ` (${mail})` : ""}`], ["actions", "Actions"], ["details", "Details"]].map(([k, l]) => `<button type="button" onclick="jobJump('${k}')">${l}</button>`).join("")}</nav>
  ${w ? `<section class="panel jp-create"><h3>Create new</h3><div class="toolbar">${me.money ? `<button class="btn small" onclick="newQuoteDialog(${j.id})">+ Quote</button>` : ""}<button class="btn small secondary" onclick="newJobDoc(${j.id},'ra')">+ Risk assessment</button><button class="btn small secondary" onclick="newJobDoc(${j.id},'ms')">+ Method statement</button><button class="btn small secondary" onclick="newJobDoc(${j.id})">+ Other document</button><button class="btn small secondary" onclick="uploadJobFile(${j.id})">Upload a file</button>${plan || !canWrite("plans") ? "" : `<button class="btn small secondary" onclick="planDialog(${j.id})">+ Event plan</button>`}</div></section>` : ""}
  <section class="panel" id="jp-quotes"><h3>Quotes and invoices</h3>${quotes.map((q) => jobQuoteRow(q, j)).join("")}${quotes.length > 1 ? `<p class="hint">Each quote has its own number, client link and invoice, and the client can accept them separately.</p>` : ""}</section>
  <section class="panel" id="jp-docs"><h3>Documents</h3>${jobDocRows(j)}</section>
  <section class="panel" id="jp-emails"><div id="jobEmail">${jobEmailCache[j.id] ? jobEmailHtml(j.id, jobEmailCache[j.id]) : '<p class="muted">Loading emails…</p>'}</div></section>
  <section class="panel" id="jp-actions"><h3>Actions</h3>${jobActionGroups(j, true).map(([h, html]) => `<div class="jp-group">${h ? `<span class="muted">${h}</span>` : ""}<div class="toolbar">${html}</div></div>`).join("")}</section>
  <section class="panel" id="jp-details"><div class="line" style="border:0;padding-top:0"><h3 style="margin:0">Details</h3>${w ? `<button class="btn small secondary" onclick="editJob(${j.id})">Edit</button>` : ""}</div>
    <div class="jp-facts">${fact("Client", c ? esc([c.name, c.company].filter(Boolean).join(" · ")) + `<div class="muted">${esc([c.email, c.phone].filter(Boolean).join(" · "))}</div>` : esc(j.client || ""))}${fact("Venue", esc(j.venue || ""))}${fact("Dates", esc(fmtRange(j)))}${fact("Schedule", esc(j.load || ""))}${fact("Project", project ? `<a href="#" onclick="openProject(${project.id});return false">${esc(project.name)}</a>` : "")}${fact("Crew", esc(crewFor(j).map((m) => m.name).join(", ")))}${fact("Kit", (j.kit || []).length ? esc(j.kit.map((k) => (isCrewLine(k) ? crewQtyText(k).split(" crew")[0] : k.qty) + " × " + k.item).join(", ")) : "")}${fact("Crew / technical notes", esc(j.notes || ""))}${fact("Note to client", esc(j.clientNote || ""))}</div>
    ${jobCrossHireLine(j)}${reportsBadge(j) ? `<div class="toolbar">${reportsBadge(j)}</div>` : ""}</section>
  </div>`;
}

// ---------- Quotes ----------
function jobQuoteRow(q, root) {
  const main = q.id === root.id;
  const w = canWrite("jobs");
  const day = (s) => fmtDay(String(s).slice(0, 10), { day: "numeric", month: "short" });
  const state = q.acceptedAt ? "Accepted " + day(q.acceptedAt) : q.quoteSentAt ? "Sent " + day(q.quoteSentAt) : "Not sent yet";
  const invoice = q.invoiceNo ? ` · Invoice ${esc(q.invoiceNo)}${me.money ? " (" + esc(payStatus(q).status) + ")" : ""}` : "";
  const b = (label, fn, cls = "secondary") => `<button class="btn small ${cls}" onclick="${fn}">${label}</button>`;
  return `<div class="jp-row" data-stage="${stageOf(q)}"><div class="jp-row-main"><b>${main ? (extraQuotes(root).length ? "Main quote" : "Quote") : esc(q.quoteName || q.title)}</b> ${main ? "" : stageTag(q)}<div class="muted">${q.quoteNo ? esc(q.quoteNo) + " · " : ""}${state}${invoice}${openedLine(q, q.invoiceNo ? "invoice" : "quote")}</div></div>${me.money ? `<b class="jp-price">${money(invoiceTotal(q))}</b>` : ""}
    <div class="toolbar">${w ? b("Edit", `editJob(${q.id})`) : ""}${me.money ? b("View", `printQuote(${q.id})`) + (q.acceptedAt ? "" : b(q.quoteSentAt ? "Resend" : "Send", `sendToClient(${q.id},'quote')`, "")) : ""}${me.owner && q.invoiceNo ? b("View invoice", `printInvoice(${q.id})`) + b("Send invoice", `sendToClient(${q.id},'invoice')`, q.invoiceSentAt ? "secondary" : "") : ""}${me.money && q.invoiceNo ? b("Payments", `openPayments(${q.id})`) : ""}${main ? "" : jobActionsMenu(q)}</div></div>`;
}
function newQuoteDialog(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  jobDialog(
    "New quote · " + esc(j.title),
    `<label class="wide"><span class="muted">What is this quote for?</span><input class="field" name="name" required maxlength="120" placeholder="e.g. Lighting only"></label>
     <label class="wide"><span class="muted">Start from</span><select class="field" name="from"><option value="">An empty quote</option>${jobFamily(j).map((q) => `<option value="${q.id}">A copy of ${q.id === j.id ? "the main quote" : esc(q.quoteName || q.title)}</option>`).join("")}</select></label>`,
    "Create quote",
    (d) => {
      const src = db.jobs.find((x) => String(x.id) === d.from);
      const q = { load: "", contact: "", notes: "" };
      for (const f of ["clientId", "client", "contact", "venue", "start", "end", "load", "staffId", "projectId", "terms", "quoteStyle", "discountPct", "depositPct"]) if (j[f] !== undefined) q[f] = j[f];
      if (src) for (const f of ["discount", "discountPct", "depositPct", "clientNote", "quoteStyle"]) if (src[f] !== undefined) q[f] = src[f];
      const name = d.name.trim();
      Object.assign(q, { id: uid(), parentJobId: j.id, quoteName: name, title: j.title + " · " + name, quoteNo: nextQuoteNo(db.jobs), stage: "enquiry", booking: "Draft", createdAt: new Date().toISOString(), kit: (src?.kit || []).map((k) => ({ ...k })) });
      db.jobs.push(q);
      save();
      editJob(q.id);
    },
  );
}
// Extra quotes follow the job's client, dates and venue until they are accepted, unless changed on their own.
function syncQuotesFromJob(old, j) {
  if (!old) return;
  for (const q of extraQuotes(j)) {
    if (q.acceptedAt || !["enquiry", "quote"].includes(stageOf(q))) continue;
    for (const f of ["clientId", "client", "venue", "start", "end", "projectId"]) if (String(q[f] ?? "") === String(old[f] ?? "")) q[f] = j[f];
    if (q.quoteName && q.title === old.title + " · " + q.quoteName) q.title = j.title + " · " + q.quoteName;
  }
}

// ---------- Documents ----------
// A job's own documents work like an event plan's: drafted here, and only approved by the named approver.
const jobAsPlan = (j) => ({ title: j.title, eventDate: jobDays(j)?.[0] || "", endDate: jobDays(j)?.[1] || "", venue: j.venue || "" });
const jobPlanDocs = (j) => { const p = db.plans.find((x) => x.jobId === j.id); return p && canSee("Events") ? planDocs(p).map(({ item }) => ({ p, item })) : []; };
const jobDocCount = (j) => (j.docs || []).length + (j.files || []).length + jobPlanDocs(j).length;
function jobDocRows(j) {
  const w = canWrite("jobs");
  const row2 = (title, sub, buttons) => `<div class="jp-row"><div class="jp-row-main"><b>${title}</b><div class="muted">${sub}</div></div><div class="toolbar">${buttons}</div></div>`;
  const b = (label, fn, cls = "secondary") => `<button class="btn small ${cls}" onclick="${fn}">${label}</button>`;
  const status = (d) => (d.status === "approved" ? `<span class="tag success">Approved by ${esc(d.approval.by)}</span>` : '<span class="tag warning">Draft: needs review</span>');
  return (
    (j.docs || []).map((d) => row2(esc(d.title), esc(DOC_LABELS[d.kind]) + " · " + status(d), b("Open", `openJobDoc(${j.id},${d.id})`, "") + b("Print / PDF", `printJobDoc(${j.id},${d.id})`) + (w ? b("Delete", `deleteJobDoc(${j.id},${d.id})`, "ghost") : ""))).join("") +
    jobPlanDocs(j).map(({ p, item }) => row2(esc(item.title), "Event plan · " + status(item.doc), b("Open in event plan", `openPlan(${p.id});plannerTab='docs';render()`))).join("") +
    (j.files || []).map((f, n) => row2(esc(f.name), "Uploaded file", `<a class="btn small" href="${esc(f.url)}" target="_blank" rel="noopener">Open</a>` + (w ? b("Remove", `removeJobFile(${j.id},${n})`, "ghost") : ""))).join("") +
    (j.termsAgreed && j.quoteToken ? row2("Signed contract", "Signed by " + esc(j.termsAgreed.name), `<a class="btn small" href="/q/${esc(j.quoteToken)}/terms" target="_blank" rel="noopener">Open</a>`) : "") +
    row2("Picking list", "Made from the kit on this job", b("Print / PDF", `printJob(${j.id})`))
  );
}
// Small form window used by the job page.
function jobDialog(title, fields, button, done) {
  $("jobDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "jobDialog";
  root.innerHTML = `<form class="panel"><div class="line"><h2 style="margin:0">${title}</h2><button type="button" class="btn small ghost" onclick="$('jobDialog').remove()">Close</button></div><div class="form" style="margin-top:14px">${fields}</div><button class="btn" type="submit">${button}</button></form>`;
  root.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const d = data(e);
    root.remove();
    done(d);
  };
  document.body.appendChild(root);
  root.querySelector(".field").focus();
}
function newJobDoc(id, kind) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  const make = (k, title) => {
    const c = db.clients.find((x) => String(x.id) === String(j.clientId));
    const content = docStarter(k, jobAsPlan(j), title)
      .replace("Event organiser / client:", () => "Event organiser / client: " + (c?.company || c?.name || j.client || ""))
      .replace("Client contact and phone:", () => "Client contact and phone: " + [c?.name, c?.phone].filter(Boolean).join(", "));
    const doc = { id: uid(), kind: k, title, content, status: "draft", untouched: fingerprint(content), createdAt: new Date().toISOString() };
    j.docs = [...(j.docs || []), doc];
    save();
    render();
    openJobDoc(j.id, doc.id);
  };
  if (kind) return make(kind, DOC_LABELS[kind]);
  jobDialog(
    "New document · " + esc(j.title),
    `<label class="wide"><span class="muted">Type</span><select class="field" name="kind">${Object.entries(DOC_LABELS).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
     <label class="wide"><span class="muted">Title (optional)</span><input class="field" name="title" maxlength="150"></label>`,
    "Create document",
    (d) => make(d.kind, d.title.trim() || DOC_LABELS[d.kind]),
  );
}
const jobDocOf = (id, docId) => { const j = db.jobs.find((x) => x.id === id); return { j, d: j?.docs?.find((x) => x.id === docId) }; };
function openJobDoc(id, docId) {
  const { j, d } = jobDocOf(id, docId);
  if (!d) return;
  const ok = d.status === "approved", w = canWrite("jobs"), name = approverName();
  $("jobDocDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "jobDocDialog";
  root.innerHTML = `<div class="panel jp-doc"><div class="line"><h2 style="margin:0">${esc(d.title)}</h2><button class="btn small ghost" onclick="closeJobDoc(${id},${docId})">Close</button></div>
    <p>${ok ? `<span class="tag success">Approved by ${esc(d.approval.by)} · ${esc(hqWhen(d.approval.at))}</span>` : '<span class="tag warning">Draft: needs review</span>'}</p>
    ${ok || !w ? `<pre class="doc-text">${esc(d.content)}</pre>` : `<textarea class="field doc-text" id="jobDocText" rows="20" onchange="saveJobDoc(${id},${docId})" aria-label="Document text">${esc(d.content)}</textarea><p class="hint">Check it and fill in the details for this job. It prints as a draft until it's approved.</p>`}
    <div class="toolbar">${ok || !w ? "" : `<button class="btn" onclick="closeJobDoc(${id},${docId})">Save</button>`}${!me.owner ? "" : ok ? `<button class="btn secondary" onclick="unapproveJobDoc(${id},${docId})">Edit (withdraws approval)</button>` : name ? `<button class="btn secondary" onclick="approveJobDoc(${id},${docId})">✓ Approve as ${esc(name)}</button>` : `<span class="hint">To approve documents, add the approver's name under Branding.</span>`}<button class="btn secondary" onclick="printJobDoc(${id},${docId})">Print / PDF</button></div></div>`;
  document.body.appendChild(root);
}
function saveJobDoc(id, docId) {
  const { d } = jobDocOf(id, docId), area = $("jobDocText");
  if (!d || !area || d.status === "approved" || d.content === area.value) return;
  d.content = area.value;
  save();
}
function closeJobDoc(id, docId) {
  saveJobDoc(id, docId);
  $("jobDocDialog")?.remove();
  render();
}
function approveJobDoc(id, docId) {
  saveJobDoc(id, docId);
  const { j, d } = jobDocOf(id, docId), name = approverName();
  if (!d || !name) return;
  if (!d.content.trim() || fingerprint(d.content) === d.untouched) return alert("Fill in the details for this job before approving.");
  if (!confirm(`I, ${name}, have reviewed “${d.title}” for ${j.title} and approve it for use.\n\nAny later change will withdraw this approval.`)) return;
  d.status = "approved";
  d.approval = { by: name, at: new Date().toISOString(), hash: fingerprint(d.content) };
  save();
  render();
  openJobDoc(id, docId);
}
function unapproveJobDoc(id, docId) {
  const { d } = jobDocOf(id, docId);
  if (!d || !confirm("Editing withdraws the approval. It will need approving again before use. Continue?")) return;
  d.status = "draft";
  delete d.approval;
  save();
  render();
  openJobDoc(id, docId);
}
function printJobDoc(id, docId) {
  saveJobDoc(id, docId);
  const { j, d } = jobDocOf(id, docId);
  if (!d) return;
  const w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups to print this document.");
  w.document.write(docHtml(jobAsPlan(j), { title: d.title, doc: d }));
  w.document.close();
}
function deleteJobDoc(id, docId) {
  const { j, d } = jobDocOf(id, docId);
  if (!d || !confirm(`Delete “${d.title}”?`)) return;
  j.docs = j.docs.filter((x) => x !== d);
  save();
  render();
}
async function uploadJobFile(id) {
  const f = await pickFile(".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,image/*", "plan");
  const j = f && db.jobs.find((x) => x.id === id);
  if (!j) return;
  j.files = [...(j.files || []), f];
  save();
  render();
  toast("<b>" + esc(f.name) + "</b> added to the job");
}
function removeJobFile(id, n) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j?.files?.[n] || !confirm(`Remove “${j.files[n].name}” from this job?`)) return;
  j.files = j.files.filter((_, i) => i !== n);
  save();
  render();
}
