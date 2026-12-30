// Home: the next action, today and this week, what needs attention, and tasks.
function overviewFacts() {
  const today = todayKey(),
    wkFrom = weekStart(today),
    wkTo = addDays(wkFrom, 6),
    soon = addDays(today, 7);
  const byStage = Object.fromEntries(STAGES.map((s) => [s, db.jobs.filter((j) => stageOf(j) === s && !j.lostAt)]));
  const week = db.jobs
    .filter((j) => stageOf(j) !== "invoiced" && overlaps(j, wkFrom, wkTo))
    .sort((a, b) => (a.start || "").localeCompare(b.start || ""));
  // Shortages that still matter: jobs not yet finished whose dates have not passed.
  const short = db.jobs
    .filter((j) => ["enquiry", "quote", "booked"].includes(stageOf(j)) && (jobDays(j)?.[1] || "") >= today)
    .map((j) => ({ job: j, issues: jobShortages(j) }))
    .filter((x) => x.issues.length);
  const open = db.tasks.filter((t) => !t.done);
  const overdue = open.filter((t) => t.due && t.due < today);
  const dueSoon = open.filter((t) => t.due && t.due <= soon).sort((a, b) => a.due.localeCompare(b.due));
  const quotes = byStage.quote;
  const toInvoice = byStage.returned;
  const shouldBeOut = byStage.booked.filter((j) => (jobDays(j)?.[0] || "9") < today);
  // Every job from today on (any stage), this week and next week, and where the money is.
  const endDay = (j) => jobDays(j)?.[1] || jobDays(j)?.[0] || "";
  const byStart = (a, b) => (a.start || "9999").localeCompare(b.start || "9999");
  const upcoming = db.jobs.filter((j) => !isQuoteOnly(j) && (!endDay(j) || endDay(j) >= today)).sort(byStart);
  const thisWeek = db.jobs.filter((j) => !isQuoteOnly(j) && overlaps(j, wkFrom, wkTo)).sort(byStart);
  const nextWeek = db.jobs.filter((j) => !isQuoteOnly(j) && overlaps(j, addDays(wkFrom, 7), addDays(wkFrom, 13))).sort(byStart);
  const awaitingReply = byStage.quote.filter((j) => !j.acceptedAt);
  const quotesToSend = byStage.enquiry;
  const invoicesToSend = db.jobs.filter(invoiceToSend);
  const unpaid = db.jobs.filter((j) => j.invoiceSentAt && !j.paidAt && !j.lostAt);
  const overdueInvoices = unpaid.filter((j) => (moneyDue(j, today)?.date || "9") < today);
  const crew = [...byStage.booked, ...byStage.out].filter((j) => crewToFind(j)).sort(byStart);
  return { crew, today, wkFrom, wkTo, byStage, week, short, open, overdue, dueSoon, quotes, toInvoice, shouldBeOut, upcoming, thisWeek, nextWeek, awaitingReply, quotesToSend, invoicesToSend, unpaid, overdueInvoices };
}

