// Show Designer: plan a lighting rig (looks and chases, previewed on a stage picture, exported as a
// QLC+ workspace) or a mixing desk channel list (scribble strips, CSV, printed sheet, X32/M32 scene).
// An AI helper explains things and can build or change the design. Data shapes live in showfile.js.
let sdId = null,
  sdTab = "rig",
  sdScene = null,
  sdChase = null,
  sdLive = {}, // fixture id -> look currently shown on the stage picture
  sdAnim = null, // running chase or fade
  sdBusy = false,
  sdDrag = null,
  sdUndo = null; // design before the last AI change
const sdChats = {}; // design id -> [{who, text}] for this visit only

const sdDesign = () => db.shows.find((s) => s.id === sdId);
const sdCanEdit = () => canWrite("shows");
const sdNextId = (list) => list.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1;
const sdJobName = (id) => db.jobs.find((j) => String(j.id) === String(id))?.title || "";

function showDesigner() {
  const d = sdDesign();
  if (!d) {
    sdStop();
    return sdList();
  }
  return d.kind === "stage" ? stagePlotPage(d) : d.kind === "mixer" ? sdMixerPage(d) : sdLightingPage(d);
}

// ---------- List of designs ----------
function sdList() {
  const list = [...db.shows].sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));
  const add = sdCanEdit()
    ? `<details class="sd-new" ${phoneHQ() ? "" : "open"}><summary class="btn">+ New design</summary><div class="toolbar">
        <button class="btn" onclick="sdNew('lighting')">New lighting design</button>
        <button class="btn secondary" onclick="sdNew('lighting','starter')">Lighting starter rig</button>
        <button class="btn" onclick="sdNew('mixer')">New show sheet</button>
        <button class="btn secondary" onclick="sdNew('mixer','band')">Show sheet: band</button>
        <button class="btn secondary" onclick="sdNew('mixer','talk')">Show sheet: conference</button>
        <button class="btn ghost" onclick="sdMixPrint(true)">Print a blank show sheet</button>
        <button class="btn" onclick="sdNew('stage')">New stage plot</button>
        <button class="btn secondary" onclick="sdNew('stage','band')">Stage plot: band</button>
        <button class="btn secondary" onclick="sdNew('stage','talk')">Stage plot: conference</button>
      </div></details>`
    : "";
  return panel(
    phoneHQ() ? "Your shows" : "Show designs",
    add +
      (list.length
        ? `<div class="sd-list">` + list
            .map((s) =>
              row(
                `<b>${esc(s.name)}</b><div class="muted">${s.kind === "stage" ? "Stage plot · " + esc(fmtM(s.stage?.w || 0)) + " × " + esc(fmtM(s.stage?.d || 0)) + " · " + (s.items || []).length + " items · " + (s.cables || []).length + " cable runs" : s.kind === "mixer" ? "Show sheet · " + esc(DESKS[s.desk]?.label || "") + " · " + (s.channels || []).filter((c) => c.name).length + " inputs named" : "Lighting · " + (s.fixtures || []).length + " fixtures · " + (s.scenes || []).length + " looks · " + (s.chases || []).length + " chases"}${s.jobId && sdJobName(s.jobId) ? " · " + esc(sdJobName(s.jobId)) : ""}</div>`,
                `<button class="btn small" onclick="sdOpen(${s.id})">Open</button>${sdCanEdit() ? ` <button class="btn small ghost" onclick="sdCopy(${s.id})">Duplicate</button> <button class="btn small danger" onclick="sdDelete(${s.id})">Delete</button>` : ""}`,
              ),
            )
            .join("") + "</div>"
        : `<div class="empty">No show designs yet. Start a lighting design for QLC+, or a channel list for a mixing desk such as the SQ-5. The AI helper inside each design can build it for you from a description.</div>`),
  );
}
function sdOpen(id) {
  sdStop();
  sdId = id;
  sdTab = "rig";
  sdUndo = null;
  const d = sdDesign();
  sdScene = d?.scenes?.[0]?.id ?? null;
  sdChase = d?.chases?.[0]?.id ?? null;
  sdLive = d?.kind === "lighting" && sdScene != null ? sdSceneLooks(d, sdScene) : {};
  render();
}
function sdBack() {
  sdStop();
  sdId = null;
  render();
}
function sdTouch(d) {
  d.updated = new Date().toISOString();
  save();
}
function sdNew(kind, template) {
  const id = uid();
  const base = { id, kind, name: kind === "mixer" ? "New show sheet" : "New lighting design", jobId: "", notes: "", updated: new Date().toISOString() };
  let d;
  if (kind === "stage") d = { ...base, name: template === "band" ? "Band stage plot" : template === "talk" ? "Conference stage plot" : "New stage plot", ...starterPlot(template) };
  else if (kind === "mixer") d = { ...base, venue: "", date: "", engineer: "", ...padSheet(template === "band" ? SD_BAND : template === "talk" ? SD_TALK : { desk: "SQ5" }) };
  else d = { ...base, ...cleanLighting(template === "starter" ? sdStarterRig() : {}) };
  if (template === "band" && kind === "mixer") d.name = "Band show sheet";
  if (template === "talk" && kind === "mixer") d.name = "Conference show sheet";
  if (template === "starter") d.name = "Starter rig";
  db.shows.push(d);
  save();
  sdOpen(id);
}
function sdCopy(id) {
  const s = db.shows.find((x) => x.id === id);
  if (!s) return;
  db.shows.push({ ...JSON.parse(JSON.stringify(s)), id: uid(), name: s.name + " (copy)", updated: new Date().toISOString() });
  save();
  render();
}
function sdDelete(id) {
  const s = db.shows.find((x) => x.id === id);
  if (!s || !confirm(`Delete "${s.name}"? You can get it back from History.`)) return;
  db.shows = db.shows.filter((x) => x.id !== id);
  save();
  render();
}
function sdField(key, value) {
  const d = sdDesign();
  if (!d) return;
  d[key] = value;
  sdTouch(d);
  render();
}
function sdHeader(d, exports) {
  const jobs = [...db.jobs].sort((a, b) => String(b.start || "").localeCompare(String(a.start || ""))).slice(0, 200);
  const ro = sdCanEdit() ? "" : "disabled";
  return `<div class="panel sd-head">
    <div class="toolbar"><button class="btn small ghost" onclick="sdBack()">← All designs</button><span class="tag">${d.kind === "mixer" ? "Show sheet" : "Lighting"}</span></div>
    <div class="form">
      <label><span class="muted">Name</span><input class="field" value="${esc(d.name)}" ${ro} onchange="sdField('name',this.value.trim()||'Untitled')"></label>
      <label><span class="muted">Job (optional)</span><select class="field" ${ro} onchange="sdField('jobId',this.value)"><option value="">Not linked to a job</option>${jobs.map((j) => `<option value="${j.id}" ${String(j.id) === String(d.jobId) ? "selected" : ""}>${esc(j.title)}${j.start ? " · " + esc(String(j.start).slice(0, 10)) : ""}</option>`).join("")}</select></label>
    </div>
    <div class="toolbar">${exports}</div>
    ${sdDriveBar(d)}
  </div>`;
}
// Downloads also put a copy in Google Drive (when connected): `drive` is the file as Drive should store it.
function sdDownload(name, text, type, drive) {
  if (drive) sdDriveQuiet(drive);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- AI helper ----------
const SD_IDEAS = {
  lighting: [
    "Build a rig: 8 RGBW pars on the front truss, 4 moving head washes on the back truss, 2 strobes and a hazer",
    "Make a slow blue and purple wash, a warm white speech look, and a red and white chase",
    "Add a look for the first dance: soft pink, moving heads pointing at centre stage",
    "What DMX address and mode should I set on each fixture?",
    "Explain how to open this in QLC+ and connect my DMX interface",
  ],
  mixer: [
    "Fill in a 5-piece band: 20 inputs with mics, stands and 48V, monitor outputs, matrix and groups",
    "Set outputs 1-6 as wedges and 7-8 as reverb and delay sends",
    "Which channels need 48V phantom power?",
    "Explain how to name and colour these channels on the SQ-5",
    "Suggest mics and DIs for each channel",
  ],
};
function sdAiPanel(d) {
  const chat = sdChats[d.id] || [];
  return `<div class="panel sd-ai"><h2>AI helper</h2>
    <p class="hint">Ask a question, or describe what you want and it will build or change this design. Check anything it makes before the show.</p>
    <div class="sd-chat" id="sdChat">${chat.length ? chat.map((m) => `<div class="sd-msg ${m.who}">${esc(m.text).replace(/\n/g, "<br>")}</div>`).join("") : `<div class="sd-ideas">${SD_IDEAS[d.kind].map((t) => `<button class="chip" data-q="${esc(t)}" onclick="$('sdAsk').value=this.dataset.q;$('sdAsk').focus()">${esc(t)}</button>`).join("")}</div>`}
    ${sdBusy ? `<div class="sd-msg ai muted">Thinking…</div>` : ""}</div>
    <form onsubmit="sdAskAi(event)"><textarea class="field" id="sdAsk" rows="3" placeholder="${d.kind === "mixer" ? "e.g. 5-piece band with 3 vocals, 6 wedges and a drum fill" : "e.g. Make a red and white chase on the front pars"}" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();this.form.requestSubmit()}"></textarea>
    <div class="toolbar" style="margin-top:8px"><button class="btn" ${sdBusy ? "disabled" : ""}>Ask</button>${sdUndo && sdUndo.id === d.id ? `<button type="button" class="btn ghost" onclick="sdUndoAi()">Undo AI change</button>` : ""}${chat.length ? `<button type="button" class="btn ghost small" onclick="delete sdChats[${d.id}];render()">Clear chat</button>` : ""}</div></form>
  </div>`;
}
async function sdAskAi(e) {
  e.preventDefault();
  const d = sdDesign(),
    q = $("sdAsk").value.trim();
  if (!d || !q || sdBusy) return;
  const chat = (sdChats[d.id] = sdChats[d.id] || []);
  chat.push({ who: "me", text: q });
  sdBusy = true;
  render();
  try {
    const design = d.kind === "mixer" ? sdTrimSheet(d) : cleanLighting(d);
    const res = await fetch("/api/ai/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: d.kind, prompt: q, design }) });
    const body = await res.text();
    if (!res.ok) throw Error(body.slice(0, 300));
    const r = JSON.parse(body);
    let note = "";
    if (r.design && sdCanEdit()) {
      sdUndo = JSON.parse(JSON.stringify(d));
      Object.assign(d, d.kind === "mixer" ? padSheet(r.design) : r.design);
      delete d.mixes;
      sdTouch(d);
      if (d.kind === "lighting") {
        if (!d.scenes.some((s) => s.id === sdScene)) sdScene = d.scenes[0]?.id ?? null;
        if (!d.chases.some((c) => c.id === sdChase)) sdChase = d.chases[0]?.id ?? null;
        sdLive = sdScene != null ? sdSceneLooks(d, sdScene) : {};
      }
      note = "\n\n(Design updated. Use Undo AI change to put it back.)";
    } else if (r.design) note = "\n\n(It suggested changes, but you can't edit show designs.)";
    chat.push({ who: "ai", text: (r.reply || "Done.") + note });
  } catch (err) {
    chat.push({ who: "ai err", text: "Sorry, that didn't work: " + err.message });
  }
  sdBusy = false;
  render();
  const c = $("sdChat");
  if (c) c.scrollTop = c.scrollHeight;
}
function sdUndoAi() {
  const d = sdDesign();
  if (!d || !sdUndo || sdUndo.id !== d.id) return;
  for (const k of Object.keys(d)) delete d[k];
  Object.assign(d, sdUndo);
  sdUndo = null;
  sdTouch(d);
  sdLive = d.kind === "lighting" && d.scenes.some((s) => s.id === sdScene) ? sdSceneLooks(d, sdScene) : {};
  (sdChats[d.id] = sdChats[d.id] || []).push({ who: "ai", text: "Put back the design from before my last change." });
  render();
}

// ---------- Lighting ----------
function sdStarterRig() {
  const fixtures = [];
  let addr = 1;
  const add = (type, n, position, y, x0, x1, name) => {
    for (let i = 0; i < n; i++) {
      fixtures.push({ id: fixtures.length + 1, name: `${name} ${i + 1}`, type, universe: 1, address: addr, position, x: n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1), y });
      addr += FIXTURE_TYPES[type].channels.length;
    }
  };
  add("par_rgbw", 8, "Front truss", 12, 8, 92, "Front PAR");
  add("wash", 4, "Back truss", 30, 20, 80, "Mover");
  add("strobe", 2, "Back truss", 30, 10, 90, "Strobe");
  add("hazer", 1, "Floor", 92, 95, 95, "Hazer");
  const by = (pred, look) => Object.fromEntries(fixtures.filter(pred).map((f) => [f.id, look(f)]));
  const pars = (f) => f.type === "par_rgbw",
    movers = (f) => f.type === "wash";
  const scenes = [
    { id: 1, name: "Warm white", looks: { ...by(pars, () => ({ dim: 80, colour: "#ffd9a0" })), ...by(movers, (f) => ({ dim: 50, colour: "#ffd9a0", pan: 0, tilt: 60 })) } },
    { id: 2, name: "Blue wash", looks: { ...by(pars, () => ({ dim: 70, colour: "#2050ff" })), ...by(movers, (f) => ({ dim: 70, colour: "#7a2cff", pan: f.x < 50 ? 30 : -30, tilt: 70 })), ...by((f) => f.type === "hazer", () => ({ dim: 30 })) } },
    { id: 3, name: "Red", looks: { ...by(pars, () => ({ dim: 90, colour: "#ff1010" })), ...by(movers, (f) => ({ dim: 80, colour: "#ff3000", pan: f.x < 50 ? -40 : 40, tilt: 55 })) } },
    { id: 4, name: "Amber", looks: { ...by(pars, () => ({ dim: 90, colour: "#ff9000" })), ...by(movers, (f) => ({ dim: 80, colour: "#ffb000", pan: f.x < 50 ? 40 : -40, tilt: 55 })) } },
    { id: 5, name: "Odd pars", looks: by((f) => pars(f) && f.id % 2, () => ({ dim: 100, colour: "#ff00aa" })) },
    { id: 6, name: "Even pars", looks: by((f) => pars(f) && !(f.id % 2), () => ({ dim: 100, colour: "#00e0ff" })) },
    { id: 7, name: "Strobe hit", looks: { ...by(pars, () => ({ dim: 100, colour: "#ffffff" })), ...by((f) => f.type === "strobe", () => ({ dim: 100, strobe: 80 })) } },
  ];
  const chases = [
    { id: 1, name: "Red / amber", steps: [{ scene: 3, fade: 800, hold: 1500 }, { scene: 4, fade: 800, hold: 1500 }] },
    { id: 2, name: "Bounce", steps: [{ scene: 5, fade: 0, hold: 400 }, { scene: 6, fade: 0, hold: 400 }] },
  ];
  return { fixtures, scenes, chases };
}
const sdSceneLooks = (d, id) => ({ ...(d.scenes.find((s) => s.id === id)?.looks || {}) });

function sdLightingPage(d) {
  const problems = patchProblems(d.fixtures || []);
  const exports = `<button class="btn" onclick="sdExportQlc()" ${d.fixtures.length ? "" : "disabled"}>Download QLC+ file (.qxw)</button>
    <button class="btn secondary" onclick="sdExportPatch()" ${d.fixtures.length ? "" : "disabled"}>Patch list (CSV)</button>
    <button class="btn secondary" onclick="sdLightPrint()" ${d.fixtures.length ? "" : "disabled"}>Print lighting plan</button>
    <span class="hint">Opens in QLC+ 4.12 or later. Each light is patched as a Generic fixture with the right number of channels; you can swap in the exact fixture model in QLC+'s Fixture manager at the same address.</span>`;
  const tabs = [["rig", `Rig (${d.fixtures.length})`], ["looks", `Looks (${d.scenes.length})`], ["chases", `Chases (${d.chases.length})`]];
  return (
    sdHeader(d, exports) +
    `<div class="sd-grid"><div class="panel sd-vis"><h2>Stage view</h2>
      <div class="sd-stage-wrap"><svg id="sdStage" class="sd-stage" viewBox="0 0 1000 520" role="img" aria-label="Stage picture showing each light and what it is doing">${sdStageSvg(d)}</svg></div>
      ${sdPlaybar(d)}
      ${problems.length ? `<div class="tag warning sd-warn">${problems.slice(0, 4).map(esc).join(" · ")}${problems.length > 4 ? " …" : ""}</div>` : ""}
      <p class="hint">${sdCanEdit() ? "Drag a light to move it. " : ""}Seen from the audience. Hover a light for its address and channels.</p>
    </div>${sdAiPanel(d)}</div>
    <div class="panel"><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${k === sdTab}" class="${k === sdTab ? "active" : ""}" onclick="sdTab='${k}';render()">${l}</button>`).join("")}</div>
    ${sdTab === "rig" ? sdRigTab(d) : sdTab === "looks" ? sdLooksTab(d) : sdChasesTab(d)}</div>`
  );
}

// Stage picture. Each light: a body on its truss, a beam towards the floor (or up, for floor lights) in
// the look's colour and brightness, and a pool of light where it lands.
function sdStageSvg(d) {
  const X = (x) => 60 + x * 8.8,
    Y = (y) => 40 + y * 4.1,
    floor = 470;
  let defs = "",
    beams = "",
    bodies = "",
    trusses = "";
  const groups = {};
  for (const f of d.fixtures) (groups[f.position] = groups[f.position] || []).push(f);
  for (const [pos, list] of Object.entries(groups)) {
    if (/floor|audience/i.test(pos)) continue;
    const xs = list.map((f) => X(f.x)),
      y = Y(list.reduce((s, f) => s + f.y, 0) / list.length);
    trusses += `<line x1="${Math.min(...xs) - 30}" y1="${y - 10}" x2="${Math.max(...xs) + 30}" y2="${y - 10}" class="sd-truss"/><text x="${Math.min(...xs) - 30}" y="${y - 16}" class="sd-label">${esc(pos)}</text>`;
  }
  for (const f of d.fixtures) {
    const look = cleanLook(sdLive[f.id] || { dim: 0 }),
      kind = FIXTURE_TYPES[f.type]?.beam || "wash",
      on = look.dim > 0;
    const x = X(f.x),
      y = Y(f.y),
      up = f.y > 70,
      col = kind === "strobe" || kind === "blinder" ? "#ffffff" : look.colour,
      a = look.dim / 100;
    const strobe = look.strobe && on ? ` class="sd-strobe" style="animation-duration:${Math.round(420 - look.strobe * 3.6)}ms"` : "";
    if (on && kind !== "haze") {
      defs += `<linearGradient id="sdg${f.id}" x1="0" y1="${up ? 1 : 0}" x2="0" y2="${up ? 0 : 1}"><stop offset="0" stop-color="${col}" stop-opacity="${(0.75 * a).toFixed(2)}"/><stop offset="1" stop-color="${col}" stop-opacity="${(0.08 * a).toFixed(2)}"/></linearGradient>`;
      if (kind === "strobe" || kind === "blinder") beams += `<g${strobe}><circle cx="${x}" cy="${y}" r="${30 + 30 * a}" fill="${col}" opacity="${(0.35 * a).toFixed(2)}" filter="url(#sdBlur)"/></g>`;
      else {
        const mover = kind === "mover" || kind === "spot";
        const ang = ((mover ? look.pan * 0.6 : 0) * Math.PI) / 180,
          reach = up ? y - 30 : floor - y;
        const tilt = mover ? 0.4 + look.tilt / 100 : 1;
        const ex = x + Math.sin(ang) * reach * 1.1 * (up ? -1 : 1),
          ey = up ? y - reach * tilt : Math.min(floor, y + reach * tilt);
        const w = kind === "spot" ? 18 : kind === "batten" ? 90 : mover ? 55 : 70,
          w0 = kind === "batten" ? 30 : 5;
        beams += `<g${strobe}><polygon points="${x - w0},${y} ${x + w0},${y} ${ex + w},${ey} ${ex - w},${ey}" fill="url(#sdg${f.id})"/>`;
        if (!up && ey >= floor - 2) beams += `<ellipse cx="${ex}" cy="${floor + 8}" rx="${w + 10}" ry="12" fill="${col}" opacity="${(0.45 * a).toFixed(2)}" filter="url(#sdBlur)"/>`;
        if (kind === "spot") beams += `<circle cx="${ex}" cy="${ey}" r="10" fill="none" stroke="${col}" stroke-width="3" stroke-dasharray="4 3" opacity="${a.toFixed(2)}"/>`;
        beams += "</g>";
      }
    }
    if (on && kind === "haze") beams += `<ellipse cx="500" cy="300" rx="${300 + 200 * a}" ry="${120 + 80 * a}" fill="#c8cbd6" opacity="${(0.1 * a).toFixed(2)}" filter="url(#sdBlur2)"/>`;
    const tip = `${f.name} · U${f.universe} ch ${f.address}–${f.address + fixtureChannels(f).length - 1} · ${FIXTURE_TYPES[f.type]?.label || f.type} · ${fixtureChannels(f).join(", ")}${on ? ` · now ${look.dim}%` : " · off"}`;
    const shape = kind === "batten" ? `<rect x="${x - 30}" y="${y - 6}" width="60" height="12" rx="3"/>` : kind === "mover" || kind === "spot" ? `<rect x="${x - 11}" y="${y - 14}" width="22" height="26" rx="8"/>` : kind === "haze" ? `<rect x="${x - 16}" y="${y - 10}" width="32" height="20" rx="4"/>` : `<circle cx="${x}" cy="${y}" r="11"/>`;
    bodies += `<g class="sd-fix${sdDrag?.id === f.id ? " drag" : ""}" data-id="${f.id}" onpointerdown="sdDragStart(event,${f.id})" fill="${on && kind !== "haze" ? col : "#2a2d3a"}"><title>${esc(tip)}</title>${shape}<text x="${x}" y="${y + (kind === "mover" || kind === "spot" ? 28 : 24)}" class="sd-num">${esc(String(f.id))}</text></g>`;
  }
  return `<defs><filter id="sdBlur"><feGaussianBlur stdDeviation="8"/></filter><filter id="sdBlur2"><feGaussianBlur stdDeviation="30"/></filter>${defs}</defs>
    <rect width="1000" height="520" fill="#05060b"/><rect x="40" y="20" width="920" height="${floor - 20}" fill="#0a0c14"/>
    <polygon points="0,520 40,${floor} 960,${floor} 1000,520" fill="#151826"/><text x="500" y="510" class="sd-label" text-anchor="middle">STAGE FRONT · AUDIENCE</text>
    ${beams}${trusses}${bodies}${d.fixtures.length ? "" : `<text x="500" y="250" class="sd-label" text-anchor="middle">Add lights in the Rig tab, start from the starter rig, or ask the AI helper.</text>`}`;
}
function sdRedraw() {
  const d = sdDesign(),
    svg = $("sdStage");
  if (!d || !svg) return false;
  svg.innerHTML = sdStageSvg(d);
  return true;
}
function sdPlaybar(d) {
  const playing = sdAnim?.kind === "chase";
  return `<div class="sd-playbar">
    <span class="muted">Show:</span>
    <button class="btn small ghost" onclick="sdGo({},300)">Blackout</button>
    ${d.scenes.map((s) => `<button class="btn small ${sdScene === s.id && !playing ? "" : "secondary"}" onclick="sdShowScene(${s.id})">${esc(s.name)}</button>`).join("")}
    ${d.chases.map((c) => `<button class="btn small ${playing && sdAnim.chase === c.id ? "" : "secondary"}" onclick="${playing && sdAnim.chase === c.id ? "sdStop();render()" : `sdPlay(${c.id})`}">${playing && sdAnim.chase === c.id ? "■ " : "▶ "}${esc(c.name)}</button>`).join("")}
    <span class="muted" id="sdNow">${playing ? "" : ""}</span>
  </div>`;
}
function sdShowScene(id) {
  const d = sdDesign();
  sdScene = id;
  sdGo(sdSceneLooks(d, id), 400);
  render();
}

