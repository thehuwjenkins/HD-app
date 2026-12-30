// Cross-hire: kit sourced from someone else when a job is short. Each record says what, how many, from
// whom, what it costs us (internal) and how far it's got: Asked → Confirmed → Collected → Returned.
// From Confirmed on it covers the job's shortage (see hiredIn in stock.js), so the warning clears.
const CH_HINT = { Asked: "asked, not confirmed", Confirmed: "confirmed", Collected: "collected", Returned: "returned to supplier" };

function crossHire() {
  const jobsShort = [...new Set(openShortages().map((x) => x.jobId))].map((id) => db.jobs.find((j) => j.id === id))
    .sort((a, b) => isBookedJob(b) - isBookedJob(a) || (a.start || "9999").localeCompare(b.start || "9999"));
  const booked = jobsShort.filter(isBookedJob), maybe = jobsShort.filter((j) => !isBookedJob(j));
  const byJob = new Map();
  for (const h of db.crossHires) {
    const key = String(h.jobId ?? "");
    if (!byJob.has(key)) byJob.set(key, []);
    byJob.get(key).push(h);
  }
  return panel(
    "Shortages & cross-hire",
    `<p class="hint">A shortage doesn't stop a job: book it and book it out as normal, then record where the missing kit is coming from. Once a cross-hire is <b>Confirmed</b> it covers the shortage and the warning clears.</p>` +
      `<datalist id="chSuppliers">${chSuppliers().map((x) => `<option value="${esc(x)}">`).join("")}</datalist>` +
      `<h3>Booked jobs</h3>${booked.map((j) => shortJobCard(j, true)).join("") || '<p class="muted">No shortages on booked jobs.</p>'}` +
      (maybe.length ? `<h3>Not booked yet</h3>${maybe.map((j) => shortJobCard(j, !booked.length && maybe.length === 1)).join("")}` : "") +
      `<h2>Cross-hires</h2>` +
      ([...byJob]
        .map(([jobId, list]) => {
          const j = db.jobs.find((x) => String(x.id) === jobId);
          return `<div class="jobcard"><div class="line" style="border:0;padding:0"><b>${esc(j?.title || list[0].job || "No job")}</b>${j ? `<button class="btn small secondary" onclick="sortShortage(${j.id})">Edit</button>` : ""}</div>${list.map((h) => `<p class="muted" style="margin:4px 0">${chLine(h)}</p>`).join("")}</div>`;
        })
        .join("") || '<p class="hint">No cross-hires recorded.</p>'),
  );
}
const chSuppliers = () => [...new Set(db.crossHires.map((h) => h.supplier).filter(Boolean))];
// One job's shortages: tick what's coming from the same place, say where from, and record them together.
function shortJobCard(j, open) {
  const all = jobShortages(j), list = all.filter((s) => s.toHire !== 0), hires = jobCrossHires(j, db), w = canWrite("crossHires");
  return `<details class="jobcard short-job" ${open ? "open" : ""}><summary><div><b>${esc(j.title)}</b><div class="muted">${esc(fmtRange(j))}</div></div><span class="tag warning">${all.length} item${all.length === 1 ? "" : "s"} short</span></summary>${transferOffer(j)}
    ${list.length && all.some((s) => s.from?.length) ? "<b>Still missing: hire these in</b>" : ""}<form ${list.length ? "" : "hidden"} onsubmit="recordCrossHires(event,${j.id})">${w && list.length > 1 ? `<label class="short-item"><input type="checkbox" onchange="this.form.querySelectorAll('[name=item]').forEach((c)=>(c.checked=this.checked))"> <b>All of them</b></label>` : ""}
    ${list.map((s) => {
      const asked = hires.filter((h) => h.item === s.name && h.status === "Asked"), whole = s.name.endsWith("(kept together)");
      return `<label class="short-item">${w && !whole ? `<input type="checkbox" name="item" value="${esc(s.name)}">` : ""} <span><b>${s.toHire ?? s.short} × ${esc(s.name)}</b> <span class="muted">need ${s.required}, ${s.at ? `${s.owned} free at ${esc(s.at)}` : `own ${s.owned}`}${s.hiredIn ? `, ${s.hiredIn} hired in` : ""}${asked.length ? ` · asked ${esc(asked.map((h) => h.supplier || "a supplier").join(", "))}` : ""}</span></span></label>`;
    }).join("")}
    ${w ? `<div class="short-from"><label><span class="muted">Coming from</span><input class="field" name="supplier" list="chSuppliers" required placeholder="e.g. ProAV Cardiff"></label><label><span class="muted">Status</span><select class="field" name="status">${CROSS_HIRE_STATUSES.map((x) => `<option>${x}</option>`).join("")}</select></label><button class="btn small" type="submit">Record ticked items</button><button class="btn small secondary" type="button" onclick="sortShortage(${j.id})">Quantities, cost and notes</button></div>` : ""}</form></details>`;
}
function recordCrossHires(e, jobId) {
  e.preventDefault();
  const f = new FormData(e.target), names = f.getAll("item"), j = db.jobs.find((x) => x.id === jobId), supplier = String(f.get("supplier")).trim(), status = f.get("status");
  if (!j || !supplier) return;
  if (!names.length) return alert("Tick the items coming from " + supplier + ".");
  for (const s of jobShortages(j).filter((x) => names.includes(x.name))) {
    // Something already asked for is updated rather than listed twice.
    const asked = db.crossHires.find((h) => String(h.jobId) === String(j.id) && h.item === s.name && h.status === "Asked");
    if (asked) Object.assign(asked, { supplier, status, qty: Math.max(Number(asked.qty) || 1, s.toHire ?? s.short) });
    else db.crossHires.push({ id: uid() + Math.floor(Math.random() * 1000), item: s.name, qty: s.toHire ?? s.short, supplier, cost: "", status, notes: "", jobId: j.id, job: j.title });
  }
  save();
  render();
  toast(`${names.length} item${names.length === 1 ? "" : "s"} recorded from ${esc(supplier)}.`);
}
function chLine(h) {
  return `${h.qty} × ${esc(h.item)} from <b>${esc(h.supplier || "supplier not set")}</b> · ${esc(CH_HINT[h.status] || h.status || "")}${me.money && Number(h.cost) ? " · costs us " + money(h.cost) : ""}${h.notes ? " · " + esc(h.notes) : ""}`;
}
// For the job card: what's been hired in for this job.
function jobCrossHireLine(j) {
  const list = jobCrossHires(j, db);
  return list.length ? `<div class="crew-line">Hired in: ${list.map(chLine).join("; ")}</div>` : "";
}

