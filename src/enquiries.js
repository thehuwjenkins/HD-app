// Website enquiry form (www.hd-events.co.uk/contact). POST /q/enquiry is public, CORS for our own websites only.
// Each enquiry becomes a client (matched by email) and an Enquiry-stage job in HQ, and the owner gets an email.
import {loadState, applyChanges, Conflict} from './store.js';
import {nextQuoteNo} from '../public/app/stock.js';
import {notifyOwner} from './gmail.js';

const ORIGINS = ['https://www.hd-events.co.uk', 'https://hd-events.co.uk'];
// SHOP_ORIGINS: other sites of ours that may send orders here (lectern-site/), comma-separated.
const allowed = (env, o) => !!o && (ORIGINS.includes(o) || String(env.SHOP_ORIGINS || '').split(',').map((x) => x.trim()).includes(o));
const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,24}$/i;
export const ENQUIRY_TYPES = ['Corporate / conference', 'Awards or gala dinner', 'Live music / entertainment', 'Festival / outdoor', 'Dry hire', 'Digital lectern', 'Custom digital build', 'AV delivery', 'AV installation', 'PA repair', 'Other'];

// Last ten digits, so 07700 900123 and +44 7700 900123 match.
const phoneKey = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };

const cors = (req, env) => {
  const o = req.headers.get('origin');
  return allowed(env, o) ? {'access-control-allow-origin': o, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', vary: 'origin'} : {};
};
const reply = (req, env, body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json', 'cache-control': 'no-store', ...cors(req, env)}});
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max);
const line = (v, max) => str(v, max).replace(/\s+/g, ' ');

export async function handleEnquiry(req, env) {
  const out = (r, body, status) => reply(r, env, body, status);
  if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors(req, env)});
  if (req.method !== 'POST') return out(req, {error: 'Not found'}, 404);
  if (!allowed(env, req.headers.get('origin'))) return out(req, {error: 'Forbidden'}, 403);
  if (Number(req.headers.get('content-length')) > 12000) return out(req, {error: 'Too much data'}, 413);
  if (env.SIGNUP_LIMIT) {
    const {success} = await env.SIGNUP_LIMIT.limit({key: 'enq:' + (req.headers.get('cf-connecting-ip') || 'unknown')});
    if (!success) return out(req, {error: 'Too many enquiries from here. Please try again in a minute, or call us.'}, 429);
  }
  let b;
  try { b = JSON.parse(await req.text()); } catch { return out(req, {error: 'Invalid form'}, 400); }
  if (b.website) return out(req, {ok: true}); // honeypot: bots fill it, people never see it
  const f = {
    name: line(b.name, 80), email: line(b.email, 254).toLowerCase(), phone: line(b.phone, 30), company: line(b.company, 120),
    type: ENQUIRY_TYPES.includes(b.type) ? b.type : 'Other', date: /^\d{4}-\d\d-\d\d$/.test(b.date) ? b.date : '',
    venue: line(b.venue, 160), guests: line(b.guests, 20), message: str(b.message, 3000), page: line(b.page, 200),
  };
  // The website's WhatsApp button asks for a mobile instead of an email: the reply goes back by WhatsApp.
  const wa = b.channel === 'whatsapp';
  if (wa) {
    if (!f.name || !phoneKey(f.phone)) return out(req, {error: 'Please give your name and mobile number.'}, 422);
    if (f.email && !EMAIL.test(f.email)) f.email = '';
  } else if (!f.name || !EMAIL.test(f.email)) return out(req, {error: 'Please give your name and a valid email address.'}, 422);
  if (!f.message && !f.date) return out(req, {error: 'Please tell us the date or a little about your event.'}, 422);

  const notes = [(wa ? 'WhatsApp enquiry from the website ' : 'Website enquiry ') + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    'Type: ' + f.type, f.guests && 'Guests: ' + f.guests, f.phone && 'Phone: ' + f.phone, f.page && 'Sent from: ' + f.page, '', f.message].filter((x) => x !== false && x != null).join('\n').trim();
  let job;
  for (let attempt = 0; attempt < 2; attempt++) {
    const {state, numbers} = await loadState(env);
    const changes = [];
    let client = f.email ? state.clients.find((c) => String(c.email || '').toLowerCase() === f.email)
      : state.clients.find((c) => phoneKey(c.phone) === phoneKey(f.phone));
    if (!client) {
      client = {id: Date.now() + Math.floor(Math.random() * 10000), name: f.name, company: f.company, email: f.email, phone: f.phone, address: ''};
      changes.push({collection: 'clients', id: client.id, op: 'put', version: 0, data: client});
    }
    const id = Date.now() + 10000 + Math.floor(Math.random() * 10000);
    job = {id, title: (f.company || f.name) + ' · ' + f.type, clientId: client.id, client: client.name, venue: f.venue,
      ...(f.date ? {start: f.date + 'T09:00', end: f.date + 'T23:00'} : {}), stage: 'enquiry', booking: 'Draft', kit: [], notes,
      quoteNo: nextQuoteNo(state.jobs, numbers), source: wa ? 'whatsapp' : 'website', createdAt: new Date().toISOString()};
    changes.push({collection: 'jobs', id, op: 'put', version: 0, data: job});
    try { await applyChanges(env, 'website enquiry: ' + (f.email || f.phone), changes, {reason: 'website enquiry', fixedNumbers: true}); break; }
    catch (err) { if (err instanceof Conflict && attempt === 0) continue; throw err; }
  }
  const text = `${wa ? 'New WhatsApp enquiry from the website. Their message should also be in your WhatsApp.' : 'New enquiry from the website.'}

Name: ${f.name}${f.company ? '\nCompany: ' + f.company : ''}
${f.email ? 'Email: ' + f.email : 'Email: not given'}${f.phone ? '\nPhone: ' + f.phone : ''}
Type: ${f.type}${f.date ? '\nDate: ' + f.date : ''}${f.venue ? '\nVenue: ' + f.venue : ''}${f.guests ? '\nGuests: ' + f.guests : ''}

${f.message || '(no message)'}

It's in HQ as an Enquiry: https://hq.hd-events.co.uk/#jobs
${wa ? 'Reply on WhatsApp: https://wa.me/' + f.phone.replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '44') : 'Reply to ' + f.email + ' to get back to them.'}`;
  await notifyOwner(env, (wa ? 'WhatsApp enquiry: ' : 'Website enquiry: ') + f.name + (f.date ? ' · ' + f.date : ''), text, {alsoOwner: true});
  return out(req, {ok: true});
}
