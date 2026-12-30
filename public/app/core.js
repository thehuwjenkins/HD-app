// HD Events HQ owner app: shared state, helpers and page rendering.
// The server puts the workspace into <script id="boot">; each feature lives in its own file in /app.
const DEFAULT_HD_LOGO = "/logo.png";
const boot = JSON.parse(document.getElementById("boot").textContent);
let db = boot.state;
// Who is signed in and what they may use (set by the server; the server enforces it too).
const me = boot.me || { role: "owner", owner: true, money: true, sections: [], write: [] };
const canWrite = (collection) => me.owner || (me.write || []).includes(collection);
const hasSection = (key) => me.owner || (me.sections || []).includes(key);
document.documentElement.classList.toggle("no-money", !me.money);
// Fill in fields that older records may be missing (display defaults only; not saved unless the record is edited).
db.jobs = (db.jobs || []).map((j) => ({
  ...j,
  client: j.client || "",
  venue: j.venue || "",
  contact: j.contact || "",
  load: j.load || "",
  notes: j.notes || "",
  kit: Array.isArray(j.kit) ? j.kit : j.item ? [{ item: j.item, qty: Number(j.qty) || 1 }] : [],
}));
db.inventory = (db.inventory || []).map((i) => ({ ...i, category: i.category || guessCategory(i.name) }));
db.staff = db.staff || [];
db.packages = db.packages || [];
db.crossHires = db.crossHires || [];
db.quotes = db.quotes || [];
db.branding = db.branding || { logo: DEFAULT_HD_LOGO };
db.crewInvites = db.crewInvites || [];
db.plans = db.plans || [];
db.jobReports = db.jobReports || [];
db.jobTemplates = db.jobTemplates || [];
db.shows = db.shows || [];
let inventoryView = "grid";
let inventoryQuery = "";
let inventoryCat = "";
let activeClient = null;
let editingJob = null;
let draftKit = [];
let tab = "Overview";
// The menu: eight sections, each holding one or more pages shown as tabs. [section, [[page, tab label]]]
// Page names are kept from before the menu was shortened, so links, access areas and "reopen where I left off" still work.
const navSections = [
  ["Home", [["Overview", "Overview"], ["My Workday", "My Workday"]]],
  ["Calendar", [["Calendar", "Calendar"], ["Out & back", "Out & back"]]],
  ["Jobs", [["Jobs", "List"], ["Pipeline", "Board"], ["Money", "Money"], ["Projects", "Projects"]]],
  ["Clients", [["CRM", "Clients"]]],
  ["Kit", [["Inventory", "Inventory"], ["Packages", "Packages"], ["Cross-hire", "Cross-hire"], ["Warehouses", "Warehouses"]]],
  ["Crew", [["Staff", "Staff"], ["Crew Portal", "Crew preview"]]],
  ["Events & design", [["Events", "Events"], ["Show Designer", "Show Designer"]]],
  ["Settings", [["Branding", "Branding"], ["People & access", "People & access"], ["Backups & history", "Backups & history"]]],
];
const allPages = navSections.flatMap(([, items]) => items.map(([n]) => n));
// The pages of a section this person can open. My Workday sits on Home for anyone who has the full Overview.
const sectionPages = (items) => items.filter(([n]) => canSee(n) && !(n === "My Workday" && (me.owner || hasSection("jobs"))));
const sectionOf = (page) => navSections.find(([, items]) => items.some(([n]) => n === (page === "Sign-ups" ? "Events" : page)));
// What a page is called on screen, for "back" links.
const pageLabel = (page) => (page === "Overview" ? "Home" : page === "Jobs" ? (phoneHQ() ? "Upcoming jobs" : "All jobs") : page === "CRM" ? "Clients" : page === "Show Designer" && phoneHQ() ? "Show builder" : page === "Pipeline" ? "Board" : page);
// Pages each area unlocks for team members (matches src/roles.js).
const SECTION_PAGES = {
  overview: ["Overview"],
  planner: ["Events", "Sign-ups"],
  jobs: ["Pipeline", "Out & back", "Calendar", "Jobs", "Show Designer", "Cross-hire", "Warehouses"],
  tasks: ["My Workday", "Projects"],
  kit: ["Inventory", "Packages", "Cross-hire", "Warehouses"],
  people: ["Staff", "Crew Portal", "CRM"],
};
const canSee = (page) => me.owner || (page === "Money" ? me.money && hasSection("jobs") : (me.sections || []).some((s) => (SECTION_PAGES[s] || []).includes(page)));
const $ = (id) => document.getElementById(id);
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const uid = () => Date.now() + Math.floor(Math.random() * 10000);
const panel = (title, inner) => `<div class="panel"><h2>${title}</h2>${inner}</div>`;
const row = (a, b) => `<div class="line"><div>${a}</div><div>${b}</div></div>`;
const form = (fields, action, label) =>
  `<form class="form" onsubmit="${action}(event)">${fields.map((f) => `<label><div class="muted" style="margin-bottom:5px">${f.label}</div>${f.select ? `<select class="field" name="${f.name}">${f.select.map((v) => `<option>${esc(v)}</option>`).join("")}</select>` : `<input class="field" name="${f.name}" type="${f.type || "text"}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.required === false ? "" : "required"} placeholder="${esc(f.placeholder || "")}" />`}</label>`).join("")}<div class="wide"><button class="btn" type="submit">${label}</button></div></form>`;