// The "Sort it" window for one job: a row for each shortage still open, plus the job's existing cross-hires.
let chDraft = null;
function sortShortage(jobId) {
  const j = db.jobs.find((x) => x.id === jobId);
  if (!j) return;
  const existing = jobCrossHires(j, db).map((h) => ({ ...h }));
  const open = shortages(j, db).filter((s) => !s.name.endsWith("(kept together)") && s.toHire !== 0);
  chDraft = { jobId, rows: [...existing, ...open.map((s) => ({ id: null, item: s.name, qty: s.toHire ?? s.short, supplier: "", cost: "", status: "Asked", notes: "" }))] };
  drawCrossHireDialog(j);
}
function drawCrossHireDialog(j) {
  $("chDialog")?.remove();
  const suppliers = [...new Set(db.crossHires.map((h) => h.supplier).filter(Boolean))];
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "chDialog";
  root.onclick = (e) => e.target === root && root.remove();
  const row = (h, n) => `<div class="ch-row">
      <div class="ch-item"><b>${esc(h.item)}</b>${h.id ? "" : '<span class="tag warning">short</span>'}</div>
      <label><span class="muted">How many</span><input class="field" type="number" min="1" value="${Number(h.qty) || 1}" onchange="chDraft.rows[${n}].qty=Math.max(1,Math.round(Number(this.value)||1))"></label>
      <label class="ch-wide"><span class="muted">Sourced from</span><input class="field" list="chSuppliers" value="${esc(h.supplier || "")}" placeholder="e.g. ProAV Cardiff" oninput="chDraft.rows[${n}].supplier=this.value"></label>
      <label><span class="muted">Status</span><select class="field" onchange="chDraft.rows[${n}].status=this.value">${CROSS_HIRE_STATUSES.map((s) => `<option ${s === h.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      ${me.money ? `<label><span class="muted">Cost to us £</span><input class="field" type="number" min="0" step="0.01" value="${esc(h.cost ?? "")}" oninput="chDraft.rows[${n}].cost=this.value"></label>` : ""}
      <label class="ch-wide"><span class="muted">Notes</span><input class="field" value="${esc(h.notes || "")}" placeholder="Collect from…, ref no." oninput="chDraft.rows[${n}].notes=this.value"></label>
      <button type="button" class="kit-x" title="${h.id ? "Remove this cross-hire" : "Skip this one"}" onclick="chDraft.rows.splice(${n},1);drawCrossHireDialog(db.jobs.find((x)=>x.id===chDraft.jobId))">×</button>
    </div>`;
  root.innerHTML = `<div class="panel ch-dialog"><div class="line"><h2 style="margin:0">Shortages · ${esc(j.title)}</h2><button class="btn small ghost" onclick="$('chDialog').remove()">Close</button></div>
    <p class="hint">Record where the missing kit is coming from. <b>Asked</b> keeps the warning; <b>Confirmed</b>, <b>Collected</b> or <b>Returned</b> clears it. Costs stay internal: the client's quote doesn't change.</p>
    <datalist id="chSuppliers">${suppliers.map((s) => `<option value="${esc(s)}">`).join("")}</datalist>
    ${transferOffer(j)}${chDraft.rows.length ? chDraft.rows.map(row).join("") : `<p class="empty">${jobShortages(j).length ? "Nothing to hire in." : "Nothing short on this job."}</p>`}
    <div class="toolbar"><button class="btn" onclick="saveCrossHires()">Save</button><button class="btn secondary" onclick="addCrossHireRow()">+ Another item</button></div></div>`;
  document.body.append(root);
}
function addCrossHireRow() {
  const j = db.jobs.find((x) => x.id === chDraft.jobId);
  const item = prompt("Which item are you hiring in?", "");
  if (!item) return;
  chDraft.rows.push({ id: null, item: item.trim(), qty: 1, supplier: "", cost: "", status: "Asked", notes: "" });
  drawCrossHireDialog(j);
}
function saveCrossHires() {
  const j = db.jobs.find((x) => x.id === chDraft.jobId);
  if (!j) return;
  const keep = chDraft.rows.map((h) => ({
    id: h.id || uid() + Math.floor(Math.random() * 1000),
    item: h.item,
    qty: Math.max(1, Math.round(Number(h.qty) || 1)),
    supplier: String(h.supplier || "").trim(),
    cost: h.cost === "" || h.cost == null ? "" : Math.max(0, Number(h.cost) || 0),
    status: CROSS_HIRE_STATUSES.includes(h.status) ? h.status : "Asked",
    notes: String(h.notes || "").trim(),
    jobId: j.id,
    job: j.title,
  }));
  db.crossHires = [...db.crossHires.filter((h) => String(h.jobId) !== String(j.id)), ...keep];
  save();
  $("chDialog")?.remove();
  render();
  const left = shortages(j, db);
  toast(left.length ? `Saved. Still short: ${left.map((x) => `${x.short} × ${esc(x.name)}`).join(", ")}` : "Saved. Shortage sorted.");
}
// Older entry point (kept for any saved links): opens the window for that job.
function planCrossHire(item, job, qty, jobId) {
  sortShortage(jobId);
}
function removeCrossHire(id) {
  db.crossHires = db.crossHires.filter((x) => x.id !== id);
  save();
  render();
}
