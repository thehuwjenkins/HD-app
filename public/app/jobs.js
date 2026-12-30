// One kit line in the job editor: name, quantity, price, total. Crew also have how long they're needed.
function kitLine(k, n) {
  const crew = isCrewLine(k), name = esc(k.item);
  const num = (field, value, label, extra) => `<input class="field" type="number" ${extra} value="${value}" aria-label="${label}, ${name}" onchange="setKitField(${n},'${field}',this.value)">`;
  return `<div data-n="${n}" class="kit-line ${crew ? "crew" : ""} ${k.accessoryOf ? "accessory" : ""}"><div class="kl-name"><b>${k.accessoryOf ? "↳ " : ""}${name}</b>${k.included ? '<span class="muted">Included free</span>' : k.external && !crew ? '<span class="muted">Special order</span>' : ""}</div>
    <div class="kl-qty">${num("qty", Number(k.qty) || 1, crew ? "Number of crew" : "Quantity", 'min="1"')}${crew ? `<span class="time-unit">${num("time", Number(k.time) || 1, "How long", 'min="0.5" step="0.5"')}<select class="field" aria-label="Days or hours, ${name}" onchange="setKitField(${n},'unit',this.value)"><option value="day" ${k.unit !== "hour" ? "selected" : ""}>days</option><option value="hour" ${k.unit === "hour" ? "selected" : ""}>hours</option></select></span>` : ""}</div>
    <div class="kl-price money-only">${num("price", Number(k.price) || 0, crew ? "Rate (£)" : "Price each (£)", 'min="0" step="0.01"')}</div><b class="kit-line-total money-only">${money(lineTotal(k))}</b><button class="kit-x" type="button" onclick="removeKit(${n})" aria-label="Remove ${name}">×</button></div>`;
}
// Packages show as one line (with their total) that opens to show and edit what's inside.
const pkgOpen = new Set();
// "This job" in department sections (Audio, Visual, Lighting…), each with its count and subtotal.
// Accessories stay under their main item; packages get their own section; crew go under Crew.
function kitRows() {
  if (!draftKit.length) return '<p class="hint">Search for equipment or packages above, or add crew. Items are sorted into their department here.</p>';
  const rows = draftKit.map((k, n) => [k, n]);
  const isMain = (k) => !k.accessoryOf || !draftKit.some((m) => m.item === k.accessoryOf && !m.accessoryOf && !m.pkg);
  const accOf = (k) => rows.filter(([x]) => x.accessoryOf === k.item && !x.pkg && !isMain(x));
  const dept = (k) => (isCrewLine(k) ? "Crew" : k.category || "Audio");
  const groups = new Map();
  for (const [k, n] of rows) {
    if (k.pkg || !isMain(k)) continue;
    const d = dept(k);
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push([k, n], ...accOf(k));
  }
  const order = (d) => (d === "Crew" ? 90 : (cats.indexOf(d) + 1 || 80));
  const section = (title, lines, body) => {
    const units = lines.filter(([x]) => !isCrewLine(x)).reduce((s, [x]) => s + (Number(x.qty) || 0), 0);
    const crew = lines.filter(([x]) => isCrewLine(x)).reduce((s, [x]) => s + (Number(x.qty) || 0), 0);
    return `<div class="kit-dept"><div class="kit-dept-head"><b>${esc(title)}</b><span class="muted">${units ? units + " item" + (units === 1 ? "" : "s") : crew + " crew"}</span><b class="money-only">${money(lines.reduce((s, [x]) => s + lineTotal(x), 0))}</b></div>${body}</div>`;
  };
  let html = [...groups].sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b)).map(([d, lines]) => section(d, lines, lines.map(([k, n]) => kitLine(k, n)).join(""))).join("");
  // Packages: one section, each package a single line that opens to show what's in it.
  const pkgs = [...new Set(draftKit.filter((k) => k.pkg).map((k) => k.pkg))];
  if (pkgs.length) {
    const all = rows.filter(([k]) => k.pkg);
    html += section(
      "Packages",
      all,
      pkgs
        .map((pkg) => {
          const lines = rows.filter(([x]) => x.pkg === pkg),
            name = lines[0][0].package;
          const units = lines.reduce((s, [x]) => s + (Number(x.qty) || 0), 0);
          return `<details class="pkg-line" ${pkgOpen.has(pkg) ? "open" : ""} ontoggle="this.open ? pkgOpen.add(${pkg}) : pkgOpen.delete(${pkg})"><summary><div><b>${esc(name)}</b><span class="muted">${units} item${units === 1 ? "" : "s"} · tap to see</span></div><b class="kit-line-total money-only">${money(lines.reduce((s, [x]) => s + lineTotal(x), 0))}</b><button class="kit-x" type="button" onclick="event.preventDefault();removePackageFromJob(${pkg})" aria-label="Remove ${esc(name)}">×</button></summary>${lines.map(([x, i]) => kitLine(x, i)).join("")}</details>`;
        })
        .join(""),
    );
  }
  return `<div class="kit-cols muted" aria-hidden="true"><span>Item</span><span>Qty</span><span class="money-only">Price £</span><span class="money-only">Total</span><span></span></div>` + html;
}
function removePackageFromJob(pkg) {
  draftKit = draftKit.filter((k) => k.pkg !== pkg);
  refreshKit();
}
// ---------- Job builder: a full page with three columns ----------
// Left: job details. Middle (largest): all the equipment we own, with what's free on the job's dates.
// Right: this job's list, the quote total, van check and Save.
let jobEditorOpen = false;
function jobEditor() {
  const j = db.jobs.find((x) => x.id === editingJob) || (jobFromTemplate ? { ...jobFromTemplate } : {});
  return `<form id="jobForm" class="job-workspace" onsubmit="saveJob(event)" oninput="if(event.target.name==='start'||event.target.name==='end')refreshKitResults()">
  <div class="jw-top"><button type="button" class="btn small ghost" onclick="cancelEdit()">← ${editingJob ? "Back to job" : "All jobs"}</button><h2>${editingJob ? "Edit job · " + esc(j.title) + (j.quoteNo ? ` <span class="muted" style="font-size:16px">${esc(j.quoteNo)}</span>` : "") : jobFromTemplate ? "New job from template · " + esc(jobFromTemplate.name) : "New job"}</h2>${editingJob ? stageTag(j) : ""}<span class="grow"></span>${me.money ? `<button class="btn secondary" type="button" onclick="previewQuote()">👁 View quote</button>` : ""}${canWrite("jobTemplates") ? `<button class="btn secondary" type="button" onclick="saveAsTemplate()">Save as template</button>` : ""}<button class="btn secondary" type="button" onclick="cancelEdit()">Cancel</button><button class="btn" type="submit">${editingJob ? "Save changes" : "Save job"}</button></div>
  <details class="jw-detailbox panel" ${!editingJob || !j.title ? "open" : ""}><summary><h3>Job details</h3><span class="muted">${esc(jobDetailsSummary(j))}</span><span class="jw-edit">Edit</span></summary><section class="jw-details">
    <label><span class="muted">Job name</span><input class="field" name="title" required oninvalid="this.closest('details').open=true" value="${esc(j.title || "")}" placeholder="e.g. Brangwyn Hall awards"></label>
    <label><span class="muted">Client</span><select class="field" name="clientId" onchange="applyClientDefaults(this.value)">${clientOptions(j.clientId)}</select><button type="button" class="btn small secondary" style="margin-top:6px" onclick="quickClient()">+ Create client</button></label>
    <label><span class="muted">Venue / address</span><input class="field" name="venue" value="${esc(j.venue || "")}"></label>
    <label><span class="muted">Project</span><select class="field" name="projectId">${projectOptions(j.projectId)}</select></label>
    <label><span class="muted">Collect / prep from</span><input class="field" type="datetime-local" name="start" value="${esc(inputTime(j.start, false))}"></label>
    <label><span class="muted">Return by</span><input class="field" type="datetime-local" name="end" value="${esc(inputTime(j.end, true))}"></label>
    <label><span class="muted">Stage</span><select class="field" name="stage">${STAGES.map((v) => `<option value="${v}" ${v === stageOf(j) ? "selected" : ""}>${STAGE_LABELS[v]}</option>`).join("")}</select><span class="hint">Booked and Out on hire reserve the kit.</span></label>
    <label><span class="muted">Contract the client signs</span><select class="field" name="terms">${[["hire", "Terms of Hire"], ["install", "Installation Agreement"], ["none", "No contract"]].map(([v, l]) => `<option value="${v}" ${v === (j.terms || "hire") ? "selected" : ""}>${l}</option>`).join("")}</select>${j.termsAgreed ? `<span class="hint">Signed by ${esc(j.termsAgreed.name)} · <a href="/q/${esc(j.quoteToken)}/terms" target="_blank" rel="noopener">view</a></span>` : ""}</label>
    <label><span class="muted">Lead crew member</span><select class="field" name="staffId"><option value="">Select staff</option>${db.staff.map((m) => `<option value="${m.id}" ${String(m.id) === String(j.staffId) ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>
    <label><span class="muted">Schedule notes</span><input class="field" name="load" value="${esc(j.load || "")}" placeholder="e.g. Loading bay shuts at 6pm"></label>
    ${warehouseField(j)}
    ${phaseEditor(j)}
    <label class="jw-wide"><span class="muted">Crew / technical notes (the client doesn't see these)</span><textarea class="field" name="notes" rows="2">${esc(j.notes || "")}</textarea></label>
    <label class="jw-wide"><span class="muted">Note to client (shown on the quote)</span><textarea class="field" name="clientNote" rows="3" maxlength="2000">${esc(j.clientNote || "")}</textarea></label>
  </section></details>
  <section class="jw-quote panel"><div class="line" style="border:0;padding-top:0"><h3 style="margin:0">Quote</h3><span class="muted" id="kitCount"></span></div>
    ${me.money ? `<div class="quote-style-bar"><span class="muted">Client sees</span><div class="seg" role="radiogroup" aria-label="Quote layout">${QUOTE_STYLES.map(([v, , short]) => `<label><input type="radio" name="quoteStyle" value="${v}" ${v === (j.quoteStyle || db.company?.quoteStyle || "category") ? "checked" : ""}><span>${esc(short)}</span></label>`).join("")}</div><button type="button" class="btn small secondary" onclick="previewQuote()">👁 View quote</button></div>` : ""}
    <button type="button" class="kit-search-bar" onclick="openKitBrowser()"><span aria-hidden="true">🔍</span> Search equipment and packages to add…</button>
    <div class="toolbar jw-extras"><button class="btn small secondary" type="button" onclick="addCrewLine()">+ Crew</button><button class="btn small secondary" type="button" onclick="addCustomLine()">+ Custom line</button></div>
    <div id="kitRows">${kitRows()}</div>
  </section>
  <div class="kit-modal" id="kitModal" hidden onclick="if(event.target===this)closeKitBrowser()"><div class="kit-modal-box panel" role="dialog" aria-label="Add equipment">
    <div class="kit-modal-head"><div><h3 style="margin:0">Add equipment and packages</h3><span class="muted" id="kitDatesNote"></span></div><button type="button" class="kit-x" onclick="closeKitBrowser()" aria-label="Close">×</button></div>
    <div class="toolbar"><input class="field" style="flex:1;min-width:180px" id="kitSearch" autocomplete="off" placeholder="Type what you need, e.g. Nexo, XLR, SQ5, or scroll the list" oninput="searchKit(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();if(event.ctrlKey||event.metaKey)addPicked()}"><select class="field" style="max-width:210px" id="kitCategory" aria-label="Filter equipment by category" onchange="searchKit($('kitSearch').value)"><option value="">All categories</option>${db.packages.length ? "<option>Packages</option>" : ""}${inventoryCats().map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
    <div id="kitResults" class="kit-modal-list"></div>
    <div class="kit-modal-foot"><span class="muted" id="kitPickSummary"></span><button type="button" class="btn small ghost" id="kitPickClear" hidden onclick="clearPicks()">Clear</button><button type="button" class="btn secondary" id="kitPickMore" disabled onclick="addPicked(true)">Add and keep searching</button><button type="button" class="btn" id="kitPickAdd" disabled onclick="addPicked()">Add to quote</button></div>
  </div></div>
  <section class="jw-list"><div class="panel jw-sticky"><h3>Totals</h3>
    <div class="money-only job-money"><label><span class="muted">Discount (£)</span><input class="field" type="number" name="discount" min="0" step="0.01" value="${Number(j.discount) || 0}" oninput="refreshKit()"></label><label><span class="muted">Discount %</span><input class="field" type="number" name="discountPct" min="0" max="100" step="0.5" value="${jobDefault(j, "discountPct")}" oninput="refreshKit()"></label><label><span class="muted">Deposit %</span><input class="field" type="number" name="depositPct" min="0" max="100" step="5" value="${jobDefault(j, "depositPct")}"></label></div>
    <div id="quoteTotals">${quoteTotals(draftKit)}</div>
    ${vehiclePicker(j)}<div id="loadResult">${loadResult(j.vehicleIds || [])}</div>${vehicleList().length ? `<button type="button" class="btn small secondary" style="margin-top:10px" onclick="openLoadPlanner()">Plan the van load</button>` : ""}
    <p class="hint">By category, unit prices stay internal and the client sees one total per section, with crew itemised. Detailed lists every item with its price.</p>
    <button class="btn big" type="submit" style="width:100%">${editingJob ? "Save changes" : "Save job"}</button></div></section></form>`;
}
// The job as it stands in the form (for availability on its dates).
function draftJob() {
  const f = document.getElementById("jobForm");
  const j = db.jobs.find((x) => x.id === editingJob) || {};
  return { ...j, id: editingJob ?? -1, start: f?.elements.start?.value || j.start || "", end: f?.elements.end?.value || j.end || "", kit: draftKit, ...(f?.elements.warehouseId ? { warehouseId: Number(f.elements.warehouseId.value) } : {}) };
}
// How many of a package are free on the job's dates: as many as its scarcest item allows, after what's already on the job.
function packageFreeFor(p, job) {
  if (p.keepTogether) return shortages({ ...job, kit: [{ item: "", qty: 1, kept: true, pkgId: p.id }] }, db).length || draftKit.some((k) => String(k.pkgId) === String(p.id)) ? 0 : 1;
  const need = new Map();
  for (const x of packageLines(p)) need.set(x.item.name, (need.get(x.item.name) || 0) + x.qty);
  const left = [...need].map(([name, qty]) => Math.floor((freeFor(job, db, name) - draftKit.filter((k) => k.item === name && !k.kept).reduce((n, k) => n + (Number(k.qty) || 0), 0)) / qty));
  return left.length ? Math.max(0, Math.min(...left)) : 0;
}
const kbFree = (left, dated) => `<span class="kb-free ${left < 0 ? "short" : left === 0 ? "none" : ""}" title="${dated ? "Free on this job's dates" : "Not booked out right now (set dates to check them)"}">${left < 0 ? `${-left} short` : `${left} ${dated ? "free" : "available"}`}</span>`;
const kbPick = (id, name, pick) => { const k = typeof id === "string" ? `'${id}'` : id; return `<div class="kb-add"><button type="button" class="kb-step" onclick="pickKit(${k},-1)" aria-label="One fewer ${esc(name)}">−</button><input class="field" type="number" min="0" value="${pick || ""}" placeholder="0" id="kbq_${id}" oninput="setPick(${k},this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();$('kitSearch').focus();$('kitSearch').select()}" aria-label="How many ${esc(name)}"><button type="button" class="kb-step" onclick="pickKit(${k},1)" aria-label="One more ${esc(name)}">+</button></div>`; };
function kitResults(q) {
  const cat = document.getElementById("kitCategory")?.value || "";
  const job = draftJob();
  const dated = bounds(job)[0] < bounds(job)[1];
  const found = db.inventory
    .filter((i) => { const hay = (i.name + " " + (i.category || "")).toLowerCase(); return String(q).toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w)) && (!cat || i.category === cat); })
    .sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const pkgs = !cat || cat === "Packages" ? db.packages.filter((p) => words.every((x) => (p.name + " package").toLowerCase().includes(x))) : [];
  const pkgRows = pkgs.map((p) => {
    const key = "p" + p.id, pick = kitPick.get(key) || 0, left = packageFreeFor(p, job), lines = packageLines(p);
    const onJob = new Set(draftKit.filter((k) => String(k.pkgId) === String(p.id)).map((k) => k.pkg)).size;
    return `<div class="kb-row ${onJob ? "on-job" : ""} ${pick ? "picked" : ""}" id="kbr_${key}" onclick="if(!event.target.closest('.kb-add'))pickKit('${key}',1)"><div class="kb-name"><b>${esc(p.name)}</b><span class="muted">${me.money ? money(packagePricing(p, db.inventory).price) + " · " : ""}${esc(packageSummaryName(lines))}${onJob ? ` · <span class="kb-on">${onJob} on this job</span>` : ""}</span></div>
      ${kbFree(left, dated)}${kbPick(key, p.name, pick)}</div>`;
  }).join("");
  if (!found.length && pkgRows) return `<div class="kit-browser"><div class="kb-cat">Packages</div>${pkgRows}</div>`;
  if (!found.length) return `<p class="empty">${db.inventory.length ? "No equipment matches." : "No equipment yet: add it under Inventory."}</p>`;
  let lastCat = null;
  return `<div class="kit-browser">${pkgRows ? `<div class="kb-cat">Packages</div>${pkgRows}` : ""}${found
    .map((i) => {
      const onJob = draftKit.filter((k) => k.item === i.name).reduce((n, k) => n + (Number(k.qty) || 0), 0);
      const free = freeFor(job, db, i.name);
      const left = free - onJob;
      const head = i.category !== lastCat ? `<div class="kb-cat">${esc((lastCat = i.category) || "Other")}</div>` : "";
      const pick = kitPick.get(i.id) || 0;
      return `${head}<div class="kb-row ${onJob ? "on-job" : ""} ${pick ? "picked" : ""}" id="kbr_${i.id}" onclick="if(!event.target.closest('.kb-add'))pickKit(${i.id},1)"><div class="kb-name"><b>${esc(i.name)}</b><span class="muted">${me.money ? money(i.price) + " · " : ""}${weightText(i)}${hasWarehouses(db) ? " · " + esc(whereText(i)) : ""}${i.accessories?.length ? " · with accessories" : ""}${onJob ? ` · <span class="kb-on">${onJob} on this job</span>` : ""}</span></div>
        ${kbFree(left, dated)}${kbPick(i.id, i.name, pick)}</div>`;
    })
    .join("")}</div>`;
}
// The quote as the client will see it, from what's on screen now (saved or not).
function previewQuote() {
  const f = $("jobForm");
  if (!f) return;
  const d = Object.fromEntries(new FormData(f));
  const saved = db.jobs.find((x) => x.id === editingJob) || {};
  printQuote(null, { ...saved, ...d, id: editingJob ?? -1, client: clientName(d.clientId), discount: Number(d.discount) || 0, discountPct: Number(d.discountPct) || 0, kit: draftKit.map((k) => ({ ...k })) });
}
// ---------- Equipment browser: a pop-up over the quote; it closes once something is added ----------
function jobDetailsSummary(j) {
  const c = db.clients.find((x) => String(x.id) === String(j.clientId));
  return [j.title, c?.name || j.client, j.start ? fmtRange(j) : "", j.venue, j.projectId && projectOf(j.projectId) ? "Project: " + projectOf(j.projectId).name : ""].filter(Boolean).join(" · ") || "Name, client, dates and venue";
}
function openKitBrowser() {
  const m = $("kitModal");
  if (!m) return;
  m.hidden = false;
  document.body.classList.add("kit-modal-open");
  refreshKitResults();
  const q = $("kitSearch");
  q.focus();
  q.select();
}
function closeKitBrowser() {
  const m = $("kitModal");
  if (!m || m.hidden) return;
  m.hidden = true;
  document.body.classList.remove("kit-modal-open");
}
document.addEventListener("keydown", (e) => e.key === "Escape" && closeKitBrowser());
// Items chosen in the browser (inventory id → how many). They stay chosen across searches until added.
const kitPick = new Map();
function setPick(id, qty) {
  qty = Math.max(0, Math.round(Number(qty) || 0));
  if (qty) kitPick.set(id, qty);
  else kitPick.delete(id);
  const row = $("kbr_" + id);
  if (row) row.classList.toggle("picked", !!qty);
  pickSummary();
}
function pickKit(id, step) {
  setPick(id, (kitPick.get(id) || 0) + step);
  const q = $("kbq_" + id);
  if (q) q.value = kitPick.get(id) || "";
}
function pickSummary() {
  const n = [...kitPick.values()].reduce((a, b) => a + b, 0);
  const lines = kitPick.size;
  const s = $("kitPickSummary"), btn = $("kitPickAdd"), clr = $("kitPickClear");
  if (s) s.textContent = lines ? `${n} item${n === 1 ? "" : "s"} selected (${lines} line${lines === 1 ? "" : "s"})` : "Click an item, or use + and −, to select it. Search again to pick more.";
  if (btn) {
    btn.disabled = !lines;
    btn.textContent = lines ? `Add ${n} to quote` : "Add to quote";
  }
  if ($("kitPickMore")) $("kitPickMore").disabled = !lines;
  if (clr) clr.hidden = !lines;
}
function clearPicks() {
  kitPick.clear();
  refreshKitResults();
}
// keep = add these and carry on searching.
function addPicked(keep = false) {
  if (!kitPick.size) return;
  const picks = [...kitPick], total = picks.reduce((n, [, qty]) => n + qty, 0);
  kitPick.clear();
  const added = [];
  for (const [id, qty] of picks) {
    if (String(id).startsWith("p")) { addPackageById(String(id).slice(1), qty); continue; }
    const i = db.inventory.find((x) => x.id === id);
    if (i) { addKitById(i.id, qty); added.push([i, qty]); }
  }
  if (keep) {
    refreshKitResults();
    $("kitSearch").value = "";
    searchKit("");
    $("kitSearch").focus();
    return toast(`${total} added to the quote. Carry on, or close when you're done.`);
  }
  closeKitBrowser();
  // Show what came in without moving the page.
  const names = new Set(added.map(([i]) => i.name));
  draftKit.forEach((k, n) => {
    if (names.has(k.item) && !k.accessoryOf && !k.pkg) document.querySelector(`#kitRows .kit-line[data-n="${n}"]`)?.classList.add("just-added");
  });
}
function searchKit(q) {
  $("kitResults").innerHTML = kitResults(q);
  $("kitResults").scrollTop = 0;
}
function refreshKitResults() {
  const el = $("kitResults");
  if (el) el.innerHTML = kitResults($("kitSearch")?.value || "");
  pickSummary();
  const note = $("kitDatesNote");
  if (note) {
    const j = draftJob();
    note.textContent = bounds(j)[0] < bounds(j)[1] ? "Showing what's free on this job's dates" : "Set the dates to see what's free then";
  }
}
function addKitById(id, qty = 1) {
  let i = db.inventory.find((x) => x.id === id);
  if (!i) return;
  qty = Math.max(1, Math.round(Number(qty) || 1));
  let cat = i.category || guessCategory(i.name);
  let existing = draftKit.find((k) => k.item === i.name && k.category === cat && !k.accessoryOf && !k.pkg);
  if (existing) existing.qty += qty;
  else draftKit.push({ item: i.name, qty, price: Number(i.price) || 0, category: cat });
  // Its accessories come too, each as its own priced line (remove any that aren't needed).
  for (const a of i.accessories || []) {
    const ai = db.inventory.find((x) => x.name === a.item);
    if (!ai) continue;
    const line = draftKit.find((k) => k.item === ai.name && k.accessoryOf === i.name);
    if (line) line.qty += a.qty * qty;
    else draftKit.push({ item: ai.name, qty: a.qty * qty, price: Number(ai.price) || 0, category: ai.category || guessCategory(ai.name), accessoryOf: i.name });
  }
  refreshKit();
}
function addCustomLine() {
  let item = prompt("Special-order item / description");
  if (!item) return;
  let price = Number(prompt("Customer hire price per item (£)", "0")) || 0;
  draftKit.push({ item, qty: 1, price, category: guessCategory(item), external: true });
  refreshKit();
}
// Crew day rates (Branding › Crew day rates). These are the defaults until they are changed there.
const DEFAULT_CREW_RATES = [
  { dept: "Sound", role: "Driver", rate: 150 },
  { dept: "Sound", role: "Sound tech", rate: 250 },
  { dept: "Sound", role: "Sound engineer", rate: 300 },
  { dept: "Lighting", role: "Lighting engineer", rate: 300 },
  { dept: "Lighting", role: "Lighting tech", rate: 250 },
];
function crewRates() {
  const r = db.company?.crewRates;
  return Array.isArray(r) && r.length ? r : DEFAULT_CREW_RATES;
}
// "+ Crew": pick a role from the rate card (adds one person for one day at its day rate), or type another.
function addCrewLine() {
  $("crewPick")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "crewPick";
  const depts = [...new Set(crewRates().map((r) => r.dept || "Crew"))];
  root.innerHTML = `<div class="panel crew-pick"><div class="line"><h2 style="margin:0">Add crew</h2><button class="btn small ghost" onclick="$('crewPick').remove()">Close</button></div>
    ${depts.map((d) => `<h3>${esc(d)}</h3><div class="crew-pick-row">${crewRates().map((r, i) => ((r.dept || "Crew") === d ? `<button class="btn secondary" type="button" onclick="pickCrew(${i})"><b>${esc(r.role)}</b><span>${me.money ? money(r.rate) + " / day" : ""}</span></button>` : "")).join("")}</div>`).join("")}
    <div class="toolbar" style="margin-top:14px"><button class="btn small ghost" type="button" onclick="pickCrew(-1)">Another role…</button>${me.owner ? `<a class="muted" href="#" onclick="$('crewPick').remove();go('Branding');setTimeout(()=>$('crewRates')?.scrollIntoView(),50);return false">Change day rates</a>` : ""}</div></div>`;
  root.onclick = (e) => e.target === root && root.remove();
  document.body.appendChild(root);
}
function pickCrew(i) {
  const r = crewRates()[i];
  let role = r?.role, rate = Number(r?.rate) || 0;
  if (!r) {
    role = prompt("Crew role (e.g. Stage hand, Rigger)", "");
    if (!role) return;
    role = role.trim();
  }
  $("crewPick")?.remove();
  draftKit.push({ item: role, qty: 1, time: 1, unit: "day", price: rate, category: CREW_CAT, external: true });
  refreshKit();
}
function setKitField(n, field, value) {
  if (field === "unit") draftKit[n].unit = value === "hour" ? "hour" : "day";
  else if (field === "time") draftKit[n].time = Math.max(0.5, Number(value) || 1);
  else draftKit[n][field] = field === "qty" ? Math.max(1, Number(value) || 1) : Math.max(0, Number(value) || 0);
  refreshKit();
}
// Discount % and deposit % for the job form: the job's own, else (new jobs) the client's or the company default.
function jobDefault(j, f) {
  if (j[f] !== undefined && j[f] !== "") return Number(j[f]) || 0;
  if (editingJob) return 0;
  const c = db.clients.find((x) => String(x.id) === String(j.clientId));
  if (c && hasNum(c[f])) return Number(c[f]);
  return f === "depositPct" && hasNum(db.company?.depositPct) ? Number(db.company.depositPct) : 0;
}
// Choosing a client fills in their standing discount and deposit (you can still change them).
function applyClientDefaults(id) {
  const f = $("jobForm"), c = db.clients.find((x) => String(x.id) === String(id));
  if (!f || !c) return;
  if (hasNum(c.discountPct)) f.discountPct.value = Number(c.discountPct);
  if (hasNum(c.depositPct)) f.depositPct.value = Number(c.depositPct);
  else if (hasNum(db.company?.depositPct)) f.depositPct.value = Number(db.company.depositPct);
  refreshKit();
}
function quoteTotals(lines) {
  let totals = cats.map((c) => ({
    c,
    total: lines
      .filter((k) => (k.category || "Audio") === c)
      .reduce((s, k) => s + lineTotal(k), 0),
  }));
  return `<div class="quote-total"><b>Quote totals (ex VAT)</b>${totals
    .filter((x) => x.total > 0)
    .map((x) => row(esc(x.c), money(x.total)))
    .join(
      "",
    )}${(() => {
      const f = $("jobForm"), q = quoteSummary({ kit: lines, discount: f ? Number(f.discount?.value) || 0 : 0, discountPct: f ? Number(f.discountPct?.value) || 0 : 0 }, { vatRegistered: !!db.company?.vatNumber });
      return (q.discount ? row("Discount", "−" + money(q.discount)) : "") + `<div class="line"><b>Total${q.vat ? " inc VAT" : ""}</b><b>${money(q.gross)}</b></div>`;
    })()}</div>`;
}
function refreshKit() {
  $("kitRows").innerHTML = kitRows();
  $("quoteTotals").innerHTML = quoteTotals(draftKit);
  refreshLoad();
  refreshKitResults(); // "on job" and "free" figures in the equipment list follow the job's list
  const c = $("kitCount");
  if (c) {
    const n = draftKit.filter((k) => !isCrewLine(k)).reduce((s, k) => s + (Number(k.qty) || 0), 0);
    c.textContent = n ? n + " item" + (n === 1 ? "" : "s") : "";
  }
}
// ---------- Van load check ----------
function vehiclePicker(j) {
  const list = vehicleList();
  if (!list.length) return `<p class="hint">Add your vans and trailers under Inventory to check the load weight.</p>`;
  const on = (j.vehicleIds || []).map(String);
  return `<div class="vehicle-pick"><span class="muted">Vehicles for this job</span><div class="profile-grid">${list.map((v) => `<label class="check-card small"><input type="checkbox" name="vehicle_${v.id}" ${on.includes(String(v.id)) ? "checked" : ""} onchange="refreshLoad()"> ${esc(v.name)} <span class="muted">(${kg(v.payloadKg)})</span></label>`).join("")}</div></div>`;
}
function chosenVehicles() {
  return [...document.querySelectorAll('#jobForm input[name^="vehicle_"]:checked')].map((x) => Number(x.name.slice(8)));
}
function loadSummary(r) {
  if (!r.kg && !r.unknown.length) return "";
  const missing = r.unknown.length ? `${r.unknown.length} line${r.unknown.length > 1 ? "s" : ""} without a weight (${r.unknown.slice(0, 3).map(esc).join(", ")}${r.unknown.length > 3 ? "…" : ""})` : "";
  if (!r.payload) return `<div class="load-box"><b>Kit weight: ${kg(r.kg)}</b><span class="muted">${missing || "Tick a vehicle to check it fits."}</span></div>`;
  const cls = r.over ? "over" : r.pct >= 90 ? "near" : "ok";
  const msg = r.over ? `Overloaded by ${kg(r.kg - r.payload)}` : r.pct >= 90 ? "Close to the limit" : "Within payload";
  return `<div class="load-box ${cls}"><b>${msg}: ${kg(r.kg)} of ${kg(r.payload)} (${r.pct}%)</b><div class="bar"><span style="width:${Math.min(100, r.pct)}%"></span></div><span class="muted">Payload must also cover crew, fuel and anything else on board.${missing ? " " + missing + "." : ""}</span></div>`;
}
// On first draw use the job's saved vehicles; after that, whatever is ticked on the form.
function loadResult(ids) {
  return loadSummary(loadCheck({ kit: draftKit, vehicleIds: ids }, db.inventory, vehicleList()));
}
function refreshLoad() {
  const el = $("loadResult");
  if (el) el.innerHTML = loadResult(chosenVehicles());
}
let jobFilter = "active",
  jobQuery = "",
  jobPay = "";
const jobPayStatus = (j) => (!j.invoiceNo ? "Not invoiced" : payStatus(j).status);
// The jobs shown: the stage tab, the search box and (money only) the payment status filter.
function filteredJobs() {
  const q = jobQuery.toLowerCase();
  return jobsIn(jobFilter)
    .filter((j) => !q || jobFamily(j).some((x) => [x.title, x.client, x.venue, x.quoteNo, x.invoiceNo].join(" ").toLowerCase().includes(q)))
    .filter((j) => !jobPay || !me.money || jobFamily(j).some((x) => jobPayStatus(x) === jobPay))
    .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
}
function refreshJobList() {
  $("jobList").innerHTML = jobList();
}
// Totals for the active jobs, shown at the top of the Money view.
function jobTiles() {
  const shown = jobsIn("active"), list = shown.flatMap(jobFamily).filter((j) => !j.lostAt); // money counts every quote on the job
  const items = list.reduce((n, j) => n + (j.kit || []).filter((k) => !isCrewLine(k)).reduce((m, k) => m + (Number(k.qty) || 0), 0), 0);
  const tile = (l, v) => `<div><span class="muted">${l}</span><b>${v}</b></div>`;
  return `<div class="job-tiles">${tile("Active jobs", shown.length)}${tile("Items on them", items)}${tile("Value", money(list.reduce((s, j) => s + quoteSummary(j, payOpts()).gross, 0)))}${tile("Amount due", money(list.filter((j) => j.invoiceNo).reduce((s, j) => s + payStatus(j).due, 0)))}</div>`;
}
// Spreadsheet of the jobs currently shown.
function exportJobsCsv() {
  const cell = (v) => {
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // keep spreadsheet formulas out
    return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const head = ["Job", "Client", "Venue", "Start", "End", "Stage", "Items", ...(me.money ? ["Total", "Invoice", "Payment status", "Paid", "Due"] : [])];
  const rows = filteredJobs().flatMap(jobFamily).map((j) => {
    const ps = me.money ? payStatus(j) : null;
    return [j.title, j.client, j.venue, j.start, j.end, STAGE_LABELS[stageOf(j)], (j.kit || []).filter((k) => !isCrewLine(k)).reduce((m, k) => m + (Number(k.qty) || 0), 0), ...(me.money ? [ps.total.toFixed(2), j.invoiceNo || "", jobPayStatus(j), ps.paid.toFixed(2), j.invoiceNo ? ps.due.toFixed(2) : ""] : [])];
  });
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = `hd-events-jobs-${todayKey()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function jobs() {
  if (jobEditorOpen) return jobEditor();
  const open = openJobId && db.jobs.find((j) => j.id === openJobId);
  if (open) return jobPage(open);
  openJobId = null;
  const names = { active: "Active", upcoming: "Upcoming", late: "Late", past: "Dates passed", shortage: "With shortage", all: "All", unpaid: "Unpaid", ...STAGE_LABELS };
  // Late, passed and short only show when there are some. A stage opened from the Board gets its own tab while it's in use.
  const count = Object.fromEntries(["active", "upcoming", "late", "past", "shortage", "all", jobFilter].map((v) => [v, jobsIn(v).length]));
  const tabsRow = Object.keys(count).filter((v) => ["active", "upcoming", "all", jobFilter].includes(v) || count[v]);
  const templates = canWrite("jobs") && db.jobTemplates.length;
  return `<div class="panel jobs-page"><div class="jobs-head"><input class="field" aria-label="Search jobs" placeholder="Search jobs, clients, venues…" value="${esc(jobQuery)}" oninput="jobQuery=this.value;refreshJobList()">${canWrite("jobs") ? `<button class="btn" onclick="newJob()">+ New job</button>` : ""}
    <details class="actions-menu jobs-more"><summary class="btn secondary">More ▾</summary><div class="menu" onclick="if(event.target.closest('button'))this.parentElement.open=false">
      ${me.money ? `<label class="menu-field"><span class="muted">Payment status</span><select class="field" onchange="jobPay=this.value;render()"><option value="">Any</option>${["Not invoiced", ...PAYMENT_STATUSES.filter((x) => x !== "No charge")].map((v) => `<option ${v === jobPay ? "selected" : ""}>${v}</option>`).join("")}</select></label>` : ""}
      ${templates ? `<label class="menu-field"><span class="muted">New job from template</span><select class="field" onchange="if(this.value)newJobFromTemplate(Number(this.value))"><option value="">Choose…</option>${db.jobTemplates.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></label>` : ""}
      <button class="btn small secondary" onclick="setJobsView(!jobCards)">${jobCards ? "Show as rows" : "Show as cards"}</button><button class="btn small secondary" onclick="exportJobsCsv()">Export CSV</button></div></details></div>
    <div class="job-tabs" role="tablist">${tabsRow.map((v) => `<button role="tab" class="${v === jobFilter ? "active" : ""}" aria-selected="${v === jobFilter}" onclick="jobFilter='${v}';render()">${names[v]} <span>${count[v]}</span></button>`).join("")}${jobPay && me.money ? `<button class="chip" onclick="jobPay='';render()">${esc(jobPay)} ×</button>` : ""}</div>
    <div id="jobList" class="${jobCards ? "job-cards" : "job-rows"}">${jobList()}</div>${templateList()}</div>`;
}
// Rows by default; the fuller cards are still there under More, remembered on this device.
let jobCards = false;
try { jobCards = localStorage.getItem("hq-jobs-view") === "cards"; } catch {}
function setJobsView(cards) {
  jobCards = cards;
  try { localStorage.setItem("hq-jobs-view", cards ? "cards" : "rows"); } catch {}
  render();
}
function jobRowLine(j) {
  const invoiced = jobFamily(j).filter((q) => q.invoiceNo && !q.lostAt), due = me.money ? invoiced.reduce((s, q) => s + payStatus(q).due, 0) : 0;
  const n = nextStep(j), short = ["enquiry", "quote", "booked", "out"].includes(stageOf(j)) && !j.lostAt ? jobShortages(j).length : 0;
  return `<div class="job-row" data-stage="${stageOf(j)}" onclick="if(!event.target.closest('a,button'))openJob(${j.id})">
    <div class="jr-main"><a href="#" class="job-title" onclick="openJob(${j.id});return false"><b>${esc(j.title)}</b></a><span class="muted">${esc(j.client || "No client")}</span></div>
    <span class="jr-dates">${j.invoiceOnly ? esc(j.invoiceNo || "") : esc(jobDays(j) ? shortRange(j) : "Dates not set")}</span>
    <span class="jr-status">${stageTag(j)}${isLate(j) ? ' <span class="tag danger-tag">Late</span>' : ""}${short ? ` <span class="tag warning">${short} short</span>` : ""}</span>
    ${me.money ? `<span class="jr-due">${due ? `<b>${money(due)}</b> <span class="muted">due</span>` : invoiced.length ? '<span class="muted">Paid</span>' : ""}</span>` : ""}
    <span class="jr-next">${n ? `<button class="btn small secondary" onclick="${n.fn}">${n.label}</button>` : ""}</span></div>`;
}
const shortRange = (j) => { const [a, b] = jobDays(j), f = (d) => fmtDay(d, { day: "numeric", month: "short" }); return b && b !== a ? f(a) + " – " + f(b) : f(a); };
// The jobs in a Jobs-list filter: a stage, "active", "all" or "late". Uses the same stage the workflow sets.
function jobsIn(filter) {
  const today = todayKey();
  // Extra quotes sit inside their main job; the job shows if it or any of its quotes matches.
  const matches = (j) =>
    filter === "all" ? true
    : j.lostAt ? false
    : filter === "past" ? datesPassed(j)
    : filter === "late" ? isLate(j)
    : filter === "shortage" ? ["enquiry", "quote", "booked", "out"].includes(stageOf(j)) && jobShortages(j).length > 0
    : filter === "upcoming" ? !(jobDays(j)?.[1] || jobDays(j)?.[0]) || (jobDays(j)?.[1] || jobDays(j)?.[0]) >= today
    : filter === "unpaid" ? !!j.invoiceSentAt && !j.paidAt
    : filter === "active" ? stageOf(j) !== "invoiced" || (!!j.invoiceSentAt && !j.paidAt)
    : stageOf(j) === filter;
  return db.jobs.filter((j) => !parentJob(j) && jobFamily(j).some(matches));
}
function jobList() {
  const list = filteredJobs();
  if (!list.length) return db.jobs.length ? '<p class="empty">No jobs match.</p>' : '<p class="empty">Create your first job and add its equipment list.</p>';
  if (!jobCards) return list.map(jobRowLine).join("");
  return list
    .map((j) => {
      const issues = jobShortages(j);
      const items = (j.kit || []).reduce((n, k) => n + Number(k.qty), 0);
      return `<div class="jobcard job-boxed" data-stage="${stageOf(j)}" onclick="if(!event.target.closest('a,button,summary,details,input,select'))openJob(${j.id})"><div class="head job-head"><div><a href="#" class="job-title" onclick="openJob(${j.id});return false"><b>${esc(j.title)}</b></a><div class="job-sub">${j.invoiceOnly ? `<span class="tag">Invoice only</span> ${esc(j.invoiceNo)} · ` : j.quoteNo ? esc(j.quoteNo) + " · " : ""}${esc(j.client || "No client")} · ${esc(fmtRange(j))}${j.projectId && projectOf(j.projectId) ? ` · <a href="#" onclick="openProject(${j.projectId});return false">${esc(projectOf(j.projectId).name)}</a>` : ""}</div></div>${stageTag(j)}</div>${j.acceptedAt ? `<div class="accepted-line">Accepted ${j.acceptedVia === "client link" ? "online by " + esc(j.acceptedBy) : ""} on ${esc(fmtDay(j.acceptedAt.slice(0, 10), { day: "numeric", month: "short" }))}${j.invoiceNo ? " · Invoice " + esc(j.invoiceNo) + (me.money ? ` · <a href="#" onclick="openPayments(${j.id});return false">${esc(payStatus(j).status === "Paid" ? "Paid" : payStatus(j).status + (j.invoiceSentAt ? "" : " (invoice not sent)"))} · payments</a>` : j.paidAt ? " paid" : j.invoiceSentAt ? " sent, awaiting payment" : " not sent yet") : ""}${typeof openedLine === "function" ? openedLine(j, j.invoiceNo ? "invoice" : "quote") : ""}${j.autoEmail ? (j.autoEmail.ok ? ` · <span class="opened-yes">✉ Thank-you and invoice emailed automatically</span>` : ` · <span class="opened-no">⚠ Automatic email not sent: ${esc(j.autoEmail.error)}</span>`) : ""}${j.needsBooking && stageOf(j) === "quote" ? `<br><span class="opened-no">⚠ Not booked yet: ${esc(j.needsBooking)}</span>` : ""}</div>` : j.quoteSentAt && stageOf(j) === "quote" ? `<div class="accepted-line muted">Quote sent ${esc(fmtDay(j.quoteSentAt.slice(0, 10), { day: "numeric", month: "short" }))}${typeof openedLine === "function" ? openedLine(j, "quote") : ""}${j.quoteToken ? ` · <a href="${esc(clientLink(j))}?preview=1" target="_blank" rel="noopener">client's quote page</a>` : ""}</div>` : ""}${jobTimeline(j)}${pastNote(j)}${extraQuotes(j).length ? `<div class="crew-line">+ ${extraQuotes(j).length} more quote${extraQuotes(j).length === 1 ? "" : "s"}: ${extraQuotes(j).map((q) => esc(q.quoteName || q.title) + " (" + STAGE_LABELS[stageOf(q)].toLowerCase() + ")").join(", ")}</div>` : ""}${(() => { const inv = db.crewInvites.filter((i) => String(i.jobId) === String(j.id)); if (!inv.length) return ""; const st = (i) => (i.status === "Accepted" ? "accepted" : i.status === "Declined" ? "declined" : i.status === "Invited" ? "invited" : "not sent"); return `<div class="crew-line">Crew: ${inv.map((i) => `<span class="crew-${st(i).replace(" ", "-")}">${esc(db.staff.find((m) => String(m.id) === String(i.staffId))?.name || "?")} (${st(i)})</span>`).join(", ")}</div>`; })()}${jobCrossHireLine(j)}${reportsBadge(j) ? `<div class="toolbar" style="margin:6px 0 0">${reportsBadge(j)}</div>` : ""}<p class="muted">${(j.kit || []).length} equipment types · ${items} items · ${money(jobValue(j))}${issues.length ? ` · <a href="#" class="tag warning" title="Record where the missing kit is coming from" onclick="sortShortage(${j.id});return false">⚠ Short: ${issues.map((x) => `${x.short} × ${esc(x.name)}`).join(", ")} · sort it</a>` : ""}${bookingTag(j) ? " · " + bookingTag(j) : ""}${isLate(j) ? ` · <span class="tag danger-tag">Late return</span>` : ""}${(() => { const l = loadCheck(j, db.inventory, vehicleList()); return l.over ? ` · <span class="tag warning">Overloaded: ${kg(l.kg)} of ${kg(l.payload)}</span>` : l.kg ? ` · ${kg(l.kg)}` : ""; })()}</p><div class="jobactions"><button class="btn small" onclick="openJob(${j.id})">Open job</button>${jobActionsMenu(j)}<button class="btn small secondary" onclick="openJobEmail(${j.id})">✉ Email${jobMailCount(j) ? " (" + jobMailCount(j) + ")" : ""}</button></div></div>`;
    })
    .join("");
}
function newJob() {
  noteJobOrigin();
  openJobId = null;
  editingJob = null;
  jobFromTemplate = null;
  draftKit = [];
  jobEditorOpen = true;
  go("Jobs");
  window.scrollTo(0, 0);
  refreshKitResults();
}
function removeKit(n) {
  const [gone] = draftKit.splice(n, 1);
  // Removing a main item also removes the accessories that came with it.
  if (gone && !gone.accessoryOf && !draftKit.some((k) => k.item === gone.item && !k.accessoryOf)) draftKit = draftKit.filter((k) => k.accessoryOf !== gone.item);
  refreshKit();
}
function editJob(id) {
  const job = db.jobs.find((j) => j.id === id);
  if (!job) return;
  noteJobOrigin();
  openJobId = (parentJob(job) || job).id;
  pushJobState(openJobId);
  editingJob = id;
  draftKit = (db.jobs.find((j) => j.id === id)?.kit || []).map((k) => ({ ...k }));
  jobEditorOpen = true;
  if (tab !== "Jobs") go("Jobs");
  else render();
  window.scrollTo(0, 0);
  refreshKitResults();
}
function cancelEdit() {
  closeKitBrowser();
  kitPick.clear();
  editingJob = null;
  jobFromTemplate = null;
  draftKit = [];
  jobEditorOpen = false;
  if (!openJobId && returnToProject()) return;
  render();
  window.scrollTo(0, 0);
}
// ---------- Times: setup, show and take down, with the rest under "More phases" ----------
function phaseRow(type, p = {}, extra = false) {
  const label = PHASES.find(([k]) => k === type)[1];
  const at = (which) => `<input class="field" type="datetime-local" data-at="${which}" value="${esc(p[which] || "")}" aria-label="${label} ${which === "start" ? "starts" : "ends"}" ${which === "start" ? "onchange=\"phaseStarted(this)\"" : ""}>`;
  return `<div class="phase-row" data-phase="${type}"><b>${label}</b>${at("start")}<span class="muted">to</span>${at("end")}${extra ? `<button type="button" class="kit-x" onclick="this.parentElement.remove()" aria-label="Remove this ${label.toLowerCase()} time">×</button>` : `<button type="button" class="btn small ghost" onclick="this.closest('.phase-row').insertAdjacentHTML('afterend',phaseRow('${type}',{},true))" aria-label="Add another ${label.toLowerCase()} time">+ Another</button>`}</div>`;
}
function phaseEditor(j) {
  const rows = (type) => { const l = jobPhases(j).filter((p) => p.type === type); return (l.length ? l : [{}]).map((p, n) => phaseRow(type, p, n > 0)).join(""); };
  const more = PHASES.map(([k]) => k).filter((k) => !MAIN_PHASES.includes(k));
  return `<div class="jw-wide phase-editor" id="phaseEditor"><span class="muted">Times</span>${MAIN_PHASES.map(rows).join("")}<details ${(j.phases || []).some((p) => more.includes(p.type)) ? "open" : ""}><summary>More phases: prep, load, delivery, collection, unload, de-prep</summary>${more.map(rows).join("")}</details><span class="hint">Crew see these on their jobs page and in their calendar invitation. If a time falls outside the job's dates, the dates stretch to fit.</span></div>`;
}
// Choosing a start fills in the same day for the end, so only the time needs changing.
function phaseStarted(input) {
  const end = input.parentElement.querySelector("[data-at=end]");
  if (/^2\d{3}-/.test(input.value) && (!end.value || end.value < input.value)) end.value = input.value;
}
// The times in the form, or null (after saying why) when one doesn't make sense.
function readPhases() {
  const out = [];
  for (const row of document.querySelectorAll("#phaseEditor .phase-row")) {
    const start = row.querySelector("[data-at=start]").value, end = row.querySelector("[data-at=end]").value, label = row.querySelector("b").textContent;
    if (!start && !end) continue;
    const bad = !start ? `Add a start time for ${label}.` : end && end < start ? `${label} ends before it starts.` : "";
    if (bad) {
      row.closest(".jw-detailbox").open = true;
      row.scrollIntoView({ block: "center" });
      alert(bad);
      return null;
    }
    out.push({ type: row.dataset.phase, start, end });
  }
  return jobPhases({ phases: out });
}
// When the job is moved to new dates but its times were left alone, offer to move the times too.
function phasesFollowDates(d, before) {
  if (!d.phases.length || !before?.start || !d.start || JSON.stringify(d.phases) !== JSON.stringify(jobPhases(before))) return d.phases;
  const gap = (a, b) => Math.round((dayMs(a.slice(0, 10)) - dayMs(b.slice(0, 10))) / DAY);
  const days = gap(d.start, before.start), fit = datesWithPhases(d);
  if (!days || (fit.start === d.start && fit.end === d.end && gap(d.end || d.start, before.end || before.start) !== days)) return d.phases;
  return confirm(`You moved the job by ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}. Move its setup, show and other times by the same amount?`) ? movePhases(d.phases, days) : d.phases;
}
function saveJob(e) {
  e.preventDefault();
  let d = data(e);
  const vehicleIds = Object.keys(d).filter((k) => k.startsWith("vehicle_")).map((k) => Number(k.slice(8)));
  for (const k of Object.keys(d)) if (k.startsWith("vehicle_")) delete d[k];
  d.vehicleIds = vehicleIds;
  const before = db.jobs.find((x) => x.id === editingJob);
  let dropped = 0;
  if (d.warehouseId !== undefined) {
    d.warehouseId = Number(d.warehouseId);
    // A transfer from the warehouse the job now goes out from isn't needed.
    const keep = (before?.transfers || []).filter((t) => String(t.from) !== String(d.warehouseId));
    dropped = (before?.transfers || []).length - keep.length;
    if (dropped) d.transfers = keep.length ? keep : undefined;
  }
  d.phases = readPhases();
  if (!d.phases) return;
  d.phases = phasesFollowDates(d, before);
  // Kit is held for the whole job, so its dates stretch to take in every phase.
  const fitted = datesWithPhases(d);
  const stretched = (d.start && fitted.start !== d.start) || (d.end && fitted.end !== d.end);
  if (!d.start || !d.end || d.end >= d.start) Object.assign(d, fitted);
  if (!d.phases.length) d.phases = undefined;
  if (stretched) setTimeout(() => toast(`Saved. The job's dates now cover all its times: ${esc(fmtRange(d))}.`), 60);
  if (d.start && d.end && d.end < d.start) {
    alert("Return date must be on or after allocation start");
    return;
  }
  const booking = STAGE_BOOKING[d.stage] || "Draft";
  if (booking === "Reserved" && (!d.start || !d.end)) {
    alert("Set the allocation start and return date before booking the kit.");
    return;
  }
  if (booking === "Reserved" && !draftKit.length) {
    alert("Add at least one equipment item before booking.");
    return;
  }
  if (dropped) setTimeout(() => toast(`Saved. ${dropped} transfer${dropped === 1 ? "" : "s"} removed: the job now goes out from there.`), 70);
  let j = {
    ...d,
    booking,
    discount: Math.max(0, Number(d.discount) || 0),
    discountPct: Math.min(100, Math.max(0, Number(d.discountPct) || 0)),
    depositPct: Math.min(100, Math.max(0, Number(d.depositPct) || 0)),
    client: clientName(d.clientId),
    projectId: d.projectId ? Number(d.projectId) : undefined,
    kit: draftKit.map((k) => ({
      ...k,
      qty: Number(k.qty),
      price: Number(k.price) || 0,
      category: k.category || "Audio",
    })),
  };
  if (j.booking === "Reserved") {
    let proposed = { ...j, transfers: "transfers" in j ? j.transfers : before?.transfers, id: editingJob };
    let [from, to] = bounds(proposed);
    if (!(to > from)) {
      alert("Return must follow collection");
      return;
    }
    const short = shortages(proposed, db);
    if (short.length) setTimeout(() => toast(`Saved. ${short.length} item${short.length === 1 ? " is" : "s are"} short: tap “Sort” on the job to say where ${short.length === 1 ? "it's" : "they're"} coming from.`), 50);
  }
  // Changing the Stage box runs the same workflow step as the next-step buttons (dates stamped, invoice
  // created when booked), and the linked event plan picks up the new name, dates and venue.
  const old = editingJob ? db.jobs.find((x) => x.id === editingJob) : null;
  const fromStage = old ? stageOf(old) : "enquiry";
  let saved = old ? { ...old, ...j } : { id: uid(), ...j };
  if (!saved.quoteNo) saved.quoteNo = nextQuoteNo(db.jobs, numbersGiven);
  if (j.stage !== fromStage) saved = stagedJob({ ...saved, stage: fromStage, booking: STAGE_BOOKING[fromStage] }, j.stage);
  if (old) db.jobs[db.jobs.indexOf(old)] = saved;
  else db.jobs.push(saved);
  syncPlanFromJob(old, saved);
  syncQuotesFromJob(old, saved);
  jobEditorOpen = false;
  editingJob = null;
  jobFromTemplate = null;
  draftKit = [];
  save();
  if (projectReturn) {
    jobFrom = "Projects";
    openProjectId = projectReturn;
    projectReturn = null;
  }
  openJobId = saved.id; // openJob keeps where the job was opened from
  openJob(saved.id);
}
// Keep a job's event plan in step: if the plan still matched the job's old name, dates or venue, it
// follows the change (and its checklist deadlines move with the event date).
function syncPlanFromJob(old, j) {
  const plan = db.plans.find((p) => p.jobId === j.id);
  if (!plan) return;
  const day = (s) => String(s || "").slice(0, 10);
  if (!old || plan.title === old.title) plan.title = j.title;
  if (!old || !plan.venue || plan.venue === (old.venue || "")) plan.venue = j.venue || "";
  if (day(j.start) && (!plan.eventDate || !old || plan.eventDate === day(old.start)) && plan.eventDate !== day(j.start)) {
    if (plan.eventDate) {
      const shift = Math.round((dayMs(day(j.start)) - dayMs(plan.eventDate)) / DAY);
      plan.stages.forEach((s) => s.items.forEach((i) => i.due && (i.due = addDays(i.due, shift))));
    }
    plan.eventDate = day(j.start);
  }
  if (day(j.end) && (!old || !plan.endDate || plan.endDate === day(old.end))) plan.endDate = day(j.end) !== plan.eventDate ? day(j.end) : "";
}
function jobShortages(j) {
  return shortages(j, db);
}
function allShortages() {
  return db.jobs.flatMap((j) =>
    jobShortages(j).map((s) => ({ ...s, job: j.title, jobId: j.id, start: j.start, end: j.end })),
  );
}
// Shortages that matter now: jobs still to happen or under way. Booked ones come first and are the only ones counted in the menu.
const isBookedJob = (j) => ["booked", "out"].includes(stageOf(j));
const openShortages = () => {
  const today = todayKey(), live = new Set(db.jobs.filter((j) => !j.lostAt && !j.invoiceOnly && ["enquiry", "quote", "booked", "out"].includes(stageOf(j)) && ((jobDays(j)?.[1] || jobDays(j)?.[0] || "9") >= today || stageOf(j) === "out")).map((j) => j.id));
  return allShortages().filter((s) => live.has(s.jobId));
};
const bookedShortages = () => openShortages().filter((s) => isBookedJob(db.jobs.find((j) => j.id === s.jobId)));
function deleteJob(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (!j) return;
  // Everything that belongs to the job goes with it, including its extra quotes.
  const quotes = extraQuotes(j), ids = new Set([id, ...quotes.map((q) => q.id)].map(String));
  const plan = db.plans.find((p) => p.jobId === id);
  const invites = db.crewInvites.filter((i) => ids.has(String(i.jobId)));
  const reports = db.jobReports.filter((r) => ids.has(String(r.jobId)));
  const hires = db.crossHires.filter((h) => ids.has(String(h.jobId)) || (!h.jobId && h.job === j.title));
  const also = [quotes.length ? `its ${quotes.length} other quote${quotes.length > 1 ? "s" : ""}${quotes.some((q) => q.invoiceNo) ? " (including invoices)" : ""}` : "", (j.docs || []).length + (j.files || []).length ? "its documents and files" : "", plan ? `its event plan “${plan.title}”` : "", invites.length ? `${invites.length} crew booking${invites.length > 1 ? "s" : ""}` : "", reports.length ? `${reports.length} crew report${reports.length > 1 ? "s" : ""}` : "", hires.length ? `${hires.length} cross-hire note${hires.length > 1 ? "s" : ""}` : ""].filter(Boolean);
  if (!confirm(`Delete ${j.title}?` + (also.length ? `\n\nThis also deletes ${also.join(", ")}.` : "") + (j.quoteToken ? "\n\nThe client's quote link will stop working." : "") + "\n\nYou can undo this from History & backups.")) return;
  if (plan) db.plans = db.plans.filter((p) => p !== plan);
  db.crewInvites = db.crewInvites.filter((i) => !invites.includes(i));
  db.jobReports = db.jobReports.filter((r) => !reports.includes(r));
  db.crossHires = db.crossHires.filter((h) => !hires.includes(h));
  db.jobs = db.jobs.filter((x) => !ids.has(String(x.id)));
  if (editingJob === id) {
    editingJob = null;
    draftKit = [];
  }
  save();
  if (openJobId === id && tab === "Jobs") closeJobPage();
  else render();
}
function duplicateJob(id) {
  let j = db.jobs.find((j) => j.id === id);
  if (!j) return;
  // A fresh enquiry: same kit and details, but none of the original's quote, acceptance or invoice.
  const { transfers, phases, pickPrintedAt, lostAt, clientNote, docs, files, parentJobId, quoteName, quoteToken, quoteSentAt, acceptedAt, acceptedBy, acceptedVia, needsBooking, autoEmail, invoiceNo, invoiceDate, invoiceSentAt, hiredOutAt, returnedAt, invoicedAt, paidAt, movements, payments, cardSessions, termsAgreed, quoteNo, ...rest } = j;
  let copy = {
    ...rest,
    booking: "Draft",
    stage: "enquiry",
    id: uid(),
    quoteNo: nextQuoteNo(db.jobs, numbersGiven),
    title: j.title + " — Copy",
    start: "",
    end: "",
    kit: (j.kit || []).map((k) => ({ ...k })),
  };
  db.jobs.push(copy);
  save();
  noteJobOrigin();
  openJobId = copy.id;
  pushJobState(copy.id);
  editingJob = copy.id;
  draftKit = copy.kit.map((k) => ({ ...k }));
  jobEditorOpen = true;
  go("Jobs");
  refreshKitResults();
  alert("Job duplicated as a new enquiry. Set the dates before booking.");
}
function jobValue(j) {
  return Math.max(
    0,
    (j.kit || []).reduce((sum, k) => sum + lineTotal(k), 0) -
      (Number(j.discount) || 0),
  );
}

// ---------- Job templates ----------
// A template keeps a job's kit, crew lines, client, venue, lead crew, schedule and notes, but no dates,
// stage, quote, invoice or booking history. "New job from template" opens the job builder pre-filled.
let jobFromTemplate = null;
const TEMPLATE_FIELDS = ["title", "clientId", "client", "venue", "staffId", "load", "notes", "discount", "discountPct", "depositPct", "vehicleIds", "terms", "crewRoles", "warehouseId"];
function templateData(src, kit) {
  const t = {};
  for (const f of TEMPLATE_FIELDS) if (src[f] !== undefined && src[f] !== "") t[f] = src[f];
  t.kit = (kit || []).map(({ pkg, ...k }) => ({ ...k, qty: Number(k.qty) || 1, ...(pkg ? { pkg } : {}) }));
  return t;
}
function storeTemplate(t) {
  const name = prompt("Name this template (e.g. Small PA wedding, Conference day):", t.title || "");
  if (!name || !name.trim()) return;
  const existing = db.jobTemplates.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (existing && !confirm(`There's already a template called "${existing.name}". Replace it?`)) return;
  if (existing) Object.assign(existing, t, { name: name.trim(), updatedAt: new Date().toISOString() });
  else db.jobTemplates.push({ id: uid(), name: name.trim(), ...t, createdAt: new Date().toISOString() });
  save();
  render();
  toast(`Template "${name.trim()}" saved`);
}
function templateFromJob(id) {
  const j = db.jobs.find((x) => x.id === id);
  if (j) storeTemplate(templateData(j, j.kit));
}
// From the job builder: whatever is in the form right now, even before the job is saved.
function saveAsTemplate() {
  const f = document.getElementById("jobForm");
  const d = Object.fromEntries(new FormData(f));
  d.vehicleIds = Object.keys(d).filter((k) => k.startsWith("vehicle_")).map((k) => Number(k.slice(8)));
  d.client = clientName(d.clientId);
  d.discount = Math.max(0, Number(d.discount) || 0);
  if (!draftKit.length && !confirm("This job has no equipment yet. Save the template anyway?")) return;
  storeTemplate(templateData(d, draftKit));
}
function newJobFromTemplate(id) {
  const t = db.jobTemplates.find((x) => x.id === id);
  if (!t) return;
  noteJobOrigin();
  openJobId = null;
  editingJob = null;
  // Package lines get a fresh group id so two jobs from one template never share a package instance.
  const ids = {};
  draftKit = (t.kit || []).map((k) => ({ ...k, ...(k.pkg ? { pkg: (ids[k.pkg] ??= uid() + Object.keys(ids).length) } : {}) }));
  const known = (k) => k.external || isCrewLine(k) || db.inventory.some((i) => i.name === k.item);
  const missing = draftKit.filter((k) => !known(k)).map((k) => k.item);
  jobFromTemplate = { ...t, stage: "enquiry", clientId: db.clients.some((c) => String(c.id) === String(t.clientId)) ? t.clientId : "" };
  jobEditorOpen = true;
  go("Jobs");
  window.scrollTo(0, 0);
  refreshKitResults();
  if (missing.length) alert("These items in the template are no longer in the inventory: " + missing.join(", ") + ". Remove or replace them before booking.");
}
function templateList() {
  if (!db.jobTemplates.length) return "";
  const w = canWrite("jobTemplates");
  return `<details class="templates"><summary>Job templates (${db.jobTemplates.length})</summary>${db.jobTemplates
    .map((t) => `<div class="line"><div><b>${esc(t.name)}</b><div class="muted">${(t.kit || []).length} line${(t.kit || []).length === 1 ? "" : "s"}${t.venue ? " · " + esc(t.venue) : ""}${t.client ? " · " + esc(t.client) : ""}</div></div><div class="toolbar" style="margin:0">${canWrite("jobs") ? `<button class="btn small" onclick="newJobFromTemplate(${t.id})">New job from this</button>` : ""}${w ? `<button class="btn small secondary" onclick="renameTemplate(${t.id})">Rename</button><button class="btn small danger" onclick="deleteTemplate(${t.id})">Delete</button>` : ""}</div></div>`)
    .join("")}<p class="hint">To change what's in a template, start a job from it, change the kit, then use Save as template with the same name.</p></details>`;
}
function renameTemplate(id) {
  const t = db.jobTemplates.find((x) => x.id === id);
  const name = prompt("New name for this template:", t.name);
  if (!name || !name.trim()) return;
  t.name = name.trim();
  save();
  render();
}
function deleteTemplate(id) {
  const t = db.jobTemplates.find((x) => x.id === id);
  if (!confirm(`Delete the template "${t.name}"?\n\nJobs already made from it are not affected.`)) return;
  db.jobTemplates = db.jobTemplates.filter((x) => x.id !== id);
  save();
  render();
}