// A form kept behind an "Add" button, under the list's heading. It stays open while the page redraws.
const formsOpen = new Set();
const addForm = (key, label, inner) => `<details class="add-form" ${formsOpen.has(key) ? "open" : ""} ontoggle="this.open ? formsOpen.add('${key}') : formsOpen.delete('${key}')"><summary class="btn small">${label}</summary><div class="add-form-body">${inner}</div></details>`;
const data = (e) => Object.fromEntries(new FormData(e.target));
function go(name) {
  // My Workday sits on Home for anyone who has the full Overview.
  if (name === "My Workday" && canSee("Overview") && (me.owner || hasSection("jobs"))) return goWorkday();
  const moved = tab !== name;
  tab = name;
  render();
  if (moved) window.scrollTo(0, 0);
}
// The menu: Jobs always goes to the list, not the job last opened. Every section opens at the top.
function navTo(name) {
  if (name === "Jobs" && !jobEditorOpen) openJobId = null;
  go(name);
  if (name !== "My Workday") window.scrollTo(0, 0);
}
function goWorkday() {
  tab = "Overview";
  render();
  setTimeout(() => $("workday")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
}
const pages = {
  Overview: () => overview(),
  Events: () => planner(),
  // Sign-ups now live inside each event (Events › the event › Sign-ups); old links land there.
  "Sign-ups": () => ((plannerSignups = "beachfest"), planner()),
  Pipeline: () => pipeline(),
  "Out & back": () => dayBoard(),
  Calendar: () => calendar(),
  Jobs: () => (phoneHQ() && !openJobId && !jobEditorOpen ? upcomingJobs() : jobs()),
  Money: () => moneyView(),
  "Show Designer": () => showDesigner(),
  // My Workday is part of Home now; this page is kept for team members who only have tasks.
  "My Workday": () => workday(),
  Inventory: () => inventory(),
  Packages: () => packages(),
  "Cross-hire": () => crossHire(),
  Warehouses: () => warehouses(),
  Staff: () => staff(),
  "Crew Portal": () => crewPortal(),
  CRM: () => crm(),
  Projects: () => projects(),
  Branding: () => branding(),
  "People & access": () => peopleAccess(),
  "Backups & history": () => backupsPage(),
};
// The menu, page heading and page tabs. A phone gets its own short menu (see phone.js).
function drawMenu() {
  const shortCount = bookedShortages().length; // enquiries may never happen, so they don't count here
  const badge = (n) => (n === "Cross-hire" && shortCount ? `<span class="count" title="Kit shortages on booked jobs">${shortCount}</span>` : "");
  const phone = phoneHQ();
  const here = sectionOf(tab);
  document.body.classList.toggle("phone-hq", phone);
  $("phoneSwitch").hidden = !phoneScreen.matches || !phonePages().length;
  $("phoneSwitch").textContent = phone ? "Open full HQ" : "Use simple phone version";
  $("nav").innerHTML = phone ? phonePages().map(([n, label]) => `<button class="nav ${n === tab ? "active" : ""}" ${n === tab ? 'aria-current="page"' : ""} onclick="navTo('${n}')">${label}</button>`).join("") : navSections
    .map(([name, items]) => [name, sectionPages(items)])
    .filter(([, items]) => items.length)
    .map(
      ([name, items]) =>
        `<button class="nav ${name === here?.[0] ? "active" : ""}" ${name === here?.[0] ? 'aria-current="page"' : ""} onclick="navTo('${items[0][0]}')">${esc(name)}${items.map(([n]) => badge(n)).join("")}</button>`,
    )
    .join("");
  const ok = canSee(tab);
  $("heading").textContent = !ok ? "HQ" : (phone && phonePages().find(([n]) => n === tab)?.[1]) || here[0];
  // Tabs for the section's pages. Inside a job they'd only be in the way.
  const items = ok ? sectionPages(here[1]) : [];
  const inJob = tab === "Jobs" && (openJobId || jobEditorOpen);
  $("subnav").innerHTML =
    items.length > 1 && !inJob && !phone
      ? items.map(([n, label]) => `<button class="${n === tab ? "active" : ""}" ${n === tab ? 'aria-current="page"' : ""} onclick="navTo('${n}')">${esc(label)}${badge(n)}</button>`).join("")
      : "";
}
function render() {
  updateBrandMark();
  if (!canSee(tab)) tab = allPages.find(canSee) || tab;
  const ok = canSee(tab);
  drawMenu();
  $("content").innerHTML = ok ? (pages[tab] || pages.Overview)() : '<p class="empty">You don\'t have access to any areas yet. Ask Huw.</p>';
  rememberPlace();
}
// Saving, backup and sign out live in one menu. A warning shows beside it only when saving or the backup fails.
function hqWarn(text, title = "") {
  const el = $("hqWarning");
  el.hidden = !text;
  el.textContent = text || "";
  el.title = title;
}
// Remember the page (and the job open in the editor) so HQ reopens where you left off.
function rememberPlace() {
  try {
    localStorage.setItem("hq-last-place", JSON.stringify({ tab, job: tab === "Jobs" && typeof openJobId !== "undefined" ? openJobId : null }));
  } catch {}
}
function restorePlace() {
  try {
    const last = JSON.parse(localStorage.getItem("hq-last-place") || "null");
    if (!last || !pages[last.tab] || !canSee(last.tab) || last.tab === "Sign-ups") return false;
    if (last.job && db.jobs.some((j) => j.id === last.job)) {
      tab = "Jobs";
      openJob(last.job);
      return true;
    }
    tab = last.tab;
  } catch {}
  return false;
}
// Coloured label for a job's pipeline stage.
function stageTag(job) {
  // Progress only: an invoiced job's kit is back, and its invoice shows on the payment line.
  if (job.invoiceOnly) return '<span class="stage" data-stage="invoiced">Invoice only</span>';
  if (job.lostAt) return '<span class="stage" data-stage="enquiry">Didn\u2019t go ahead</span>';
  const st = stageOf(job) === "invoiced" ? "returned" : stageOf(job);
  return `<span class="stage" data-stage="${st}">${STAGE_LABELS[st]}</span>`;
}
const cats = ["Audio", "Visual", "Lighting", "Backline", "Stage & Rigging", "Power Distribution", "Transport", "Install", "Labour / Crew"];
const money = (n) => (me.money ? "£" + (Number(n) || 0).toFixed(2) : "—");
// Crew lines are charged per person per day or hour: people × days/hours × rate. Everything else is qty × price.
const CREW_CAT = "Labour / Crew";
const isCrewLine = (k) => (k.category || "") === CREW_CAT;
const lineTotal = (k) => lineAmount(k); // shared with the server (stock.js)
const crewQtyText = (k) => `${Number(k.qty) || 0} crew × ${Number(k.time) || 1} ${k.unit === "hour" ? "hour" : "day"}${(Number(k.time) || 1) === 1 ? "" : "s"}`;
function inputTime(value, end) {
  if (!value) return "";
  if (value.length !== 10) return value;
  return new Date(Date.parse(value + "T00:00:00Z") + (end ? 86400000 : 0)).toISOString().slice(0, 16);
}
function guessCategory(name) {
  let n = name.toLowerCase();
  if (/truck|van|delivery|transport|mileage|fuel/.test(n)) return "Transport";
  if (/drum|snare|cymbal|kit\b|guitar|bass amp|combo|amp head|marshall|fender|ashdown|keyboard/.test(n)) return "Backline";
  if (/distro|distribution|16a|32a|63a|125a|ceeform|powercon|iec|extension|cable drum|generator|power/.test(n)) return "Power Distribution";
  if (/rigging|truss|stage|hoist|chain|motor/.test(n)) return "Stage & Rigging";
  if (/light|par |moving head|dimmer|dmx|spotlight/.test(n)) return "Lighting";
  if (/led wall|projector|screen|camera|video|hdmi|vision|\btv\b|monitor|display/.test(n)) return "Visual";
  if (/crew|engineer|technician|operator|rigger|freelancer/.test(n)) return "Labour / Crew";
  if (/install|mount|bracket|fixing/.test(n)) return "Install";
  return "Audio";
}