// Fades and chases are drawn frame by frame, blending each light's look.
function sdBlend(a, b, t) {
  const out = {};
  const ids = new Set([...Object.keys(a), ...Object.keys(b)]);
  const mix = (p, q) => p + (q - p) * t;
  for (const id of ids) {
    const p = cleanLook(a[id] || { ...(b[id] || {}), dim: 0 }),
      q = cleanLook(b[id] || { ...(a[id] || {}), dim: 0 });
    const [r1, g1, b1] = [1, 3, 5].map((i) => parseInt(p.colour.slice(i, i + 2), 16)),
      [r2, g2, b2] = [1, 3, 5].map((i) => parseInt(q.colour.slice(i, i + 2), 16));
    const hx = (n) => Math.round(n).toString(16).padStart(2, "0");
    out[id] = { dim: mix(p.dim, q.dim), colour: "#" + hx(mix(r1, r2)) + hx(mix(g1, g2)) + hx(mix(b1, b2)), strobe: t < 0.5 ? p.strobe : q.strobe, pan: mix(p.pan, q.pan), tilt: mix(p.tilt, q.tilt) };
  }
  return out;
}
function sdStop() {
  if (sdAnim) cancelAnimationFrame(sdAnim.raf);
  sdAnim = null;
}
function sdGo(target, ms) {
  sdStop();
  const from = sdLive,
    start = performance.now();
  sdAnim = { kind: "fade" };
  const tick = (now) => {
    const t = ms ? Math.min(1, (now - start) / ms) : 1;
    sdLive = sdBlend(from, target, t);
    if (!sdRedraw() || t >= 1) {
      sdLive = target;
      sdRedraw();
      sdAnim = null;
      return;
    }
    sdAnim.raf = requestAnimationFrame(tick);
  };
  sdAnim.raf = requestAnimationFrame(tick);
}
function sdPlay(chaseId) {
  const d = sdDesign(),
    c = d?.chases.find((x) => x.id === chaseId);
  if (!c?.steps.length) return alert("Add some steps to this chase first.");
  sdStop();
  sdAnim = { kind: "chase", chase: chaseId, step: 0, start: performance.now(), from: sdLive };
  render();
  const tick = (now) => {
    const d2 = sdDesign(),
      c2 = d2?.chases.find((x) => x.id === chaseId);
    if (!sdAnim || sdAnim.chase !== chaseId || !c2?.steps.length) return;
    const st = c2.steps[sdAnim.step % c2.steps.length],
      target = sdSceneLooks(d2, st.scene),
      el = now - sdAnim.start;
    sdLive = st.fade && el < st.fade ? sdBlend(sdAnim.from, target, el / st.fade) : target;
    if (!sdRedraw()) return sdStop();
    const label = $("sdNow");
    if (label) label.textContent = `Step ${(sdAnim.step % c2.steps.length) + 1} of ${c2.steps.length}: ${d2.scenes.find((s) => s.id === st.scene)?.name || ""}`;
    if (el >= st.fade + Math.max(st.hold, 50)) {
      sdAnim.from = target;
      sdAnim.step = (sdAnim.step + 1) % c2.steps.length;
      sdAnim.start = now;
    }
    sdAnim.raf = requestAnimationFrame(tick);
  };
  sdAnim.raf = requestAnimationFrame(tick);
}

