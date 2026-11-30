// Van load planner: packs a job's kit into the vans and trailers and draws the result.
// Each item gets its own colour and key number (the same in every view and in the key).
const LOAD_COLOURS = ["#0e9aa7", "#6d35e8", "#e8833a", "#2f6fd0", "#d1497a", "#3a9d5d", "#b8860b", "#c0392b", "#16a085", "#8e5a2b", "#7f8c2b", "#e05aa8", "#3d4f9f", "#d46a1f", "#1f7a4d", "#9b59b6", "#a83232", "#2c8fd6", "#6b7a3a", "#c27c0e"];
// Side view shades: darker = heavier (the weight bands used for packing).
const WEIGHT_SHADES = ["#13294b", "#24508f", "#4d86d1", "#93bdee", "#d7e7fb"];
const WEIGHT_LABELS = ["40 kg+", "20–40 kg", "10–20 kg", "5–10 kg", "under 5 kg"];

function loadKey(kit, loads) {
  const used = new Set(loads.flatMap((l) => l.placed.map((p) => p.name)));
  const names = [...new Set(kit.map((k) => k.item))].filter((n) => used.has(n));
  const info = new Map(names.map((n, i) => [n, { n: i + 1, colour: LOAD_COLOURS[i % LOAD_COLOURS.length], qty: 0, kg: 0 }]));
  for (const l of loads) for (const p of l.placed) { const k = info.get(p.name); k.qty++; k.kg = p.kg; }
  return { names, info, colourOf: (n) => info.get(n)?.colour || "#888", numOf: (n) => info.get(n)?.n || "" };
}
// Back-to-front drawing order for the 3D view: a box is drawn before any box in front of, right of or above it.
function paintOrder(placed) {
  const n = placed.length, after = placed.map(() => []), deg = new Array(n).fill(0);
  const behind = (a, b) => a.y >= b.y + b.w - 0.01 || a.x + a.l <= b.x + 0.01 || a.z + a.h <= b.z + 0.01;
  const ov = (a0, a1, b0, b1) => a0 < b1 - 0.01 && b0 < a1 - 0.01;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const a = placed[i], b = placed[j];
      // Only boxes whose pictures can overlap need an order.
      const near = ov(a.x - a.w, a.x + a.l + a.w, b.x - b.w, b.x + b.l + b.w) && ov(a.z - a.w, a.z + a.h + a.w, b.z - b.w, b.z + b.h + b.w);
      if (near && behind(a, b) && !behind(b, a)) { after[i].push(j); deg[j]++; }
    }
  const out = [], queue = [];
  deg.forEach((d, i) => d || queue.push(i));
  while (queue.length) { queue.sort((i, j) => placed[j].y - placed[i].y || placed[i].z - placed[j].z || placed[i].x - placed[j].x); const i = queue.shift(); out.push(placed[i]); for (const j of after[i]) if (!--deg[j]) queue.push(j); }
  if (out.length < n) for (const p of placed) if (!out.includes(p)) out.push(p);
  return out;
}
const shadeHex = (hex, f) => {
  const n = parseInt(hex.slice(1), 16),
    c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(f > 1 ? x + (255 - x) * (f - 1) : x * f));
  return "rgb(" + c.join(",") + ")";
};
const boxTitle = (b) => `<title>${esc(b.name)} · ${b.l}×${b.w}×${b.h} cm${b.kg ? " · " + b.kg + " kg" : ""}${b.z ? " · layer " + (b.layer || 2) + ", sits at " + Math.round(b.z) + " cm" : " · on the floor"}${b.stackable ? "" : " · don't stack on"}</title>`;

