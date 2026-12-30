// Crew booking on a job: the role first, then the person. Lives on the job page's Crew tab.
const familyIds = (j) => new Set(jobFamily(parentJob(j) || j).map((q) => String(q.id)));
// Roles needed on a job and who's on them, counting any extra quotes that are booked.
function jobCrewNeeds(j) {
  const root = parentJob(j) || j, ids = familyIds(root);
  const invites = db.crewInvites.filter((i) => ids.has(String(i.jobId))).map((i) => ({ ...i, status: inviteStatus(i) }));
  return crewNeeds([root, ...extraQuotes(root).filter((q) => !q.lostAt && !isQuoteOnly(q))], invites);
}
// Places still to fill, counted only on booked jobs that haven't finished.
function crewToFind(j) {
  const d = jobDays(j);
  return isBookedJob(j) && !j.lostAt && !j.invoiceOnly && !parentJob(j) && (!d || d[1] >= todayKey()) ? jobCrewNeeds(j).open : 0;
}
const neededText = (n) => `${n} crew place${n === 1 ? "" : "s"} to fill`;

function jobCrewTab(j, w) {
  const lead = db.staff.find((m) => String(m.id) === String(j.staffId)), { roles, others } = jobCrewNeeds(j);
  const role = (r) => {
    const tags = [r.accepted && `<span class="tag success">${r.accepted} accepted</span>`, r.waiting && `<span class="tag">${r.waiting} waiting</span>`, r.open && `<span class="tag warning">${r.open} to fill</span>`].filter(Boolean).join(" ");
    return `<div class="crew-role"><div class="crew-role-head"><div><b>${esc(r.role)}</b> <span class="muted">${r.need} needed${r.onQuote ? "" : " · not on the quote"}</span></div><div>${tags}</div></div>
      ${r.people.map((i) => crewPerson(i, w)).join("")}
      ${w ? `<div class="toolbar">${r.open ? `<button class="btn small" onclick="chooseCrew(${j.id},${esc(JSON.stringify(r.role))})">Choose person</button>` : ""}${r.added ? `<button class="btn small ghost" onclick="dropCrewRole(${j.id},${esc(JSON.stringify(r.role))})">Need one fewer</button>` : ""}</div>` : ""}</div>`;
  };
  return `${lead ? `<div class="jp-row"><div class="jp-row-main"><b>${esc(lead.name)}</b><div class="muted">Lead crew member</div></div></div>` : ""}
    ${roles.map(role).join("") || '<p class="empty">No roles yet. Crew you add to the quote appear here, or add a role below.</p>'}
    ${others.length ? `<div class="crew-role"><div class="crew-role-head"><b>Without a role</b></div>${others.map((i) => crewPerson(i, w, roles)).join("")}</div>` : ""}
    ${w ? addForm("crewrole", "+ Add a role", `<form class="crew-add" onsubmit="addCrewRole(event,${j.id})"><label><span class="muted">Role</span><input class="field" name="role" list="crewRoleList" required maxlength="60" placeholder="e.g. Sound engineer"></label><label><span class="muted">How many</span><input class="field" type="number" name="qty" min="1" max="50" value="1" required></label><button class="btn small" type="submit">Add role</button><datalist id="crewRoleList">${crewRates().map((r) => `<option value="${esc(r.role)}">`).join("")}</datalist></form><p class="hint">This is for planning only. It doesn't go on the quote or change the price.</p>`) : ""}`;
}
function crewPerson(i, w, roles = null) {
  const m = db.staff.find((x) => String(x.id) === String(i.staffId)), st = inviteStatus(i), [label, cls] = INVITE_STATUS[st] || [st, ""], when = i.respondedAt || i.sentAt;
  const b = (l, fn, c = "secondary") => `<button class="btn small ${c}" onclick="${fn}">${l}</button>`;
  return `<div class="crew-person"><div class="crew-role-head"><div><b>${esc(m?.name || "Crew member")}</b>${me.money ? ` <span class="muted">${money(i.fee)}</span>` : ""}</div><span class="tag ${cls}">${esc(label)}${when ? " · " + fmtDay(String(when).slice(0, 10), { day: "numeric", month: "short" }) : ""}</span></div>
    ${i.requirements ? `<div class="muted">${esc(i.requirements)}</div>` : ""}${m && !m.email ? '<div class="muted">No email address, so they can\'t be invited. Add one under Crew.</div>' : ""}
    ${w ? `<div class="toolbar">${m?.email && st !== "Accepted" ? b(st === "Not sent" ? "Send invite" : "Send again", `openInviteEmail(${i.id})`, st === "Not sent" ? "" : "secondary") : ""}${st === "Not sent" || st === "Invited" ? b("Mark as accepted", `confirmCrew(${i.id})`) : ""}${me.money ? b("Edit fee", `editCrewFee(${i.id})`) : ""}${roles?.length ? `<select class="field crew-give" aria-label="Role for ${esc(m?.name || "this person")}" onchange="giveCrewRole(${i.id},this.value)"><option value="">Give them a role…</option>${roles.map((r) => `<option>${esc(r.role)}</option>`).join("")}</select>` : ""}${b("Remove", `removeCrewInvite(${i.id})`, "ghost")}</div>` : ""}</div>`;
}
const sameRole = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
function addCrewRole(e, jobId) {
  e.preventDefault();
  const d = data(e), j = db.jobs.find((x) => x.id === jobId), role = d.role.trim(), qty = Math.round(Number(d.qty)) || 1;
  if (!j || !role) return;
  const list = (j.crewRoles = j.crewRoles || []), had = list.find((r) => sameRole(r.role, role));
  if (had) had.qty = Math.min(50, had.qty + qty);
  else list.push({ role, qty });
  formsOpen.delete("crewrole");
  save();
  render();
}
function dropCrewRole(jobId, role) {
  const q = jobFamily(db.jobs.find((x) => x.id === jobId)).find((x) => (x.crewRoles || []).some((r) => sameRole(r.role, role)));
  if (!q) return;
  const r = q.crewRoles.find((x) => sameRole(x.role, role));
  r.qty -= 1;
  if (r.qty < 1) q.crewRoles = q.crewRoles.filter((x) => x !== r);
  save();
  render();
}
function giveCrewRole(id, role) {
  const i = db.crewInvites.find((x) => x.id === id);
  if (!i || !role) return;
  i.role = role;
  save();
  render();
}
// For someone who has already said yes, by phone or in person.
function confirmCrew(id) {
  const i = db.crewInvites.find((x) => x.id === id), m = db.staff.find((x) => String(x.id) === String(i?.staffId)), j = db.jobs.find((x) => String(x.id) === String(i?.jobId));
  if (!i || !confirm(`Mark ${m?.name || "this person"} as accepted?${m?.email && j && isBookedJob(j) ? " The job is booked, so Google Calendar will email them an invitation for it." : ""}`)) return;
  Object.assign(i, { status: "Accepted", respondedAt: new Date().toISOString() });
  save();
  render();
}
// ---------- Choosing a person ----------
// What someone has on between two days: booked for certain, or only pencilled in.
function crewDiary(staffId, from, to, skip = new Set()) {
  return db.jobs
    .filter((j) => onCalendar(j) && !skip.has(String(j.id)) && overlaps(j, from, to))
    .map((j) => {
      const inv = db.crewInvites.find((i) => String(i.jobId) === String(j.id) && String(i.staffId) === String(staffId) && inviteStatus(i) !== "Declined");
      if (!inv && String(j.staffId) !== String(staffId)) return null;
      return { j, firm: STAGE_BOOKING[stageOf(j)] !== "Draft" && (!inv || inviteStatus(inv) === "Accepted" || String(j.staffId) === String(staffId)) };
    })
    .filter(Boolean);
}
function chooseCrew(jobId, role) {
  const j = db.jobs.find((x) => x.id === jobId), days = jobDays(j), skip = familyIds(j);
  if (!j) return;
  const on = new Set(db.crewInvites.filter((i) => skip.has(String(i.jobId)) && inviteStatus(i) !== "Declined").map((i) => String(i.staffId)));
  const said = new Set(db.crewInvites.filter((i) => skip.has(String(i.jobId)) && inviteStatus(i) === "Declined").map((i) => String(i.staffId)));
  const from = days && addDays(days[0], -3), to = days && [addDays(days[1], 3), addDays(from, 41)].sort()[0];
  const people = db.staff.filter((m) => !on.has(String(m.id))).map((m) => {
    const diary = days ? crewDiary(m.id, from, to, skip) : [], clash = days ? crewDiary(m.id, days[0], days[1], skip) : [];
    return { m, diary, clash, firm: clash.some((x) => x.firm), fits: canDoRole(m, role) };
  }).sort((a, b) => a.firm - b.firm || a.clash.length - b.clash.length || a.m.name.localeCompare(b.m.name));
  const card = ({ m, diary, clash, firm }) => {
    let strip = "";
    for (let d = from; days && d <= to; d = addDays(d, 1)) {
      const x = diary.filter((y) => overlaps(y.j, d, d));
      strip += `<span class="${x.some((y) => y.firm) ? "busy" : x.length ? "maybe" : ""} ${d >= days[0] && d <= days[1] ? "job" : ""}" title="${fmtDay(d)}${x.length ? ": " + esc(x.map((y) => y.j.title).join(", ")) : ": free"}"><i>${fmtDay(d, { weekday: "narrow" })}</i>${Number(d.slice(8))}</span>`;
    }
    const say = !days ? "" : !clash.length ? '<span class="tag success">Free on these dates</span>' : `<span class="tag ${firm ? "danger-tag" : "warning"}">${firm ? "Already booked" : "Pencilled elsewhere"}</span> <span class="muted">${clash.slice(0, 3).map((x) => `${esc(x.j.title)}, ${esc(fmtRange(x.j))}`).join("; ")}${clash.length > 3 ? ` and ${clash.length - 3} more` : ""}</span>`;
    return `<div class="crew-pickrow"><div class="crew-role-head"><div><b>${esc(m.name)}</b><div class="muted">${esc([m.skills?.length ? m.skills.join(", ") : m.role, !m.email && "no email", said.has(String(m.id)) && "declined this job"].filter(Boolean).join(" · "))}</div></div><button class="btn small" type="submit" name="staffId" value="${m.id}">Allocate</button></div>${strip ? `<div class="crew-diary" aria-hidden="true">${strip}</div>` : ""}<div>${say}</div></div>`;
  };
  const fit = people.filter((x) => x.fits), rest = people.filter((x) => !x.fits);
  $("crewChoose")?.remove();
  const root = document.createElement("div");
  root.className = "modal";
  root.id = "crewChoose";
  root.innerHTML = `<form class="panel crew-choose" onsubmit="allocateCrew(event,${jobId})" onkeydown="if(event.key==='Enter'&&event.target.tagName==='INPUT')event.preventDefault()"><div class="line"><div><h2 style="margin:0">${esc(role)}</h2><span class="muted">${esc(j.title)} · ${esc(fmtRange(j))}</span></div><button type="button" class="btn small ghost" onclick="$('crewChoose').remove()">Close</button></div>
    <input type="hidden" name="role" value="${esc(role)}">
    <div class="crew-add">${me.money ? `<label><span class="muted">Fee for the whole job (£)</span><input class="field" name="fee" type="number" min="0" step="0.01" required placeholder="0 if none"></label>` : ""}<label><span class="muted">What you need from them (optional)</span><input class="field" name="requirements" maxlength="500" placeholder="e.g. Bring own headphones"></label></div>
    ${days ? '<p class="hint"><span class="crew-key busy"></span> booked <span class="crew-key maybe"></span> pencilled <span class="crew-key job"></span> this job. HQ only knows about its own jobs, so check they\'re free elsewhere.</p>' : '<p class="hint">Set the job\'s dates to see who\'s free.</p>'}
    ${fit.map(card).join("") || `<p class="empty">Nobody is down for ${esc(role)}. Tick the roles people can do under Crew, or choose someone below.</p>`}
    ${rest.length ? `<details ${fit.length ? "" : "open"}><summary>Other people (${rest.length})</summary>${rest.map(card).join("")}</details>` : ""}</form>`;
  document.body.appendChild(root);
}
function allocateCrew(e, jobId) {
  e.preventDefault();
  const d = data(e), staffId = e.submitter?.value, j = db.jobs.find((x) => x.id === jobId), m = db.staff.find((x) => String(x.id) === staffId);
  if (!m) return alert("Press Allocate next to the person you want.");
  const days = jobDays(j), clash = days ? crewDiary(m.id, days[0], days[1], familyIds(j)).filter((x) => x.firm) : [];
  if (clash.length && !confirm(`${m.name} is already booked on ${clash.map((x) => x.j.title).join(", ")} on these dates. Allocate them anyway?`)) return;
  // Asking someone again after they declined replaces their earlier answer.
  const ids = familyIds(j);
  db.crewInvites = db.crewInvites.filter((i) => !(ids.has(String(i.jobId)) && String(i.staffId) === staffId && inviteStatus(i) === "Declined"));
  db.crewInvites.push({ id: uid(), jobId, staffId, role: d.role, fee: Number(d.fee) || 0, requirements: d.requirements.trim(), status: "Not sent" });
  save();
  $("crewChoose").remove();
  render();
  toast(`${esc(m.name)} allocated. ${m.email ? "Nothing has been sent yet: press Send invite when you're ready." : "They have no email address, so mark them as accepted once they've agreed."}`);
}
