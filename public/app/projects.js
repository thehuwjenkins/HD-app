// ---------- Projects ----------
// A project groups everything for one piece of work (a panto run, a festival, a venue install):
// its client, its jobs (each with its own quote, kit, event plan, site map, risk assessments and
// creative board) and stand-alone invoices raised without a job or quote.
// Jobs belong to a project through job.projectId. A stand-alone invoice is stored as a job with
// invoiceOnly: true, so sending, the client's pay link, card payments and payment tracking all work as usual.
let openProjectId = null;
let projectReturn = null; // project to come back to after saving or closing a job opened from it

const projectOf = (id) => db.projects.find((p) => String(p.id) === String(id));
const projectJobs = (p) => db.jobs.filter((j) => String(j.projectId) === String(p.id));
const isInvoiceOnly = (j) => !!j.invoiceOnly;
const invoiceTotal = (j) => quoteSummary(j, { vatRegistered: !!db.company?.vatNumber }).gross;

function projectMoney(p) {
  const list = projectJobs(p);
  const opts = { vatRegistered: !!db.company?.vatNumber, company: db.company || {} };
  let quoted = 0, invoiced = 0, paid = 0;
  for (const j of list) {
    const total = invoiceTotal(j);
    if (!isInvoiceOnly(j)) quoted += total;
    if (j.invoiceNo) {
      invoiced += total;
      paid += Math.min(total, paymentStatus(j, opts).paid || 0);
    }
  }
  return { jobs: list.filter((j) => !isInvoiceOnly(j)).length, invoices: list.filter((j) => j.invoiceNo).length, quoted, invoiced, paid, due: Math.max(0, invoiced - paid) };
}

function projects() {
  const p = openProjectId && projectOf(openProjectId);
  if (p) return projectWorkspace(p);
  openProjectId = null;
  return projectList();
}

function projectList() {
  const active = db.projects.filter((p) => p.status !== "Completed");
  const done = db.projects.filter((p) => p.status === "Completed");
  const card = (p) => {
    const m = projectMoney(p);
    const c = db.clients.find((x) => String(x.id) === String(p.clientId));
    return `<button class="project-card" onclick="openProject(${p.id})"><span class="tag ${p.status === "Completed" ? "" : "success"}">${esc(p.status || "Active")}</span>
      <b>${esc(p.name)}</b><span class="muted">${esc([c ? c.company || c.name : "", p.venue, projectDates(p)].filter(Boolean).join(" · ") || p.note || "")}</span>
      <span class="project-stats"><span>${m.jobs} job${m.jobs === 1 ? "" : "s"}</span><span>${m.invoices} invoice${m.invoices === 1 ? "" : "s"}</span>${me.money && m.due > 0 ? `<span class="due">${money(m.due)} to pay</span>` : ""}</span></button>`;
  };
  return (
    panel("Projects", (canWrite("projects") ? addForm("project", "+ New project", `<form class="form" onsubmit="addProject(event)">
        <label><span class="muted">Project name</span><input class="field" name="name" required placeholder="e.g. Cinderella panto 2027"></label>
        <label><span class="muted">Client (optional)</span><select class="field" name="clientId">${clientOptions("")}</select></label>
        <label><span class="muted">Starts</span><input class="field" type="date" name="start"></label>
        <label><span class="muted">Ends</span><input class="field" type="date" name="end"></label>
        <label><span class="muted">Venue</span><input class="field" name="venue"></label>
        <label><span class="muted">Description</span><input class="field" name="note"></label>
        <div class="wide"><button class="btn" type="submit">Create and open project</button></div></form>`) : "") + (active.length ? `<div class="project-grid">${active.map(card).join("")}</div>` : '<p class="empty">No active projects.</p>')) +
    (done.length ? `<details class="panel"><summary><h2 style="display:inline">Completed (${done.length})</h2></summary><div class="project-grid" style="margin-top:12px">${done.map(card).join("")}</div></details>` : "")
  );
}