// 3D picture (oblique view: van length left to right, cab on the left, depth going back and up).
function loadDrawing(load, key) {
  const v = load.vehicle, L = +v.lengthCm, W = +v.widthCm, H = +v.heightCm;
  const dx = 0.5, dy = 0.32, pad = 14, width = 760;
  const s = (width - pad * 2) / (L + W * dx);
  const height = Math.ceil((H + W * dy) * s + pad * 2);
  const P = (x, y, z) => [pad + (x + y * dx) * s, height - pad - (z + y * dy) * s];
  const poly = (pts, fill, stroke = "#1b2436", extra = "") => `<polygon points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="0.8" stroke-linejoin="round" ${extra}/>`;
  let svg = poly([P(0, 0, 0), P(L, 0, 0), P(L, W, 0), P(0, W, 0)], "#eef1f6", "#9aa5b5");
  svg += poly([P(0, W, 0), P(L, W, 0), P(L, W, H), P(0, W, H)], "#f5f7fa", "#c2cad6");
  svg += poly([P(0, 0, 0), P(0, W, 0), P(0, W, H), P(0, 0, H)], "#e3e8f0", "#9aa5b5");
  for (const b of paintOrder(load.placed)) {
    const c = key.colourOf(b.name), x1 = b.x + b.l, y1 = b.y + b.w, z1 = b.z + b.h;
    svg += `<g>${boxTitle(b)}`;
    svg += poly([P(b.x, b.y, b.z), P(x1, b.y, b.z), P(x1, b.y, z1), P(b.x, b.y, z1)], c);
    svg += poly([P(x1, b.y, b.z), P(x1, y1, b.z), P(x1, y1, z1), P(x1, b.y, z1)], shadeHex(c, 0.72));
    svg += poly([P(b.x, b.y, z1), P(x1, b.y, z1), P(x1, y1, z1), P(b.x, y1, z1)], shadeHex(c, b.stackable ? 1.35 : 1.6), "#1b2436", b.stackable ? "" : 'stroke-dasharray="3 2"');
    if (b.l * s > 16 && b.h * s > 13) { const [tx, ty] = P(b.x + b.l / 2, b.y, b.z + b.h / 2); svg += `<text x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${key.numOf(b.name)}</text>`; }
    svg += "</g>";
  }
  svg += `<polyline points="${[P(0, 0, H), P(L, 0, H), P(L, W, H)].map((p) => p.join(",")).join(" ")}" fill="none" stroke="#9aa5b5" stroke-dasharray="5 4"/>`;
  svg += `<line x1="${P(L, 0, 0)[0]}" y1="${P(L, 0, 0)[1]}" x2="${P(L, 0, H)[0]}" y2="${P(L, 0, H)[1]}" stroke="#9aa5b5" stroke-dasharray="5 4"/>`;
  const [cx, cy] = P(0, 0, 0), [rx, ry] = P(L, 0, 0);
  svg += `<text x="${cx}" y="${cy + 12}" font-size="12" fill="#556070">Cab end</text><text x="${rx - 4}" y="${ry + 12}" font-size="12" fill="#556070" text-anchor="end">Rear doors</text>`;
  return `<svg class="load-svg" viewBox="0 0 ${width} ${height + 14}" role="img" aria-label="Load plan for ${esc(v.name)}">${svg}</svg>`;
}

// View from above: the top box at each spot, with its key number and how high the load reaches there.
function loadTopView(load, key) {
  const v = load.vehicle, L = +v.lengthCm, W = +v.widthCm, width = 760, pad = 14;
  const s = (width - pad * 2) / L, height = Math.ceil(W * s + pad * 2);
  let svg = `<rect x="${pad}" y="${pad}" width="${L * s}" height="${W * s}" fill="#eef1f6" stroke="#9aa5b5"/>`;
  const order = [...load.placed].sort((a, c) => a.z + a.h - (c.z + c.h));
  for (const b of order) svg += `<rect x="${(pad + b.x * s).toFixed(1)}" y="${(pad + b.y * s).toFixed(1)}" width="${(b.l * s).toFixed(1)}" height="${(b.w * s).toFixed(1)}" fill="${key.colourOf(b.name)}" stroke="#1b2436" stroke-width="0.8">${boxTitle(b)}</rect>`;
  order.forEach((b, n) => {
    const cx = b.x + b.l / 2, cy = b.y + b.w / 2;
    const covered = order.slice(n + 1).some((c) => Math.abs(c.x + c.l / 2 - cx) < c.l / 2 + 4 && Math.abs(c.y + c.w / 2 - cy) < c.w / 2 + 4);
    if (covered || b.l * s < 18 || b.w * s < 14) return;
    const tall = b.w * s > 30;
    svg += `<text x="${(pad + cx * s).toFixed(1)}" y="${(pad + cy * s + (tall ? -1 : 4)).toFixed(1)}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${key.numOf(b.name)}</text>`;
    if (tall) svg += `<text x="${(pad + cx * s).toFixed(1)}" y="${(pad + cy * s + 12).toFixed(1)}" font-size="10" fill="#fff" text-anchor="middle" opacity=".9">${Math.round(b.z + b.h)} cm</text>`;
  });
  svg += `<text x="${pad}" y="${height - 1}" font-size="12" fill="#556070">Cab end</text><text x="${pad + L * s}" y="${height - 1}" font-size="12" fill="#556070" text-anchor="end">Rear doors</text>`;
  return `<svg class="load-svg top" viewBox="0 0 ${width} ${height + 4}" role="img" aria-label="Load seen from above">${svg}</svg>`;
}