// Drag a light on the stage picture to move it.
function sdDragStart(e, id) {
  if (!sdCanEdit()) return;
  const svg = $("sdStage");
  sdDrag = { id, moved: false };
  e.preventDefault();
  const move = (ev) => {
    const d = sdDesign(),
      f = d?.fixtures.find((x) => x.id === id);
    if (!f) return;
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    f.x = Math.round(Math.min(100, Math.max(0, (p.x - 60) / 8.8)));
    f.y = Math.round(Math.min(100, Math.max(0, (p.y - 40) / 4.1)));
    sdDrag.moved = true;
    sdRedraw();
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    const moved = sdDrag?.moved;
    sdDrag = null;
    if (moved) {
      sdTouch(sdDesign());
      if (sdTab === "rig") render();
      else sdRedraw();
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

// Rig: the lights, their type, position and DMX address.
function sdRigTab(d) {
  const ro = sdCanEdit() ? "" : "disabled";
  const typeOpts = (sel) => Object.entries(FIXTURE_TYPES).map(([k, t]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(t.label)}</option>`).join("");
  const posOpts = (sel) => [...new Set([...LIGHT_POSITIONS, sel])].map((p) => `<option ${p === sel ? "selected" : ""}>${esc(p)}</option>`).join("");
  const adder = sdCanEdit()
    ? `<form class="sd-add" onsubmit="sdAddFixtures(event)">
        <label><span class="muted">Add</span><input class="field" name="count" type="number" min="1" max="48" value="4"></label>
        <label><span class="muted">Type</span><select class="field" name="type">${typeOpts("par_rgbw")}</select></label>
        <label><span class="muted">Position</span><select class="field" name="position">${posOpts("Front truss")}</select></label>
        <label><span class="muted">Universe</span><input class="field" name="universe" type="number" min="1" max="16" value="1"></label>
        <button class="btn">Add lights</button></form>`
    : "";
  return (
    adder +
    (d.fixtures.length
      ? `<div class="tablewrap"><table class="sd-table"><thead><tr><th>#</th><th>Name</th><th>Type</th><th>Position</th><th>Univ.</th><th>Address</th><th>Channels</th><th></th></tr></thead><tbody>
      ${d.fixtures
        .map((f) => {
          const ch = fixtureChannels(f);
          return `<tr><td>${f.id}</td>
            <td><input class="field" value="${esc(f.name)}" ${ro} onchange="sdFix(${f.id},'name',this.value)"></td>
            <td><select class="field" ${ro} onchange="sdFix(${f.id},'type',this.value)">${typeOpts(f.type)}</select></td>
            <td><select class="field" ${ro} onchange="sdFix(${f.id},'position',this.value)">${posOpts(f.position)}</select></td>
            <td><input class="field sd-num-in" type="number" min="1" max="16" value="${f.universe}" ${ro} onchange="sdFix(${f.id},'universe',+this.value)"></td>
            <td><input class="field sd-num-in" type="number" min="1" max="512" value="${f.address}" ${ro} onchange="sdFix(${f.id},'address',+this.value)"></td>
            <td>${f.type === "custom" ? `<input class="field" value="${esc(ch.join(", "))}" placeholder="Dimmer, Red, Green, Blue" ${ro} onchange="sdFix(${f.id},'channels',this.value.split(',').map(s=>s.trim()).filter(Boolean))">` : `<span class="muted">${ch.length} ch: ${esc(ch.join(", "))}</span>`}<div class="muted">DMX ${f.address}–${f.address + ch.length - 1}</div></td>
            <td>${sdCanEdit() ? `<button class="btn small danger" onclick="sdFixDelete(${f.id})" aria-label="Remove ${esc(f.name)}">×</button>` : ""}</td></tr>`;
        })
        .join("")}</tbody></table></div>
      ${sdCanEdit() ? `<div class="toolbar" style="margin-top:12px"><button class="btn small secondary" onclick="sdReaddress()">Re-address all, one after another</button></div>` : ""}`
      : `<div class="empty">No lights yet.</div>`)
  );
}
function sdAddFixtures(e) {
  e.preventDefault();
  const d = sdDesign(),
    v = data(e),
    n = Math.min(48, Math.max(1, +v.count || 1)),
    type = v.type,
    uni = Math.min(16, Math.max(1, +v.universe || 1));
  const chans = FIXTURE_TYPES[type].channels.length || 1,
    label = { par_rgbw: "PAR", par_rgb: "PAR", par_dim: "PAR", batten: "Batten", wash: "Wash", spot: "Spot", strobe: "Strobe", dimmer: "Dimmer", blinder: "Blinder", hazer: "Hazer", custom: "Light" }[type];
  const y = { "Front truss": 12, "Mid truss": 22, "Back truss": 30, "Side left": 40, "Side right": 40, Floor: 92, Audience: 98 }[v.position] ?? 20;
  for (let i = 0; i < n; i++) {
    const f = { id: sdNextId(d.fixtures), name: `${v.position.split(" ")[0]} ${label} ${i + 1}`, type, universe: uni, address: 1, position: v.position, y, x: v.position === "Side left" ? 4 : v.position === "Side right" ? 96 : n === 1 ? 50 : 8 + (84 * i) / (n - 1) };
    if (type === "custom") f.channels = ["Dimmer"];
    f.address = nextAddress(d.fixtures, uni, chans);
    d.fixtures.push(f);
  }
  sdTouch(d);
  render();
}
function sdFix(id, key, value) {
  const d = sdDesign(),
    f = d?.fixtures.find((x) => x.id === id);
  if (!f) return;
  f[key] = value;
  if (key === "type" && value === "custom" && !f.channels) f.channels = ["Dimmer"];
  if (key === "type" && value !== "custom") delete f.channels;
  Object.assign(f, cleanLighting({ fixtures: [f] }).fixtures[0]);
  sdTouch(d);
  render();
}
function sdFixDelete(id) {
  const d = sdDesign();
  d.fixtures = d.fixtures.filter((f) => f.id !== id);
  for (const s of d.scenes) delete s.looks[id];
  delete sdLive[id];
  sdTouch(d);
  render();
}
function sdReaddress() {
  const d = sdDesign();
  if (!confirm("Give every light a new start address, one after another in each universe, in the order listed?")) return;
  const next = {};
  for (const f of d.fixtures) {
    const n = fixtureChannels(f).length || 1;
    let a = next[f.universe] || 1;
    if (a + n - 1 > 512) a = 1;
    f.address = a;
    next[f.universe] = a + n;
  }
  sdTouch(d);
  render();
}

// Looks (QLC+ scenes): what each light does.
function sdLooksTab(d) {
  const ro = sdCanEdit() ? "" : "disabled";
  const s = d.scenes.find((x) => x.id === sdScene);
  const list = `<div class="toolbar">${d.scenes.map((x) => `<button class="btn small ${x.id === sdScene ? "" : "secondary"}" onclick="sdShowScene(${x.id})">${esc(x.name)}</button>`).join("")}${sdCanEdit() ? `<button class="btn small ghost" onclick="sdSceneAdd()">+ New look</button>` : ""}</div>`;
  if (!s) return list + `<div class="empty">${d.scenes.length ? "Pick a look." : "No looks yet. Add one, or ask the AI helper for some."}</div>`;
  if (!d.fixtures.length) return list + `<div class="empty">Add lights in the Rig tab first.</div>`;
  const positions = [...new Set(d.fixtures.map((f) => f.position))];
  const head = `<div class="sd-scene-head">
    <label><span class="muted">Look name</span><input class="field" value="${esc(s.name)}" ${ro} onchange="sdSceneName(this.value)"></label>
    ${sdCanEdit() ? `<div class="toolbar"><button class="btn small secondary" onclick="sdSceneCopy()">Duplicate</button><button class="btn small danger" onclick="sdSceneDelete()">Delete look</button></div>` : ""}
  </div>
  ${sdCanEdit() ? `<div class="sd-bulk"><span class="muted">Set a group:</span>
    <select class="field" id="sdBulkWho"><option value="">All lights</option>${positions.map((p) => `<option>${esc(p)}</option>`).join("")}${[...new Set(d.fixtures.map((f) => f.type))].map((t) => `<option value="type:${t}">${esc(FIXTURE_TYPES[t].label)}</option>`).join("")}</select>
    <input type="color" id="sdBulkColour" value="#ffffff" aria-label="Colour"><input type="range" id="sdBulkDim" min="0" max="100" value="100" aria-label="Brightness">
    <button class="btn small" onclick="sdBulk()">Apply</button><button class="btn small ghost" onclick="sdBulk(true)">Turn off</button></div>` : ""}`;
  const rows = d.fixtures
    .map((f) => {
      const l = cleanLook(s.looks[f.id] || { dim: 0 }),
        kind = FIXTURE_TYPES[f.type]?.beam,
        mover = kind === "mover" || kind === "spot",
        hasStrobe = fixtureChannels(f).some((c) => /strobe|shutter/i.test(c)),
        hasColour = fixtureChannels(f).some((c) => /^(red|r)$/i.test(c));
      return `<tr><td><b>${f.id}</b> ${esc(f.name)}<div class="muted">${esc(f.position)}</div></td>
      <td><input type="range" min="0" max="100" value="${l.dim}" ${ro} oninput="sdLook(${f.id},'dim',+this.value,this)" onchange="sdLookSave()" aria-label="Brightness"> <span class="muted sd-val">${l.dim}%</span></td>
      <td>${hasColour ? `<input type="color" value="${l.colour}" ${ro} oninput="sdLook(${f.id},'colour',this.value)" onchange="sdLookSave()" aria-label="Colour">` : '<span class="muted">—</span>'}</td>
      <td>${hasStrobe ? `<input type="range" min="0" max="100" value="${l.strobe}" ${ro} oninput="sdLook(${f.id},'strobe',+this.value,this)" onchange="sdLookSave()" aria-label="Strobe"> <span class="muted sd-val">${l.strobe ? l.strobe + "%" : "off"}</span>` : '<span class="muted">—</span>'}</td>
      <td>${mover ? `<input type="range" min="-100" max="100" value="${l.pan}" ${ro} oninput="sdLook(${f.id},'pan',+this.value)" onchange="sdLookSave()" aria-label="Pan"> <input type="range" min="0" max="100" value="${l.tilt}" ${ro} oninput="sdLook(${f.id},'tilt',+this.value)" onchange="sdLookSave()" aria-label="Tilt">` : '<span class="muted">—</span>'}</td></tr>`;
    })
    .join("");
  return list + head + `<div class="tablewrap"><table class="sd-table"><thead><tr><th>Light</th><th>Brightness</th><th>Colour</th><th>Strobe</th><th>Pan / tilt</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function sdCurrentScene() {
  return sdDesign()?.scenes.find((x) => x.id === sdScene);
}
function sdLook(fid, key, value, el) {
  const s = sdCurrentScene();
  if (!s) return;
  s.looks[fid] = cleanLook({ ...(s.looks[fid] || { dim: key === "dim" ? 0 : 100 }), [key]: value });
  if (el) el.nextElementSibling.textContent = key === "strobe" ? (value ? value + "%" : "off") : value + "%";
  sdStop();
  sdLive = sdSceneLooks(sdDesign(), s.id);
  sdRedraw();
}
function sdLookSave() {
  const d = sdDesign(),
    s = sdCurrentScene();
  if (!s) return;
  for (const [k, l] of Object.entries(s.looks)) if (!l.dim && !l.strobe) delete s.looks[k];
  sdTouch(d);
}
function sdBulk(off) {
  const d = sdDesign(),
    s = sdCurrentScene(),
    who = $("sdBulkWho").value;
  if (!s) return;
  for (const f of d.fixtures) {
    if (who && (who.startsWith("type:") ? f.type !== who.slice(5) : f.position !== who)) continue;
    if (off) delete s.looks[f.id];
    else s.looks[f.id] = cleanLook({ ...(s.looks[f.id] || {}), dim: +$("sdBulkDim").value, colour: $("sdBulkColour").value });
  }
  sdLive = sdSceneLooks(d, s.id);
  sdTouch(d);
  render();
}
function sdSceneAdd() {
  const d = sdDesign(),
    id = sdNextId(d.scenes);
  d.scenes.push({ id, name: "Look " + id, looks: {} });
  sdTab = "looks";
  sdTouch(d);
  sdShowScene(id);
}
function sdSceneName(v) {
  const s = sdCurrentScene();
  if (!s) return;
  s.name = v.trim().slice(0, 40) || s.name;
  sdTouch(sdDesign());
  render();
}
function sdSceneCopy() {
  const d = sdDesign(),
    s = sdCurrentScene(),
    id = sdNextId(d.scenes);
  d.scenes.push({ id, name: s.name + " copy", looks: JSON.parse(JSON.stringify(s.looks)) });
  sdTouch(d);
  sdShowScene(id);
}
function sdSceneDelete() {
  const d = sdDesign(),
    s = sdCurrentScene();
  const used = d.chases.filter((c) => c.steps.some((st) => st.scene === s.id));
  if (!confirm(`Delete the look "${s.name}"?${used.length ? " It is also removed from: " + used.map((c) => c.name).join(", ") + "." : ""}`)) return;
  d.scenes = d.scenes.filter((x) => x.id !== s.id);
  for (const c of d.chases) c.steps = c.steps.filter((st) => st.scene !== s.id);
  sdScene = d.scenes[0]?.id ?? null;
  sdLive = sdScene != null ? sdSceneLooks(d, sdScene) : {};
  sdTouch(d);
  render();
}

// Chases (QLC+ chasers): looks in order, each with a fade and a hold time.
function sdChasesTab(d) {
  const ro = sdCanEdit() ? "" : "disabled";
  const c = d.chases.find((x) => x.id === sdChase);
  const list = `<div class="toolbar">${d.chases.map((x) => `<button class="btn small ${x.id === sdChase ? "" : "secondary"}" onclick="sdChase=${x.id};render()">${esc(x.name)}</button>`).join("")}${sdCanEdit() ? `<button class="btn small ghost" onclick="sdChaseAdd()">+ New chase</button>` : ""}</div>`;
  if (!d.scenes.length) return list + `<div class="empty">Make some looks first; a chase steps through them.</div>`;
  if (!c) return list + `<div class="empty">${d.chases.length ? "Pick a chase." : "No chases yet."}</div>`;
  const opts = (sel) => d.scenes.map((s) => `<option value="${s.id}" ${s.id === sel ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  return (
    list +
    `<div class="sd-scene-head"><label><span class="muted">Chase name</span><input class="field" value="${esc(c.name)}" ${ro} onchange="sdChaseField('name',this.value)"></label>
    <div class="toolbar"><button class="btn small" onclick="sdPlay(${c.id})">▶ Play</button>${sdCanEdit() ? `<button class="btn small danger" onclick="sdChaseDelete()">Delete chase</button>` : ""}</div></div>
    <div class="tablewrap"><table class="sd-table"><thead><tr><th>Step</th><th>Look</th><th>Fade in (seconds)</th><th>Hold (seconds)</th><th></th></tr></thead><tbody>
    ${c.steps
      .map(
        (st, i) => `<tr><td>${i + 1}</td><td><select class="field" ${ro} onchange="sdStep(${i},'scene',+this.value)">${opts(st.scene)}</select></td>
      <td><input class="field sd-num-in" type="number" min="0" max="600" step="0.1" value="${st.fade / 1000}" ${ro} onchange="sdStep(${i},'fade',Math.round(this.value*1000))"></td>
      <td><input class="field sd-num-in" type="number" min="0" max="600" step="0.1" value="${st.hold / 1000}" ${ro} onchange="sdStep(${i},'hold',Math.round(this.value*1000))"></td>
      <td>${sdCanEdit() ? `<button class="btn small ghost" onclick="sdStepMove(${i},-1)" aria-label="Move up">↑</button><button class="btn small ghost" onclick="sdStepMove(${i},1)" aria-label="Move down">↓</button><button class="btn small danger" onclick="sdStepDelete(${i})" aria-label="Remove step">×</button>` : ""}</td></tr>`,
      )
      .join("")}</tbody></table></div>
    ${sdCanEdit() ? `<div class="toolbar" style="margin-top:12px"><button class="btn small secondary" onclick="sdStepAdd()">+ Add step</button><span class="hint">Tip: fade 0 and hold 0.3–0.5 s makes a fast bounce; fade 2 s and hold 4 s a slow colour wash.</span></div>` : ""}`
  );
}
function sdChaseNow() {
  return sdDesign()?.chases.find((x) => x.id === sdChase);
}
function sdChaseAdd() {
  const d = sdDesign(),
    id = sdNextId(d.chases);
  d.chases.push({ id, name: "Chase " + id, steps: d.scenes.slice(0, 2).map((s) => ({ scene: s.id, fade: 500, hold: 1000 })) });
  sdChase = id;
  sdTouch(d);
  render();
}
function sdChaseField(k, v) {
  const c = sdChaseNow();
  if (!c) return;
  c[k] = String(v).trim().slice(0, 40) || c[k];
  sdTouch(sdDesign());
  render();
}
function sdChaseDelete() {
  const d = sdDesign(),
    c = sdChaseNow();
  if (!c || !confirm(`Delete the chase "${c.name}"?`)) return;
  sdStop();
  d.chases = d.chases.filter((x) => x.id !== c.id);
  sdChase = d.chases[0]?.id ?? null;
  sdTouch(d);
  render();
}
function sdStep(i, k, v) {
  const c = sdChaseNow();
  if (!c?.steps[i]) return;
  c.steps[i][k] = k === "scene" ? v : Math.min(600000, Math.max(0, v || 0));
  sdTouch(sdDesign());
  render();
}
function sdStepAdd() {
  const d = sdDesign(),
    c = sdChaseNow();
  if (!c) return;
  const last = c.steps.at(-1);
  c.steps.push({ scene: d.scenes[(d.scenes.findIndex((s) => s.id === last?.scene) + 1) % d.scenes.length].id, fade: last?.fade ?? 500, hold: last?.hold ?? 1000 });
  sdTouch(d);
  render();
}
function sdStepMove(i, dir) {
  const c = sdChaseNow(),
    j = i + dir;
  if (!c || j < 0 || j >= c.steps.length) return;
  [c.steps[i], c.steps[j]] = [c.steps[j], c.steps[i]];
  sdTouch(sdDesign());
  render();
}
function sdStepDelete(i) {
  const c = sdChaseNow();
  if (!c) return;
  c.steps.splice(i, 1);
  sdTouch(sdDesign());
  render();
}
function sdExportQlc() {
  const d = sdDesign(),
    problems = patchProblems(d.fixtures);
  if (problems.length && !confirm("Some lights have address problems:\n\n" + problems.join("\n") + "\n\nDownload anyway? Lights that run past channel 512 are left out.")) return;
  const f = qlcWorkspace(d);
  sdDownload(f.name, f.text, "application/xml", sdLightingFiles(d).then((x) => x[0]));
}
function sdLightPrint() {
  const d = sdDesign(),
    w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups to print the lighting plan.");
  sdDriveQuiet(sdLightingFiles(d).then((x) => x[2]));
  w.document.write(sdLightingHtml(d).replace("</body>", "<script>print()<\/script></body>"));
  w.document.close();
}
function sdExportPatch() {
  const d = sdDesign();
  sdDownload(d.name.replace(/[^\w .-]+/g, "") + " patch.csv", sdPatchCsv(d), "text/csv;charset=utf-8", sdLightingFiles(d).then((x) => x[1]));
}

// ---------- Mixing desk: show sheet ----------
// Inputs 1-48, outputs 1-16, matrix 1-6 and groups/buses 1-8, with event details; fill in and print.
const sdRow = (name, colour, phantom, group, mic, stand) => ({ name, colour, phantom, group, mic, stand, source: "", notes: "" });
const SD_BAND = {
  desk: "SQ5",
  channels: [
    sdRow("Kick In", "red", false, "Drums", "Beta 91A", "Inside kick"),
    sdRow("Kick Out", "red", false, "Drums", "D112 / Beta 52", "Short boom"),
    sdRow("Snare Top", "red", false, "Drums", "SM57", "Short boom"),
    sdRow("Snare Btm", "red", false, "Drums", "SM57, phase flip", "Short boom"),
    sdRow("Hi-Hat", "red", true, "Drums", "Small condenser", "Short boom"),
    sdRow("Tom 1", "red", false, "Drums", "e604", "Clip"),
    sdRow("Tom 2", "red", false, "Drums", "e604", "Clip"),
    sdRow("Floor Tom", "red", false, "Drums", "e604", "Clip"),
    sdRow("OH L", "red", true, "Drums", "Condenser", "Tall boom"),
    sdRow("OH R", "red", true, "Drums", "Condenser", "Tall boom"),
    sdRow("Bass DI", "green", true, "Bass", "Active DI", ""),
    sdRow("Gtr 1", "yellow", false, "Guitars", "SM57", "Short boom"),
    sdRow("Gtr 2", "yellow", false, "Guitars", "SM57", "Short boom"),
    sdRow("Keys L", "purple", true, "Keys", "Active DI", ""),
    sdRow("Keys R", "purple", true, "Keys", "Active DI", ""),
    sdRow("Lead Vox", "blue", false, "Vocals", "SM58 / Beta 58", "Tall boom"),
    sdRow("BV 1", "blue", false, "Vocals", "SM58", "Tall boom"),
    sdRow("BV 2", "blue", false, "Vocals", "SM58", "Tall boom"),
    sdRow("PB L", "white", false, "Playback", "DI", ""),
    sdRow("PB R", "white", false, "Playback", "DI", ""),
  ],
  outputs: [
    { name: "Mon 1 Vox", feeds: "Wedge DS centre" },
    { name: "Mon 2 Gtr", feeds: "Wedge SL" },
    { name: "Mon 3 Bass", feeds: "Wedge SR" },
    { name: "Mon 4 Keys", feeds: "Wedge US L" },
    { name: "Mon 5 Drums", feeds: "Drum fill" },
    { name: "Reverb", feeds: "FX 1" },
    { name: "Delay", feeds: "FX 2" },
  ],
  matrices: [{ name: "Main L", feeds: "PA left" }, { name: "Main R", feeds: "PA right" }, { name: "Subs", feeds: "Subs" }, { name: "Fills", feeds: "Front fills" }],
  groups: [{ name: "Drums", feeds: "Ch 1-10" }, { name: "Vocals", feeds: "Ch 16-18" }, { name: "Band", feeds: "Ch 11-15" }],
};
const SD_TALK = {
  desk: "SQ5",
  channels: [
    sdRow("Lectern", "blue", true, "Speech", "Gooseneck condenser", "Lectern"),
    sdRow("Radio HH 1", "blue", false, "Speech", "Radio handheld", ""),
    sdRow("Radio HH 2", "blue", false, "Speech", "Radio handheld", ""),
    sdRow("Lav 1", "cyan", false, "Speech", "Radio lapel", ""),
    sdRow("Lav 2", "cyan", false, "Speech", "Radio lapel", ""),
    sdRow("Panel", "cyan", false, "Speech", "Table mic", "Desk stand"),
    sdRow("Laptop L", "white", false, "Playback", "DI", ""),
    sdRow("Laptop R", "white", false, "Playback", "DI", ""),
  ],
  outputs: [{ name: "Foldback", feeds: "Stage wedge" }, { name: "Record", feeds: "Recorder / stream" }],
  matrices: [{ name: "Main", feeds: "PA" }, { name: "Delays", feeds: "Rear speakers" }],
  groups: [{ name: "Speech", feeds: "Ch 1-6" }],
};
const SD_SECTIONS = [
  ["outputs", "Outputs", "Feeds", "e.g. Wedge DS centre, IEM drums, Reverb"],
  ["matrices", "Matrix", "Feeds", "e.g. Delay towers, Front fills, Record"],
  ["groups", "Groups / buses", "Contains", "e.g. Drums 1-10"],
];
// Older desk setups: sort their single "mixes" list into the sections (saved on the next change).
function sdMixerReady(d) {
  if (!Array.isArray(d.outputs) || !Array.isArray(d.matrices) || !Array.isArray(d.groups)) {
    Object.assign(d, cleanMixer(d));
    delete d.mixes;
  }
  return d;
}
const sdBlank = (x) => !Object.entries(x).some(([k, v]) => (k === "colour" ? v !== "off" : v === true || (typeof v === "string" && v.trim())));
// The sheet without its empty rows (sent to the AI helper).
function sdTrimSheet(d) {
  const m = cleanMixer(d);
  for (const k of ["channels", "outputs", "matrices", "groups"]) {
    const last = m[k].map(sdBlank).lastIndexOf(false);
    m[k] = m[k].slice(0, last + 1);
  }
  return m;
}
function sdMixerPage(d) {
  sdMixerReady(d);
  const desk = DESKS[d.desk] || DESKS.SQ5,
    ro = sdCanEdit() ? "" : "disabled";
  const job = db.jobs.find((j) => String(j.id) === String(d.jobId));
  const exports = `<button class="btn" onclick="sdMixPrint()">Print show sheet</button>
    <button class="btn secondary" onclick="sdMixPrint(true)">Print blank sheet</button>
    <button class="btn secondary" onclick="sdMixCsv()">Spreadsheet (CSV)</button>
    ${desk.scene ? `<button class="btn secondary" onclick="sdMixScene()">${esc(desk.label)} scene (.scn)</button>` : ""}
    <span class="hint">${desk.scene ? "The scene sets names, colours, sources, 48V, mix bus and matrix names on the desk (load it with X32-Edit / M32-Edit or from USB); gains start at 0 dB." : `${esc(desk.label)} show files are in the maker's own closed format, so HQ can't write one. Print this sheet (it's saved to Drive too) and set the desk up from it, then save the show on the desk.`}</span>`;
  const info = `<div class="sd-info">
    <label><span class="muted">Venue</span><input class="field" value="${esc(d.venue || "")}" placeholder="${esc(job?.venue || "")}" ${ro} onchange="sdField('venue',this.value.trim())"></label>
    <label><span class="muted">Date</span><input class="field" type="date" value="${esc(d.date || "")}" ${ro} onchange="sdField('date',this.value)"></label>
    <label><span class="muted">Engineer</span><input class="field" value="${esc(d.engineer || "")}" ${ro} onchange="sdField('engineer',this.value.trim())"></label>
    <label><span class="muted">Desk</span><select class="field" ${ro} onchange="sdDesk(this.value)">${Object.entries(DESKS).map(([k, x]) => `<option value="${k}" ${k === d.desk ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label>
  </div>`;
  const strips = `<div class="sd-strips">${d.channels.map((c, i) => `<div class="sd-strip" style="--c:${DESK_COLOURS[c.colour][1]}" title="${esc([c.mic, c.source, c.notes].filter(Boolean).join(" · "))}"><div class="n">${i + 1}</div><div class="name">${esc(c.name || "—")}</div>${c.phantom ? '<div class="p48">48V</div>' : ""}</div>`).join("")}</div>`;
  const colourOpts = (sel) => Object.entries(DESK_COLOURS).map(([k, [l]]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${l}</option>`).join("");
  const inp = (i, k, v, w = "") => `<input class="field${w}" value="${esc(v)}" ${ro} onchange="sdCh(${i},'${k}',this.value)">`;
  const count = (key, n, max) => (sdCanEdit() ? `<span class="sd-count"><input class="field sd-num-in" type="number" min="0" max="${max}" value="${n}" id="sdCount_${key}" aria-label="How many"><button class="btn small ghost" onclick="sdSlotCount('${key}',${max})">Set</button></span>` : "");
  const inputs = `<div class="sd-sec-head"><h2>Inputs 1–${d.channels.length}</h2>${count("channels", d.channels.length, desk.inputs)}</div>
    <div class="tablewrap"><table class="sd-table sd-sheet"><thead><tr><th>Ch</th><th>Name</th><th>Mic / DI</th><th>Stand</th><th>48V</th><th>Source / stagebox</th><th>Colour</th><th>Group</th><th>Notes</th>${sdCanEdit() ? "<th></th>" : ""}</tr></thead><tbody>
    ${d.channels
      .map(
        (c, i) => `<tr><td><span class="sd-dot" style="background:${DESK_COLOURS[c.colour][1]}"></span>${i + 1}</td>
      <td>${inp(i, "name", c.name)}</td><td>${inp(i, "mic", c.mic)}</td><td>${inp(i, "stand", c.stand)}</td>
      <td><input type="checkbox" class="check" ${c.phantom ? "checked" : ""} ${ro} onchange="sdCh(${i},'phantom',this.checked)" aria-label="48V on channel ${i + 1}"></td>
      <td>${inp(i, "source", c.source)}</td>
      <td><select class="field" ${ro} onchange="sdCh(${i},'colour',this.value)">${colourOpts(c.colour)}</select></td>
      <td>${inp(i, "group", c.group)}</td><td>${inp(i, "notes", c.notes)}</td>
      ${sdCanEdit() ? `<td class="sd-acts"><button class="btn small ghost" onclick="sdChMove(${i},-1)" aria-label="Move up">↑</button><button class="btn small ghost" onclick="sdChMove(${i},1)" aria-label="Move down">↓</button><button class="btn small ghost" onclick="sdChClear(${i})" aria-label="Clear channel ${i + 1}">Clear</button></td>` : ""}</tr>`,
      )
      .join("")}</tbody></table></div>`;
  const slots = SD_SECTIONS.map(
    ([key, title, col, ph]) => `<div class="panel sd-slots"><div class="sd-sec-head"><h2>${title} 1–${d[key].length}</h2>${count(key, d[key].length, SHEET_MAX[key])}</div>
      <table class="sd-table sd-sheet"><thead><tr><th>#</th><th>Name</th><th>${col}</th><th>Notes</th></tr></thead><tbody>
      ${d[key].map((x, i) => `<tr><td>${i + 1}</td><td><input class="field" value="${esc(x.name)}" ${ro} onchange="sdSlot('${key}',${i},'name',this.value)"></td><td><input class="field" value="${esc(x.feeds)}" placeholder="${i === 0 ? esc(ph) : ""}" ${ro} onchange="sdSlot('${key}',${i},'feeds',this.value)"></td><td><input class="field" value="${esc(x.notes)}" ${ro} onchange="sdSlot('${key}',${i},'notes',this.value)"></td></tr>`).join("")}
      </tbody></table></div>`,
  ).join("");
  return (
    sdHeader(d, exports) +
    `<div class="sd-grid"><div class="panel"><h2>Show details</h2>${info}
      <div class="toolbar"><span class="muted">${d.channels.filter((c) => c.name).length} of ${d.channels.length} inputs named · ${d.channels.filter((c) => c.phantom).length} on 48V · ${desk.inputs} inputs on the ${esc(desk.label)}</span></div>
      ${strips}</div>${sdAiPanel(d)}</div>
    <div class="panel">${inputs}</div>
    <div class="sd-slot-grid">${slots}</div>`
  );
}
function sdDesk(k) {
  const d = sdDesign();
  if (!d || !DESKS[k]) return;
  const max = DESKS[k].inputs;
  if (d.channels.length > max && d.channels.slice(max).some((c) => !sdBlank(c)) && !confirm(`The ${DESKS[k].label} has ${max} inputs. Remove channels ${max + 1}–${d.channels.length}?`)) return render();
  d.desk = k;
  d.channels = d.channels.slice(0, max);
  sdTouch(d);
  render();
}
function sdCh(i, k, v) {
  const d = sdDesign();
  if (!d?.channels[i]) return;
  d.channels[i][k] = v;
  Object.assign(d, cleanMixer(d));
  sdTouch(d);
  render();
}
function sdChMove(i, dir) {
  const d = sdDesign(),
    j = i + dir;
  if (j < 0 || j >= d.channels.length) return;
  [d.channels[i], d.channels[j]] = [d.channels[j], d.channels[i]];
  sdTouch(d);
  render();
}
function sdChClear(i) {
  const d = sdDesign();
  if (!d?.channels[i]) return;
  d.channels[i] = padSheet({ desk: d.desk, channels: [] }).channels[0];
  sdTouch(d);
  render();
}
function sdSlot(key, i, k, v) {
  const d = sdDesign();
  if (!d?.[key]?.[i]) return;
  d[key][i][k] = String(v).trim();
  Object.assign(d, cleanMixer(d));
  sdTouch(d);
  render();
}
// Set how many rows a section has (inputs up to the desk's limit).
function sdSlotCount(key, max) {
  const d = sdDesign(),
    n = Math.min(max, Math.max(0, Math.round(+$("sdCount_" + key).value || 0))),
    rows = d[key];
  if (n < rows.length && rows.slice(n).some((x) => !sdBlank(x)) && !confirm(`Remove rows ${n + 1}–${rows.length}? Some have details filled in.`)) return;
  const blank = key === "channels" ? padSheet({ desk: d.desk, channels: [] }).channels[0] : { name: "", feeds: "", notes: "" };
  while (rows.length < n) rows.push({ ...blank });
  rows.length = n;
  sdTouch(d);
  render();
}
function sdMixCsv() {
  const d = sdDesign();
  sdDownload(d.name.replace(/[^\w .-]+/g, "") + " show sheet.csv", mixerCsv(d), "text/csv;charset=utf-8", sdMixerFiles(d).then((x) => x[0]));
}
function sdMixScene() {
  const d = sdDesign(),
    f = x32Scene(d);
  sdDownload(f.name, f.text, "text/plain", sdMixerFiles(d).then((x) => x.find((y) => y.as === "raw")));
}
// Print the sheet (or a blank one to fill in by hand). Opens a print window.
function sdMixPrint(blank) {
  const d = sdDesign() || sdBlankSheet(),
    w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups to print the show sheet.");
  if (!blank && sdDesign()) sdDriveQuiet(sdMixerFiles(d).then((x) => x[1]));
  w.document.write(sdMixSheetHtml(d, blank).replace("</body>", "<script>print()<\/script></body>"));
  w.document.close();
}
const sdBlankSheet = () => ({ name: "Show sheet", desk: "SQ5", ...padSheet({ desk: "SQ5" }) });
// Letterhead for show documents: the document logo (Branding) and company details, title on the right.
// `logo` is a data: address when saving to Drive (so the Google Doc keeps it), otherwise the logo's web address.
const sdLogoUrl = () => new URL(db.branding?.docLogo || DOC_LOGO, location.href).href;
function sdDocHead(title, sub, logo = sdLogoUrl()) {
  const info = db.company || {};
  const contact = [info.phone, info.email, info.website].filter(Boolean).map(esc).join(" · ");
  return `<table class="dochead"><tr><td class="dh-l"><img class="logo" src="${esc(logo)}" alt="${esc(info.name || "HD Events")}" height="64">${contact ? `<div class="co">${contact}</div>` : ""}</td>
    <td class="dh-r"><h1>${esc(title)}</h1>${sub ? `<div class="co">${sub}</div>` : ""}</td></tr></table>`;
}
const SD_SHEET_CSS = `body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{margin:0 0 4px;font-size:22px}h2{font-size:15px;margin:16px 0 6px}p{margin:0 0 12px;color:#555}
  table{border-collapse:collapse;width:100%;font-size:12px;margin-bottom:14px}th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#e8e8e8}
  .sw{display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid #999;vertical-align:-2px;margin-right:4px}
  table.dochead{border:0;margin:0 0 10px;border-bottom:2px solid #111}table.dochead td{border:0;padding:0 0 8px;vertical-align:bottom}.dh-r{text-align:right}
  .logo{display:block;height:64px;width:auto;max-width:220px;object-fit:contain}.co{font-size:11px;color:#555;margin-top:3px}table.dochead h1{margin:0;font-size:22px;text-transform:uppercase;letter-spacing:.03em}`;
const SD_PRINT_CSS = `@page{size:A4 landscape;margin:10mm}body{margin:0}.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:6px 14px;font-size:13px;margin:6px 0 10px}.meta div{border-bottom:1px solid #999;padding:3px 0;min-height:18px}.meta b{color:#555;font-weight:normal;margin-right:6px}
  .three{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}.blank td{height:19px}td.n{width:26px;text-align:center;font-weight:bold}tr{page-break-inside:avoid}h2{page-break-after:avoid}`;
function sdMixSheetHtml(d, blank, logo) {
  d = { ...d, ...cleanMixer(d) };
  const job = db.jobs.find((j) => String(j.id) === String(d.jobId));
  const v = (x) => (blank ? "" : esc(x));
  const fmtDate = (s) => (s ? new Date(s + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "");
  const date = d.date || String(job?.start || "").slice(0, 10);
  const meta = [["Show", blank ? "" : d.name], ["Venue", blank ? "" : d.venue || job?.venue || ""], ["Date", blank ? "" : fmtDate(date)], ["Engineer", blank ? "" : d.engineer || ""], ["Desk", blank ? "" : DESKS[d.desk]?.label || ""], ["Job", blank ? "" : job?.title || ""], ["Inputs", blank ? "" : d.channels.filter((c) => c.name).length + " used"], ["48V", blank ? "" : d.channels.filter((c) => c.phantom).length + " channels"]];
  const slotTable = (key, title, col) => `<div><h2>${title}</h2><table class="${blank ? "blank" : ""}"><tr><th>#</th><th>Name</th><th>${col}</th><th>Notes</th></tr>${d[key].map((x, i) => `<tr><td class="n">${i + 1}</td><td><b>${v(x.name)}</b></td><td>${v(x.feeds)}</td><td>${v(x.notes)}</td></tr>`).join("")}</table></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(blank ? "Show sheet" : d.name)}</title><style>${SD_SHEET_CSS}${SD_PRINT_CSS}</style></head><body>
    ${sdDocHead("Show sheet", blank ? "" : esc(d.name), logo)}
    <div class="meta">${meta.map(([k, x]) => `<div><b>${k}</b>${esc(x)}</div>`).join("")}</div>
    <h2>Inputs</h2><table class="${blank ? "blank" : ""}"><tr><th>Ch</th><th>Name</th><th>Mic / DI</th><th>Stand</th><th>48V</th><th>Source</th><th>Colour</th><th>Group</th><th>Notes</th></tr>
    ${d.channels.map((c, i) => `<tr><td class="n">${i + 1}</td><td><b>${v(c.name)}</b></td><td>${v(c.mic)}</td><td>${v(c.stand)}</td><td>${!blank && c.phantom ? "48V" : ""}</td><td>${v(c.source)}</td><td>${!blank && c.colour !== "off" ? `<span class="sw" style="background:${DESK_COLOURS[c.colour][1]}"></span>${DESK_COLOURS[c.colour][0]}` : ""}</td><td>${v(c.group)}</td><td>${v(c.notes)}</td></tr>`).join("")}</table>
    <div class="three">${SD_SECTIONS.map(([key, title, col]) => slotTable(key, title, col)).join("")}</div>
    </body></html>`;
}
// Lighting plan as a document: the patch, what each look does, and each chase's steps.
function sdLightingHtml(d, logo) {
  const job = sdJobName(d.jobId),
    name = (id) => d.fixtures.find((f) => String(f.id) === String(id))?.name || "Light " + id;
  const lookText = (l) => {
    const x = cleanLook(l);
    return `<span class="sw" style="background:${x.colour}"></span>${x.dim}%${x.strobe ? ", strobe " + x.strobe + "%" : ""}${x.pan || x.tilt !== 50 ? `, pan ${x.pan}, tilt ${x.tilt}` : ""}`;
  };
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.name)}</title><style>${SD_SHEET_CSS}</style></head><body>
    ${sdDocHead("Lighting plan", esc(d.name) + (job ? " · " + esc(job) : ""), logo)}<p>${d.fixtures.length} lights · ${d.scenes.length} looks · ${d.chases.length} chases</p>
    <h2>Patch</h2><table><tr><th>#</th><th>Light</th><th>Type</th><th>Position</th><th>DMX</th><th>Channel order</th></tr>
    ${d.fixtures.map((f) => `<tr><td>${f.id}</td><td><b>${esc(f.name)}</b></td><td>${esc(FIXTURE_TYPES[f.type]?.label || f.type)}</td><td>${esc(f.position)}</td><td>U${f.universe} · ${f.address}–${f.address + fixtureChannels(f).length - 1}</td><td>${esc(fixtureChannels(f).join(", "))}</td></tr>`).join("")}</table>
    <h2>Looks</h2><table><tr><th>Look</th><th>What the lights do (anything not listed is off)</th></tr>
    ${d.scenes.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${Object.entries(s.looks).map(([id, l]) => `${esc(name(id))}: ${lookText(l)}`).join("<br>") || "All off"}</td></tr>`).join("")}</table>
    <h2>Chases</h2><table><tr><th>Chase</th><th>Steps (look · fade in · hold)</th></tr>
    ${d.chases.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${c.steps.map((st, i) => `${i + 1}. ${esc(d.scenes.find((s) => s.id === st.scene)?.name || "")} · ${st.fade / 1000} s · ${st.hold / 1000} s`).join("<br>")}</td></tr>`).join("")}</table>
    </body></html>`;
}
function sdPatchCsv(d) {
  const cell = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const rows = [["#", "Name", "Type", "Position", "Universe", "Start address", "Channels", "Channel order"], ...d.fixtures.map((f) => [f.id, f.name, FIXTURE_TYPES[f.type]?.label, f.position, f.universe, f.address, fixtureChannels(f).length, fixtureChannels(f).join(" / ")])];
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

// ---------- Google Drive ----------
// Files for a design, as Google Drive stores them (QLC+ and scene files exactly as made, lists as
// Google Sheets, sheets and plans as Google Docs). All go in the "Show files" folder.
async function sdLightingFiles(d) {
  const n = d.name.replace(/[^\w .&()-]+/g, "").trim() || "Lighting",
    logo = (await logoData()) || sdLogoUrl();
  return [
    { sub: "Show files", name: qlcWorkspace(d).name, as: "raw", text: qlcWorkspace(d).text },
    { sub: "Show files", name: n + " · patch list", as: "sheet", csv: sdPatchCsv(d) },
    { sub: "Show files", name: n + " · lighting plan", as: "doc", html: sdLightingHtml(d, logo) },
  ];
}
async function sdMixerFiles(d) {
  const n = d.name.replace(/[^\w .&()-]+/g, "").trim() || "Desk",
    logo = (await logoData()) || sdLogoUrl();
  const out = [
    { sub: "Show files", name: n + " · show sheet (spreadsheet)", as: "sheet", csv: mixerCsv(d) },
    { sub: "Show files", name: n + " · show sheet", as: "doc", html: sdMixSheetHtml(d, false, logo) },
  ];
  if (DESKS[d.desk]?.scene) out.push({ sub: "Show files", name: x32Scene(d).name, as: "raw", text: x32Scene(d).text });
  return out;
}
const sdFiles = (d) => (d.kind === "mixer" ? sdMixerFiles(d) : sdLightingFiles(d));
// Where a design's files go: its job's event folder (the event plan's, if the job has one), or its own
// folder under HD Events HQ › Show designs when it isn't linked to a job.
function sdDriveTarget(d) {
  const job = d.jobId && db.jobs.find((j) => String(j.id) === String(d.jobId));
  if (job) {
    const plan = canSee("Events") && db.plans.find((p) => p.jobId === job.id);
    if (plan) return { ref: "plan:" + plan.id, title: plan.title, year: (plan.eventDate || todayKey()).slice(0, 4) };
    return { ref: "job:" + job.id, title: job.title, year: String(job.start || todayKey()).slice(0, 4) };
  }
  return { ref: "show:" + d.id, title: d.name, year: todayKey().slice(0, 4) };
}
// Files of every show design linked to a job, for "Save to Drive" on the job or its event plan.
async function sdFilesForJob(jobId) {
  if (!canSee("Show Designer")) return [];
  return (await Promise.all(db.shows.filter((s) => String(s.jobId) === String(jobId)).map(sdFiles))).flat();
}
function sdDriveBar(d) {
  if (!driveReady()) return "";
  if (!driveInfo.connected) return me.owner ? `<p class="hint">Connect Google Drive under Branding and every file made here is also saved to your Drive.</p>` : "";
  const t = sdDriveTarget(d);
  return `<div class="toolbar">${driveButtons(t.ref, `sdSaveToDrive(${d.id})`, true)}<span class="hint">Every download is also saved to Google Drive, in ${d.jobId && sdJobName(d.jobId) ? "the event's folder" : "HD Events HQ › Show designs"} › Show files.</span></div>`;
}
async function sdSaveToDrive(id) {
  const d = db.shows.find((s) => s.id === id);
  if (!d) return;
  const t = sdDriveTarget(d);
  await sendToDrive(t.ref, t.title, t.year, await sdFiles(d));
}
// Save one file in the background, without interrupting.
async function sdDriveQuiet(file) {
  const d = sdDesign();
  file = await file;
  if (!file || !d || !driveInfo?.connected) return;
  const t = sdDriveTarget(d);
  try {
    const r = await fetch("/api/google/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...t, ...file }) });
    if (!r.ok) throw Error((await r.text()).slice(0, 200));
    const res = await r.json();
    if (res.folderLink && !driveFolders[t.ref]) {
      driveFolders[t.ref] = res.folderLink;
      if ($("sdStage") || document.querySelector(".sd-strips")) render();
    }
    toast("Saved to Google Drive: " + file.name);
  } catch (e) {
    alert("Downloaded, but it didn't save to Google Drive: " + e.message);
  }
}