// The single most useful thing to do next: today's jobs, invoices to send, overdue money, shortages on booked jobs,
// quotes to chase, then shortages on jobs that aren't booked.
function nextAction(f) {
  const t = (j) => esc(j.title), more = (n, what) => (n > 1 ? ` · ${n - 1} more ${what}` : "");
  const w = canWrite("jobs"), late = lateReturns();
  if (w && late.length) return [`Late return: ${t(late[0].j)} (${lateText(late[0])})`, `${late[0].items} item${late[0].items === 1 ? "" : "s"} not booked back in${more(late.length, "late")}. Kit counts as out until it's booked in.`, "Book in", `openBooking(${late[0].j.id},'in')`];
  const out = f.byStage.booked.filter((j) => jobDays(j)?.[0] === f.today), back = f.byStage.out.filter((j) => jobDays(j)?.[1] === f.today);
  if (w && out.length) return [`Going out today: ${t(out[0])}`, esc([fmtRange(out[0]), out[0].venue].filter(Boolean).join(" · ")) + more(out.length, "going out"), "Book out", `openBooking(${out[0].id},'out')`];
  if (w && back.length) return [`Due back today: ${t(back[0])}`, esc([fmtRange(back[0]), back[0].venue].filter(Boolean).join(" · ")) + more(back.length, "due back"), "Book in", `openBooking(${back[0].id},'in')`];
  const accepted = f.byStage.quote.filter((j) => j.acceptedAt);
  if (w && accepted.length) return [`${esc(accepted[0].acceptedBy || "The client")} accepted the quote for ${t(accepted[0])}`, esc(accepted[0].needsBooking || "It needs booking."), "Book it", `acceptJob(${accepted[0].id})`];
  const chase = me.owner ? followUps(f.today) : [], pick = (...why) => chase.filter((x) => why.includes(x.why));
  const unsent = pick("unsent"), owed = pick("overdue"), quotes = pick("unopened", "expiring");
  if (unsent.length > 1) return [`${unsent.length} invoices to send`, unsent.slice(0, 3).map((x) => `${x.j.invoiceNo ? esc(x.j.invoiceNo) + " " : ""}${t(x.j)}`).join(", ") + ` · ${money(unsent.reduce((s, x) => s + payStatus(x.j).due, 0))}`, "Open Money", "go('Money')"];
  if (unsent.length) return [`Send the invoice for ${t(unsent[0].j)}`, esc(unsent[0].text), "Send invoice", `sendToClient(${unsent[0].j.id},'invoice')`];
  if (owed.length) return [`Chase ${t(owed[0].j)}`, esc(owed[0].text) + more(owed.length, "overdue"), "Send reminder", `sendToClient(${owed[0].j.id},'reminder','overdue')`];
  const notOut = f.shouldBeOut.filter((j) => !datesPassed(j));
  if (w && notOut.length) return [`Has ${t(notOut[0])} gone out?`, "It started on " + fmtDay(jobDays(notOut[0])[0]) + " but is still marked Booked.", "Book out", `openBooking(${notOut[0].id},'out')`];
  const short = f.short.filter((x) => isBookedJob(x.job)), maybe = f.short.filter((x) => !isBookedJob(x.job));
  const shortBit = (x, n) => [`Sort kit for ${t(x.job)}`, `${x.issues.length} item${x.issues.length === 1 ? "" : "s"} short${isBookedJob(x.job) ? "" : " · not booked yet"}${more(n, "short")}`, "Sort shortage", `sortShortage(${x.job.id})`];
  if (w && short.length) return shortBit(short[0], short.length);
  const past = db.jobs.filter((j) => datesPassed(j, f.today));
  if (w && past.length) return [`Did ${t(past[0])} go ahead?`, `The dates have passed and it's still at ${STAGE_LABELS[stageOf(past[0])]}${more(past.length, "to check")}.`, "Open job", `openJob(${past[0].id})`];
  if (quotes.length) return [`Chase the quote for ${t(quotes[0].j)}`, esc(quotes[0].text) + more(quotes.length, "to chase"), "Chase quote", `sendToClient(${quotes[0].j.id},'reminder','${quotes[0].why}')`];
  if (f.overdue.length) return [`Overdue: ${esc(f.overdue[0].title)}`, f.overdue.length === 1 ? "This task is past its due date." : `${f.overdue.length} tasks are past their due date.`, "Open tasks", "goWorkday()"];
  if (w && f.crew.length) return [`Find crew for ${t(f.crew[0])}`, neededText(crewToFind(f.crew[0])) + more(f.crew.length, "to crew"), "Book crew", `openJob(${f.crew[0].id},'crew')`];
  if (w && maybe.length) return shortBit(maybe[0], maybe.length);
  return w ? ["You're all caught up", "Nothing urgent. Add the next enquiry when it comes in.", "New job", "newJob()"] : ["You're all caught up", "Nothing urgent right now.", "Calendar", "go('Calendar')"];
}

