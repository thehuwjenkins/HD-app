import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, createSign} from 'node:crypto';
import {makeD1, makeR2, sampleState, seedLegacy, assets} from './fakes.js';
import {loadState} from '../src/store.js';
import worker from '../src/worker.js';
const {publicKey, privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const jwk = {...publicKey.export({format: 'jwk'}), kid: 'p1', alg: 'RS256'};
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const TEAM = 'etest', OWNER = 'owner@example.com', O = 'https://hq.example', SITE = 'https://www.hd-events.co.uk';
const jwt = (email) => { const now = Math.floor(Date.now() / 1000); const body = b64({alg: 'RS256', kid: 'p1'}) + '.' + b64({iss: `https://${TEAM}.cloudflareaccess.com`, aud: ['aud'], exp: now + 600, sub: 'u', email}); return body + '.' + createSign('RSA-SHA256').update(body).sign(privateKey).toString('base64url'); };
const prev = globalThis.fetch;
globalThis.fetch = async (url, init) => String(url) === `https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs` ? new Response(JSON.stringify({keys: [jwk]})) : prev(url, init);

async function setup() {
  const env = {ACCESS_TEAM: TEAM, ACCESS_AUD: 'aud', OWNER_EMAIL: OWNER, DB: makeD1(), BACKUPS: makeR2(), FILES: makeR2(), ASSETS: assets};
  const s = sampleState();
  Object.assign(s.clients[0], {email: 'known@example.com'});
  seedLegacy(env, s);
  const r = await worker.fetch(new Request(O + '/api/migrate', {method: 'POST', headers: {'Cf-Access-Jwt-Assertion': jwt(OWNER), origin: O, 'content-type': 'application/json'}, body: '{}'}), env);
  assert.equal(r.status, 200);
  return env;
}
const post = (env, body, origin = SITE) => worker.fetch(new Request(O + '/q/enquiry', {method: 'POST', headers: {origin, 'content-type': 'application/json'}, body: JSON.stringify(body)}), env);
const good = {name: 'Sam Jones', email: 'Sam@Example.com', phone: '07000 000000', company: 'Acme Ltd', type: 'Corporate / conference', date: '2027-05-20', venue: 'Brangwyn Hall', guests: '150', message: 'Two lecterns and a PA please.'};

test('a website enquiry becomes a new client and an Enquiry job in HQ', async () => {
  const env = await setup();
  const before = (await loadState(env)).state;
  const r = await post(env, good);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), SITE);
  const {state} = await loadState(env);
  const c = state.clients.find((x) => x.email === 'sam@example.com');
  assert.equal(c.name, 'Sam Jones');
  assert.equal(c.company, 'Acme Ltd');
  const j = state.jobs.find((x) => x.clientId === c.id);
  assert.equal(j.stage, 'enquiry');
  assert.equal(j.booking, 'Draft');
  assert.equal(j.title, 'Acme Ltd · Corporate / conference');
  assert.equal(j.start, '2027-05-20T09:00');
  assert.equal(j.venue, 'Brangwyn Hall');
  assert.match(j.notes, /Guests: 150[\s\S]*Two lecterns and a PA please\./);
  assert.equal(state.jobs.length, before.jobs.length + 1);
});

test('a returning client is matched by email, not duplicated', async () => {
  const env = await setup();
  const n = (await loadState(env)).state.clients.length;
  assert.equal((await post(env, {...good, email: 'KNOWN@example.com', date: ''})).status, 200);
  const {state} = await loadState(env);
  assert.equal(state.clients.length, n);
  const known = state.clients.find((x) => x.email === 'known@example.com');
  assert.ok(state.jobs.some((j) => j.clientId === known.id && j.stage === 'enquiry' && !j.start));
});

test('refused: other sites, bad email, empty enquiry; bots filling the hidden field are dropped', async () => {
  const env = await setup();
  const n = (await loadState(env)).state.jobs.length;
  assert.equal((await post(env, good, 'https://evil.example')).status, 403);
  assert.equal((await post(env, {...good, email: 'nope'})).status, 422);
  assert.equal((await post(env, {...good, message: '', date: ''})).status, 422);
  assert.equal((await post(env, {...good, website: 'http://spam'})).status, 200);
  assert.equal((await worker.fetch(new Request(O + '/q/enquiry', {method: 'OPTIONS', headers: {origin: SITE}}), env)).status, 204);
  assert.equal((await loadState(env)).state.jobs.length, n);
});

test('a WhatsApp enquiry needs a mobile, not an email, and matches a client by number', async () => {
  const env = await setup();
  const wa = {channel: 'whatsapp', name: 'Pat Lee', phone: '07700 900123', type: 'Digital lectern', date: '2027-05-20', venue: 'Cardiff', message: 'One lectern'};
  assert.equal((await post(env, {...wa, phone: '123'})).status, 422);
  assert.equal((await post(env, {...wa, channel: ''})).status, 422);
  assert.equal((await post(env, wa)).status, 200);
  assert.equal((await post(env, {...wa, phone: '+44 7700 900123'})).status, 200);
  const {state} = await loadState(env);
  const pats = state.clients.filter((c) => c.name === 'Pat Lee');
  assert.equal(pats.length, 1);
  assert.equal(pats[0].email, '');
  const jobs = state.jobs.filter((j) => j.clientId === pats[0].id);
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].source, 'whatsapp');
  // Ids are random, so the two jobs can come back in either order.
  assert.ok(jobs.some((j) => /WhatsApp enquiry[\s\S]*07700 900123[\s\S]*One lectern/.test(j.notes)));
});

test('an order from a shop site listed in SHOP_ORIGINS is accepted; unlisted sites are not', async () => {
  const env = await setup(), shop = 'https://www.shop.example';
  const o = {...good, email: 'buyer@example.com', type: 'Digital lectern', message: 'ORDER TO BUY\n- Standard lectern: £1,465'};
  assert.equal((await post(env, o, shop)).status, 403);
  env.SHOP_ORIGINS = 'https://shop.example, ' + shop;
  const r = await post(env, o, shop);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), shop);
  assert.equal((await post(env, o, 'https://evil.example')).status, 403);
  const {state} = await loadState(env);
  assert.equal((await post(env, {...o, email: 'maker@example.com', type: 'Custom digital build'}, shop)).status, 200);
  assert.ok((await loadState(env)).state.jobs.some((j) => /· Custom digital build$/.test(j.title)));
  assert.ok(state.jobs.some((j) => /Digital lectern/.test(j.title) && /ORDER TO BUY\n- Standard lectern/.test(j.notes)));
});