function projectDates(p) {
  const d = (s) => (s ? new Date(s + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
  if (!p.start) return "";
  return p.end && p.end !== p.start ? d(p.start) + " – " + d(p.end) : d(p.start);
}

function addProject(e) {
  e.preventDefault();
  const d = data(e);
  const p = { id: uid(), name: d.name.trim(), note: d.note.trim(), status: "Active", clientId: d.clientId ? Number(d.clientId) : "", start: d.start || "", end: d.end || "", venue: d.venue.trim(), createdAt: new Date().toISOString() };
  db.projects.push(p);
  formsOpen.delete("project");
  save();
  openProject(p.id);
}

function openProject(id) {
  openProjectId = id;
  projectReturn = null;
  go("Projects");
  window.scrollTo(0, 0);
}
function closeProject() {
  openProjectId = null;
  render();
  window.scrollTo(0, 0);
}

function projectWorkspace(p) {
  const m = projectMoney(p);
  const list = projectJobs(p).sort((a, b) => String(a.start || a.invoiceDate || "").localeCompare(String(b.start || b.invoiceDate || "")));
  const jobsList = list.filter((j) => !isInvoiceOnly(j));
  const invoices = list.filter((j) => j.invoiceNo);
  const c = db.clients.find((x) => String(x.id) === String(p.clientId));
  const tasks = db.tasks.filter((t) => t.project === p.name);
  const tile = (v, l) => `<div><span class="muted">${l}</span><b>${v}</b></div>`;
  const canJobs = canWrite("jobs");
  const free = db.jobs.filter((j) => !j.projectId && !isInvoiceOnly(j) && !parentJob(j)).sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")));
  const planFor = (j) => (db.plans || []).find((x) => x.jobId === j.id);

  const jobRows = jobsList
    .map((j) => {
      const plan = planFor(j);
      return `<div class="line project-job"><div><a href="#" onclick="projectOpenJob(${j.id});return false"><b>${esc(j.title)}</b></a> ${stageTag(j)}<div class="muted">${esc([fmtRange(j), j.venue].filter(Boolean).join(" · "))}${me.money ? " · " + money(invoiceTotal(j)) : ""}</div></div>
      <div class="toolbar"><button class="btn small" onclick="projectOpenJob(${j.id})">Open job</button>${
        canSee("Events") ? (plan ? `<button class="btn small secondary" onclick="openPlan(${plan.id})">Event plan, site map &amp; RA</button>` : `<button class="btn small secondary" onclick="planDialog(${j.id})">+ Event plan</button>`) : ""
      }${canJobs ? `<button class="btn small ghost" onclick="untagJob(${j.id})" title="Remove from this project (the job is kept)">Remove</button>` : ""}</div></div>`;
    })
    .join("");

  const invRows = invoices
    .map((j) => {
      const ps = paymentStatus(j, { vatRegistered: !!db.company?.vatNumber, company: db.company || {} });
      const tag = ps.fully ? '<span class="tag success">Paid</span>' : j.invoiceSentAt ? '<span class="tag warning">Sent, unpaid</span>' : '<span class="tag">Not sent</span>';
      return `<div class="line"><div><b>${esc(j.invoiceNo)}</b> · ${esc(j.title)} ${tag}<div class="muted">${isInvoiceOnly(j) ? "Stand-alone invoice" : "From job"} · ${esc(j.client || "No client")}${me.money ? " · " + money(invoiceTotal(j)) + (ps.paid && !ps.fully ? ", " + money(ps.due) + " still to pay" : "") : ""}</div></div>
      <div class="toolbar"><button class="btn small" onclick="sendToClient(${j.id},'invoice')">Send</button><button class="btn small secondary" onclick="printInvoice(${j.id})">Print / PDF</button>${me.money ? `<button class="btn small secondary" onclick="openPayments(${j.id})">Payments</button>` : ""}${isInvoiceOnly(j) && canJobs ? `<button class="btn small ghost" onclick="invoiceDialog(${p.id},${j.id})">Edit</button><button class="btn small ghost" onclick="deleteInvoiceOnly(${j.id})">Delete</button>` : ""}</div></div>`;
    })
    .join("");

  return `<div class="toolbar" style="margin-bottom:12px"><button class="btn small ghost" onclick="closeProject()">← All projects</button></div>
  <div class="panel project-head"><div class="line" style="border:0;padding:0"><div><h2 style="margin:0">${esc(p.name)}</h2><div class="muted">${esc([projectDates(p), p.venue, p.note].filter(Boolean).join(" · "))}</div></div>
    <div class="toolbar"><span class="tag ${p.status === "Completed" ? "" : "success"}">${esc(p.status || "Active")}</span><button class="btn small secondary" onclick="editProjectDialog(${p.id})">Edit project</button></div></div>
    ${me.money ? `<div class="job-tiles" style="margin-top:14px">${tile(m.jobs, "Jobs")}${tile(money(m.quoted), "Jobs value")}${tile(money(m.invoiced), "Invoiced")}${tile(money(m.paid), "Paid")}${tile(money(m.due), "To pay")}</div>` : ""}</div>

  ${panel(
    "Client",
    c
      ? `<div class="line" style="border:0"><div><b>${esc(c.name)}</b>${c.company ? " · " + esc(c.company) : ""}<div class="muted">${esc([c.email, c.phone].filter(Boolean).join(" · "))}</div><div class="muted" style="white-space:pre-line">${esc(c.address || "")}</div></div><div class="toolbar"><button class="btn small ghost" onclick="setProjectClient(${p.id},'')">Change</button></div></div>`
      : `<div class="toolbar"><select class="field" id="projClient" style="max-width:320px">${clientOptions("")}</select><button class="btn small" onclick="setProjectClient(${p.id},$('projClient').value)">Use this client</button><button class="btn small secondary" onclick="projectNewClient(${p.id})">+ New client</button></div><p class="hint">New jobs and invoices in this project start with this client.</p>`,
  )}

  ${panel(
    "Jobs",
    (jobRows || '<p class="empty">No jobs in this project yet.</p>') +
      (canJobs
        ? `<div class="toolbar" style="margin-top:12px"><button class="btn" onclick="projectNewJob(${p.id})">+ New job in this project</button>${
            free.length ? `<select class="field" id="projTagJob" style="max-width:320px"><option value="">Add an existing job…</option>${free.map((j) => `<option value="${j.id}">${esc(j.title)}${j.start ? " · " + esc(fmtRange(j)) : ""}</option>`).join("")}</select><button class="btn small secondary" onclick="tagJob(${p.id},$('projTagJob').value)">Add to project</button>` : ""
          }</div><p class="hint">Each job has its own quote, kit list, crew and contract. Its event plan holds the site map, risk assessments, compliance checklist and creative board.</p>`
        : ""),
  )}

  ${panel(
    "Invoices",
    (invRows || '<p class="empty">No invoices yet. Jobs get an invoice when the client accepts the quote; or raise one here without a job.</p>') +
      (canJobs && me.money ? `<div class="toolbar" style="margin-top:12px"><button class="btn" onclick="invoiceDialog(${p.id})">+ New invoice (no job or quote needed)</button></div>` : ""),
  )}

  ${panel(
    "Tasks",
    `<form class="toolbar" onsubmit="addProjectTask(event,${p.id})"><input class="field" name="title" required placeholder="Next action for this project" style="max-width:420px"><input class="field" type="date" name="due" style="max-width:170px"><button class="btn small" type="submit">Add task</button></form>` +
      (tasks.map((t) => `<div class="line"><label><input class="check" type="checkbox" ${t.done ? "checked" : ""} onchange="toggleTask(${t.id})"> <span style="${t.done ? "text-decoration:line-through;opacity:.6" : ""}">${esc(t.title)}</span></label><div>${t.done ? "" : dueTag(t, todayKey())}</div></div>`).join("") || '<p class="empty">No tasks for this project.</p>'),
  )}`;
}

// ---------- Project details ----------
function editProjectDialog(id) {
  const p = projectOf(id);
  if (!p) return;
  $("projectDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "projectDialog";
  root.innerHTML = `<form class="panel" onsubmit="saveProjectDetails(event,${p.id})"><div class="line"><h2 style="margin:0">Edit project</h2><button type="button" class="btn small ghost" onclick="$('projectDialog').remove()">Close</button></div>
    <div class="form" style="margin-top:14px">
      <label><span class="muted">Project name</span><input class="field" name="name" required value="${esc(p.name)}"></label>
      <label><span class="muted">Status</span><select class="field" name="status">${["Active", "On hold", "Completed"].map((s) => `<option ${s === (p.status || "Active") ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      <label><span class="muted">Starts</span><input class="field" type="date" name="start" value="${esc(p.start || "")}"></label>
      <label><span class="muted">Ends</span><input class="field" type="date" name="end" value="${esc(p.end || "")}"></label>
      <label><span class="muted">Venue</span><input class="field" name="venue" value="${esc(p.venue || "")}"></label>
      <label><span class="muted">Client</span><select class="field" name="clientId">${clientOptions(p.clientId)}</select></label>
      <label class="wide"><span class="muted">Description</span><textarea class="field" name="note" rows="2">${esc(p.note || "")}</textarea></label>
    </div><div class="toolbar"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost warn-btn" onclick="deleteProject(${p.id})">Delete project</button></div></form>`;
  document.body.appendChild(root);
}
function saveProjectDetails(e, id) {
  e.preventDefault();
  const p = projectOf(id);
  const d = data(e);
  const oldName = p.name;
  Object.assign(p, { name: d.name.trim(), status: d.status, start: d.start || "", end: d.end || "", venue: d.venue.trim(), note: d.note.trim(), clientId: d.clientId ? Number(d.clientId) : "" });
  // Tasks are linked by project name: keep them with the project when it is renamed.
  if (oldName !== p.name) for (const t of db.tasks) if (t.project === oldName) t.project = p.name;
  save();
  $("projectDialog").remove();
  render();
}
function deleteProject(id) {
  const p = projectOf(id);
  const n = projectJobs(p).length;
  if (!confirm(`Delete the project "${p.name}"?${n ? `\n\nIts ${n} job${n === 1 ? "" : "s"} and invoice${n === 1 ? "" : "s"} are kept; they just won't be in a project any more.` : ""}`)) return;
  for (const j of projectJobs(p)) delete j.projectId;
  db.projects = db.projects.filter((x) => x !== p);
  save();
  $("projectDialog")?.remove();
  closeProject();
}

// ---------- Client ----------
function setProjectClient(id, clientId) {
  const p = projectOf(id);
  if (clientId === "" && p.clientId === "") return;
  p.clientId = clientId ? Number(clientId) : "";
  save();
  render();
}
function projectNewClient(id) {
  quickClient();
  const f = document.querySelector("#clientDialog form");
  f.setAttribute("onsubmit", `saveProjectClient(event,${id})`);
  f.querySelector('button[type="submit"]').textContent = "Create client and add to project";
}
function saveProjectClient(e, id) {
  e.preventDefault();
  const d = data(e);
  const c = { id: uid(), name: d.name.trim(), company: d.company.trim(), email: d.email.trim(), phone: d.phone.trim(), address: d.address.trim() };
  db.clients.push(c);
  projectOf(id).clientId = c.id;
  save();
  $("clientDialog").remove();
  render();
  toast("Client <b>" + esc(c.name) + "</b> created and added to the project");
}

// ---------- Jobs ----------
function projectNewJob(id) {
  const p = projectOf(id);
  const c = db.clients.find((x) => String(x.id) === String(p.clientId));
  noteJobOrigin();
  openJobId = null;
  editingJob = null;
  draftKit = [];
  jobFromTemplate = { projectId: p.id, clientId: c ? c.id : "", venue: p.venue || "", stage: "enquiry", start: p.start ? p.start + "T09:00" : "", end: (p.end || p.start) ? (p.end || p.start) + "T23:00" : "", ...(c ? jobDefaultsFor(c) : {}) };
  jobEditorOpen = true;
  projectReturn = p.id;
  go("Jobs");
  window.scrollTo(0, 0);
  refreshKitResults();
}
const jobDefaultsFor = (c) => Object.fromEntries(["discountPct", "depositPct"].filter((k) => c[k] !== undefined && c[k] !== "").map((k) => [k, c[k]]));
function projectOpenJob(jobId) {
  openJob(jobId); // its Back button returns to this project
}
// If a new job started from a project is cancelled, go back to the project.
function returnToProject() {
  if (!projectReturn || !projectOf(projectReturn)) return false;
  openProjectId = projectReturn;
  projectReturn = null;
  go("Projects");
  window.scrollTo(0, 0);
  return true;
}
function tagJob(id, jobId) {
  const j = db.jobs.find((x) => String(x.id) === String(jobId));
  if (!j) return;
  j.projectId = id;
  const p = projectOf(id);
  if (!j.clientId && p.clientId) {
    j.clientId = p.clientId;
    j.client = clientName(p.clientId);
  }
  save();
  render();
}
function untagJob(jobId) {
  const j = db.jobs.find((x) => x.id === jobId);
  if (!j || !confirm(`Remove "${j.title}" from this project? The job itself is kept.`)) return;
  delete j.projectId;
  save();
  render();
}
// The Project box in the job editor.
function projectOptions(selected) {
  const list = db.projects.filter((p) => p.status !== "Completed" || String(p.id) === String(selected));
  return `<option value="">No project</option>` + list.map((p) => `<option value="${p.id}" ${String(p.id) === String(selected) ? "selected" : ""}>${esc(p.name)}</option>`).join("");
}

// ---------- Stand-alone invoices ----------
let invoiceLines = [];
function invoiceDialog(projectId, jobId) {
  const p = projectOf(projectId);
  const j = jobId ? db.jobs.find((x) => x.id === jobId) : null;
  invoiceLines = j ? j.kit.map((k) => ({ desc: k.item, qty: Number(k.qty) || 1, price: Number(k.price) || 0 })) : [{ desc: "", qty: 1, price: 0 }];
  const date = j ? String(j.start || "").slice(0, 10) : todayKey();
  $("invoiceDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "invoiceDialog";
  root.innerHTML = `<form class="panel invoice-dialog" onsubmit="saveInvoiceOnly(event,${p.id},${j ? j.id : "null"})"><div class="line"><h2 style="margin:0">${j ? "Edit invoice " + esc(j.invoiceNo) : "New invoice"}</h2><button type="button" class="btn small ghost" onclick="$('invoiceDialog').remove()">Close</button></div>
    <p class="hint">A stand-alone invoice: no job, quote or kit booking needed. It gets the next invoice number, and you can send it, take card payments and record payments as usual.</p>
    <div class="form">
      <label><span class="muted">Invoice for (shown to the client)</span><input class="field" name="title" required value="${esc(j ? j.title : p.name)}"></label>
      <label><span class="muted">Client</span><select class="field" name="clientId" required>${clientOptions(j ? j.clientId : p.clientId)}</select></label>
      <label><span class="muted">Date of work</span><input class="field" type="date" name="date" value="${esc(date)}"></label>
      <label><span class="muted">Venue (optional)</span><input class="field" name="venue" value="${esc(j ? j.venue || "" : p.venue || "")}"></label>
    </div>
    <h3 style="margin:16px 0 6px">Lines</h3><div class="inv-line inv-head muted"><span>Description</span><span>Qty</span><span>£ each${db.company?.vatNumber ? " ex VAT" : ""}</span><span></span></div><div id="invLines"></div>
    <div class="toolbar"><button type="button" class="btn small secondary" onclick="addInvoiceLine()">+ Add line</button><span class="muted" id="invTotal"></span></div>
    <div class="toolbar" style="margin-top:14px"><button class="btn" type="submit">${j ? "Save invoice" : "Create invoice"}</button>${j ? "" : `<label class="muted"><input type="checkbox" name="send" checked> Open the send screen next</label>`}</div></form>`;
  document.body.appendChild(root);
  drawInvoiceLines();
}
function drawInvoiceLines() {
  $("invLines").innerHTML = invoiceLines
    .map((l, i) => `<div class="inv-line"><input class="field" placeholder="Description, e.g. Sound engineer, 3 shows" value="${esc(l.desc)}" oninput="invoiceLines[${i}].desc=this.value"><input class="field" type="number" min="0" step="any" value="${l.qty}" aria-label="Quantity" oninput="invoiceLines[${i}].qty=Number(this.value)||0;invoiceSum()"><input class="field" type="number" min="0" step="0.01" value="${l.price}" aria-label="Unit price (£)" oninput="invoiceLines[${i}].price=Number(this.value)||0;invoiceSum()"><button type="button" class="btn small ghost" aria-label="Remove line" onclick="invoiceLines.splice(${i},1);drawInvoiceLines()">×</button></div>`)
    .join("");
  invoiceSum();
}
function addInvoiceLine() {
  invoiceLines.push({ desc: "", qty: 1, price: 0 });
  drawInvoiceLines();
  $("invLines").querySelector(".inv-line:last-child input")?.focus();
}
function invoiceSum() {
  const sub = invoiceLines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  $("invTotal").textContent = "Total " + money(sub) + (db.company?.vatNumber ? " + VAT" : "");
}
function saveInvoiceOnly(e, projectId, jobId) {
  e.preventDefault();
  const d = data(e);
  const lines = invoiceLines.filter((l) => String(l.desc).trim() && Number(l.qty) > 0);
  if (!lines.length) return alert("Add at least one line with a description and quantity.");
  if (!d.clientId) return alert("Choose the client to invoice.");
  const date = d.date || todayKey();
  const fields = {
    title: d.title.trim(),
    clientId: Number(d.clientId),
    client: clientName(d.clientId),
    venue: d.venue.trim(),
    start: date + "T09:00",
    end: date + "T17:00",
    kit: lines.map((l) => ({ item: String(l.desc).trim(), qty: Number(l.qty), price: Math.round((Number(l.price) || 0) * 100) / 100, category: "Services", external: true })),
    quoteStyle: "itemised", // every line shows on the invoice, not a section total
  };
  let j = jobId ? db.jobs.find((x) => x.id === jobId) : null;
  if (j) Object.assign(j, fields);
  else {
    const now = new Date().toISOString();
    j = { id: uid(), ...fields, projectId, invoiceOnly: true, stage: "invoiced", booking: "Returned", terms: "none", notes: "", load: "",
      invoiceNo: nextInvoiceNo(db.jobs, numbersGiven), invoiceDate: todayKey(), acceptedAt: now, acceptedBy: "Invoice raised directly", acceptedVia: "invoice" };
    db.jobs.push(j);
  }
  save();
  $("invoiceDialog").remove();
  render();
  if (!jobId && d.send === "on") sendToClient(j.id, "invoice");
  else toast("Invoice <b>" + esc(j.invoiceNo) + "</b> saved");
}
function deleteInvoiceOnly(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  if ((j.payments || []).length) return alert("This invoice has payments recorded. Remove them under Payments first.");
  if (!confirm(`Delete invoice ${j.invoiceNo} (${j.title})?${j.invoiceSentAt ? "\n\nIt has already been sent to the client." : ""}`)) return;
  db.jobs = db.jobs.filter((x) => x !== j);
  save();
  render();
}
