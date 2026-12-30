// Stage plot designer (a kind of Show Designer design): a CAD-style plan of the stage drawn to scale, with
// performers, backline, monitors, power, cable ramps, cable runs and dimensions. Cable runs are measured and
// rounded up to stock lengths; the schedules (cables to pack, inputs, monitor mixes, power) build themselves.
// Data rules and maths live in stagefile.js.
let spSel = null, // {kind:'item'|'cable'|'dim', id}
  spTool = "select", // select | cable | dim
  spCableType = "xlr",
  spDraft = [], // points of the cable or dimension being drawn
  spHover = null, // pointer position while drawing
  spView = null, // {x, y, w, h} in metres
  spViewFor = null,
  spDrag = null,
  spSnap = 0.1,
  spDist = true, // show distances for the selected item
  spHist = [];
const SP_INK = "#151515";
// Things drawn so often a label under each just clutters the plan (unless renamed).
const SP_QUIET = ["wedge", "micstand", "di", "chair", "ramp", "mat", "iem", "socket", "fixture", "ltstand", "deck", "riser", "drumkit"];

const spPlot = () => { const d = sdDesign(); return d && d.kind === "stage" ? d : null; };
const spM = (n) => fmtM(Math.round(n * 100) / 100);
const spEditable = () => sdCanEdit();

