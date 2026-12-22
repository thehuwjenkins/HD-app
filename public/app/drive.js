// Google Drive: connect once (Branding), then "Save to Drive" on an event plan or a job puts its
// documents into that event's folder: HD Events HQ › year › event name › sub-folders.
let driveInfo = null, driveLoading = false;
const driveFolders = {}; // "plan:123" -> folder link ("" = none yet)
async function loadDrive(ref = "") {
  try {
    const r = await fetch("/api/google/status" + (ref ? "?ref=" + encodeURIComponent(ref) : ""));
    const d = r.ok ? await r.json() : { error: true };
    if (ref) driveFolders[ref] = d.folderLink || "";
    delete d.folderLink;
    driveInfo = d;
  } catch {
    driveInfo = { error: true };
  }
  return driveInfo;
}
// Load the connection status once; redraw when it arrives.
function driveReady() {
  if (driveInfo) return true;
  if (!driveLoading) {
    driveLoading = true;
    loadDrive().then(() => {
      driveLoading = false;
      render();
    });
  }
  return false;
}
// Result of coming back from Google's sign-in page.
(() => {
  const q = new URLSearchParams(location.search).get("google");
  if (!q) return;
  history.replaceState(null, "", location.pathname + location.hash);
  const msg = { connected: "Google connected", cancelled: "Google Drive was not connected (cancelled)", expired: "That took too long. Press Connect Google Drive again.", "no-refresh": "Google didn't give a lasting connection. Press Connect Google Drive again." }[q];
  setTimeout(() => msg && (q === "connected" ? toast(msg) : alert(msg)), 600);
})();

