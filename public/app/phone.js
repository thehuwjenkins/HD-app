// Phone version: three choices only (Upcoming jobs, Calendar, Show builder). Everything else is still there under
// "Full HQ", which this device remembers. Bigger screens never use any of this.
const PHONE_PAGES = [["Jobs", "Upcoming jobs"], ["Calendar", "Calendar"], ["Show Designer", "Show builder"]];
const phoneScreen = window.matchMedia("(max-width: 700px), (max-height: 500px) and (pointer: coarse)");
let phoneFull = false;
try { phoneFull = localStorage.getItem("hq-phone-full") === "1"; } catch {}
const phonePages = () => PHONE_PAGES.filter(([n]) => canSee(n));
// Team members with none of the three pages keep their normal menu.
const phoneHQ = () => phoneScreen.matches && !phoneFull && phonePages().length > 0;
// Turning the phone redraws only the menu, so nothing being typed is lost.
phoneScreen.addEventListener("change", () => (drawMenu(), tab === "Jobs" && !openJobId && !jobEditorOpen && render()));
function setPhoneFull(full) {
  phoneFull = full;
  try { localStorage.setItem("hq-phone-full", full ? "1" : ""); } catch {}
  if (full) drawMenu();
  if (tab === "Jobs" && (openJobId || jobEditorOpen)) return drawMenu();
  navTo(full ? "Overview" : phonePages()[0]?.[0] || tab);
}
// HQ opens on one of the three pages, not on a page the phone menu doesn't have.
function phoneStart() {
  if (phoneHQ() && !phonePages().some(([n]) => n === tab)) tab = phonePages()[0][0];
}
// Jobs still to happen, soonest first. Kit that's out stays on the list until it's back.
function upcomingGroups(today = todayKey()) {
  const days = (j) => jobDays(j) || [], end = (j) => days(j)[1] || days(j)[0];
  const list = db.jobs.filter((j) => !parentJob(j) && !j.lostAt && !j.invoiceOnly && ["enquiry", "quote", "booked", "out"].includes(stageOf(j)) && (stageOf(j) === "out" || !end(j) || end(j) >= today))
    .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
  const week = addDays(today, 7), groups = [["On now", []], ["Next 7 days", []], ["Later", []], ["No date yet", []]];
  for (const j of list) groups[stageOf(j) === "out" || (days(j)[0] && days(j)[0] <= today) ? 0 : !days(j)[0] ? 3 : days(j)[0] < week ? 1 : 2][1].push(j);
  return groups.filter(([, jobs]) => jobs.length);
}
function upcomingJobs() {
  const card = (j) => {
    const short = isBookedJob(j) ? jobShortages(j).length : 0;
    return `<a href="#" class="up-job" data-stage="${stageOf(j)}" onclick="openJob(${j.id});return false"><span class="up-top"><b>${esc(j.title)}</b>${stageTag(j)}</span>
      <span class="muted">${esc([jobDays(j) ? fmtRange(j) : "", j.venue || j.client].filter(Boolean).join(" · "))}</span>${isLate(j) || short ? `<span>${isLate(j) ? '<span class="tag danger-tag">Late back</span> ' : ""}${short ? `<span class="tag warning">${short} short</span>` : ""}</span>` : ""}</a>`;
  };
  return `<div class="up-jobs">${upcomingGroups().map(([name, jobs]) => `<h2>${name}</h2>${jobs.map(card).join("")}`).join("") || '<p class="empty">No upcoming jobs.</p>'}
    <button class="btn secondary up-full" onclick="setPhoneFull(true)">Open full HQ</button></div>`;
}