// View from the side, shaded by weight (darker = heavier), to check the heavy kit is low down.
function loadSideView(load) {
  const v = load.vehicle, L = +v.lengthCm, H = +v.heightCm, width = 760, pad = 14;
  const s = (width - pad * 2) / L, height = Math.ceil(H * s + pad * 2);
  const Y = (z) => pad + (H - z) * s;
  let svg = `<rect x="${pad}" y="${pad}" width="${L * s}" height="${H * s}" fill="#f5f7fa" stroke="#9aa5b5"/>`;
  for (const b of [...load.placed].sort((a, c) => c.y - a.y || a.z - c.z))
    svg += `<rect x="${(pad + b.x * s).toFixed(1)}" y="${Y(b.z + b.h).toFixed(1)}" width="${(b.l * s).toFixed(1)}" height="${(b.h * s).toFixed(1)}" fill="${WEIGHT_SHADES[weightBand(b.kg)]}" stroke="#1b2436" stroke-width="0.6">${boxTitle(b)}</rect>`;
  svg += `<text x="${pad}" y="${height - 1}" font-size="12" fill="#556070">Cab end</text><text x="${pad + L * s}" y="${height - 1}" font-size="12" fill="#556070" text-anchor="end">Rear doors</text>`;
  return `<svg class="load-svg side" viewBox="0 0 ${width} ${height + 4}" role="img" aria-label="Load seen from the side, darker is heavier">${svg}</svg>
    <div class="load-legend weights">${WEIGHT_SHADES.map((c, i) => `<span><span class="swatch" style="background:${c}"></span>${WEIGHT_LABELS[i]}</span>`).join("")}</div>`;
}

function loadLegend(load, key) {
  const counts = new Map();
  for (const p of load.placed) counts.set(p.name, (counts.get(p.name) || 0) + 1);
  return `<div class="load-legend">${key.names.filter((n) => counts.has(n)).map((n) => { const k = key.info.get(n); return `<span><span class="swatch num" style="background:${k.colour}">${k.n}</span>${counts.get(n)} × ${esc(n)}${k.kg ? ` <span class="muted">${k.kg} kg each</span>` : ""}</span>`; }).join("")}</div>`;
}