// Team members without jobs access see their event plans instead of the business dashboard.
function memberOverview() {
  const plans = [...db.plans].sort((a, b) => (a.eventDate || "9999").localeCompare(b.eventDate || "9999"));
  const due = plans
    .flatMap((p) => p.stages.flatMap((s) => s.items.filter((i) => i.due && i.status !== "done" && i.status !== "na").map((i) => ({ p, i }))))
    .sort((a, b) => a.i.due.localeCompare(b.i.due))
    .slice(0, 8);
  const today = todayKey();
  return `<div class="toolbar">${hasSection("planner") ? `<button class="btn" onclick="planDialog()">Plan an event</button>` : ""}</div>
  <div class="cols"><div class="panel"><h2>Your events</h2>${plans.map((p) => row(`<b>${esc(p.title)}</b><div class="muted">${p.eventDate ? fmtDay(p.eventDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "Date not set"} · ${countdown(p.eventDate)}</div>`, `<button class="btn small secondary" onclick="openPlan(${p.id})">Open</button>`)).join("") || '<p class="empty">No event plans yet.</p>'}</div>
  <div class="panel"><h2>Coming up on the checklists</h2>${due.map(({ p, i }) => row(`${esc(i.title)}<div class="muted">${esc(p.title)}</div>`, `<span class="tag ${i.due < today ? "warning" : ""}">${i.due < today ? "Overdue · " : ""}${fmtDay(i.due, { day: "numeric", month: "short" })}</span>`)).join("") || '<p class="empty">Nothing due.</p>'}</div></div>`;
}
function overview() {
  if (!me.owner && !hasSection("jobs")) return memberOverview();
  const f = overviewFacts();
  const [title, detail, label, action] = nextAction(f);
  const jobRow = (j) =>
    `<div class="line home-job"><div class="job-line">${dateBox(jobDays(j)?.[0])}<div><a href="#" class="job-title" onclick="openJob(${j.id});return false"><b>${esc(j.title)}</b></a><div class="muted">${esc(fmtRange(j))}${j.venue ? " · " + esc(j.venue) : ""}</div>${phaseChips(phasesOn(j, f.today))}</div></div>${stageTag(j)}</div>`;
  const list = (jobs) => jobs.slice(0, 8).map(jobRow).join("") + (jobs.length > 8 ? `<p class="hint">and ${jobs.length - 8} more</p>` : "");
  const on = f.thisWeek.filter((j) => !j.lostAt && !j.invoiceOnly), today = on.filter((j) => overlaps(j, f.today, f.today)), rest = on.filter((j) => !today.includes(j));
  const next = f.nextWeek.filter((j) => !j.lostAt && !j.invoiceOnly).length;
  return `
  <div class="next-action"><div><span class="muted">Next action</span><b>${title}</b><span class="muted">${detail}</span></div><button class="btn" onclick="${action}">${label}</button></div>
  <div class="panel"><div class="home-head"><h2>Today and this week</h2><div class="toolbar">${canWrite("jobs") ? `<button class="btn small" onclick="newJob()">+ New job</button>` : ""}${hasSection("planner") ? `<button class="btn small secondary" onclick="planDialog()">+ Plan an event</button>` : ""}</div></div>
    <h3>Today</h3>${list(today) || '<p class="muted">Nothing on today.</p>'}
    <h3>Rest of the week</h3>${list(rest) || '<p class="muted">Nothing else on this week.</p>'}
    <p><a href="#" onclick="go('Calendar');return false">${next ? `${next} job${next === 1 ? "" : "s"} next week` : "Nothing on next week"} · open the calendar</a></p></div>
  ${attentionPanel(f)}
  <div id="workday" class="workday-section">${workday()}</div>`;
}
// Late kit, then invoices to send, money overdue, jobs whose dates have passed, quotes to chase, and shortages on booked jobs.
function attentionPanel(f) {
  const line = (j, text, act, cls = "") => `<div class="line ${cls}"><div><a href="#" onclick="openJob(${(parentJob(j) || j).id});return false"><b>${esc(j.title)}</b></a><div class="muted">${text}</div></div>${act}</div>`;
  const b = (label, fn) => `<button class="btn small secondary" onclick="${fn}">${label}</button>`;
  const w = canWrite("jobs"), chase = me.owner ? followUps(f.today) : [];
  const group = (title, rows, max = 6) => (rows.length ? `<h3>${title} <span class="muted">${rows.length}</span></h3>${rows.slice(0, max).join("")}${rows.length > max ? `<p class="hint">and ${rows.length - max} more</p>` : ""}` : "");
  const from = (whys, label, kind) => chase.filter((x) => whys.includes(x.why)).map((x) => line(x.j, esc([x.j.client, x.text].filter(Boolean).join(" · ")), b(label, kind === "invoice" ? `sendToClient(${x.j.id},'invoice')` : `sendToClient(${x.j.id},'reminder','${x.why}')`)));
  const html =
    group("Late returns", lateReturns().map((x) => line(x.j, `${esc(lateText(x))} · ${x.items} item${x.items === 1 ? "" : "s"} still out`, w ? b("Book in", `openBooking(${x.j.id},'in')`) : ""))) +
    group("Invoices to send", from(["unsent"], "Send invoice", "invoice")) +
    group("Payments to chase", from(["overdue", "due"], "Send reminder")) +
    group("Dates passed", w ? db.jobs.filter((j) => datesPassed(j, f.today)).map((j) => line(j, `Ended ${fmtDay(jobDays(j)[1] || jobDays(j)[0], { day: "numeric", month: "short" })} · still at ${esc(STAGE_LABELS[stageOf(j)])}`, `<div class="toolbar">${pastActions(j)}</div>`, "fu-past")) : []) +
    group("Quotes to chase", from(["unopened", "expiring"], "Chase quote")) +
    group("Shortages on booked jobs", f.short.filter((x) => isBookedJob(x.job)).map((x) => line(x.job, `${x.issues.length} item${x.issues.length === 1 ? "" : "s"} short`, w ? b("Sort", `sortShortage(${x.job.id})`) : ""))) +
    group("Transfers to finish", db.jobs.filter((j) => isBookedJob(j) && !j.lostAt && openTransfers(j).length).map((j) => line(j, openTransfers(j).map((t) => `${t.qty} × ${esc(t.item)} from ${esc(warehouseName(t.from))}, ${t.status.toLowerCase()}`).join("; "), b("Transfers", "go('Warehouses')")))) +
    group("Crew to find", f.crew.map((j) => { const r = jobCrewNeeds(j).roles.filter((x) => x.open); return line(j, esc([fmtRange(j), r.map((x) => `${x.open} × ${x.role}`).join(", ")].join(" · ")), b("Book crew", `openJob(${j.id},'crew')`)); }));
  return `<div class="panel attention"><h2>Needs attention</h2>${html || '<p class="muted">Nothing needs chasing.</p>'}</div>`;
}

function dueTag(t, today = todayKey()) {
  if (!t.due) return t.priority === "High" ? '<span class="tag warning">High</span>' : "";
  const cls = t.due < today ? "warning" : t.due === today ? "success" : "";
  const word = t.due < today ? "Overdue · " : t.due === today ? "Today · " : "";
  return `<span class="tag ${cls}">${word}${fmtDay(t.due)}</span>`;
}

function workday() {
  const today = todayKey();
  const order = (t) => (t.done ? "2" : "1") + (t.due || "9999") + (t.priority === "High" ? "0" : "1");
  const list = [...db.tasks].sort((a, b) => order(a).localeCompare(order(b))), done = list.filter((t) => t.done);
  const line = (t) =>
    row(
      `<label><input class="check" type="checkbox" ${t.done ? "checked" : ""} onchange="toggleTask(${t.id})"> <span style="${t.done ? "text-decoration:line-through;opacity:.6" : ""}">${esc(t.title)}</span><div class="muted" style="padding-left:26px">${esc(t.project || "")}</div></label>`,
      t.done ? "" : dueTag(t, today) + (t.due && t.priority === "High" ? ' <span class="tag warning">High</span>' : ""),
    );
  return panel(
    "Tasks",
    addForm("task", "+ Add task", form(
      [
        { name: "title", label: "Next action", placeholder: "e.g. Follow up theatre quote" },
        { name: "due", label: "Due (optional)", type: "date", required: false },
        { name: "project", label: "Project", select: ["", ...db.projects.map((p) => p.name)] },
        { name: "priority", label: "Priority", select: ["Normal", "High", "Low"] },
      ],
      "addTask",
      "Add task",
    )) +
      (list.filter((t) => !t.done).map(line).join("") || '<p class="empty">No tasks to do.</p>') +
      (done.length ? `<details><summary class="muted">Done (${done.length})</summary>${done.map(line).join("")}</details>` : ""),
  );
}
function addTask(e) {
  e.preventDefault();
  const d = data(e);
  if (!d.due) delete d.due;
  db.tasks.push({ id: uid(), ...d, done: false });
  formsOpen.delete("task");
  save();
  render();
}
function toggleTask(id) {
  let t = db.tasks.find((t) => t.id === id);
  t.done = !t.done;
  save();
  render();
}
