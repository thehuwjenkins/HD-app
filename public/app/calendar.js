// Calendar: one bar per job across a month, two weeks or a week, filtered by status and crew.
// On a phone the same dates show as a day-by-day list. Below: the chosen day's jobs, crew and kit out.
let calFrom = todayKey(), // any day in the dates on show
  calDay = todayKey(),
  calCrew = "",
  calView = "",
  calKitDay = ""; // phone: the day whose kit is open
const calHidden = new Set(); // statuses switched off in the key
const CAL_VIEWS = [["month", "Month"], ["2weeks", "2 weeks"], ["week", "Week"]];
const calPhone = window.matchMedia("(max-width: 700px)");
calPhone.addEventListener("change", () => tab === "Calendar" && render());
try { calView = localStorage.getItem("hq-cal-view") || ""; } catch {}
if (!CAL_VIEWS.some(([v]) => v === calView)) calView = calPhone.matches ? "week" : "month";

function crewFor(job) {
  const ids = new Set([job.staffId, ...db.crewInvites.filter((i) => String(i.jobId) === String(job.id)).map((i) => i.staffId)].filter(Boolean).map(String));
  return db.staff.filter((m) => ids.has(String(m.id)));
}
const onCalendar = (j) => !j.invoiceOnly && !j.lostAt && !isQuoteOnly(j) && !!jobDays(j);
function calJobs() {
  return db.jobs.filter((j) => onCalendar(j) && !calHidden.has(stageOf(j)) && (!calCrew || crewFor(j).some((m) => String(m.id) === calCrew))).sort((a, b) => (a.start || "").localeCompare(b.start || ""));
}
function calRange() {
  if (calView !== "month") return [weekStart(calFrom), calView === "week" ? 7 : 14];
  const first = calFrom.slice(0, 8) + "01", start = weekStart(first), next = addDays(first, 32).slice(0, 7) + "-01";
  return [start, Math.ceil((dayMs(next) - dayMs(start)) / DAY / 7) * 7];
}
function setCalView(v) {
  calView = v;
  calFrom = calDay;
  try { localStorage.setItem("hq-cal-view", v); } catch {}
  render();
}
function calToday() {
  calFrom = calDay = todayKey();
  render();
}
function calShift(n) {
  calFrom = calView === "month" ? addDays(calFrom.slice(0, 8) + "15", n * 30).slice(0, 8) + "01" : addDays(weekStart(calFrom), n * (calView === "week" ? 7 : 14));
  calDay = calFrom;
  render();
}
const calDue = (d) => db.plans.flatMap((p) => p.stages.flatMap((s) => s.items.filter((i) => i.due === d && i.status !== "done" && i.status !== "na").map((i) => ({ p, i }))));
// Crew still to find on a job, shown as a mark on its bar.
const need = (j) => crewToFind(parentJob(j) || j);
const phaseChips = (list) => (list.length ? `<div class="phases">${list.map((p) => `<span><b>${p.label}</b> ${p.time}</span>`).join("")}</div>` : "");

