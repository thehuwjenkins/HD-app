// The client's quote link: /q/<token>. No sign-in (Cloudflare Access bypasses /q only); the long random
// token is the key, and the page shows just that one job's quote. The client can accept it online.
// After acceptance the same link shows the invoice with payment details.
import {loadState, applyChanges, Conflict, Invalid} from './store.js';
import {quoteSummary, quoteItemLines, quoteRef, bankText, nextInvoiceNo, shortages, bounds, jobTerms, paymentStatus, invoiceFooter} from '../public/app/stock.js';
import {stripeReady, cardCharge, createCheckout, rememberSession, confirmSessions} from './payments.js';
import {escapeText as e} from './pages.js';
import {sameSite} from './crew.js';
import {recordView} from './tracking.js';
import {sendMail} from './gmail.js';

export const TOKEN = /^[0-9a-f]{40}$/;
export const QUOTE_DAYS = 30;
// Shown on quotes while not VAT registered, so bookings made now can have VAT added if registration comes first.
export const NOT_VAT_NOTE = 'We are not currently VAT registered, so no VAT is charged. If we become VAT registered before your event, VAT at the standard rate will be added to any amount invoiced after our registration date.';
const money = (n) => '£' + (Number(n) || 0).toLocaleString('en-GB', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const day = (s) => (s ? new Date(String(s).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}) : '');
const addDays = (iso, n) => new Date(new Date(iso).getTime() + n * 86400000).toISOString();
const headers = {'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; script-src 'unsafe-inline'"};
const page = (body, status = 200) => new Response(body, {status, headers: {...headers, 'content-type': 'text/html;charset=utf-8'}});

function findJob(state, token) {
  return state.jobs.find((j) => j.quoteToken === token);
}
export const expired = (job, now = Date.now()) => !job.acceptedAt && job.quoteSentAt && now > new Date(job.quoteSentAt).getTime() + QUOTE_DAYS * 86400000;
const dateRange = (j) => {
  const a = String(j.start || '').slice(0, 10), b = String(j.end || '').slice(0, 10);
  return !a ? '' : b && b !== a ? day(a) + ' to ' + day(b) : day(a);
};

function shell(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${e(title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#eef1f6;color:#111827;font:16px/1.5 Arial,Helvetica,sans-serif}
.sheet{max-width:820px;margin:24px auto;background:#fff;padding:32px;border-radius:16px;box-shadow:0 6px 30px #0f16301a}
.ph{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:3px solid #111827;padding-bottom:12px;position:relative;flex-wrap:wrap}
.ph:after{content:"";position:absolute;left:0;right:0;bottom:-6px;height:3px;background:linear-gradient(90deg,#00eeed,#9145ff)}
.ph img{height:80px;width:auto;margin:-8px 0 -4px -6px}.co{font-size:13px;color:#374151}.ph-r{text-align:right}.ph-r h1{margin:0;font-size:24px;letter-spacing:.04em}.ph-r div{font-size:13px;color:#374151}
.title{font-size:26px;font-weight:700;margin:22px 0 12px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 28px}.grid h3{margin:0 0 4px;font-size:14px;color:#374151}
.pkg-head td{background:#eef6f7;border-top:2px solid #0e7490}.pkg-line td:first-child{padding-left:22px}.pkg-save td{background:#f0fdf4;color:#067647;font-weight:600;font-size:.92em}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #c5ccd6;padding:8px 10px;text-align:left}th{background:#eef1f6;font-size:12px;text-transform:uppercase}.num{text-align:right}.cat td{background:#f6f8fb;font-weight:700}.muted{color:#6b7280;font-weight:400}
.totals{width:60%;margin-left:auto}.totals td{border:0;border-bottom:1px solid #e5e7eb}.grand td{font-size:18px;font-weight:700;border-top:2px solid #111827}
.late{margin:20px 0 0;font-weight:700;text-align:center}
.note{margin-top:16px;padding:12px 14px;border:1px solid #c5ccd6;border-radius:10px;white-space:pre-wrap}
.accept{margin-top:22px;padding:18px;border-radius:14px;background:linear-gradient(120deg,#e6fbfb,#f1eaff);border:1px solid #cfc2f7}
.accept label{display:block;margin:8px 0}.accept input[type=text]{font:inherit;width:100%;padding:12px;border:1px solid #b4bfce;border-radius:10px}
.accept input[type=checkbox]{width:20px;height:20px;vertical-align:-4px;margin-right:8px;accent-color:#6d35e8}
button,.btn{font:600 17px Arial,sans-serif;border:0;border-radius:30px;padding:14px 26px;color:#fff;background:linear-gradient(120deg,#00808c,#2f6fd0,#6d35e8);cursor:pointer;text-decoration:none;display:inline-block}
.plain{background:#fff;color:#0f1630;border:1px solid #b4bfce}.ok{background:#e1f4ea;color:#0f6138;border-radius:12px;padding:12px 14px;font-weight:700}.warn{background:#fff1dc;color:#8a4500;border-radius:12px;padding:12px 14px}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
.terms{max-height:280px;overflow:auto;background:#fff;border:1px solid #c5ccd6;border-radius:10px;padding:12px 14px;white-space:pre-wrap;font-size:14px;margin:8px 0 12px}
.pay{margin-top:18px;padding:18px;border-radius:14px;background:linear-gradient(120deg,#e6fbfb,#f1eaff);border:1px solid #cfc2f7}.pay form{margin:10px 0 0}.small{font-size:13px;color:#4b5563}
.docs a{display:flex;justify-content:space-between;gap:10px;padding:12px 14px;border:1px solid #c5ccd6;border-radius:10px;margin:8px 0;color:#0f1630;text-decoration:none;font-weight:600}.docs a span{color:#4b5563;font-weight:400}
.signed{font-size:14px;color:#374151;border-top:1px solid #c5ccd6;margin-top:14px;padding-top:10px}
@media(max-width:600px){.sheet{margin:0;border-radius:0;padding:18px}.grid{grid-template-columns:1fr}.totals{width:100%}}
@media print{body{background:#fff}.sheet{box-shadow:none;margin:0;padding:0}.actions,.accept form,.pay form{display:none}.terms{max-height:none;overflow:visible;border:0;padding:0}@page{size:A4;margin:12mm}.ph:after,th,.cat td{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><div class="sheet">${inner}</div></body></html>`;
}

const stamp = (iso) => new Date(iso).toLocaleString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London'});
let stripeEnabled = false;
// Documents the client gets once the invoice is paid (PAT certificate, insurance, risk assessment). Expired ones are held back.
export function clientDocs(co, today = new Date().toISOString().slice(0, 10)) {
  return (co.clientDocs || []).map((d, i) => ({...d, i})).filter((d) => d && d.url && d.name && !(d.expires && d.expires < today));
}
function termsPage(state, job) {
  const t = job.termsAgreed, co = state.company || {};
  return shell(t.title + ' · ' + job.title, `<div class="ph"><div><img src="/q/logo.png" alt="${e(co.name || 'HD Events')}"></div><div class="ph-r"><h1>${e(t.title.toUpperCase())}</h1><div>${e(job.invoiceNo || 'Ref ' + job.id)}</div></div></div>
    <div class="title">${e(job.title)}</div><div class="terms" style="max-height:none">${e(t.text)}</div>
    <div class="note"><b>Signed electronically</b>\nName: ${e(t.name)}\nDate: ${e(stamp(t.at))} (UK time)\nAgreed via: online quote link${t.ip ? '\nIP address: ' + e(t.ip) : ''}\nDocument fingerprint: ${e(t.hash.slice(0, 16))}</div>
    <div class="actions"><button class="plain" type="button" onclick="print()">Print / save as PDF</button><a class="btn plain" href="/q/${job.quoteToken}">Back to your ${job.invoiceNo ? 'invoice' : 'quote'}</a></div>`);
}
async function sha256(text) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

function render(state, job, msg = '') {
  const co = state.company || {};
  const c = state.clients.find((x) => String(x.id) === String(job.clientId)) || {};
  const q = quoteSummary(job, {vatRegistered: !!co.vatNumber});
  const accepted = !!job.acceptedAt;
  const isInvoice = showsInvoice(job);
  const contact = [co.address, [co.phone, co.email].filter(Boolean).join(' · '), co.website].filter(Boolean).map(e).join('<br>');
  const ref = isInvoice ? job.invoiceNo : quoteRef(job);
  const itemRows = () => quoteItemLines(job, state.inventory || []).map((g) => g.package
    ? `<tr class="cat pkg-head"><td colspan="3">${e(g.name)} <span class="muted">· package</span></td><td class="num">${money(g.total)}</td></tr>` + g.lines.map((l) => `<tr class="pkg-line"><td>${e(l.item)}${l.note ? ` <span class="muted">(${e(l.note)})</span>` : ''}</td><td>${l.qty}</td><td class="num">${l.rate ? money(l.rate) : 'Included'}</td><td class="num muted">${l.rate ? money(l.total) : ''}</td></tr>`).join('') + (g.saving > 0 ? `<tr class="pkg-save"><td colspan="3">Hired separately ${money(g.listTotal)} · package price ${money(g.total)}</td><td class="num">You save ${money(g.saving)}</td></tr>` : '')
    : `<tr class="cat"><td colspan="3">${e(g.name)}</td><td class="num">${money(g.total)}</td></tr>` + g.lines.map((l) => `<tr><td>${e(l.item)}${l.note ? ` <span class="muted">(${e(l.note)})</span>` : ''}</td><td>${l.qty}</td><td class="num">${l.included ? 'Included' : money(l.rate)}</td><td class="num">${l.included ? '' : money(l.total)}</td></tr>`).join('')).join('');
  const rows = ((job.quoteStyle || co.quoteStyle) === 'itemised' ? itemRows() : q.sections.map((x) => `<tr><td>${e(x.name)}${['Transport', 'Install'].includes(x.name) ? '' : ' equipment'}</td><td></td><td></td><td class="num">${money(x.total)}</td></tr>`).join(''))
    + (q.crew.length ? '<tr class="cat"><td colspan="4">Crew</td></tr>' + q.crew.map((k) => `<tr><td>${e(k.role)}</td><td>${k.people} crew × ${k.time} ${k.unit}${k.time === 1 ? '' : 's'}</td><td class="num">${money(k.rate)} / ${k.unit}</td><td class="num">${money(k.total)}</td></tr>`).join('') : '');
  const totals = `<table class="totals"><tbody>${q.discount ? `<tr><td>Subtotal</td><td class="num">${money(q.sub)}</td></tr><tr><td>Discount</td><td class="num">−${money(q.discount)}</td></tr>` : ''}<tr><td>Total ex VAT</td><td class="num">${money(q.net)}</td></tr>${co.vatNumber ? `<tr><td>VAT at 20%</td><td class="num">${money(q.vat)}</td></tr>` : `<tr><td>VAT (not VAT registered)</td><td class="num">${money(0)}</td></tr>`}<tr class="grand"><td>${co.vatNumber ? 'Total inc VAT' : 'Total'}</td><td class="num">${money(q.gross)}</td></tr></tbody></table>`;
  const billTo = [c.company, c.name || job.client, c.address, c.email, c.phone].filter(Boolean).map(e).join('<br>') || e(job.client || '');
  const validUntil = job.quoteSentAt ? day(addDays(job.quoteSentAt, QUOTE_DAYS)) : '';
  const owed = isInvoice ? paymentStatus(job, {vatRegistered: !!co.vatNumber, company: co}) : null;
  const due = owed ? (owed.dueNow && !owed.fully ? 'now' : day(owed.dueDate)) : '';
  const lateLine = isInvoice ? invoiceFooter(job, co, {paid: owed.fully}) : '';
  let after = '';
  const terms = jobTerms(job, co, c);
  const signed = job.termsAgreed ? `<p class="signed">${e(job.termsAgreed.title)} agreed electronically by <b>${e(job.termsAgreed.name)}</b> on ${e(stamp(job.termsAgreed.at))}. <a href="/q/${job.quoteToken}/terms">View or print the signed terms</a></p>` : '';
  if (isInvoice) {
    const ps = paymentStatus(job, {vatRegistered: !!co.vatNumber, company: co});
    const payments = (job.payments || []).length ? `<table class="totals"><tbody>${job.payments.map((p) => p.kind === 'refund' ? `<tr><td>Refunded ${e(day(p.at))}</td><td class="num">+${money(p.amount)}</td></tr>` : `<tr><td>${p.kind === 'deposit' ? 'Deposit paid' : 'Paid'} ${e(day(p.at))}${p.method === 'card' ? ' by card' : p.method === 'bank' ? ' by bank transfer' : ''}</td><td class="num">−${money(p.amount)}</td></tr>`).join('')}<tr class="grand"><td>Still to pay</td><td class="num">${money(ps.due)}</td></tr></tbody></table>` : '';
    if (ps.fully) {
      after = `${payments}<p class="ok">Paid in full. Thank you!</p>`;
    } else {
      const schedule = ps.dueNow ? `<div class="note"><b>${money(ps.due)} due now.</b> Your event is coming up soon, so the full amount is due straight away.</div>` : ps.depositOwed > 0 ? `<div class="note"><b>Deposit of ${money(ps.depositOwed)} due now</b> to secure your booking.${ps.balanceDate ? `\nBalance of ${money(Math.max(0, ps.due - ps.depositOwed))} due by ${e(day(ps.balanceDate))}.` : ''}</div>` : ps.balanceDate && ps.paid > 0 ? `<div class="note">Balance of <b>${money(ps.due)}</b> due by ${e(day(ps.balanceDate))}.</div>` : '';
      const card = stripeEnabled && ps.due > 0 ? (() => {
        const full = cardCharge(state, job, 'full'), dep = ps.depositOwed > 0 && ps.depositOwed < ps.due ? cardCharge(state, job, 'deposit') : null;
        const btn = (ch, part, label) => `<form method="post" action="/q/${job.quoteToken}/pay" style="display:inline-block;margin:10px 10px 0 0"><input type="hidden" name="part" value="${part}"><button${part === 'full' && dep ? ' class="plain"' : ''}>${label} ${money(ch.total)}</button></form>`;
        const fee = (dep || full).fee;
        return `<div class="pay"><h2 style="margin-top:0">Pay by card</h2><p>Pay securely by card, Apple Pay or Google Pay.${fee ? ' A card processing fee is included in the amounts below. Bank transfer has no fee.' : ''}</p>
        ${dep ? btn(dep, 'deposit', 'Pay deposit') : ''}${btn(full, 'full', dep ? 'Pay in full' : 'Pay')}<p class="small">Payments are handled by Stripe. We never see your card details.</p></div>`;
      })() : '';
      after = `${payments}${schedule}${card}<h2>${card ? 'Or pay by bank transfer' : 'How to pay'}</h2><div class="note">${bankText(co) ? e(bankText(co)) : 'Payment details will follow from ' + e(co.name || 'HD Events') + '.'}
Please use ${e(job.invoiceNo)} as the payment reference.${co.paymentTerms ? '\n' + e(co.paymentTerms) : ''}${co.vatNumber ? '' : '\nNot VAT registered: no VAT has been charged.'}</div>`;
    }
    const docs = ps.fully ? clientDocs(co) : [];
    if (docs.length) after += `<h2>Your event documents</h2><p>Keep these for your venue and event safety file.</p><div class="docs">${docs.map((d) => `<a href="/q/${job.quoteToken}/doc/${d.i}">${e(d.name)} <span>${d.expires ? 'valid to ' + e(day(d.expires)) + ' · ' : ''}download ↓</span></a>`).join('')}</div>`;
    after += signed;
  } else if (accepted) {
    after = `<p class="ok">Quote accepted by ${e(job.acceptedBy || 'you')} on ${e(day(job.acceptedAt))}. Thank you, we'll be in touch to confirm the details.</p>${signed}`;
  } else if (expired(job)) {
    after = `<p class="warn">This quote expired on ${e(validUntil)}. Please contact ${e(co.name || 'HD Events')} for an updated quote.</p>`;
  } else {
    after = `<div class="accept"><h2 style="margin-top:0">Happy to go ahead?</h2><p>Accept this quote online and we'll book your equipment and crew.</p>
      <form method="post" action="/q/${job.quoteToken}/accept"><label>Your name<input type="text" name="name" required maxlength="80" autocomplete="name"></label>
      ${terms ? `<h3 style="margin:14px 0 0">${e(terms.title)}</h3><div class="terms">${e(terms.text)}</div>` : ''}
      <label><input type="checkbox" name="agree" required>I accept this quotation of ${money(q.gross)} for ${e(job.title)}${terms ? ` and agree to the ${e(terms.title)} above` : ''}.</label><p class="small">Typing your name and accepting signs this ${terms ? 'agreement' : 'quotation'} electronically. We record the date and time.</p><button>Accept${terms ? ' and sign' : ' quote'}</button></form></div>`;
  }
  return shell((isInvoice ? 'Invoice ' : 'Quotation · ') + job.title, `
    <div class="ph"><div><img src="/q/logo.png" alt="${e(co.name || 'HD Events')}"><div class="co">${contact}</div></div><div class="ph-r"><h1>${isInvoice ? 'INVOICE' : 'QUOTATION'}</h1><div>${e(ref)}</div>${isInvoice ? `<div>Date ${e(day(job.invoiceDate))}</div><div>Payment due ${e(due)}</div>` : validUntil ? `<div>Valid until ${e(validUntil)}</div>` : ''}</div></div>
    ${msg ? `<p class="ok">${e(msg)}</p>` : ''}
    <div class="title">${e(job.title)}</div>
    <div class="grid"><div><h3>${isInvoice ? 'Bill to' : 'Prepared for'}</h3>${billTo}</div><div><h3>Event</h3>${e(dateRange(job))}${job.venue ? '<br>' + e(job.venue) : ''}</div></div>
    <table><thead><tr><th>Description</th><th>Quantity</th><th class="num">Rate</th><th class="num">Total</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Details to follow.</td></tr>'}</tbody></table>${totals}
    ${!isInvoice && job.clientNote ? `<div class="note">${e(job.clientNote)}</div>` : ''}
    ${isInvoice ? '' : `<div class="note">${co.vatNumber ? 'Prices include VAT at 20% where shown. ' : NOT_VAT_NOTE + ' '}This quotation is valid for ${QUOTE_DAYS} days. Equipment is reserved once the booking is confirmed.${co.paymentTerms ? '\n\nPayment terms: ' + e(co.paymentTerms) : ''}</div>`}
    ${after}
    ${lateLine ? `<p class="late">${e(lateLine)}</p>` : ''}
    <div class="actions"><button class="plain" type="button" onclick="print()">Print / save as PDF</button></div>`);
}

// The client's link shows the invoice once they've accepted, or once an invoice has been sent to them.
const showsInvoice = (job) => !!job.invoiceNo && !!(job.acceptedAt || job.invoiceSentAt);

// What accepting does: books the job (if the stock allows), creates the invoice and records who accepted.
export function acceptedJob(state, job, by, via, numbers) {
  const now = new Date().toISOString();
  // Accepting is the client's agreement to pay, so the invoice is always created, even when the kit
  // can't be booked automatically (Huw then sorts the stock: cross-hire, swap, or change the dates).
  const base = {...job, acceptedAt: job.acceptedAt || now, acceptedBy: by, acceptedVia: via, invoiceNo: job.invoiceNo || nextInvoiceNo(state.jobs, numbers), invoiceDate: job.invoiceDate || now.slice(0, 10)};
  const booked = {...base, stage: 'booked', booking: 'Reserved'};
  const [a, b] = bounds(booked);
  const problem = !(b > a) ? 'Event dates are needed before booking.' : !(booked.kit || []).length ? 'No equipment on the job yet.' : '';
  // Only missing dates or kit stop the booking; a stock shortage is booked anyway and shown as a warning in HQ.
  return problem ? {job: {...base, stage: 'quote', booking: 'Draft', needsBooking: problem}, booked: false} : {job: (({needsBooking, ...rest}) => rest)(booked), booked: true};
}

// The email the client gets straight after accepting: thanks, the invoice link and when it's due, and
// their signed terms. Sent through Gmail from the company's sending address. A failure never undoes the
// acceptance: it's noted on the job (autoEmail) so HQ can show it and Huw can send the invoice by hand.
export function acceptanceEmail(state, job, origin) {
  const co = state.company || {};
  const c = state.clients.find((x) => String(x.id) === String(job.clientId)) || {};
  const opts = {vatRegistered: !!co.vatNumber, company: co};
  const q = quoteSummary(job, opts), ps = paymentStatus(job, opts);
  const link = origin + '/q/' + job.quoteToken;
  const first = (c.name || job.client || '').trim().split(/\s+/)[0];
  const due = day(ps.dueDate);
  const when = job.start ? ' (' + day(job.start) + ')' : '';
  const pay = ps.dueNow
    ? `As your event is coming up soon, the full amount of ${money(ps.due)} is due now.`
    : ps.depositOwed > 0 && ps.depositOwed < q.gross
    ? `A deposit of ${money(ps.depositOwed)} is due now to secure your booking${ps.balanceDate ? `, and the balance of ${money(q.gross - ps.depositOwed)} by ${day(ps.balanceDate)}` : ''}.`
    : `Payment is due within ${Number(co.paymentDays) || 30} days, by ${due}.`;
  const t = job.termsAgreed;
  const terms = t ? `\n\nYou agreed to our ${t.title} when you accepted. Your signed copy is here for your records:\n${link}/terms` : '';
  const text = `Hello${first ? ' ' + first : ''},

Thank you for accepting our quotation ${quoteRef(job)} for ${job.title}${when}. We're looking forward to it.

Your invoice ${job.invoiceNo} for ${money(q.gross)} is ready. You can view it, save it as a PDF and pay online here:
${link}

${pay}${bankText(co) ? '\n\nTo pay by bank transfer:\n' + bankText(co) + '\n' : ''} Please use ${job.invoiceNo} as the payment reference.${co.paymentTerms ? '\n' + co.paymentTerms : ''}${terms}

If anything needs changing, just reply to this email.

Kind regards,
${co.name || 'HD Events'}`;
  return {to: c.email || '', subject: `Booking confirmed: ${job.title} · Invoice ${job.invoiceNo}`, text};
}
async function confirmAcceptance(env, state, job, version, origin) {
  if (state.company?.autoAcceptEmail === 'off' || version == null) return;
  const m = acceptanceEmail(state, job, origin);
  let note;
  try {
    if (!m.to) throw Error('the client has no email address in HQ');
    await sendMail(env, {jobId: job.id, kind: 'invoice', to: m.to, subject: m.subject, text: m.text, thread: true, fromName: state.company?.name || 'HD Events', from: state.company?.sendFrom || '', by: 'HQ (automatic)'});
    note = {ok: true, at: new Date().toISOString(), to: m.to};
  } catch (err) {
    note = {ok: false, at: new Date().toISOString(), error: String(err.message || err).slice(0, 300)};
  }
  const data = {...job, autoEmail: note, ...(note.ok ? {invoiceSentAt: note.at} : {})};
  await applyChanges(env, 'HQ (automatic)', [{collection: 'jobs', id: job.id, op: 'put', version, data}], {reason: note.ok ? 'invoice emailed on acceptance' : 'acceptance email failed'}).catch(() => {});
}

export async function handleClientLink(req, env, url) {
  const m = /^\/q\/([0-9a-f]{40})(?:\/(accept|pay|paid|terms|seen|doc\/(\d{1,2})))?$/.exec(url.pathname);
  if (url.pathname === '/q/logo.png') return null; // served by the worker from the bundled files
  if (!m) return page(shell('Not found', '<p>This link is not valid.</p>'), 404);
  const [, token, path, docNo] = m;
  const action = docNo !== undefined ? 'doc' : path;
  const accept = action === 'accept';
  stripeEnabled = stripeReady(env);
  for (let attempt = 0; attempt < 2; attempt++) {
    let {state, versions, numbers} = await loadState(env);
    let job = findJob(state, token);
    if (!job) return page(shell('Not found', '<p>This quote link is no longer active. Please contact HD Events.</p>'), 404);
    const back = (q = '') => Response.redirect(url.origin + '/q/' + token + q, 303);
    if (action === 'terms') return job.termsAgreed ? page(termsPage(state, job)) : back();
    // The page's "seen" ping: record the view. It shows on the job in HQ (no email alert).
    if (action === 'seen') {
      const kind = showsInvoice(job) ? 'invoice' : 'quote';
      await recordView(env, req, job.id, kind).catch(() => ({}));
      return new Response(null, {status: 204, headers: {'cache-control': 'no-store'}});
    }
    if (action === 'doc') {
      const d = clientDocs(state.company || {}).find((x) => x.i === Number(docNo));
      if (!job.invoiceNo || !paymentStatus(job, {vatRegistered: !!state.company?.vatNumber, company: state.company || {}}).fully || !d || !env.FILES) return page(shell('Not available', '<p>This document is available once the invoice is paid.</p>'), 404);
      const obj = await env.FILES.get(String(d.url).replace(/^\/files\//, ''));
      if (!obj) return page(shell('Not found', '<p>This document could not be found. Please contact HD Events.</p>'), 404);
      const ext = (/\.(\w+)$/.exec(d.url) || [])[1] || 'pdf';
      const name = (d.name.replace(/[^\w .()-]+/g, '').trim() || 'document') + '.' + ext;
      return new Response(obj.body, {headers: {'content-type': obj.httpMetadata?.contentType || 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; sandbox"}});
    }
    if (action === 'pay') {
      if (req.method !== 'POST' || !sameSite(req, url)) return page('Forbidden', 403);
      if (!stripeEnabled || !job.invoiceNo) return back();
      const part = String((await req.formData().catch(() => null))?.get('part') || '') === 'deposit' ? 'deposit' : 'full';
      const s = await createCheckout(env, state, job, url.origin, part);
      await rememberSession(env, job.id, s.id);
      return Response.redirect(s.url, 303);
    }
    if (action === 'paid') {
      if (stripeEnabled) await confirmSessions(env, job.id, [url.searchParams.get('s') || '']).catch(() => 0);
      return back('?paid=1');
    }
    if (!accept) {
      if (req.method !== 'GET') return page('Not found', 404);
      // A card payment the client didn't come back from: ask Stripe before showing the invoice.
      if (stripeEnabled && (job.cardSessions || []).length && await confirmSessions(env, job.id, job.cardSessions.map((x) => x.id)).catch(() => 0)) {
        ({state} = await loadState(env)); job = findJob(state, token);
      }
      const msg = url.searchParams.get('accepted') ? 'Thank you. Your acceptance has been recorded.' : url.searchParams.get('paid') ? (paymentStatus(job, {vatRegistered: !!state.company?.vatNumber, company: state.company || {}}).fully ? 'Thank you. Your payment has been received.' : 'Thank you. If your card payment went through it will show here within a few minutes.') : '';
      // A view is counted when the page has been on screen for 2.5 s (not for HQ's own preview).
      const ping = `<script>(function(){if(/[?&]preview=1/.test(location.search))return;var done=false;function go(){if(done||document.visibilityState!=='visible')return;done=true;new Image().src=location.pathname.replace(/\\/$/,'')+'/seen?t='+Date.now();}function wait(){setTimeout(go,2500);}if(document.visibilityState==='visible')wait();document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')wait();});})();</script>`;
      return page(render(state, job, msg).replace('</body>', ping + '</body>'));
    }
    if (req.method !== 'POST' || !sameSite(req, url)) return page('Forbidden', 403);
    if (job.acceptedAt) return Response.redirect(url.origin + '/q/' + token, 303);
    if (expired(job)) return Response.redirect(url.origin + '/q/' + token, 303);
    const form = await req.formData().catch(() => null);
    const name = String(form?.get('name') || '').trim().slice(0, 80);
    if (!name || form.get('agree') !== 'on') return page(render(state, job, ''), 400);
    let {job: next} = acceptedJob(state, job, name, 'client link', numbers);
    const at = new Date().toISOString();
    // Filled in from the accepted job (it now has its invoice number) and signed with the name they typed.
    const terms = jobTerms(next, state.company || {}, state.clients.find((x) => String(x.id) === String(job.clientId)) || {}, {name, at});
    const termsAgreed = terms ? {kind: terms.kind, title: terms.title, text: terms.text, hash: await sha256(terms.text), name, at, ip: req.headers.get('cf-connecting-ip') || '', ua: String(req.headers.get('user-agent') || '').slice(0, 200)} : undefined;
    if (termsAgreed) next = {...next, termsAgreed};
    try {
      const r = await applyChanges(env, 'client: ' + name, [{collection: 'jobs', id: job.id, op: 'put', version: versions.jobs[job.id], data: next}], {reason: 'client accepted quote', fixedNumbers: true});
      await confirmAcceptance(env, state, next, r.versions?.[0]?.version, url.origin);
      return Response.redirect(url.origin + '/q/' + token + '?accepted=1', 303);
    } catch (err) {
      if (err instanceof Conflict && attempt === 0) continue; // someone saved at the same moment: try once more
      if (err instanceof Invalid) {
        const fallback = {...job, ...(termsAgreed ? {termsAgreed} : {}), acceptedAt: new Date().toISOString(), acceptedBy: name, acceptedVia: 'client link', invoiceNo: job.invoiceNo || nextInvoiceNo(state.jobs, numbers), invoiceDate: job.invoiceDate || new Date().toISOString().slice(0, 10), needsBooking: 'Accepted, but could not be booked automatically: ' + err.message};
        const r = await applyChanges(env, 'client: ' + name, [{collection: 'jobs', id: job.id, op: 'put', version: versions.jobs[job.id], data: fallback}], {reason: 'client accepted quote'});
        await confirmAcceptance(env, state, fallback, r.versions?.[0]?.version, url.origin);
        return Response.redirect(url.origin + '/q/' + token + '?accepted=1', 303);
      }
      throw err;
    }
  }
  return page(shell('Busy', '<p>Please try again in a moment.</p>'), 503);
}
