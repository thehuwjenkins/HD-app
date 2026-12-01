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
  return d.kind === "mixer" ? sdMixerPage(d) : sdLightingPage(d);
}

// ---------- List of designs ----------
function sdList() {
  const list = [...db.shows].sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));
  const add = sdCanEdit()
    ? `<div class="toolbar">
        <button class="btn" onclick="sdNew('lighting')">New lighting design</button>
        <button class="btn secondary" onclick="sdNew('lighting','starter')">Lighting starter rig</button>
        <button class="btn" onclick="sdNew('mixer')">New desk setup</button>
        <button class="btn secondary" onclick="sdNew('mixer','band')">Band, 20 channels</button>
        <button class="btn secondary" onclick="sdNew('mixer','talk')">Conference, 8 channels</button>
      </div>`
    : "";
  return panel(
    "Show designs",
    add +
      (list.length
        ? list
            .map((s) =>
              row(
                `<b>${esc(s.name)}</b><div class="muted">${s.kind === "mixer" ? "Desk setup · " + esc(DESKS[s.desk]?.label || "") + " · " + (s.channels || []).length + " channels" : "Lighting · " + (s.fixtures || []).length + " fixtures · " + (s.scenes || []).length + " looks · " + (s.chases || []).length + " chases"}${s.jobId && sdJobName(s.jobId) ? " · " + esc(sdJobName(s.jobId)) : ""}</div>`,
                `<button class="btn small" onclick="sdOpen(${s.id})">Open</button>${sdCanEdit() ? ` <button class="btn small ghost" onclick="sdCopy(${s.id})">Duplicate</button> <button class="btn small danger" onclick="sdDelete(${s.id})">Delete</button>` : ""}`,
              ),
            )
            .join("")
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
  const base = { id, kind, name: kind === "mixer" ? "New desk setup" : "New lighting design", jobId: "", notes: "", updated: new Date().toISOString() };
  let d;
  if (kind === "mixer") d = { ...base, ...cleanMixer(template === "band" ? SD_BAND : template === "talk" ? SD_TALK : { desk: "SQ5", channels: [], mixes: [] }) };
  else d = { ...base, ...cleanLighting(template === "starter" ? sdStarterRig() : {}) };
  if (template === "band") d.name = "Band, 20 channels";
  if (template === "talk") d.name = "Conference, 8 channels";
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
    <div class="toolbar"><button class="btn small ghost" onclick="sdBack()">← All designs</button><span class="tag">${d.kind === "mixer" ? "Desk setup" : "Lighting"}</span></div>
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
    "20 channels for a 5-piece band on an SQ-5, all labelled and colour coded",
    "Add 4 monitor mixes and a reverb and delay send",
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
    <form onsubmit="sdAskAi(event)"><textarea class="field" id="sdAsk" rows="3" placeholder="${d.kind === "mixer" ? "e.g. 20 channels for an SQ-5, labelled for a 5-piece band" : "e.g. Make a red and white chase on the front pars"}" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();this.form.requestSubmit()}"></textarea>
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
    const design = d.kind === "mixer" ? cleanMixer(d) : cleanLighting(d);
    const res = await fetch("/api/ai/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: d.kind, prompt: q, design }) });
    const body = await res.text();
    if (!res.ok) throw Error(body.slice(0, 300));
    const r = JSON.parse(body);
    let note = "";
    if (r.design && sdCanEdit()) {
      sdUndo = JSON.parse(JSON.stringify(d));
      Object.assign(d, r.design);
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
  sdDownload(f.name, f.text, "application/xml", sdLightingFiles(d)[0]);
}
function sdExportPatch() {
  const d = sdDesign();
  sdDownload(d.name.replace(/[^\w .-]+/g, "") + " patch.csv", sdPatchCsv(d), "text/csv;charset=utf-8", sdLightingFiles(d)[1]);
}

// ---------- Mixing desk ----------
const SD_BAND = {
  desk: "SQ5",
  channels: [
    ["Kick In", "red", false, "Drums", "Beta 91A"],
    ["Kick Out", "red", false, "Drums", "D112 / Beta 52"],
    ["Snare Top", "red", false, "Drums", "SM57"],
    ["Snare Btm", "red", false, "Drums", "SM57, phase flip"],
    ["Hi-Hat", "red", true, "Drums", "Small condenser"],
    ["Tom 1", "red", false, "Drums", "e604"],
    ["Tom 2", "red", false, "Drums", "e604"],
    ["Floor Tom", "red", false, "Drums", "e604"],
    ["OH L", "red", true, "Drums", "Condenser"],
    ["OH R", "red", true, "Drums", "Condenser"],
    ["Bass DI", "green", true, "Bass", "Active DI"],
    ["Gtr 1", "yellow", false, "Guitars", "SM57 on cab"],
    ["Gtr 2", "yellow", false, "Guitars", "SM57 on cab"],
    ["Keys L", "purple", true, "Keys", "Active DI"],
    ["Keys R", "purple", true, "Keys", "Active DI"],
    ["Lead Vox", "blue", false, "Vocals", "SM58 / Beta 58"],
    ["BV 1", "blue", false, "Vocals", "SM58"],
    ["BV 2", "blue", false, "Vocals", "SM58"],
    ["PB L", "white", false, "Playback", "Laptop / phone"],
    ["PB R", "white", false, "Playback", "Laptop / phone"],
  ].map(([name, colour, phantom, group, notes], i) => ({ name, colour, phantom, group, notes, source: "Local " + (i + 1) })),
  mixes: [
    { name: "Mon 1 Vox", type: "Aux" },
    { name: "Mon 2 Gtr", type: "Aux" },
    { name: "Mon 3 Bass", type: "Aux" },
    { name: "Mon 4 Drums", type: "Aux" },
    { name: "Reverb", type: "FX" },
    { name: "Delay", type: "FX" },
  ],
};
const SD_TALK = {
  desk: "SQ5",
  channels: [
    ["Lectern", "blue", true, "Speech", "Gooseneck condenser"],
    ["Radio HH 1", "blue", false, "Speech", "Handheld"],
    ["Radio HH 2", "blue", false, "Speech", "Handheld"],
    ["Lav 1", "cyan", false, "Speech", "Lapel"],
    ["Lav 2", "cyan", false, "Speech", "Lapel"],
    ["Panel", "cyan", false, "Speech", "Table mic"],
    ["Laptop L", "white", false, "Playback", "DI"],
    ["Laptop R", "white", false, "Playback", "DI"],
  ].map(([name, colour, phantom, group, notes], i) => ({ name, colour, phantom, group, notes, source: "Local " + (i + 1) })),
  mixes: [{ name: "Stage foldback", type: "Aux" }, { name: "Record feed", type: "Aux" }],
};
function sdMixerPage(d) {
  const desk = DESKS[d.desk] || DESKS.SQ5,
    ro = sdCanEdit() ? "" : "disabled";
  const exports = `<button class="btn" onclick="sdMixCsv()" ${d.channels.length ? "" : "disabled"}>Channel list (CSV)</button>
    <button class="btn secondary" onclick="sdMixPrint()" ${d.channels.length ? "" : "disabled"}>Print channel sheet</button>
    ${desk.scene ? `<button class="btn secondary" onclick="sdMixScene()" ${d.channels.length ? "" : "disabled"}>${esc(desk.label)} scene (.scn)</button>` : ""}
    <span class="hint">${desk.scene ? "Load the scene with X32-Edit / M32-Edit, or from USB on the desk. It sets names, colours, sources and 48V; gains start at 0 dB." : "Allen & Heath and most other desks keep show files in their own closed format, so HQ can't write one directly. Use the printed sheet or the scribble strips here to name and colour the channels on the desk (or in its app), then save it as a show on the desk."}</span>`;
  const strips = `<div class="sd-strips">${d.channels.map((c, i) => `<div class="sd-strip" style="--c:${DESK_COLOURS[c.colour][1]}" title="${esc(c.source + (c.notes ? " · " + c.notes : ""))}"><div class="n">${i + 1}</div><div class="name">${esc(c.name || "—")}</div>${c.phantom ? '<div class="p48">48V</div>' : ""}</div>`).join("")}</div>`;
  const colourOpts = (sel) => Object.entries(DESK_COLOURS).map(([k, [l]]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${l}</option>`).join("");
  const table = d.channels.length
    ? `<div class="tablewrap"><table class="sd-table"><thead><tr><th>Ch</th><th>Name</th><th>Source</th><th>Colour</th><th>48V</th><th>Group</th><th>Notes (mic / DI)</th><th></th></tr></thead><tbody>
      ${d.channels
        .map(
          (c, i) => `<tr><td><span class="sd-dot" style="background:${DESK_COLOURS[c.colour][1]}"></span>${i + 1}</td>
        <td><input class="field" maxlength="24" value="${esc(c.name)}" ${ro} onchange="sdCh(${i},'name',this.value)"></td>
        <td><input class="field" value="${esc(c.source)}" ${ro} onchange="sdCh(${i},'source',this.value)"></td>
        <td><select class="field" ${ro} onchange="sdCh(${i},'colour',this.value)">${colourOpts(c.colour)}</select></td>
        <td><input type="checkbox" class="check" ${c.phantom ? "checked" : ""} ${ro} onchange="sdCh(${i},'phantom',this.checked)" aria-label="48V phantom power"></td>
        <td><input class="field" value="${esc(c.group)}" ${ro} onchange="sdCh(${i},'group',this.value)"></td>
        <td><input class="field" value="${esc(c.notes)}" ${ro} onchange="sdCh(${i},'notes',this.value)"></td>
        <td>${sdCanEdit() ? `<button class="btn small ghost" onclick="sdChMove(${i},-1)" aria-label="Move up">↑</button><button class="btn small ghost" onclick="sdChMove(${i},1)" aria-label="Move down">↓</button><button class="btn small danger" onclick="sdChDelete(${i})" aria-label="Remove channel">×</button>` : ""}</td></tr>`,
        )
        .join("")}</tbody></table></div>`
    : `<div class="empty">No channels yet. Set how many you need, or ask the AI helper.</div>`;
  const mixes = `<h3>Mixes (monitors, FX, groups)</h3>${
    d.mixes.length
      ? `<div class="tablewrap"><table class="sd-table"><thead><tr><th>#</th><th>Name</th><th>Type</th><th>Notes</th><th></th></tr></thead><tbody>${d.mixes
          .map(
            (m, i) => `<tr><td>${i + 1}</td><td><input class="field" maxlength="24" value="${esc(m.name)}" ${ro} onchange="sdMix(${i},'name',this.value)"></td>
        <td><select class="field" ${ro} onchange="sdMix(${i},'type',this.value)">${MIX_TYPES.map((t) => `<option ${t === m.type ? "selected" : ""}>${t}</option>`).join("")}</select></td>
        <td><input class="field" value="${esc(m.notes)}" ${ro} onchange="sdMix(${i},'notes',this.value)"></td>
        <td>${sdCanEdit() ? `<button class="btn small danger" onclick="sdMixDelete(${i})" aria-label="Remove mix">×</button>` : ""}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : '<p class="muted">No mixes yet.</p>'
  }${sdCanEdit() ? `<div class="toolbar" style="margin-top:10px"><button class="btn small secondary" onclick="sdMixAdd()">+ Add mix</button></div>` : ""}`;
  return (
    sdHeader(d, exports) +
    `<div class="sd-grid"><div class="panel"><h2>Desk view</h2>
      <div class="toolbar"><label><span class="muted">Desk </span><select class="field sd-inline" ${ro} onchange="sdField('desk',this.value)">${Object.entries(DESKS).map(([k, x]) => `<option value="${k}" ${k === d.desk ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label>
      ${sdCanEdit() ? `<label><span class="muted">Channels </span><input class="field sd-num-in sd-inline" id="sdChCount" type="number" min="0" max="${desk.inputs}" value="${d.channels.length}"></label><button class="btn small secondary" onclick="sdChCount()">Set</button>` : ""}
      <span class="muted">${d.channels.length} of ${desk.inputs} inputs · ${d.channels.filter((c) => c.phantom).length} on 48V</span></div>
      ${strips}</div>${sdAiPanel(d)}</div>
    <div class="panel"><h2>Channel list</h2>${table}${mixes}</div>`
  );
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
function sdChDelete(i) {
  const d = sdDesign();
  d.channels.splice(i, 1);
  sdTouch(d);
  render();
}
function sdChCount() {
  const d = sdDesign(),
    n = Math.min(DESKS[d.desk].inputs, Math.max(0, Math.round(+$("sdChCount").value || 0)));
  if (n < d.channels.length && d.channels.slice(n).some((c) => c.name) && !confirm(`Remove channels ${n + 1}–${d.channels.length}?`)) return;
  while (d.channels.length < n) d.channels.push({ name: "Ch " + (d.channels.length + 1), source: "Local " + (d.channels.length + 1), colour: "off", phantom: false, group: "", notes: "" });
  d.channels.length = n;
  sdTouch(d);
  render();
}
function sdMix(i, k, v) {
  const d = sdDesign();
  if (!d?.mixes[i]) return;
  d.mixes[i][k] = v;
  Object.assign(d, cleanMixer(d));
  sdTouch(d);
  render();
}
function sdMixAdd() {
  const d = sdDesign();
  d.mixes.push({ name: "Mix " + (d.mixes.length + 1), type: "Aux", notes: "" });
  sdTouch(d);
  render();
}
function sdMixDelete(i) {
  const d = sdDesign();
  d.mixes.splice(i, 1);
  sdTouch(d);
  render();
}
function sdMixCsv() {
  const d = sdDesign();
  sdDownload(d.name.replace(/[^\w .-]+/g, "") + " channel list.csv", mixerCsv(d), "text/csv;charset=utf-8", sdMixerFiles(d)[0]);
}
function sdMixScene() {
  const d = sdDesign(),
    f = x32Scene(d);
  sdDownload(f.name, f.text, "text/plain", sdMixerFiles(d).find((x) => x.as === "raw"));
}
function sdMixPrint() {
  const d = sdDesign(),
    w = window.open("", "_blank");
  if (!w) return alert("Allow pop-ups to print the channel sheet.");
  sdDriveQuiet(sdMixerFiles(d)[1]);
  w.document.write(sdMixSheetHtml(d).replace("</body>", "<script>print()<\/script></body>"));
  w.document.close();
}
const SD_SHEET_CSS = `body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{margin:0 0 4px;font-size:22px}h2{font-size:16px;margin:18px 0 6px}p{margin:0 0 14px;color:#555}
  table{border-collapse:collapse;width:100%;font-size:13px;margin-bottom:18px}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#eee}
  .sw{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid #999;vertical-align:-2px;margin-right:5px}`;
function sdMixSheetHtml(d) {
  const job = sdJobName(d.jobId);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.name)}</title><style>${SD_SHEET_CSS}</style></head><body>
    <h1>${esc(d.name)}</h1><p>${esc(DESKS[d.desk]?.label || "")}${job ? " · " + esc(job) : ""} · ${d.channels.length} channels</p>
    <table><tr><th>Ch</th><th>Name</th><th>Source</th><th>Colour</th><th>48V</th><th>Group</th><th>Mic / DI / notes</th></tr>
    ${d.channels.map((c, i) => `<tr><td>${i + 1}</td><td><b>${esc(c.name)}</b></td><td>${esc(c.source)}</td><td><span class="sw" style="background:${DESK_COLOURS[c.colour][1]}"></span>${DESK_COLOURS[c.colour][0]}</td><td>${c.phantom ? "48V" : ""}</td><td>${esc(c.group)}</td><td>${esc(c.notes)}</td></tr>`).join("")}</table>
    ${d.mixes.length ? `<table><tr><th>Mix</th><th>Name</th><th>Type</th><th>Notes</th></tr>${d.mixes.map((m, i) => `<tr><td>${i + 1}</td><td><b>${esc(m.name)}</b></td><td>${m.type}</td><td>${esc(m.notes)}</td></tr>`).join("")}</table>` : ""}
    </body></html>`;
}
// Lighting plan as a document: the patch, what each look does, and each chase's steps.
function sdLightingHtml(d) {
  const job = sdJobName(d.jobId),
    name = (id) => d.fixtures.find((f) => String(f.id) === String(id))?.name || "Light " + id;
  const lookText = (l) => {
    const x = cleanLook(l);
    return `<span class="sw" style="background:${x.colour}"></span>${x.dim}%${x.strobe ? ", strobe " + x.strobe + "%" : ""}${x.pan || x.tilt !== 50 ? `, pan ${x.pan}, tilt ${x.tilt}` : ""}`;
  };
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.name)}</title><style>${SD_SHEET_CSS}</style></head><body>
    <h1>${esc(d.name)}</h1><p>Lighting plan${job ? " · " + esc(job) : ""} · ${d.fixtures.length} lights · ${d.scenes.length} looks · ${d.chases.length} chases</p>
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
function sdLightingFiles(d) {
  const n = d.name.replace(/[^\w .&()-]+/g, "").trim() || "Lighting";
  return [
    { sub: "Show files", name: qlcWorkspace(d).name, as: "raw", text: qlcWorkspace(d).text },
    { sub: "Show files", name: n + " · patch list", as: "sheet", csv: sdPatchCsv(d) },
    { sub: "Show files", name: n + " · lighting plan", as: "doc", html: sdLightingHtml(d) },
  ];
}
function sdMixerFiles(d) {
  const n = d.name.replace(/[^\w .&()-]+/g, "").trim() || "Desk";
  const out = [
    { sub: "Show files", name: n + " · channel list", as: "sheet", csv: mixerCsv(d) },
    { sub: "Show files", name: n + " · channel sheet", as: "doc", html: sdMixSheetHtml(d) },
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
    const plan = canSee("Event Planner") && db.plans.find((p) => p.jobId === job.id);
    if (plan) return { ref: "plan:" + plan.id, title: plan.title, year: (plan.eventDate || todayKey()).slice(0, 4) };
    return { ref: "job:" + job.id, title: job.title, year: String(job.start || todayKey()).slice(0, 4) };
  }
  return { ref: "show:" + d.id, title: d.name, year: todayKey().slice(0, 4) };
}
// Files of every show design linked to a job, for "Save to Drive" on the job or its event plan.
function sdFilesForJob(jobId) {
  if (!canSee("Show Designer")) return [];
  return db.shows.filter((s) => String(s.jobId) === String(jobId)).flatMap(sdFiles);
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
  await sendToDrive(t.ref, t.title, t.year, sdFiles(d));
}
// Save one file in the background, without interrupting.
async function sdDriveQuiet(file) {
  const d = sdDesign();
  if (!file || !d || !driveInfo?.connected) return;
  const t = sdDriveTarget(d);
  try {
    const r = await fetch("/api/google/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...t, ...file }) });
    if (!r.ok) throw Error((await r.text()).slice(0, 200));
    const res = await r.json();
    if (res.folderLink && !driveFolders[t.ref]) {
      driveFolders[t.ref] = res.folderLink;
      if ($("sdStage") || $("sdChCount")) render();
    }
    toast("Saved to Google Drive: " + file.name);
  } catch (e) {
    alert("Downloaded, but it didn't save to Google Drive: " + e.message);
  }
}