// ---------- Page ----------
function stagePlotPage(d) {
  Object.assign(d, cleanStage(d));
  if (spViewFor !== d.id) { spView = spFitView(d); spViewFor = d.id; spHist = []; spSel = null; spDraft = []; spTool = "select"; }
  const jobs = [...db.jobs].sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")));
  const ed = spEditable();
  const palette = ITEM_GROUPS.map((g) => `<div class="sp-group"><div class="sp-gh">${esc(g)}</div>${Object.entries(STAGE_ITEMS).filter(([, t]) => t.group === g)
    .map(([k, t]) => `<button class="sp-add" onclick="spAdd('${k}')" title="Add ${esc(t.label)}">${spIcon(k)}<span>${esc(t.label)}</span></button>`).join("")}</div>`).join("");
  const tools = `<div class="sp-tools">
      <div class="seg">${[["select", "Select / move"], ["cable", "Draw cable"], ["dim", "Measure"]].map(([k, l]) => `<button class="${spTool === k ? "on" : ""}" onclick="spSetTool('${k}')">${l}</button>`).join("")}</div>
      <select class="field sp-ctype" onchange="spCableType=this.value;spSetTool('cable')" title="Cable type">${Object.entries(CABLE_TYPES).map(([k, c]) => `<option value="${k}" ${k === spCableType ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select>
      ${spTool !== "select" && spDraft.length ? `<button class="btn small" onclick="spFinish()">Finish</button><button class="btn small ghost" onclick="spCancel()">Cancel</button>` : ""}
      <span class="sp-gap"></span>
      <label class="sp-snap">Snap <select class="field" onchange="spSnap=Number(this.value)">${[[0, "off"], [0.05, "5 cm"], [0.1, "10 cm"], [0.25, "25 cm"], [0.5, "50 cm"]].map(([v, l]) => `<option value="${v}" ${v === spSnap ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="sp-snap"><input type="checkbox" ${spDist ? "checked" : ""} onchange="spDist=this.checked;spRedraw()"> Distances</label>
      <button class="btn small ghost" onclick="spZoom(1/1.25)" title="Zoom in">＋</button><button class="btn small ghost" onclick="spZoom(1.25)" title="Zoom out">－</button><button class="btn small ghost" onclick="spView=spFitView(spPlot());spRedraw()" title="Zoom to the stage">Stage</button><button class="btn small ghost" onclick="spView=spFitView(spPlot(),true);spRedraw()" title="Show everything, including FOH">All</button>
    </div>`;
  return `<div class="panel sp">
    <div class="line sp-head"><div class="sp-title"><button class="btn small ghost" onclick="sdBack()">← Designs</button>
      <input class="field sp-name" value="${esc(d.name)}" ${ed ? "" : "disabled"} onchange="spChange(d=>d.name=this.value.trim().slice(0,80)||'Stage plot')" aria-label="Plot name">
      <select class="field" ${ed ? "" : "disabled"} onchange="spLinkJob(this.value)"><option value="">No job linked</option>${jobs.map((j) => `<option value="${j.id}" ${String(j.id) === String(d.jobId) ? "selected" : ""}>${esc(j.title)}${j.start ? " · " + esc(fmtDay(String(j.start).slice(0, 10), { day: "numeric", month: "short" })) : ""}</option>`).join("")}</select></div>
      <div class="toolbar" style="margin:0">${ed ? `<button class="btn small secondary" onclick="spUndo()" ${spHist.length ? "" : "disabled"}>Undo</button>` : ""}<button class="btn small" onclick="spPrint()">Print / PDF</button><button class="btn small secondary" onclick="spDownloadSvg()">Download SVG</button></div></div>
    ${ed ? tools : ""}
    <div class="sp-wrap">
      ${ed ? `<details class="sp-parts" ${phoneScreen.matches ? "" : "open"}><summary class="btn small secondary">+ Add to the stage</summary><div class="sp-palette">${palette}</div></details>` : ""}
      <div class="sp-canvas"><svg id="spSvg" xmlns="http://www.w3.org/2000/svg" viewBox="${spVB()}" preserveAspectRatio="xMidYMid meet"
        onpointerdown="spDown(event)" onpointermove="spMove(event)" onpointerup="spUp(event)" onpointerleave="spHover=null" ondblclick="spDbl(event)" onwheel="spWheel(event)">${spDrawing(d)}</svg>
        <div class="sp-hint">${spHintText()}</div></div>
      <div class="sp-side" id="spSide">${spSide(d)}</div>
    </div>
    <div id="spTables">${spTables(d)}</div>
  </div>`;
}
function spHintText() {
  if (spTool === "cable") return spDraft.length ? "Click to add bends. Double-click, Enter or Finish to end the run. Esc cancels." : `Click where the ${esc(CABLE_TYPES[spCableType].label)} starts. Points snap to the middle of equipment.`;
  if (spTool === "dim") return spDraft.length ? "Click the second point." : "Click two points to add a measurement.";
  return "Drag to move. Drag empty space to pan, scroll to zoom. Keys: R rotate · arrows nudge · Del delete · Ctrl+D duplicate · Ctrl+Z undo.";
}

// ---------- Drawing ----------
function spBounds(d) {
  let x0 = -2.4, y0 = -1.6, x1 = d.stage.w + 1.5, y1 = d.stage.d + 2;
  const add = (x, y, m = 0.8) => { x0 = Math.min(x0, x - m); y0 = Math.min(y0, y - m); x1 = Math.max(x1, x + m); y1 = Math.max(y1, y + m); };
  d.items.forEach((it) => add(it.x, it.y, Math.max(it.w, it.d) / 2 + 0.8));
  d.cables.forEach((c) => c.points.forEach((p) => add(p[0], p[1])));
  d.dims.forEach((m) => { add(m.a[0], m.a[1]); add(m.b[0], m.b[1]); });
  return { x0: x0 - 0.6, y0: y0 - 0.4, x1, y1 };
}
function spFitView(d, all = false) {
  if (!d) return { x: -2, y: -2, w: 12, h: 10 };
  if (!all) return { x: -2.4, y: -1.9, w: d.stage.w + 4.8, h: d.stage.d + 4.3 };
  const b = spBounds(d);
  return { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 };
}
const spVB = () => [spView.x, spView.y, spView.w, spView.h].map((n) => +n.toFixed(3)).join(" ");
const f2 = (n) => +Number(n).toFixed(3);

// The whole drawing as SVG markup (also used for printing and the SVG download).
function spDrawing(d, { print = false } = {}) {
  const b = spBounds(d), { w, d: dep } = d.stage, out = [];
  // Grid: 0.5 m light, 1 m darker.
  const gx0 = Math.floor(b.x0), gx1 = Math.ceil(b.x1), gy0 = Math.floor(b.y0), gy1 = Math.ceil(b.y1);
  for (let x = gx0; x <= gx1; x += 0.5) out.push(`<line x1="${x}" y1="${gy0}" x2="${x}" y2="${gy1}" stroke="${Number.isInteger(x) ? "#d2d6dc" : "#eceef1"}" ${SW(1)}/>`);
  for (let y = gy0; y <= gy1; y += 0.5) out.push(`<line x1="${gx0}" y1="${y}" x2="${gx1}" y2="${y}" stroke="${Number.isInteger(y) ? "#d2d6dc" : "#eceef1"}" ${SW(1)}/>`);
  // Stage.
  out.push(`<rect x="0" y="0" width="${w}" height="${dep}" fill="#f4f4f2" stroke="${SP_INK}" ${SW(2.2)}/>`);
  out.push(`<line x1="${w / 2}" y1="-0.25" x2="${w / 2}" y2="${dep + 0.25}" stroke="#9aa0a8" ${SW(1)} stroke-dasharray="8 3 2 3"/>`);
  out.push(spText(w / 2, dep + 0.55, `DOWNSTAGE · ${String(d.stage.front || "Audience").toUpperCase()}`, 0.2, "middle", "#444", 600));
  out.push(spText(w / 2, -0.15, "UPSTAGE", 0.17, "middle", "#777"));
  out.push(spText(-0.15, dep / 2, "STAGE RIGHT", 0.17, "middle", "#777", 400, -90));
  out.push(spText(w + 0.15, dep / 2, "STAGE LEFT", 0.17, "middle", "#777", 400, 90));
  if (d.stage.h) out.push(spText(0.1, dep - 0.12, `Stage height ${spM(d.stage.h)}`, 0.14, "start", "#888"));
  // Overall dimensions at the edge of the drawing.
  out.push(spDim([0, 0], [w, 0], -1, "#333"));
  out.push(spDim([0, 0], [0, dep], 1.95, "#333", true));
  // Ramps and risers under everything else.
  const order = (it) => (["riser", "deck", "ramp", "mat"].includes(it.type) ? 0 : it.type === "text" ? 2 : 1);
  const items = [...d.items].sort((a, c) => order(a) - order(c));
  for (const it of items.filter((i) => order(i) === 0)) out.push(spItem(it, print));
  // Cables.
  for (const c of d.cables) out.push(spCable(d, c, print));
  for (const it of items.filter((i) => order(i) > 0)) out.push(spItem(it, print));
  // Measurements.
  for (const m of d.dims) out.push(spDim(m.a, m.b, 0, spSel?.kind === "dim" && spSel.id === m.id ? "#0a66d8" : "#0b4fa8", false, print ? "" : `data-k="dim" data-id="${m.id}"`));
  if (!print) {
    // Selected item: distances to the stage edges.
    const s = spSel?.kind === "item" ? d.items.find((i) => i.id === spSel.id) : null;
    if (s && spDist && s.type !== "text") {
      const inX = s.x >= 0 && s.x <= w, inY = s.y >= 0 && s.y <= dep;
      if (inY) { const left = s.x <= w / 2; out.push(spDim([left ? 0 : w, s.y], [s.x, s.y], 0, "#c2410c")); }
      if (inX) out.push(spDim([s.x, s.y], [s.x, dep], 0, "#c2410c", true));
    }
    // Cable or measurement being drawn.
    if (spDraft.length) {
      const pts = spHover ? [...spDraft, spHover] : spDraft;
      if (spTool === "cable") {
        const c = CABLE_TYPES[spCableType];
        out.push(`<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${c.colour}" ${SW(c.wide ? 5 : 3)} stroke-dasharray="${c.dash || "1 0"}" opacity=".75"/>`);
        out.push(spText(pts[pts.length - 1][0] + 0.15, pts[pts.length - 1][1] - 0.15, spM(runLength(pts)), 0.18, "start", c.colour, 700));
      } else if (pts.length === 2) out.push(spDim(pts[0], pts[1], 0, "#0b4fa8"));
      pts.forEach((p) => out.push(`<circle cx="${p[0]}" cy="${p[1]}" r="0.06" fill="#0a66d8"/>`));
    }
  }
  return out.join("");
}
const SW = (px) => `stroke-width="${px}" vector-effect="non-scaling-stroke"`;
function spText(x, y, t, size, anchor = "middle", fill = SP_INK, weight = 400, rot = 0) {
  return `<text x="${f2(x)}" y="${f2(y)}" font-size="${size}" font-family="ui-monospace,Menlo,Consolas,monospace" text-anchor="${anchor}" dominant-baseline="middle" fill="${fill}" font-weight="${weight}"${rot ? ` transform="rotate(${rot} ${f2(x)} ${f2(y)})"` : ""}>${esc(t)}</text>`;
}
// A CAD dimension: extension lines, a line with oblique ticks, and the distance written along it.
// `off` pushes the line sideways (perpendicular) from the measured points.
function spDim(a, b, off, col = "#333", vertical = false, attrs = "") {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 0.01) return "";
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, nx = -uy, ny = ux;
  const o = off;
  const A = [a[0] + nx * o, a[1] + ny * o], B = [b[0] + nx * o, b[1] + ny * o];
  const t = 0.09, tick = (p) => `<line x1="${f2(p[0] - (ux + nx) * t)}" y1="${f2(p[1] - (uy + ny) * t)}" x2="${f2(p[0] + (ux + nx) * t)}" y2="${f2(p[1] + (uy + ny) * t)}" stroke="${col}" ${SW(1.6)}/>`;
  let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang <= -90) ang += 180;
  // Write the figure on the upper (or left) side of the line.
  const sx = ny < -1e-9 || (Math.abs(ny) < 1e-9 && nx < 0) ? 1 : -1;
  const mx = (A[0] + B[0]) / 2 + nx * 0.15 * sx, my = (A[1] + B[1]) / 2 + ny * 0.15 * sx;
  const ext = o ? `<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(A[0] + nx * Math.sign(o) * 0.08)}" y2="${f2(A[1] + ny * Math.sign(o) * 0.08)}" stroke="${col}" ${SW(0.8)}/><line x1="${f2(b[0])}" y1="${f2(b[1])}" x2="${f2(B[0] + nx * Math.sign(o) * 0.08)}" y2="${f2(B[1] + ny * Math.sign(o) * 0.08)}" stroke="${col}" ${SW(0.8)}/>` : "";
  const label = spM(len);
  return `<g class="sp-dim" ${attrs}>${ext}<line x1="${f2(A[0])}" y1="${f2(A[1])}" x2="${f2(B[0])}" y2="${f2(B[1])}" stroke="${col}" ${SW(1.1)}/>${tick(A)}${tick(B)}
    ${attrs ? `<line x1="${f2(A[0])}" y1="${f2(A[1])}" x2="${f2(B[0])}" y2="${f2(B[1])}" stroke="transparent" stroke-width="0.25"/>` : ""}
    <rect x="${f2(mx - label.length * 0.06)}" y="${f2(my - 0.11)}" width="${f2(label.length * 0.12)}" height="0.22" fill="#fff" opacity=".85" transform="rotate(${f2(ang)} ${f2(mx)} ${f2(my)})"/>${spText(mx, my, label, 0.17, "middle", col, 700, f2(ang))}</g>`;
}

// One piece of equipment, drawn in its own coordinates then moved and turned into place.
function spItem(it, print, bare = false) {
  const t = STAGE_ITEMS[it.type], w = it.w, h = it.d, x0 = -w / 2, y0 = -h / 2, sel = !print && spSel?.kind === "item" && spSel.id === it.id;
  const S = `stroke="${SP_INK}" ${SW(1.4)}`, rect = (fill = "#fff", extra = "") => `<rect x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}" fill="${fill}" ${S} ${extra}/>`;
  const tagText = (s, size = Math.min(0.2, h * 0.55, (w / Math.max(2, s.length)) * 1.5)) => spText(0, 0, s, f2(size), "middle", SP_INK, 700);
  let g = "";
  switch (t.shape) {
    case "person": {
      const r = Math.min(w, h) / 2;
      g = `<circle r="${f2(r)}" fill="#fff" ${S}/><path d="M ${f2(-r * 0.45)} ${f2(r * 0.95)} L 0 ${f2(r * 1.35)} L ${f2(r * 0.45)} ${f2(r * 0.95)}" fill="none" ${S}/>` + tagText(spInitials(it.label), r * 0.62);
      break;
    }
    case "kit": {
      const c = (cx, cy, r, fill = "#fff") => `<circle cx="${f2(cx * w)}" cy="${f2(cy * h)}" r="${f2(r)}" fill="${fill}" ${S}/>`;
      g = `<rect x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}" fill="none" stroke="#888" ${SW(1)} stroke-dasharray="4 3"/>` +
        c(0, 0.22, 0.28) + c(-0.27, 0.12, 0.17) + c(-0.4, -0.08, 0.16, "#f1f1f1") + c(-0.1, -0.12, 0.14) + c(0.13, -0.12, 0.15) + c(0.33, 0.14, 0.21) + c(-0.33, -0.36, 0.19, "#f7f2d8") + c(0.36, -0.32, 0.22, "#f7f2d8");
      break;
    }
    case "amp":
      g = rect("#fff") + [0.25, 0.5, 0.75].map((k) => `<line x1="${f2(x0 + w * k)}" y1="${f2(y0 + 0.04)}" x2="${f2(x0 + w * k)}" y2="${f2(-y0 - 0.04)}" stroke="#999" ${SW(0.8)}/>`).join("") + `<line x1="${f2(x0)}" y1="${f2(-y0)}" x2="${f2(-x0)}" y2="${f2(-y0)}" stroke="${SP_INK}" ${SW(3)}/>`;
      break;
    case "keyboard":
      g = rect("#fff") + Array.from({ length: 13 }, (_, k) => `<line x1="${f2(x0 + (w * (k + 1)) / 14)}" y1="${f2(y0 + h * 0.45)}" x2="${f2(x0 + (w * (k + 1)) / 14)}" y2="${f2(-y0)}" stroke="#777" ${SW(0.7)}/>`).join("");
      break;
    case "wedge":
      g = `<polygon points="${f2(x0)},${f2(y0)} ${f2(-x0)},${f2(y0)} ${f2(-x0 * 0.68)},${f2(-y0)} ${f2(x0 * 0.68)},${f2(-y0)}" fill="#fff" ${S}/><line x1="${f2(x0 * 0.85)}" y1="${f2(y0 + 0.06)}" x2="${f2(-x0 * 0.85)}" y2="${f2(y0 + 0.06)}" stroke="${SP_INK}" ${SW(2.4)}/>` + (it.mix ? tagText(it.mix.replace(/^mix\s*/i, "M"), 0.15) : "");
      break;
    case "speaker":
      g = rect("#fff") + `<line x1="${f2(x0)}" y1="${f2(y0)}" x2="${f2(-x0)}" y2="${f2(-y0)}" stroke="#888" ${SW(0.8)}/><line x1="${f2(-x0)}" y1="${f2(y0)}" x2="${f2(x0)}" y2="${f2(-y0)}" stroke="#888" ${SW(0.8)}/><line x1="${f2(x0)}" y1="${f2(-y0)}" x2="${f2(-x0)}" y2="${f2(-y0)}" stroke="${SP_INK}" ${SW(3)}/>`;
      break;
    case "box":
      g = rect("#eef2f7") + tagText(t.tag || "");
      break;
    case "small":
      g = rect(it.type === "socket" ? "#ffe9e9" : "#fff") + (t.tag ? tagText(t.tag) : "");
      break;
    case "stand": {
      const r = Math.min(w, h) / 2;
      g = [0, 120, 240].map((a) => `<line x1="0" y1="0" x2="${f2(r * Math.cos(((a + 90) * Math.PI) / 180))}" y2="${f2(r * Math.sin(((a + 90) * Math.PI) / 180))}" stroke="${SP_INK}" ${SW(1.2)}/>`).join("") + `<circle r="${f2(r * 0.28)}" fill="#fff" ${S}/>` + (it.type === "micstand" ? `<line x1="0" y1="0" x2="0" y2="${f2(r * 1.4)}" stroke="${SP_INK}" ${SW(1.8)}/><circle cy="${f2(r * 1.5)}" r="${f2(r * 0.16)}" fill="${SP_INK}"/>` : "");
      break;
    }
    case "ramp": {
      const lines = [];
      for (let k = -h; k < w; k += 0.12) lines.push(`<line x1="${f2(x0 + Math.max(0, k))}" y1="${f2(y0 + Math.max(0, -k))}" x2="${f2(x0 + Math.min(w, k + h))}" y2="${f2(y0 + Math.min(h, h - (k + h - Math.min(w, k + h))))}" stroke="#b48a00" ${SW(0.7)}/>`);
      g = `<defs><clipPath id="spc${it.id}"><rect x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}"/></clipPath></defs>` + rect("#fff4c2") + `<g clip-path="url(#spc${it.id})">${lines.join("")}</g>` + rect("none");
      break;
    }
    case "riser":
      g = `<rect x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}" fill="#e9e9e6" stroke="${SP_INK}" ${SW(1.4)} stroke-dasharray="7 3"/>`;
      break;
    case "steps":
      g = rect("#fff") + [1, 2, 3].map((k) => `<line x1="${f2(x0)}" y1="${f2(y0 + (h * k) / 4)}" x2="${f2(-x0)}" y2="${f2(y0 + (h * k) / 4)}" stroke="${SP_INK}" ${SW(1)}/>`).join("");
      break;
    case "lectern":
      g = `<polygon points="${f2(x0 * 0.75)},${f2(y0)} ${f2(-x0 * 0.75)},${f2(y0)} ${f2(-x0)},${f2(-y0)} ${f2(x0)},${f2(-y0)}" fill="#fff" ${S}/>`;
      break;
    case "table":
      g = rect("#fff");
      break;
    case "screen":
      g = rect("#dfe3e8") + `<line x1="${f2(x0)}" y1="${f2(-y0)}" x2="${f2(-x0)}" y2="${f2(-y0)}" stroke="${SP_INK}" ${SW(3)}/>`;
      break;
    case "truss": {
      const n = Math.max(2, Math.round(w / 0.5)), pts = Array.from({ length: n + 1 }, (_, k) => `${f2(x0 + (w * k) / n)},${f2(k % 2 ? -y0 : y0)}`).join(" ");
      g = rect("#fff") + `<polyline points="${pts}" fill="none" stroke="#777" ${SW(0.8)}/>`;
      break;
    }
    case "light":
      g = `<circle r="${f2(Math.min(w, h) / 2)}" fill="#fff" ${S}/><line x1="0" y1="0" x2="0" y2="${f2(h * 1.1)}" stroke="${SP_INK}" ${SW(1.2)}/>`;
      break;
    case "text":
      g = `<rect x="${f2(x0)}" y="${f2(y0)}" width="${f2(w)}" height="${f2(h)}" fill="transparent"/>` + spText(0, 0, it.label, 0.24, "middle", SP_INK, 700);
      break;
  }
  const extent = t.shape === "text" ? 0 : spExtent(it);
  const quiet = SP_QUIET.includes(it.type) && it.label === t.label;
  const lines = t.shape === "text" || bare ? [] : [quiet ? "" : it.label, it.who, [it.ch && "Ch " + it.ch, it.mix && t.shape !== "wedge" && it.mix].filter(Boolean).join(" · ")].filter(Boolean);
  const labels = lines.map((l, i) => spText(it.x, it.y + extent + 0.2 + i * 0.21, l, i ? 0.16 : 0.19, "middle", i ? "#444" : SP_INK, i ? 400 : 600)).join("");
  const box = sel ? `<rect x="${f2(x0 - 0.06)}" y="${f2(y0 - 0.06)}" width="${f2(w + 0.12)}" height="${f2(h + 0.12)}" fill="none" stroke="#0a66d8" ${SW(1.5)} stroke-dasharray="5 3"/>` : "";
  return `<g ${print ? "" : `data-k="item" data-id="${it.id}" class="sp-it"`}><g transform="translate(${f2(it.x)} ${f2(it.y)}) rotate(${it.rot})">${g}${box}</g>${labels}</g>`;
}
// Half the height of an item as drawn after turning, so labels sit just below it.
function spExtent(it) {
  const r = (it.rot * Math.PI) / 180;
  return (Math.abs(it.w * Math.sin(r)) + Math.abs(it.d * Math.cos(r))) / 2;
}
const spInitials = (s) => { const w = String(s || "").split(/\s+/).filter(Boolean); return (w.length > 1 ? w.map((x) => x[0]).join("") : String(s || "?").slice(0, 3)).slice(0, 3).toUpperCase(); };
function spCable(d, c, print) {
  const t = CABLE_TYPES[c.type], sel = !print && spSel?.kind === "cable" && spSel.id === c.id, pts = c.points.map((p) => p.join(",")).join(" ");
  // Label on the longest straight.
  let li = 1, ll = 0;
  c.points.forEach((p, i) => { if (i && dist(c.points[i - 1], p) > ll) { ll = dist(c.points[i - 1], p); li = i; } });
  const a = c.points[li - 1], b = c.points[li], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  const need = cableNeeded(c), label = `${c.label ? c.label + " · " : ""}${stockLength(c.type, need).text}`;
  const handles = sel ? c.points.map((p, i) => `<circle data-k="h" data-id="${c.id}" data-i="${i}" cx="${p[0]}" cy="${p[1]}" r="0.11" fill="#fff" stroke="#0a66d8" ${SW(2)} class="sp-handle"/>`).join("") : "";
  return `<g ${print ? "" : `data-k="cable" data-id="${c.id}" class="sp-cable"`}>
    ${print ? "" : `<polyline points="${pts}" fill="none" stroke="transparent" stroke-width="0.3" stroke-linejoin="round"/>`}
    ${sel ? `<polyline points="${pts}" fill="none" stroke="#0a66d8" ${SW(t.wide ? 10 : 8)} opacity=".25" stroke-linejoin="round"/>` : ""}
    <polyline points="${pts}" fill="none" stroke="${t.colour}" ${SW(t.wide ? 5 : 2.6)} stroke-dasharray="${t.dash || "1 0"}" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${c.points[0][0]}" cy="${c.points[0][1]}" r="0.06" fill="${t.colour}"/><circle cx="${c.points[c.points.length - 1][0]}" cy="${c.points[c.points.length - 1][1]}" r="0.06" fill="${t.colour}"/>
    <g transform="rotate(${f2(ang)} ${f2(mx)} ${f2(my)})"><rect x="${f2(mx - label.length * 0.048)}" y="${f2(my - 0.27)}" width="${f2(label.length * 0.096)}" height="0.19" fill="#fff" opacity=".9"/>${spText(mx, my - 0.175, label, 0.14, "middle", t.colour, 700)}</g>${handles}</g>`;
}
// Small picture for the palette buttons.
function spIcon(k) {
  const t = STAGE_ITEMS[k], s = Math.max(t.w, t.d), it = { id: 0, type: k, x: 0, y: 0, w: t.w, d: t.d, rot: 0, label: k === "text" ? "Aa" : t.label, who: "", ch: "", mix: "" };
  return `<svg viewBox="${f2(-s / 2 - 0.08)} ${f2(-s / 2 - 0.08)} ${f2(s + 0.16)} ${f2(s + 0.16)}" width="22" height="22" aria-hidden="true">${spItem(it, true, true)}</svg>`;
}

// ---------- Side panel ----------
function spSide(d) {
  const ed = spEditable(), dis = ed ? "" : "disabled";
  const num = (label, key, val, step = 0.05, fn = "spSetItem") => `<label><span class="muted">${label}</span><input class="field" type="number" step="${step}" value="${val}" ${dis} onchange="${fn}('${key}',this.value)"></label>`;
  const txt = (label, key, val, ph = "", fn = "spSetItem") => `<label><span class="muted">${label}</span><input class="field" value="${esc(val || "")}" placeholder="${esc(ph)}" ${dis} onchange="${fn}('${key}',this.value)"></label>`;
  if (spSel?.kind === "item") {
    const it = d.items.find((i) => i.id === spSel.id);
    if (it) {
      const t = STAGE_ITEMS[it.type], pl = placement(d, it);
      return `<h3>${esc(t.label)}</h3>
        ${txt(it.type === "text" ? "Text" : "Label", "label", it.label)}
        ${it.type === "text" ? "" : txt(t.shape === "person" ? "Name" : "Who it's for", "who", it.who, t.shape === "person" ? "e.g. Dan" : "")}
        ${it.type === "text" ? "" : txt("Mixer channel(s)", "ch", it.ch, "e.g. 3 or 12-13")}
        ${t.mix ? txt("Monitor mix", "mix", it.mix, "e.g. Mix 1") : ""}
        ${it.type === "text" ? "" : `<label class="sp-check"><input type="checkbox" ${it.power ? "checked" : ""} ${dis} onchange="spSetItem('power',this.checked)"> Needs power</label>`}
        ${txt("Note", "note", it.note)}
        <div class="sp-grid2">${num("Across (m)", "x", it.x)}${num("Back to front (m)", "y", it.y)}${num("Width (m)", "w", it.w)}${num("Depth (m)", "d", it.d)}${num("Rotation (°)", "rot", it.rot, 15)}</div>
        ${it.x >= 0 && it.x <= d.stage.w && it.y >= 0 && it.y <= d.stage.d ? `<p class="hint">Centre is ${spM(pl.fromSR)} from the stage-right edge, ${spM(pl.fromSL)} from stage left, ${spM(pl.fromFront)} from the front and ${spM(Math.abs(pl.fromCentre))} ${pl.fromCentre < 0 ? "SR" : "SL"} of centre.</p>` : `<p class="hint">Off the stage.</p>`}
        ${ed ? `<div class="toolbar"><button class="btn small secondary" onclick="spRotate(90)">Rotate 90°</button><button class="btn small secondary" onclick="spDuplicate()">Duplicate</button><button class="btn small danger" onclick="spDelete()">Delete</button></div>` : ""}`;
    }
  }
  if (spSel?.kind === "cable") {
    const c = d.cables.find((x) => x.id === spSel.id);
    if (c) {
      const s = cableSchedule(d).find((x) => x.id === c.id);
      return `<h3>Cable run</h3>
        <label><span class="muted">Type</span><select class="field" ${dis} onchange="spSetCable('type',this.value)">${Object.entries(CABLE_TYPES).map(([k, t]) => `<option value="${k}" ${k === c.type ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></label>
        ${txt("Label", "label", c.label, "e.g. Lead vocal", "spSetCable")}
        ${num("Extra for drops at the ends (m)", "extra", c.extra, 0.5, "spSetCable")}
        ${txt("Note", "note", c.note, "", "spSetCable")}
        <p class="hint">From <b>${esc(s.from || "open end")}</b> to <b>${esc(s.to || "open end")}</b>.<br>Run on the plan ${spM(s.run)}, plus 10% for dressing and the drops: <b>${spM(s.need)}</b> needed. Take <b>${esc(s.stock.text)}</b>.${s.ramps ? ` Crosses ${s.ramps} ramp${s.ramps > 1 ? "s" : ""}.` : ""}</p>
        <p class="hint">Drag the blue points to move the bends.</p>
        ${ed ? `<div class="toolbar"><button class="btn small danger" onclick="spDelete()">Delete cable</button></div>` : ""}`;
    }
  }
  if (spSel?.kind === "dim") {
    const m = d.dims.find((x) => x.id === spSel.id);
    if (m) return `<h3>Measurement</h3><p><b>${spM(dist(m.a, m.b))}</b></p>${ed ? `<div class="toolbar"><button class="btn small danger" onclick="spDelete()">Delete</button></div>` : ""}`;
  }
  const st = (label, key, val, step = 0.1) => `<label><span class="muted">${label}</span><input class="field" type="number" step="${step}" value="${val}" ${dis} onchange="spSetStage('${key}',this.value)"></label>`;
  const info = (label, key, val, type = "text") => `<label><span class="muted">${label}</span><input class="field" type="${type}" value="${esc(val || "")}" ${dis} onchange="spChange(d=>d['${key}']=this.value)"></label>`;
  return `<h3>Stage</h3>
    <label><span class="muted">Size</span><select class="field" ${dis} onchange="if(this.value){const [w,h]=this.value.split('x');spChange(d=>{d.stage.w=Number(w);d.stage.d=Number(h)});spView=spFitView(spPlot());render()}"><option value="">Choose a size…</option>${STAGE_SIZES.map((s) => `<option value="${s.w}x${s.d}">${esc(s.label)}</option>`).join("")}</select></label>
    <div class="sp-grid2">${st("Width (m)", "w", d.stage.w)}${st("Depth (m)", "d", d.stage.d)}${st("Height (m)", "h", d.stage.h, 0.05)}</div>
    <label><span class="muted">Front of stage faces</span><input class="field" value="${esc(d.stage.front)}" ${dis} onchange="spSetStage('front',this.value)"></label>
    <div class="sp-grid2">${info("Venue", "venue", d.venue)}${info("Date", "date", d.date, "date")}${info("Drawn by", "drawnBy", d.drawnBy)}${info("Revision", "rev", d.rev)}</div>
    <label><span class="muted">Notes on the plot</span><textarea class="field" rows="3" ${dis} onchange="spChange(d=>d.notes=this.value.slice(0,2000))">${esc(d.notes || "")}</textarea></label>
    <h3>Cable key</h3><div class="sp-key">${Object.values(CABLE_TYPES).map((t) => `<div><svg width="34" height="10"><line x1="2" y1="5" x2="32" y2="5" stroke="${t.colour}" stroke-width="${t.wide ? 5 : 3}" stroke-dasharray="${t.dash || "1 0"}"/></svg>${esc(t.label)}</div>`).join("")}</div>
    <p class="hint">Click something on the plan to edit it. Add equipment from the list on the left; it lands centre stage.</p>`;
}

// ---------- Schedules ----------
function spTables(d) {
  const sch = cableSchedule(d), tot = cableTotals(d), ins = inputList(d), mons = monitorList(d), pw = powerList(d);
  const ramps = d.items.filter((i) => i.type === "ramp" || i.type === "mat");
  const table = (head, rows) => `<div class="sp-scroll"><table class="sp-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  const td = (...c) => `<tr>${c.map((x) => `<td>${x}</td>`).join("")}</tr>`;
  const parts = [];
  if (sch.length) {
    parts.push(`<div class="sp-full"><h3>Cable runs</h3>${table(["#", "Cable", "Type", "From", "To", "Run", "Needed", "Take"], sch.map((s, i) => td(i + 1, esc(s.label || "—"), `<span class="sp-sw" style="background:${CABLE_TYPES[s.type].colour}"></span>${esc(s.typeLabel)}`, esc(s.from || "—"), esc(s.to || "—"), spM(s.run), spM(s.need), `<b>${esc(s.stock.text)}</b>${s.ramps ? " · " + s.ramps + " ramp" + (s.ramps > 1 ? "s" : "") : ""}`)))}</div>`);
    parts.push(`<div><h3>Cables to pack</h3>${table(["Type", "Length", "Qty"], tot.map((t) => td(esc(t.typeLabel), fmtM(t.length), `<b>${t.count}</b>`)))}${ramps.length ? `<p class="hint">Plus ${ramps.length} cable ramp${ramps.length > 1 ? "s" : ""} / mat${ramps.length > 1 ? "s" : ""}.</p>` : ""}</div>`);
  }
  if (ins.length) parts.push(`<div><h3>Inputs</h3>${table(["Ch", "Source", "Who", "Note"], ins.map((x) => td(`<b>${esc(x.ch)}</b>`, esc(x.what), esc(x.who || ""), esc(x.note || ""))))}</div>`);
  if (mons.length) parts.push(`<div><h3>Monitors</h3>${table(["Monitor", "Mix", "For", "Note"], mons.map((x) => td(esc(x.what), esc(x.mix || "—"), esc(x.who || ""), esc(x.note || ""))))}</div>`);
  if (pw.length) parts.push(`<div><h3>Power</h3>${table(["Needs power", "Nearest feed", "Distance"], pw.map((x) => td(esc(x.what), esc(x.from || "No distro on the plan"), x.distance == null ? "—" : spM(x.distance))))}</div>`);
  return parts.length ? `<div class="sp-tables">${parts.join("")}</div>` : `<p class="hint">Cable runs, the input list, monitor mixes and power show here as you draw.</p>`;
}

// ---------- Editing ----------
function spChange(fn, { redraw = false } = {}) {
  const d = spPlot();
  if (!d || !spEditable()) return;
  spHist.push(JSON.stringify(cleanStage(d)) + "\u0000" + d.name);
  if (spHist.length > 40) spHist.shift();
  fn(d);
  Object.assign(d, cleanStage(d));
  sdTouch(d);
  if (redraw) spRedraw(true);
  else render();
}
function spUndo() {
  const d = spPlot(), last = spHist.pop();
  if (!d || !last) return;
  const [json, name] = last.split("\u0000");
  Object.assign(d, JSON.parse(json), { name });
  if (spSel && !(spSel.kind === "item" ? d.items : spSel.kind === "cable" ? d.cables : d.dims).some((x) => x.id === spSel.id)) spSel = null;
  sdTouch(d);
  render();
}
function spRedraw(all = false) {
  const d = spPlot(), svg = $("spSvg");
  if (!d || !svg) return;
  svg.setAttribute("viewBox", spVB());
  svg.innerHTML = spDrawing(d);
  if (all) {
    const side = $("spSide"), tables = $("spTables");
    if (side) side.innerHTML = spSide(d);
    if (tables) tables.innerHTML = spTables(d);
  }
}
const spNewId = (d) => Math.max(0, ...d.items.map((i) => i.id), ...d.cables.map((c) => c.id), ...d.dims.map((m) => m.id)) + 1;
function spAdd(type) {
  const d = spPlot();
  if (!d) return;
  const t = STAGE_ITEMS[type], id = spNewId(d);
  // Land centre stage, stepping sideways if something is already there.
  let x = d.stage.w / 2, y = d.stage.d / 2;
  for (let k = 0; k < 12 && d.items.some((i) => Math.abs(i.x - x) < 0.3 && Math.abs(i.y - y) < 0.3); k++) x += 0.5;
  spTool = "select";
  spDraft = [];
  spChange((p) => p.items.push({ id, type, x, y, w: t.w, d: t.d, rot: 0, label: t.label }));
  spSel = { kind: "item", id };
  spRedraw(true);
}
function spSetItem(key, val) {
  spChange((d) => {
    const it = d.items.find((i) => i.id === spSel?.id);
    if (!it) return;
    it[key] = ["x", "y", "w", "d", "rot"].includes(key) ? Number(val) : val;
  });
}
function spSetCable(key, val) {
  spChange((d) => {
    const c = d.cables.find((i) => i.id === spSel?.id);
    if (c) c[key] = key === "extra" ? Number(val) : val;
  });
}
function spSetStage(key, val) {
  spChange((d) => (d.stage[key] = key === "front" ? val : Number(val)));
}
function spLinkJob(id) {
  spChange((d) => {
    d.jobId = id;
    const j = db.jobs.find((x) => String(x.id) === String(id));
    if (j) { if (!d.venue) d.venue = j.venue || ""; if (!d.date) d.date = String(j.start || "").slice(0, 10); }
  });
}
function spRotate(deg) {
  spChange((d) => { const it = d.items.find((i) => i.id === spSel?.id); if (it) it.rot = (it.rot + deg + 360) % 360; }, { redraw: true });
}
function spDuplicate() {
  const d = spPlot(), it = d?.items.find((i) => i.id === spSel?.id);
  if (!it) return;
  const id = spNewId(d);
  spChange((p) => p.items.push({ ...it, id, x: it.x + 0.5, y: it.y + 0.3 }), { redraw: true });
  spSel = { kind: "item", id };
  spRedraw(true);
}
function spDelete() {
  if (!spSel) return;
  const s = spSel;
  spSel = null;
  spChange((d) => {
    if (s.kind === "item") d.items = d.items.filter((i) => i.id !== s.id);
    if (s.kind === "cable") d.cables = d.cables.filter((i) => i.id !== s.id);
    if (s.kind === "dim") d.dims = d.dims.filter((i) => i.id !== s.id);
  });
}
function spSetTool(t) {
  spTool = t;
  spDraft = [];
  spHover = null;
  if (t !== "select") spSel = null;
  render();
}
function spFinish() {
  const pts = spDraft;
  spDraft = [];
  if (spTool === "cable" && pts.length >= 2) {
    const d = spPlot(), id = spNewId(d), from = itemAt(d, pts[0]), to = itemAt(d, pts[pts.length - 1]);
    const label = spCableType === "power" || spCableType === "power32" ? to?.label || "" : spCableType === "speaker" ? to?.label || "" : from?.label || to?.label || "";
    spChange((p) => p.cables.push({ id, type: spCableType, points: pts, label, extra: spCableType === "multicore" ? 3 : 1 }));
    spSel = { kind: "cable", id };
    spTool = "select";
    render();
  } else render();
}
function spCancel() {
  spDraft = [];
  spHover = null;
  render();
}

// ---------- Pointer ----------
function spPoint(e) {
  const svg = $("spSvg"), pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  return [p.x, p.y];
}
const spSnapV = (v, e) => (spSnap && !e?.altKey ? Math.round(v / spSnap) * spSnap : v);
// Snap a drawing point to the centre of equipment nearby, otherwise to the grid.
function spSnapPoint(p, e) {
  const d = spPlot();
  if (!e?.altKey) for (const it of d.items) if (it.type !== "text" && Math.hypot(it.x - p[0], it.y - p[1]) < Math.max(0.25, Math.min(it.w, it.d) / 2)) return [it.x, it.y];
  return [+spSnapV(p[0], e).toFixed(2), +spSnapV(p[1], e).toFixed(2)];
}
function spDown(e) {
  const d = spPlot();
  if (!d || e.button > 0) return;
  const p = spPoint(e), hit = e.target.closest("[data-k]"), ed = spEditable();
  if (spTool !== "select" && ed) {
    const q = spSnapPoint(p, e);
    if (spTool === "dim" && spDraft.length === 1) {
      const a = spDraft[0];
      spDraft = [];
      spChange((x) => x.dims.push({ id: spNewId(x), a, b: q }));
      return;
    }
    if (!spDraft.length || dist(spDraft[spDraft.length - 1], q) > 0.01) spDraft.push(q);
    spRedraw();
    $("spSvg").parentElement.querySelector(".sp-hint").innerHTML = spHintText();
    return;
  }
  e.target.setPointerCapture?.(e.pointerId);
  if (hit) {
    const kind = hit.dataset.k, id = Number(hit.dataset.id);
    if (kind === "h") { spSel = { kind: "cable", id }; spDrag = ed ? { kind: "h", id, i: Number(hit.dataset.i), moved: false } : null; return; }
    spSel = { kind, id };
    if (kind === "item" && ed) { const it = d.items.find((i) => i.id === id); spDrag = { kind: "item", id, off: [p[0] - it.x, p[1] - it.y], moved: false }; }
    spRedraw(true);
    return;
  }
  if (spSel) { spSel = null; spRedraw(true); }
  spDrag = { kind: "pan", sx: e.clientX, sy: e.clientY, view: { ...spView } };
}
function spMove(e) {
  const d = spPlot();
  if (!d) return;
  if (spTool !== "select" && spDraft.length) { spHover = spSnapPoint(spPoint(e), e); spRedraw(); return; }
  if (!spDrag) return;
  if (spDrag.kind === "pan") {
    const svg = $("spSvg"), k = spView.w / svg.clientWidth;
    spView = { ...spDrag.view, x: spDrag.view.x - (e.clientX - spDrag.sx) * Math.max(k, spView.h / svg.clientHeight), y: spDrag.view.y - (e.clientY - spDrag.sy) * Math.max(k, spView.h / svg.clientHeight) };
    spRedraw();
    return;
  }
  const p = spPoint(e);
  if (!spDrag.moved) { spHist.push(JSON.stringify(cleanStage(d)) + "\u0000" + d.name); spDrag.moved = true; }
  if (spDrag.kind === "item") {
    const it = d.items.find((i) => i.id === spDrag.id);
    if (it) { it.x = +spSnapV(p[0] - spDrag.off[0], e).toFixed(2); it.y = +spSnapV(p[1] - spDrag.off[1], e).toFixed(2); }
  } else if (spDrag.kind === "h") {
    const c = d.cables.find((x) => x.id === spDrag.id);
    if (c) c.points[spDrag.i] = spSnapPoint(p, e);
  }
  spRedraw();
}
function spUp() {
  const d = spPlot(), drag = spDrag;
  spDrag = null;
  if (d && drag?.moved) { Object.assign(d, cleanStage(d)); sdTouch(d); spRedraw(true); }
}
function spDbl(e) {
  if (spTool === "cable" && spDraft.length >= 2) { e.preventDefault(); spFinish(); }
}
function spWheel(e) {
  e.preventDefault();
  const p = spPoint(e), k = e.deltaY > 0 ? 1.12 : 1 / 1.12;
  spZoom(k, p);
}
function spZoom(k, at) {
  const c = at || [spView.x + spView.w / 2, spView.y + spView.h / 2];
  const w = Math.min(300, Math.max(1.5, spView.w * k)), h = (spView.h * w) / spView.w;
  spView = { x: c[0] - ((c[0] - spView.x) * w) / spView.w, y: c[1] - ((c[1] - spView.y) * h) / spView.h, w, h };
  spRedraw();
}
document.addEventListener("keydown", (e) => {
  const d = typeof spPlot === "function" && tab === "Show Designer" ? spPlot() : null;
  if (!d || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !spEditable()) return;
  if (e.key === "Escape") { if (spDraft.length) spCancel(); else if (spSel) { spSel = null; spRedraw(true); } return; }
  if (e.key === "Enter" && spDraft.length) { e.preventDefault(); spFinish(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); spUndo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && spSel?.kind === "item") { e.preventDefault(); spDuplicate(); return; }
  if (!spSel) return;
  if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); spDelete(); return; }
  if (spSel.kind !== "item") return;
  if (e.key.toLowerCase() === "r") { e.preventDefault(); spRotate(e.shiftKey ? -15 : 90); return; }
  const step = e.shiftKey ? 0.5 : 0.1, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (mv) { e.preventDefault(); spChange((p) => { const it = p.items.find((i) => i.id === spSel.id); if (it) { it.x = +(it.x + mv[0]).toFixed(2); it.y = +(it.y + mv[1]).toFixed(2); } }, { redraw: true }); }
});

// ---------- Print and download ----------
// What the printout and SVG show: the stage and everything within 4 m of it. Things further out (usually
// FOH) are listed in the title block with their distance instead, so the stage stays big on the page.
function spPrintBounds(d) {
  const near = (it) => it.x > -4 && it.x < d.stage.w + 4 && it.y > -4 && it.y < d.stage.d + 4;
  const b = spBounds({ ...d, items: d.items.filter(near), cables: [], dims: d.dims.filter((m) => [m.a, m.b].every(([x, y]) => near({ x, y }))) });
  const off = d.items.filter((it) => !near(it) && it.type !== "text").map((it) => {
    const front = it.y - d.stage.d, side = it.x - d.stage.w / 2;
    return `${it.label}: ${front > 0 ? spM(front) + " in front of the stage" : spM(-it.y) + " behind the stage"}${Math.abs(side) > 0.25 ? ", " + spM(Math.abs(side)) + (side < 0 ? " to house left of centre" : " to house right of centre") : ", on the centre line"}`;
  });
  return { b, off };
}
function spSvgFile(d) {
  const { b } = spPrintBounds(d);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f2(b.x0)} ${f2(b.y0)} ${f2(b.x1 - b.x0)} ${f2(b.y1 - b.y0)}" width="${Math.round((b.x1 - b.x0) * 60)}" height="${Math.round((b.y1 - b.y0) * 60)}"><rect x="${f2(b.x0)}" y="${f2(b.y0)}" width="${f2(b.x1 - b.x0)}" height="${f2(b.y1 - b.y0)}" fill="#fff"/>${spDrawing(d, { print: true })}</svg>`;
}
function spDownloadSvg() {
  const d = spPlot();
  if (!d) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([spSvgFile(d)], { type: "image/svg+xml" }));
  a.download = (d.name || "Stage plot").replace(/[^\w .-]+/g, "").trim() + ".svg";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function spPrint() {
  const d = spPlot();
  if (!d) return;
  const w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups to print the stage plot.");
  const job = db.jobs.find((j) => String(j.id) === String(d.jobId));
  const fmt = (s) => (s ? new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  const tb = [["Project", d.name], ["Job", job?.title || ""], ["Client", job?.client || ""], ["Venue", d.venue || job?.venue || ""], ["Date", fmt(d.date)], ["Stage", `${spM(d.stage.w)} wide × ${spM(d.stage.d)} deep${d.stage.h ? " × " + spM(d.stage.h) + " high" : ""}`], ["Scale", "Grid 1 m (fine 0.5 m)"], ["Drawn by", d.drawnBy || ""], ["Revision", d.rev || "A"]];
  const key = Object.entries(CABLE_TYPES).filter(([k]) => d.cables.some((c) => c.type === k)).map(([, t]) => `<div><svg width="30" height="10"><line x1="1" y1="5" x2="29" y2="5" stroke="${t.colour}" stroke-width="${t.wide ? 5 : 3}" stroke-dasharray="${t.dash || "1 0"}"/></svg> ${esc(t.label)}</div>`).join("");
  const css = `${SD_SHEET_CSS}@page{size:A4 landscape;margin:8mm}body{margin:0}.sheet{display:grid;grid-template-columns:1fr 62mm;gap:4mm;height:186mm;border:1.5px solid #111}
    .plan{padding:3mm;display:flex;align-items:center;justify-content:center;overflow:hidden}.plan svg{width:100%;height:100%}.tb{border-left:1.5px solid #111;display:flex;flex-direction:column;font-size:11px}
    .tb img{max-width:52mm;max-height:20mm;margin:3mm auto 2mm;display:block}.tb .r{border-top:1px solid #111;padding:1.6mm 2.5mm}.tb .r b{display:block;font-size:8.5px;color:#666;font-weight:normal;text-transform:uppercase;letter-spacing:.04em}
    .tb .key{border-top:1px solid #111;padding:2mm 2.5mm;font-size:10px;flex:1}.tb .key div{margin:1px 0}.notes{font-size:10px;white-space:pre-wrap}
    .sp-table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}.sp-table th,.sp-table td{border:1px solid #999;padding:3px 5px;text-align:left}.sp-table th{background:#e8e8e8}
    .sp-sw{display:inline-block;width:10px;height:10px;margin-right:4px;vertical-align:-1px}.sp-tables{columns:2;column-gap:10mm}.sp-tables>div{break-inside:avoid}.sp-tables .sp-full{column-span:all}h3{font-size:13px;margin:8px 0 4px}.hint{font-size:10px;color:#555}
    .p2{page-break-before:always}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.name)}</title><style>${css}</style></head><body>
    <div class="sheet"><div class="plan">${spSvgFile(d)}</div><div class="tb"><img src="${esc(sdLogoUrl())}" alt="">
      <div class="r" style="font-size:14px;font-weight:700;text-transform:uppercase">Stage plot</div>
      ${tb.filter(([, v]) => v).map(([k, v]) => `<div class="r"><b>${k}</b>${esc(v)}</div>`).join("")}
      ${spPrintBounds(d).off.length ? `<div class="r"><b>Off the drawing</b>${spPrintBounds(d).off.map(esc).join("<br>")}</div>` : ""}
      <div class="key"><b style="font-size:8.5px;color:#666;text-transform:uppercase">Cable key</b>${key || "<div>No cables drawn</div>"}${d.notes ? `<div class="notes" style="margin-top:6px">${esc(d.notes)}</div>` : ""}</div></div></div>
    <div class="p2">${sdDocHead(d.name + " · schedules", esc([job?.title, d.venue, fmt(d.date)].filter(Boolean).join(" · ")))}${spTables(d)}</div>
    <script>window.onload=()=>print()<\/script></body></html>`;
  w.document.write(html);
  w.document.close();
}