// ---------- Branding panel (owner) ----------
function drivePanel() {
  if (!me.owner) return "";
  if (!driveReady()) return panel("Google Drive", '<p class="muted">Checking the Google Drive connection…</p>');
  const d = driveInfo;
  const body = d.error
    ? '<p class="hint">Could not check the Google Drive connection.</p>'
    : !d.configured
      ? '<p class="hint">Google isn\'t set up on the server yet (it needs the Google client ID and secret).</p>'
      : d.connected
        ? `${d.needsReconnect ? `<div class="load-warn"><b>Reconnect to switch on Gmail and Calendar.</b> HQ can then send quotes, invoices and reminders from ${esc((db.company || {}).sendFrom || d.account || "your account")}, file the client's replies on each job, and put booked jobs on your Google Calendar with the crew invited. <a class="btn small" href="/api/google/connect${(db.company || {}).sendFrom ? "?hint=" + encodeURIComponent(db.company.sendFrom) : ""}">Reconnect Google</a></div>` : ""}
           ${d.account ? `<p class="hint">Emails from HQ are sent from <b>${esc((db.company || {}).sendFrom || d.account)}</b>${(db.company || {}).sendFrom && (db.company || {}).sendFrom.toLowerCase() !== d.account.toLowerCase() ? `, through ${esc(d.account)}'s Gmail. That needs ${esc(db.company.sendFrom)} set up in ${esc(d.account)}'s Gmail under Settings → Accounts → "Send mail as" (or reconnect signed in as ${esc(db.company.sendFrom)})` : ""}. Change it under Company details above.</p>` : ""}
           <p>${["Drive", d.gmailSend && "Sending email", d.gmailRead && "Replies", d.calendar && "Calendar", d.searchConsole && "Search Console"].filter(Boolean).map((x) => `<span class="tag success">${x}</span>`).join(" ")}</p>
           ${d.calendar ? '<p class="hint">Booked jobs go on your Google Calendar within 10 minutes, and crew who accepted the job are invited (they get an email from Google, and an update if times change).</p><div class="toolbar"><button class="btn small secondary" onclick="syncCalendarNow(this)">Update calendar now</button></div>' : ""}
           ${sitemapLine(d)}
           <p><span class="tag success">Connected</span> ${d.account ? "as <b>" + esc(d.account) + "</b>" : ""}${d.connectedAt ? ' <span class="muted">since ' + esc(hqWhen(d.connectedAt)) + "</span>" : ""}</p>
           <p class="hint">Each event gets a folder in <b>My Drive › HD Events HQ › year › event</b>. Use <b>Save to Drive</b> on an event plan or a job. The app can only see files it created, not the rest of your Drive.</p>
           <div class="toolbar">${d.rootLink ? `<a class="btn small secondary" href="${esc(d.rootLink)}" target="_blank" rel="noopener">Open HD Events HQ folder</a>` : ""}<button class="btn small" onclick="testGoogle(this)">Test Google connection</button><button class="btn small danger" onclick="disconnectDrive()">Disconnect</button></div><div id="googleTest"></div>`
        : `<p class="hint">Connect your Google Drive so each event gets its own folder with its safety documents (as Google Docs), checklist and suppliers (as Google Sheets), certificates, posters and job paperwork. The app can only see files it creates.</p>
           <a class="btn" href="/api/google/connect${(db.company || {}).sendFrom ? "?hint=" + encodeURIComponent(db.company.sendFrom) : ""}">Connect Google Drive</a>`;
  return panel("Google Workspace", body);
}
// The website's sitemap: HQ sends it to Google Search Console whenever it changes.
function sitemapLine(d) {
  const hint = (db.company || {}).sendFrom || d.account;
  if (!d.searchConsole)
    return `<div class="load-warn"><b>Let HQ tell Google when your website changes.</b> Reconnect and tick the Search Console box. HQ then sends Google your sitemap by itself each time a page is added. <a class="btn small" href="/api/google/connect${hint ? "?hint=" + encodeURIComponent(hint) : ""}">Reconnect Google</a></div>`;
  const s = d.sitemap;
  return `<p class="hint">Website sitemap: ${s?.at ? `sent to Google ${esc(hqWhen(s.at))} (${Number(s.pages)} pages)` : "not sent yet"}. HQ checks every 10 minutes and sends it again when it changes.</p>
    ${s?.error ? `<p class="load-warn">Last try failed: ${esc(s.error)}${/disabled|has not been used/i.test(s.error) ? " <b>Fix:</b> in console.cloud.google.com, pick the HD Events HQ project, open APIs &amp; Services → Library, search for <b>Google Search Console API</b> and click <b>Enable</b>." : ""}</p>` : ""}
    <div class="toolbar"><button class="btn small secondary" onclick="sendSitemap(this)">Send sitemap now</button></div>`;
}
async function sendSitemap(btn) {
  btn.disabled = true;
  try {
    const r = await fetch("/api/google/sitemap", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (r.ok) toast("Sitemap sent to Google");
    else alert("Could not send the sitemap: " + (await r.text()));
  } catch {
    alert("Could not send the sitemap. Check your connection and try again.");
  }
  await loadDrive();
  render();
}
async function testGoogle(btn) {
  const out = $("googleTest");
  btn.disabled = true;
  out.innerHTML = '<p class="muted">Testing Gmail, sending and Calendar…</p>';
  try {
    const r = await fetch("/api/google/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) throw Error(await r.text());
    const { results } = await r.json();
    const bad = results.filter((x) => !x.ok);
    out.innerHTML = `<div class="google-test">${results.map((x) => `<p>${x.ok ? "✅" : "❌"} <b>${esc(x.name)}</b>: ${esc(x.detail)}</p>`).join("")}${bad.length ? `<p class="hint">${googleFixHint(bad.map((x) => x.detail).join(" "))}</p>` : '<p class="hint">Everything works: Send now in the send window emails straight from HQ.</p>'}</div>`;
  } catch (e) {
    out.innerHTML = `<p class="load-warn">Test failed: ${esc(e.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}
// Plain-English next step for the usual Google errors.
function googleFixHint(t) {
  if (/has not been used in project|is disabled|accessNotConfigured|API has not been/i.test(t))
    return "<b>Fix:</b> an API is switched off in your Google Cloud project. Go to console.cloud.google.com, pick the HD Events HQ project, open <b>APIs &amp; Services → Library</b>, search for <b>Gmail API</b> and click <b>Enable</b>, then do the same for <b>Google Calendar API</b>. Wait a minute and test again.";
  if (/Send mail as|reconnect as/i.test(t)) return "<b>Fix:</b> the sending address isn't set up in that Gmail account. Either reconnect Google signed in as that address, or add it in Gmail → Settings → Accounts → <b>Send mail as</b>.";
  if (/invalid_grant|expired|revoked|sign in again|needs reconnecting/i.test(t)) return "<b>Fix:</b> Google has dropped the sign-in (common while the app is in Testing mode, which lasts 7 days). In Google Cloud set the app's Audience to <b>Internal</b>, then click Reconnect Google.";
  if (/insufficient|scope|permission/i.test(t)) return "<b>Fix:</b> click <b>Reconnect Google</b> and tick every box on Google's permissions screen.";
  return "Send this result to Claude and it will say what to change.";
}
async function disconnectDrive() {
  if (!confirm("Disconnect Google Drive?\n\nFiles already in your Drive stay there. Saving to Drive stops until you connect again.")) return;
  const r = await fetch("/api/google/disconnect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (!r.ok) return alert("Could not disconnect: " + (await r.text()));
  driveInfo = null;
  render();
}

// ---------- Building the files ----------
const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
const stripPrintButton = (html) => html.replace(/<div class="actions">[\s\S]*?<\/div>/, "").replace(/<button[^>]*>[\s\S]*?<\/button>/g, "").replace(/<div class="wm">DRAFT<\/div>/, "");
async function logoData() {
  try {
    const src = db.branding?.docLogo || DOC_LOGO;
    const blob = await (await fetch(src)).blob();
    return await new Promise((ok) => {
      const fr = new FileReader();
      fr.onload = () => ok(fr.result);
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
// The job's quote, invoice (once it has a number) and picking list, as print-ready pages.
async function jobPaperwork(j) {
  printCapture = { logo: await logoData() };
  const out = [];
  try {
    const pick = printJob(j.id);
    if (pick) out.push({ sub: "Job paperwork", name: "Picking list · " + j.title, as: "doc", html: stripPrintButton(pick) });
    if (me.money && (j.kit || []).length) {
      const q = printQuote(j.id);
      if (q) out.push({ sub: "Job paperwork", name: "Quotation · " + j.title, as: "doc", html: stripPrintButton(q) });
    }
    if (me.owner && j.invoiceNo) {
      const inv = printInvoice(j.id);
      if (inv) out.push({ sub: "Job paperwork", name: "Invoice " + j.invoiceNo + " · " + j.title, as: "doc", html: stripPrintButton(inv) });
    }
  } finally {
    printCapture = null;
  }
  return out;
}
function planFiles(p) {
  const out = [];
  for (const { item } of planDocs(p)) {
    const ok = item.doc.status === "approved";
    out.push({ sub: "Safety documents", name: item.title + (ok ? " (approved)" : " (draft)"), as: "doc", html: stripPrintButton(docHtml(p, item)) });
  }
  const rows = [["Stage", "Item", "Status", "Owner", "Due", "Notes", "Files"]];
  for (const s of p.stages) for (const i of s.items) rows.push([s.name, i.title, { todo: "To do", doing: "In progress", done: "Done", na: "Not needed" }[i.status] || i.status, i.owner || "", i.due || "", i.notes || "", (i.files || []).map((f) => f.name).join("; ")]);
  out.push({ sub: "Checklist & suppliers", name: "Checklist · " + p.title, as: "sheet", csv: toCsv(rows) });
  if ((p.suppliers || []).length) {
    const checks = SUPPLIER_CHECKS.map(([f, l]) => [f, l]);
    const due = p.eventDate || todayKey();
    const srows = [["Supplier", "Provides", "Contact", "kW", "Phase", ...checks.map(([, l]) => l), "Missing", "Files"]];
    for (const s of p.suppliers) srows.push([s.name, SUPPLIER_TYPES[s.type] || "Other", s.contact || "", s.kw || "", s.phase || "", ...checks.map(([f]) => (s[f] === true ? "Yes" : s[f] || "")), supplierGaps(s, due).join("; "), (s.files || []).map((f) => f.name).join("; ")]);
    out.push({ sub: "Checklist & suppliers", name: "Suppliers & power · " + p.title, as: "sheet", csv: toCsv(srows) });
  }
  if ((p.site?.features || []).length) {
    const frows = [["Feature", "Type", "Notes"]];
    for (const f of p.site.features) frows.push([f.label || "", SITE_KINDS[f.kind]?.[1] || SITE_SHAPES[f.kind]?.[2] || f.kind || "", f.notes || ""]);
    out.push({ sub: "Site map & posters", name: "Site map features · " + p.title, as: "sheet", csv: toCsv(frows) });
  }
  out.push({ sub: "Compliance pack", name: "Compliance pack · " + p.title, as: "doc", html: stripPrintButton(complianceHtml(p)) });
  const seen = new Set();
  const addFile = (sub, url, name) => {
    if (!/^\/files\//.test(url || "") || seen.has(url)) return;
    seen.add(url);
    out.push({ sub, as: "file", fileUrl: url, name: name || url.split("/").pop() });
  };
  for (const s of p.stages) for (const i of s.items) for (const f of i.files || []) addFile("Certificates & uploads", f.url, i.title + " · " + f.name);
  for (const s of p.suppliers || []) for (const f of s.files || []) addFile("Certificates & uploads", f.url, s.name + " · " + f.name);
  (p.posters || []).forEach((x, n) => x.exported && addFile("Site map & posters", x.exported, (x.title || "Poster " + (n + 1)) + ".png"));
  return out;
}

// ---------- Saving ----------
let driveBusy = false;
async function sendToDrive(ref, title, year, files) {
  if (driveBusy) return;
  driveBusy = true;
  let done = 0,
    folderLink = "",
    failed = [];
  const bar = document.createElement("div");
  bar.className = "drive-progress";
  document.body.appendChild(bar);
  try {
    for (const f of files) {
      bar.textContent = `Saving to Google Drive… ${done + 1} of ${files.length}: ${f.name}`;
      const r = await fetch("/api/google/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref, title, year, ...f }) });
      if (r.status === 409) throw Error(await r.text());
      if (!r.ok) failed.push(f.name + ": " + (await r.text()).slice(0, 120));
      else folderLink = (await r.json()).folderLink || folderLink;
      done++;
    }
  } catch (e) {
    alert(e.message);
    return;
  } finally {
    bar.remove();
    driveBusy = false;
  }
  if (folderLink) driveFolders[ref] = folderLink;
  render();
  if (failed.length) alert(`Saved ${files.length - failed.length} of ${files.length} to Google Drive. These didn't save:\n\n` + failed.join("\n"));
  else toast(`Saved ${files.length} file${files.length === 1 ? "" : "s"} to Google Drive`);
  if (folderLink && confirm("Saved. Open the event's Drive folder?")) window.open(folderLink, "_blank", "noopener");
}
async function savePlanToDrive(planId) {
  const p = db.plans.find((x) => x.id === planId);
  if (!p) return;
  const job = planJob(p);
  const files = [...planFiles(p), ...(job && canSee("Jobs") ? await jobPaperwork(job) : []), ...(job ? await sdFilesForJob(job.id) : [])];
  await sendToDrive("plan:" + p.id, p.title, (p.eventDate || todayKey()).slice(0, 4), files);
}
async function saveJobToDrive(jobId) {
  const j = db.jobs.find((x) => x.id === jobId);
  if (!j) return;
  const plan = db.plans.find((x) => x.jobId === j.id);
  if (plan && canSee("Events")) return savePlanToDrive(plan.id);
  await sendToDrive("job:" + j.id, j.title, String(j.start || todayKey()).slice(0, 4), [...(await jobPaperwork(j)), ...(await sdFilesForJob(j.id))]);
}
// Buttons for a plan or job: Save to Drive, and Open folder once it has one.
function driveButtons(ref, saveCall, withFolder = false) {
  if (!driveReady() || !driveInfo.connected) return "";
  if (withFolder && !(ref in driveFolders)) {
    driveFolders[ref] = "";
    loadDrive(ref).then(() => driveFolders[ref] && render());
  }
  const link = withFolder && driveFolders[ref];
  return `<button class="btn small secondary" onclick="${saveCall}">Save to Drive</button>${link ? `<a class="btn small ghost" href="${esc(link)}" target="_blank" rel="noopener">Open Drive folder</a>` : ""}`;
}

async function syncCalendarNow(btn) {
  btn.disabled = true;
  try {
    const r = await fetch("/api/calendar/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) throw Error(await r.text());
    const d = await r.json();
    toast(d.skipped ? "Calendar isn't connected yet" : d.changed ? d.changed + " calendar event" + (d.changed === 1 ? "" : "s") + " updated" + (d.pending ? ", " + d.pending + " more next run" : "") : "Calendar already up to date");
  } catch (e) { alert("Could not update the calendar: " + e.message); }
  btn.disabled = false;
}