// Loading order in four sections from the cab end to the doors. Each section is built from the floor up
// (floor, then layer 2, ...) before moving back. A box never comes before the boxes it sits on.
const LOAD_SECTIONS = ["Cab end", "Front middle", "Rear middle", "By the doors"];
function loadOrder(load) {
  const L = +load.vehicle.lengthCm, placed = [...load.placed].sort((a, b) => a.z - b.z);
  const zone = new Map();
  const ov = (a0, a1, b0, b1) => a0 < b1 - 0.01 && b0 < a1 - 0.01;
  for (const b of placed) {
    let z = Math.min(3, Math.floor(((b.x + b.l / 2) / L) * 4));
    for (const p of placed) if (p !== b && Math.abs(p.z + p.h - b.z) < 0.01 && ov(b.x, b.x + b.l, p.x, p.x + p.l) && ov(b.y, b.y + b.w, p.y, p.y + p.w)) z = Math.max(z, zone.get(p) ?? 0);
    zone.set(b, z);
  }
  const seq = [...placed].sort((a, b) => zone.get(a) - zone.get(b) || (a.layer || 1) - (b.layer || 1) || a.x - b.x || a.y - b.y);
  const out = [];
  for (const b of seq) {
    const last = out[out.length - 1], section = zone.get(b), layer = b.layer || (b.z > 0 ? 2 : 1);
    if (last && last.name === b.name && last.section === section && last.layer === layer) last.n++;
    else out.push({ name: b.name, n: 1, onTop: b.z > 0, layer, section, kg: b.kg });
  }
  return out;
}
// Grouped for display: [{section, rows:[{layer, items}]}]
function loadSteps(load) {
  const groups = [];
  for (const o of loadOrder(load)) {
    let g = groups[groups.length - 1];
    if (!g || g.section !== o.section) groups.push((g = { section: o.section, title: LOAD_SECTIONS[o.section], rows: [] }));
    let r = g.rows[g.rows.length - 1];
    if (!r || r.layer !== o.layer) g.rows.push((r = { layer: o.layer, items: [] }));
    const same = r.items.find((x) => x.name === o.name);
    if (same) same.n += o.n;
    else r.items.push({ ...o });
  }
  return groups;
}
const layerName = (n) => (n === 1 ? "Floor" : "Layer " + n);
function loadViews(l, key) {
  return `${loadLegend(l, key)}${loadDrawing(l, key)}
    <h3>From above</h3><p class="hint" style="margin-top:0">Numbers match the key; cm is how high the load reaches there.</p>${loadTopView(l, key)}
    <h3>From the side</h3><p class="hint" style="margin-top:0">Darker = heavier: the heavy kit should sit low and towards the cab.</p>${loadSideView(l)}`;
}

