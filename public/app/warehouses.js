// Warehouses: what's kept where, and transfers between them for jobs. Only shows its effects once there are two.
const warehouseList = () => (Array.isArray(db.warehouses) ? db.warehouses : []);
const warehouseName = (id) => warehouseList().find((w) => String(w.id) === String(id))?.name || "another warehouse";
const whereText = (i) => (hasWarehouses(db) ? stockAt(i, db).filter((w) => w.qty).map((w) => `${w.qty} at ${w.name}`).join(", ") : "");
const jobIsLive = (j) => !j.lostAt && !["returned", "invoiced"].includes(stageOf(j));
let whQuery = "";

const keptText = (w) => { const n = db.inventory.reduce((t, i) => t + (stockAt(i, db).find((x) => x.id === w.id)?.qty || 0), 0); return `${n} item${n === 1 ? "" : "s"} kept here`; };
function warehouses() {
  const list = warehouseList();
  const add = me.owner ? addForm("warehouse", "+ Add a warehouse", `<form class="crew-add" onsubmit="addWarehouse(event)"><label><span class="muted">${list.length ? "Name" : "Your main warehouse, where your stock is now"}</span><input class="field" name="name" required maxlength="60"></label><button class="btn small" type="submit">Add</button></form>`) : "";
  const rows = list.map((w, n) => `<div class="line"><div><b>${esc(w.name)}</b>${n ? "" : ' <span class="tag">Main</span>'}<div class="muted" id="whc_${w.id}">${keptText(w)}</div></div>${me.owner ? `<div class="toolbar" style="margin:0"><button class="btn small secondary" onclick="renameWarehouse(${w.id})">Rename</button>${n || list.length === 1 ? `<button class="btn small ghost" onclick="removeWarehouse(${w.id})">Remove</button>` : ""}</div>` : ""}</div>`).join("");
  const intro = !list.length ? "Add your main warehouse, then any others. All your stock counts as being at the main one until you say some is kept elsewhere."
    : list.length === 1 ? `All your stock counts as being at ${esc(list[0].name)}. Add another warehouse to split it.` : "When a job is short, HQ checks the other warehouses first, then offers cross-hire for whatever is still missing.";
  return (hasWarehouses(db) ? transfersPanel() : "") + panel("Warehouses", `<p class="hint">${intro}</p>${rows}<div style="margin-top:12px">${add || (list.length ? "" : '<p class="muted">Only Huw can add warehouses.</p>')}</div>`) +
    (hasWarehouses(db) ? panel("Where stock is kept", `<p class="hint">Type how many of each item are kept away from ${esc(list[0].name)}. Your totals don't change.</p><input class="field" aria-label="Search stock" placeholder="Search kit…" value="${esc(whQuery)}" oninput="whQuery=this.value;$('whStock').innerHTML=whStock()"><div id="whStock" class="wh-stock">${whStock()}</div>`) : "");
}
function whStock() {
  const away = warehouseList().slice(1), main = warehouseList()[0], w = canWrite("inventory"), q = whQuery.trim().toLowerCase();
  const items = db.inventory.filter((i) => !q || i.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  return items.map((i) => {
    const at = stockAt(i, db);
    return `<div class="wh-row"><div class="wh-name"><b>${esc(i.name)}</b><span class="muted">${i.qty} owned</span></div><div class="wh-counts"><span><span class="muted">${esc(main.name)}</span><b id="whm_${i.id}">${at[0].qty}</b></span>${away.map((x, n) => `<label><span class="muted">${esc(x.name)}</span>${w ? `<input class="field" type="number" min="0" max="${i.qty}" step="1" value="${at[n + 1].qty}" aria-label="${esc(i.name)} at ${esc(x.name)}" onchange="setStockAt(${i.id},${x.id},this)">` : `<b>${at[n + 1].qty}</b>`}</label>`).join("")}</div></div>`;
  }).join("") || '<p class="empty">No equipment matches.</p>';
}
function setStockAt(id, wh, input) {
  const i = db.inventory.find((x) => x.id === id), at = { ...(i.at || {}) }, n = Math.max(0, Math.round(Number(input.value) || 0));
  const room = i.qty - Object.entries(at).reduce((t, [k, v]) => t + (k === String(wh) ? 0 : v), 0);
  if (n > room) alert(`You own ${i.qty} of ${i.name}, so at most ${room} can be kept at ${warehouseName(wh)}.`);
  at[wh] = Math.min(n, room);
  if (!at[wh]) delete at[wh];
  if (Object.keys(at).length) i.at = at;
  else delete i.at;
  save();
  input.value = at[wh] || 0;
  $("whm_" + id).textContent = stockAt(i, db)[0].qty;
  warehouseList().forEach((w) => ($("whc_" + w.id).textContent = keptText(w)));
}
function addWarehouse(e) {
  e.preventDefault();
  const name = data(e).name.trim();
  if (!name) return;
  if (warehouseList().some((w) => w.name.toLowerCase() === name.toLowerCase())) return alert("You already have a warehouse with that name.");
  db.warehouses = [...warehouseList(), { id: uid(), name }];
  formsOpen.delete("warehouse");
  save();
  render();
}
function renameWarehouse(id) {
  const name = (prompt("New name for this warehouse:", warehouseName(id)) || "").trim();
  if (!name) return;
  if (warehouseList().some((w) => w.id !== id && w.name.toLowerCase() === name.toLowerCase())) return alert("You already have a warehouse with that name.");
  db.warehouses = warehouseList().map((w) => (w.id === id ? { ...w, name } : w));
  save();
  render();
}
function removeWarehouse(id) {
  const kept = db.inventory.filter((i) => i.at?.[id]).length, jobs = db.jobs.filter((j) => jobIsLive(j) && (String(j.warehouseId) === String(id) || (j.transfers || []).some((t) => String(t.from) === String(id)))), last = warehouseList().length === 1;
  if (!last && (kept || jobs.length)) return alert(`${warehouseName(id)} is still in use: ${[kept && `${kept} item${kept === 1 ? " is" : "s are"} kept there`, jobs.length && `it's used by ${jobs.map((j) => j.title).join(", ")}`].filter(Boolean).join(", and ")}. Move those first.`);
  if (!confirm(`Remove ${warehouseName(id)}? ${last ? "Your stock and totals stay as they are." : "Nothing is kept there."}`)) return;
  db.warehouses = warehouseList().filter((w) => w.id !== id);
  save();
  render();
}
// ---------- Transfers ----------
const TRANSFER_NEXT = { Requested: ["In transit", "Mark in transit"], "In transit": ["Received", "Mark received"] };
const transferTag = (t) => `<span class="tag ${t.status === "Received" ? "success" : "warning"}">${t.status}</span>`;
const openTransfers = (j) => (j.transfers || []).filter((t) => t.status !== "Received");
function transfersPanel() {
  const jobs = db.jobs.filter((j) => j.transfers?.length && jobIsLive(j)).sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
  return panel("Transfers", jobs.map((j) => `<div class="jobcard"><div class="crew-role-head"><div><a href="#" onclick="openJob(${(parentJob(j) || j).id});return false"><b>${esc(j.title)}</b></a><div class="muted">${esc(fmtRange(j))} · to ${esc(jobWarehouse(j, db).name)}</div></div></div>${transferRows(j)}</div>`).join("") || '<p class="muted">No transfers. When a booked job is short, request one from the job or from Cross-hire.</p>');
}
function transferRows(j) {
  const w = canWrite("jobs");
  return (j.transfers || []).map((t) => {
    const next = TRANSFER_NEXT[t.status];
    return `<div class="crew-person crew-role-head"><div><b>${t.qty} × ${esc(t.item)}</b><div class="muted">from ${esc(warehouseName(t.from))}</div></div><div class="toolbar" style="margin:0">${transferTag(t)}${w && next ? `<button class="btn small" onclick="moveTransfer(${j.id},${t.id})">${next[1]}</button>` : ""}${w ? `<button class="btn small ghost" onclick="cancelTransfer(${j.id},${t.id})">${t.status === "Requested" ? "Cancel" : "Remove"}</button>` : ""}</div></div>`;
  }).join("");
}
function moveTransfer(jobId, id) {
  const t = db.jobs.find((j) => j.id === jobId)?.transfers?.find((x) => x.id === id), next = TRANSFER_NEXT[t?.status];
  if (!next) return;
  t.status = next[0];
  save();
  render();
}
function cancelTransfer(jobId, id) {
  const j = db.jobs.find((x) => x.id === jobId), t = j?.transfers?.find((x) => x.id === id);
  if (!t || !confirm(`${t.status === "Requested" ? "Cancel" : "Remove"} the transfer of ${t.qty} × ${t.item} from ${warehouseName(t.from)}? It will no longer be held for ${j.title}.`)) return;
  j.transfers = j.transfers.filter((x) => x !== t);
  if (!j.transfers.length) delete j.transfers;
  save();
  render();
}
// On a job with shortages: what the other warehouses can send, ticked ready to request.
function transferOffer(j) {
  const list = jobShortages(j).filter((s) => s.from?.length);
  if (!list.length) return "";
  const can = canWrite("jobs") && isBookedJob(j), sends = (s) => s.from.filter((w) => w.send).map((w) => `${w.send} from ${w.name}`).join(", ");
  return `<form class="transfer-offer" onsubmit="requestTransfers(event,${j.id})"><b>Your other warehouses have some of this</b>
    ${list.map((s) => `<label class="short-item">${can ? `<input type="checkbox" name="item" value="${esc(s.name)}" checked>` : ""} <span><b>${s.short - s.toHire} × ${esc(s.name)}</b> <span class="muted">${esc(sends(s))} · need ${s.required}, ${s.owned} free at ${esc(s.at)}</span></span></label>`).join("")}
    ${can ? '<button class="btn small" type="submit">Request transfer</button>' : isBookedJob(j) ? "" : '<p class="hint">You can request the transfer once the job is booked.</p>'}</form>`;
}
function requestTransfers(e, jobId) {
  e.preventDefault();
  const names = new FormData(e.target).getAll("item"), j = db.jobs.find((x) => x.id === jobId);
  if (!j) return;
  if (!names.length) return alert("Tick the items to transfer.");
  const list = jobShortages(j).filter((s) => names.includes(s.name) && s.from?.length);
  for (const s of list) for (const w of s.from.filter((x) => x.send)) {
    const same = (j.transfers || []).find((t) => t.item === s.name && String(t.from) === String(w.id) && t.status === "Requested");
    if (same) same.qty += w.send;
    else j.transfers = [...(j.transfers || []), { id: uid() + Math.floor(Math.random() * 1000), item: s.name, qty: w.send, from: w.id, status: "Requested" }];
  }
  save();
  if ($("chDialog")) sortShortage(jobId);
  render();
  toast(`Transfer requested for ${list.length} item${list.length === 1 ? "" : "s"}. The stock is now held for ${esc(j.title)}.`);
}
// The transfers on a job's Overview.
const jobTransferBox = (j) => (j.transfers?.length ? `<div class="transfer-offer"><b>Transfers to ${esc(jobWarehouse(j, db)?.name || "")}</b>${transferRows(j)}</div>` : "");
const warehouseField = (j) => (hasWarehouses(db) ? `<label><span class="muted">Goes out from</span><select class="field" name="warehouseId" onchange="refreshKitResults()">${warehouseList().map((w) => `<option value="${w.id}" ${w.id === jobWarehouse(j, db).id ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></label>` : "");
