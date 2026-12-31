function saveCompanyDetails(e) {
  e.preventDefault();
  // Merge, so settings kept elsewhere (terms, card fee, client documents) aren't wiped.
  const d = Object.fromEntries(new FormData(e.target));
  const sort = String(d.bankSortCode || "").replace(/\D/g, ""),
    acc = String(d.bankAccountNo || "").replace(/\s/g, "");
  if (d.bankSortCode && sort.length !== 6) return alert("The sort code should be 6 digits, like 12-34-56.");
  if (d.bankAccountNo && !/^\d{8}$/.test(acc)) return alert("The account number should be 8 digits.");
  if (d.bankSortCode) d.bankSortCode = sort.replace(/(\d\d)(\d\d)(\d\d)/, "$1-$2-$3");
  if (d.bankAccountNo) d.bankAccountNo = acc;
  db.company = { ...(db.company || {}), ...d };
  save();
  render();
}
function updateBrandMark() {
  let el = $("brandMark");
  if (!el) return;
  let b = db.branding || {};
  el.innerHTML = b.logo
    ? `<img src="${esc(b.logo)}" alt="HD Events" style="display:block;max-width:100%;max-height:105px;object-fit:contain">`
    : "HD <span>EVENTS</span>";
}
function branding() {
  let b = db.branding || {};
  return panel(
    "HD Events branding",
    `<h3>Company details for quotations</h3><form class="form" onsubmit="saveCompanyDetails(event)">${[
      ["name", "Trading name"],
      ["address", "Business address"],
      ["email", "Email"],
      ["sendFrom", "Send emails from (the address clients see and reply to)"],
      ["phone", "Phone"],
      ["website", "Website"],
      ["approverName", "Approver for safety documents (full name)"],
      ["companyNumber", "Company number (if a limited company)"],
      ["vatNumber", "VAT number (leave blank if not VAT registered)"],
      ["paymentDays", "Invoice payment terms in days (e.g. 30)"],
      ["paymentTerms", "Payment terms wording for quotes and invoices"],
      ["invoiceFooter", "Late payment line at the foot of invoices (leave blank for the standard line, or type - for none)", lateFooterText(db.company || {})],
    ]
      .map(
        ([key, label, ph]) =>
          `<label><span class="muted">${label}</span><input class="field" name="${key}" ${ph ? `placeholder="${esc(ph)}"` : ""} value="${esc((db.company || {})[key] || (key === "name" ? "HD Events" : ""))}"></label>`,
      )
      .join(
        "",
      )}<fieldset class="bank-box"><legend>Bank details for invoices</legend><p class="hint">Shown on every invoice, the client's invoice page and the automatic thank-you email, with the invoice number as the payment reference.</p>${[
        ["bankAccountName", "Account name", "e.g. HD Events Ltd"],
        ["bankName", "Bank", "e.g. Starling"],
        ["bankSortCode", "Sort code", "12-34-56"],
        ["bankAccountNo", "Account number", "8 digits"],
        ["bankIban", "IBAN (optional, for payments from abroad)", ""],
      ]
        .map(([key, label, ph]) => `<label><span class="muted">${label}</span><input class="field" name="${key}" placeholder="${ph}" value="${esc((db.company || {})[key] || "")}"${key === "bankSortCode" || key === "bankAccountNo" ? ' inputmode="numeric"' : ""}></label>`)
        .join("")}${(db.company || {}).bankDetails && !(db.company || {}).bankAccountNo ? `<p class="hint">Currently shown: ${esc(db.company.bankDetails)}</p>` : ""}</fieldset><label><span class="muted">When a client accepts a quote online</span><select class="field" name="autoAcceptEmail"><option value="on" ${(db.company || {}).autoAcceptEmail !== "off" ? "selected" : ""}>Email them a thank-you with the invoice and terms (automatic)</option><option value="off" ${(db.company || {}).autoAcceptEmail === "off" ? "selected" : ""}>Don't email: I'll send the invoice myself</option></select></label><label><span class="muted">Default quote layout for new jobs</span><select class="field" name="quoteStyle">${QUOTE_STYLES.map(([v, l]) => `<option value="${v}" ${v === ((db.company || {}).quoteStyle || "category") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><div class="wide"><button class="btn" type="submit">Save company details</button></div></form><hr><p class="hint">Add your actual company logo here. It will appear in the navigation and on printed documents. Changes are saved in the staff workspace.</p><div class="jobcard" style="text-align:center;min-height:130px;display:flex;align-items:center;justify-content:center">${b.logo ? `<img src="${esc(b.logo)}" alt="Current company logo" style="max-height:160px;max-width:90%;object-fit:contain">` : "<strong>HD EVENTS — No logo uploaded yet</strong>"}</div><label class="muted">Choose a PNG, JPEG, SVG or WebP logo (up to 5 MB)</label><input class="field" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onchange="uploadBrandLogo(this)"><div class="toolbar" style="margin-top:15px"><button class="btn secondary" onclick="removeBrandLogo()">Remove logo</button><button class="btn secondary" onclick="go('Overview')">Back to dashboard</button></div><p class="hint">Tip: a transparent PNG or SVG with light wording works best on the dark sidebar.</p>
      <hr><h3>Logo for quotes, invoices and printouts</h3><p class="hint">Used on white paper, so it needs dark wording on a transparent background.</p>
      <div class="jobcard doc-logo-preview"><img src="${esc((db.branding || {}).docLogo || DOC_LOGO)}" alt="Document logo"></div>
      <label class="muted">Choose a different PNG, WebP or SVG (up to 5 MB)</label><input class="field" type="file" accept="image/png,image/webp,image/svg+xml" onchange="uploadDocLogo(this)">
      ${(db.branding || {}).docLogo ? `<div class="toolbar" style="margin-top:10px"><button class="btn secondary" onclick="resetDocLogo()">Use the standard HD Events document logo</button></div>` : ""}`,
  ) + crewRatesPanel() + paymentsPanel() + contractsPanel() + clientDocsPanel() + drivePanel();
}
async function uploadBrandLogo(input) {
  let file = input.files && input.files[0];
  if (!file) return;
  let allowed = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
  if (!allowed.includes(file.type)) {
    alert("Choose PNG, JPEG, WebP or SVG.");
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    alert("Please use a logo smaller than 5 MB.");
    return;
  }
  try {
    // The image goes to file storage; the workspace only keeps its address.
    db.branding = { ...(db.branding || {}), logo: await uploadImage(file, "branding") };
    save();
    render();
  } catch (e) {
    alert("Logo not uploaded. " + e.message);
  }
}
// Logo for white documents (quotes, invoices, picking lists): dark wording on a transparent background.
async function uploadDocLogo(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (!["image/png", "image/webp", "image/svg+xml"].includes(file.type)) return alert("Use a PNG, WebP or SVG with a transparent background.");
  if (file.size > 5 * 1024 * 1024) return alert("Please use a logo smaller than 5 MB.");
  try {
    db.branding = { ...(db.branding || {}), docLogo: await uploadImage(file, "branding") };
    save();
    render();
  } catch (e) {
    alert("Logo not uploaded. " + e.message);
  }
}
function resetDocLogo() {
  const b = { ...(db.branding || {}) };
  delete b.docLogo;
  db.branding = b;
  save();
  render();
}
function removeBrandLogo() {
  if (!confirm("Remove the saved logo from this workspace?")) return;
  db.branding = {};
  save();
  render();
}

// Crew day rates used by "+ Crew" on quotes.
let crewRateDraft = null;
function crewRatesPanel() {
  if (!me.owner) return "";
  const rows = crewRateDraft || crewRates().map((r) => ({ ...r }));
  crewRateDraft = rows;
  return panel(
    "Crew day rates",
    `<div id="crewRates"><p class="hint">Used by <b>+ Crew</b> on a quote: pick a role and it goes on at this day rate. You can still change the price, days or hours on the quote.</p>
    <table class="pkg-table"><thead><tr><th>Department</th><th>Role</th><th class="num">£ per day</th><th></th></tr></thead><tbody>${rows
      .map((r, i) => `<tr><td><input class="field" value="${esc(r.dept || "")}" oninput="crewRateDraft[${i}].dept=this.value"></td><td><input class="field" value="${esc(r.role || "")}" oninput="crewRateDraft[${i}].role=this.value"></td><td class="num"><input class="field" type="number" min="0" step="1" value="${esc(r.rate ?? "")}" oninput="crewRateDraft[${i}].rate=this.value" style="max-width:120px"></td><td><button class="btn small ghost" type="button" onclick="crewRateDraft.splice(${i},1);render()">Remove</button></td></tr>`)
      .join("")}</tbody></table>
    <div class="toolbar" style="margin-top:10px"><button class="btn small secondary" type="button" onclick="crewRateDraft.push({dept:'Sound',role:'',rate:''});render()">+ Add role</button><button class="btn small" type="button" onclick="saveCrewRates()">Save day rates</button></div></div>`,
  );
}
function saveCrewRates() {
  const rows = (crewRateDraft || []).map((r) => ({ dept: String(r.dept || "").trim() || "Crew", role: String(r.role || "").trim(), rate: Number(r.rate) })).filter((r) => r.role);
  if (rows.some((r) => !(r.rate >= 0))) return alert("Each role needs a day rate of £0 or more.");
  db.company = { ...(db.company || {}), crewRates: rows };
  crewRateDraft = null;
  save();
  render();
  toast("Crew day rates saved");
}