function calendar() {
  const [start, count] = calRange(), end = addDays(start, count - 1), list = calJobs(), phone = calPhone.matches;
  const f = (d, o) => fmtDay(d, o), sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const title = calView === "month" ? f(calFrom.slice(0, 8) + "01", { month: "long", year: "numeric" }) : f(start, sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" }) + " – " + f(end, { day: "numeric", month: "short", year: "numeric" });
  const what = { month: "month", "2weeks": "two weeks", week: "week" }[calView];
  return `<div class="panel cal-panel"><div class="cal-head"><div class="toolbar"><button class="btn small secondary" onclick="calShift(-1)" aria-label="Previous ${what}">←</button><h2>${title}</h2><button class="btn small secondary" onclick="calShift(1)" aria-label="Next ${what}">→</button><button class="btn small ghost" onclick="calToday()">Today</button></div>
  <div class="toolbar"><div class="seg" role="radiogroup" aria-label="Calendar view">${CAL_VIEWS.map(([v, l]) => `<label><input type="radio" name="calView" ${v === calView ? "checked" : ""} onchange="setCalView('${v}')"><span>${l}</span></label>`).join("")}</div><select class="field" onchange="calCrew=this.value;render()" aria-label="Show jobs for"><option value="">All crew</option>${db.staff.map((m) => `<option value="${m.id}" ${String(m.id) === calCrew ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div></div>
  <div class="legend cal-key" role="group" aria-label="Show or hide a status">${STAGES.map((s) => `<button type="button" class="stage" data-stage="${s}" aria-pressed="${!calHidden.has(s)}" onclick="calHidden.has('${s}')?calHidden.delete('${s}'):calHidden.add('${s}');render()">${STAGE_LABELS[s]}</button>`).join("")}${calHidden.size ? `<button type="button" class="btn small ghost" onclick="calHidden.clear();render()">Show all</button>` : '<span class="muted">Tap a status to hide it</span>'}<span class="muted"><span class="cal-need" aria-hidden="true">!</span> crew still to find</span></div>
  ${phone ? calAgenda(start, count, list) : calGrid(start, count, list)}</div>
  ${phone ? "" : calDayPanel(calDay, list)}`;
}
// ---------- Laptop: one bar per job in each week ----------
function calGrid(start, count, list) {
  const today = todayKey(), weeks = [], max = calView === "month" ? 4 : 99;
  for (let w = 0; w < count; w += 7) {
    const from = addDays(start, w), to = addDays(from, 6), days = Array.from({ length: 7 }, (_, n) => addDays(from, n));
    const ends = [], more = Array(7).fill(0);
    let bars = "";
    for (const j of list.filter((x) => overlaps(x, from, to))) {
      const [a, b] = jobDays(j), i = a < from ? 0 : days.indexOf(a), n = b > to ? 6 : days.indexOf(b);
      let lane = ends.findIndex((e) => e < i);
      if (lane < 0) lane = ends.length;
      ends[lane] = n;
      if (lane >= max) { for (let x = i; x <= n; x++) more[x]++; continue; }
      bars += `<button type="button" class="cal-bar ${a < from ? "from-before" : ""} ${b > to ? "goes-on" : ""}" data-stage="${stageOf(j)}" style="grid-column:${i + 1}/${n + 2};grid-row:${lane + 2}" onclick="openJob(${(parentJob(j) || j).id})" title="${esc(j.title)} · ${STAGE_LABELS[stageOf(j)]} · ${esc(fmtRange(j))}${need(j) ? " · " + neededText(need(j)) : ""}">${need(j) ? '<span class="cal-need" aria-hidden="true">!</span>' : ""}${esc(j.title)}</button>`;
    }
    const lanes = Math.min(ends.length, max);
    const cells = days.map((d, n) => {
      const cls = [calView === "month" && d.slice(0, 7) !== calFrom.slice(0, 7) && "other", d === today && "today", d === calDay && "selected"].filter(Boolean).join(" ");
      const due = calDue(d).length, on = list.filter((j) => overlaps(j, d, d)).length;
      return `<button type="button" class="cal-day ${cls}" style="grid-column:${n + 1}" onclick="calDay='${d}';render()" aria-label="${fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}, ${on} job${on === 1 ? "" : "s"}"><span class="num">${Number(d.slice(8))}</span>${due ? `<span class="due-dot" title="${due} planner deadline(s)">${due} due</span>` : ""}${more[n] ? `<span class="cal-more">+${more[n]} more</span>` : ""}</button>`;
    }).join("");
    // Week views list every phase under its day.
    const times = calView === "month" ? "" : days.map((d, n) => {
      const on = list.flatMap((j) => phasesOn(j, d).map((p) => ({ ...p, j }))).sort((x, y) => x.start.localeCompare(y.start));
      return on.length ? `<div class="cal-times" style="grid-column:${n + 1};grid-row:${lanes + 2}">${on.map((p) => `<div class="cal-phase" data-stage="${stageOf(p.j)}"><b>${p.time}</b> ${p.label}<span>${esc(p.j.title)}</span></div>`).join("")}</div>` : "";
    }).join("");
    weeks.push(`<div class="cal-week ${calView}" style="grid-template-rows:26px repeat(${lanes},25px) minmax(${calView === "month" ? 24 : 70}px,auto)">${cells}${bars}${times}</div>`);
  }
  return `<div class="cal-dows">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<div>${d}</div>`).join("")}</div>${weeks.join("")}`;
}
// ---------- Phone: day by day ----------
function calAgenda(start, count, list) {
  const today = todayKey(), out = [];
  let empty = [];
  const flush = () => {
    if (empty.length) out.push(`<p class="cal-empty">${fmtDay(empty[0])}${empty.length > 1 ? " – " + fmtDay(empty.at(-1)) : ""}: nothing on</p>`);
    empty = [];
  };
  for (let n = 0; n < count; n++) {
    const d = addDays(start, n), on = list.filter((j) => overlaps(j, d, d)), due = calDue(d);
    if (calView === "month" && d.slice(0, 7) !== calFrom.slice(0, 7)) continue;
    if (!on.length && !due.length && d !== today) { empty.push(d); continue; }
    flush();
    out.push(`<section class="cal-aday ${d === today ? "today" : ""}"><div class="cal-ahead"><h3>${fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}${d === today ? " · today" : ""}</h3>${on.length ? `<button class="btn small ghost" aria-expanded="${calKitDay === d}" onclick="calKitDay=calKitDay==='${d}'?'':'${d}';render()">Kit out</button>` : ""}</div>
      ${on.map((j) => { const crew = crewFor(j); return `<button type="button" class="cal-card" data-stage="${stageOf(j)}" onclick="openJob(${(parentJob(j) || j).id})"><span class="cal-card-top"><b>${esc(j.title)}</b>${stageTag(j)}</span>${j.venue ? `<span class="muted">${esc(j.venue)}</span>` : ""}${phaseChips(phasesOn(j, d))}${crew.length ? `<span class="muted">Crew: ${crew.map((m) => esc(m.name)).join(", ")}</span>` : ""}${need(j) ? `<span class="cal-needtext"><span class="cal-need" aria-hidden="true">!</span> ${neededText(need(j))}</span>` : ""}</button>`; }).join("") || (due.length ? "" : '<p class="muted">Nothing on today.</p>')}
      ${due.map(calDueRow).join("")}${calKitDay === d ? calKit(d) : ""}</section>`);
  }
  flush();
  return `<div class="cal-agenda">${out.join("")}</div>`;
}
const calDueRow = ({ p, i }) => row(`${esc(i.title)}<div class="muted">${esc(p.title)}${i.owner ? " · " + esc(i.owner) : ""}</div>`, `<button class="btn small secondary" onclick="openPlan(${p.id})">Open plan</button>`);

// Everything happening on one day: jobs, who is working, and what kit is out.
function calDayPanel(d, list) {
  const on = list.filter((j) => overlaps(j, d, d));
  const jobsHtml = on.map((j) => {
    const crew = crewFor(j);
    return row(
      `<b>${esc(j.title)}</b><div class="muted">${esc(fmtRange(j))}${j.venue ? " · " + esc(j.venue) : ""}</div>${phaseChips(phasesOn(j, d))}<div class="muted">Crew: ${crew.length ? crew.map((m) => esc(m.name)).join(", ") : "none assigned"}</div>${need(j) ? `<div class="cal-needtext"><span class="cal-need" aria-hidden="true">!</span> ${neededText(need(j))}</div>` : ""}`,
      `<div class="cal-act">${stageTag(j)}<button class="btn small secondary" onclick="openJob(${(parentJob(j) || j).id})">Open</button></div>`,
    );
  }).join("") || '<p class="empty">Nothing booked on this day.</p>';
  const due = calDue(d);
  const dueHtml = due.length ? `<h3>Planner deadlines</h3>` + due.map(calDueRow).join("") : "";
  return `<div class="cols">${panel(fmtDay(d, { weekday: "long", day: "numeric", month: "long" }) + (calCrew ? " · " + esc(db.staff.find((m) => String(m.id) === calCrew)?.name || "") : ""), jobsHtml + dueHtml)}${panel("Kit out on this day", calKit(d))}</div>`;
}
// Reserved (booked / out) and pending (enquiry / quote) quantities against what is owned.
function calKit(d) {
  const kit = new Map();
  for (const j of db.jobs.filter((j) => onCalendar(j) && overlaps(j, d, d))) {
    const b = STAGE_BOOKING[stageOf(j)];
    if (b === "Returned") continue;
    for (const line of j.kit || []) {
      if (line.external) continue;
      const k = kit.get(line.item) || { reserved: 0, pending: 0 };
      k[b === "Reserved" ? "reserved" : "pending"] += Number(line.qty) || 0;
      kit.set(line.item, k);
    }
  }
  const rows = [...kit]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, k]) => {
      const item = db.inventory.find((i) => i.name === name);
      const owned = item ? item.qty - item.service - setAside(db, item.name) : 0;
      const over = k.reserved + k.pending > owned;
      return `<tr><td>${esc(name)}</td><td>${k.reserved}</td><td>${k.pending}</td><td>${owned}</td><td>${over ? `<span class="tag warning">Short ${k.reserved + k.pending - owned}</span>` : '<span class="tag success">OK</span>'}</td></tr>`;
    })
    .join("");
  return rows
    ? `<div class="tablewrap"><table><thead><tr><th>Equipment</th><th>Reserved</th><th>Pending</th><th>Available to use</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><p class="hint">Reserved = Booked or Out on hire. Pending = enquiries and quotes that would also need it. Counted per day; exact times are checked when a job is booked.</p>`
    : '<p class="empty">No equipment out.</p>';
}