function loadPlanner(jobKit, vehicleIds) {
  const vehicles = vehicleList();
  const sized = vehicles.filter((v) => v.lengthCm && v.widthCm && v.heightCm);
  if (!sized.length) return `<p class="hint">Add the load space size (length, width and height inside) to your vans and trailers under Inventory first.</p>`;
  // Which single vehicle could take everything?
  const each = sized.map((v) => ({ v, r: planLoad(jobKit, db.inventory, [v]) }));
  const fitsTable = `<table class="fit-table"><thead><tr><th>Vehicle</th><th>Fits?</th><th>Space used</th><th>Weight</th></tr></thead><tbody>${each
    .map(({ v, r }) => {
      const l = r.loads[0],
        fits = !r.left.length && !l.over;
      return `<tr><td><b>${esc(v.name)}</b></td><td>${fits ? '<span class="tag success">Fits</span>' : r.left.length ? `<span class="tag warning">${r.left.length} won't fit</span>` : '<span class="tag warning">Over weight</span>'}</td><td>${l.volumePct}%</td><td>${kg(l.kg)}${l.payload ? " of " + kg(l.payload) : ""}</td></tr>`;
    })
    .join("")}</tbody></table>`;
  const chosen = vehicleIds.length ? sized.filter((v) => vehicleIds.map(String).includes(String(v.id))) : [each.find(({ v, r }) => !r.left.length && !r.loads[0].over)?.v || sized[0]];
  const plan = planLoad(jobKit, db.inventory, chosen);
  const key = loadKey(jobKit, plan.loads);
  const loads = plan.loads
    .map((l) => {
      const order = loadOrder(l);
      return `<div class="panel load-plan"><div class="line" style="border:0;padding-top:0"><h2 style="margin:0">${esc(l.vehicle.name)}</h2><span class="muted">${l.placed.length} item${l.placed.length === 1 ? "" : "s"} · ${l.volumePct}% of the space${l.placed.length ? ` · floor ${l.floorPct}% covered · ${l.layers} layer${l.layers === 1 ? "" : "s"}, ${Math.round(l.topHeight)} cm high at most` : ""} · ${kg(l.kg)}${l.payload ? " of " + kg(l.payload) + " payload" : ""}</span></div>
      ${l.over ? `<p><span class="tag warning">Over the payload by ${kg(l.kg - l.payload)}</span></p>` : ""}
      ${l.placed.length ? loadViews(l, key) : '<p class="empty">Nothing loaded in this vehicle.</p>'}
      ${order.length ? `<h3>Loading order</h3><p class="hint" style="margin-top:0">Work from the cab end to the doors. In each section put the floor in first, then each layer on top.</p><div class="load-steps">${loadSteps(l).map((g) => `<div class="load-step"><h4>${esc(g.title)}</h4>${g.rows.map((r) => `<div class="load-layer"><span class="tag ${r.layer === 1 ? "" : "layer-up"}">${layerName(r.layer)}</span><span>${r.items.map((o) => `<span class="load-item"><span class="swatch num" style="background:${key.colourOf(o.name)}">${key.numOf(o.name)}</span>${o.n > 1 ? o.n + " × " : ""}${esc(o.name)}</span>`).join("")}</span></div>`).join("")}</div>`).join("")}</div>` : ""}</div>`;
    })
    .join("");
  const warn = [
    plan.left.length ? `<b>${plan.left.length} item${plan.left.length > 1 ? "s" : ""} won't fit</b> in ${chosen.length > 1 ? "these vehicles" : "this vehicle"}: ${summariseNames(plan.left)}.` : "",
    plan.noSize.length ? `No size yet for ${plan.noSize.map((x) => x.qty + " × " + esc(x.name)).join(", ")}: add their dimensions under Inventory to include them.` : "",
    plan.inside.length ? `<span class="note">Packed inside other cases (weight counted, no extra space): ${plan.inside.map((x) => x.qty + " × " + esc(x.name)).join(", ")}.</span>` : "",
  ].filter(Boolean);
  return `<h3 style="margin-top:0">Which vehicle fits?</h3>${fitsTable}
    <p class="hint"><b>How it's packed:</b> heaviest kit goes down first, from the cab end, and the floor is filled before anything is stacked. Lighter kit then goes on the lowest flat tops, layer by layer, so the load stays low and level. Nothing heavy goes on top of lighter kit. ${vehicleIds.length ? "Showing the vehicles ticked on this job, filled in order." : "No vehicles ticked on this job, so this shows the first one that fits everything."} A planning aid: wheel arches and odd shapes aren't modelled, so allow some spare room. Dashed tops mean don't stack on.</p>
    ${warn.map((w) => `<p class="${w.startsWith('<span class="note">') ? "load-note" : "load-warn"}">${w}</p>`).join("")}${loads}`;
}
function summariseNames(list) {
  const counts = {};
  list.forEach((b) => (counts[b.name] = (counts[b.name] || 0) + 1));
  return Object.entries(counts)
    .map(([n, c]) => c + " × " + esc(n))
    .join(", ");
}
// The kit and vehicles the open load plan is for: a saved job (from its card) or the job being edited.
let loadCtx = null;
function openLoadPlanner(jobId) {
  const job = jobId != null ? db.jobs.find((x) => x.id === jobId) : null;
  const ids = job ? job.vehicleIds || [] : document.getElementById("jobForm") ? chosenVehicles() : [];
  const kit = job ? job.kit || [] : draftKit;
  loadCtx = { kit, ids, title: job ? job.title : null };
  $("loadDialog")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "loadDialog";
  root.innerHTML = `<div class="panel load-dialog"><div class="line"><h2 style="margin:0">Van load plan${job ? " · " + esc(job.title) : ""}</h2><div class="toolbar" style="margin:0"><button type="button" class="btn small secondary" onclick="printLoadPlan()">Print load plan</button><button type="button" class="btn small ghost" onclick="$('loadDialog').remove();loadCtx=null">Close</button></div></div>${loadPlanner(kit, ids)}</div>`;
  document.body.appendChild(root);
}
