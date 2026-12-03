import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, createSign} from 'node:crypto';
import {makeD1, makeR2, sampleState, seedLegacy, assets} from './fakes.js';
import {COLLECTIONS, applyChanges, loadState} from '../src/store.js';
import {whoIs, visibleState, prepareChanges} from '../src/roles.js';
import {migrate} from '../src/migrate.js';
import worker from '../src/worker.js';
import {cleanLighting, cleanMixer, padSheet, channelValue, fixtureValues, patchProblems, nextAddress, qlcWorkspace, mixerCsv, x32Scene} from '../public/app/showfile.js';

const rig = {
  name: 'Beach <Fest> & co',
  fixtures: [
    {id: 1, name: 'Front PAR 1', type: 'par_rgbw', universe: 1, address: 1, position: 'Front truss', x: 10, y: 12},
    {id: 2, name: 'Mover 1', type: 'wash', universe: 1, address: 5, position: 'Back truss', x: 50, y: 30},
    {id: 3, name: 'Fogger', type: 'custom', channels: ['Output', 'Red', 'Mystery'], universe: 2, address: 511, position: 'Floor', x: 90, y: 92},
  ],
  scenes: [
    {id: 1, name: 'Red', looks: {1: {dim: 100, colour: '#ff0000'}, 2: {dim: 50, colour: '#ff8000', pan: 100, tilt: 0}, 99: {dim: 100}}},
    {id: 2, name: 'Blue', looks: {1: {dim: 50, colour: '#0000ff'}}},
  ],
  chases: [{id: 1, name: 'Red/blue', steps: [{scene: 1, fade: 500, hold: 1000}, {scene: 2, fade: 0, hold: 250}, {scene: 42, fade: 0, hold: 1}]}],
};

test('show designs are a stored collection, shared with the Jobs area', () => {
  assert.ok(COLLECTIONS.includes('shows'));
  const state = {jobs: [], shows: [{id: 5, kind: 'mixer', name: 'Band'}], access: {members: [{email: 'j@x.com', name: 'Jo', sections: ['jobs']}, {email: 'p@x.com', name: 'Pat', sections: ['planner']}]}};
  const versions = {jobs: {}, shows: {5: 1}, settings: {}};
  const env = {OWNER_EMAIL: 'huw@x.com'};
  assert.equal(visibleState(state, versions, whoIs(env, 'j@x.com', state)).state.shows.length, 1);
  assert.deepEqual(visibleState(state, versions, whoIs(env, 'p@x.com', state)).state.shows, []);
  prepareChanges([{collection: 'shows', id: 6, op: 'put', version: 0, data: {id: 6}}], state, whoIs(env, 'j@x.com', state));
  assert.throws(() => prepareChanges([{collection: 'shows', id: 6, op: 'put', version: 0, data: {id: 6}}], state, whoIs(env, 'p@x.com', state)), /access/);
});

test('show designs save and load through the database', async () => {
  const env = {DB: makeD1(), BACKUPS: makeR2(), FILES: makeR2()};
  seedLegacy(env, sampleState());
  assert.ok((await migrate(env, 'huw@example.com')).ok);
  await applyChanges(env, 'huw@example.com', [{collection: 'shows', id: 77, op: 'put', version: 0, data: {id: 77, kind: 'lighting', ...rig}}]);
  assert.equal((await loadState(env)).state.shows[0].fixtures[1].name, 'Mover 1');
});

test('lighting: looks turn into DMX values in each fixture\'s channel order', () => {
  assert.deepEqual(fixtureValues(rig.fixtures[0], {dim: 100, colour: '#ff8000'}), [255, 128, 0, 0]);
  assert.deepEqual(fixtureValues(rig.fixtures[0], {dim: 50, colour: '#ffffff'}), [128, 128, 128, 128], 'no dimmer channel: colour is scaled');
  // Moving head: pan centre is 128, the dimmer channel carries brightness and colour stays full.
  assert.deepEqual(fixtureValues(rig.fixtures[1], {dim: 50, colour: '#ff0000', pan: 0, tilt: 100}), [128, 255, 0, 128, 0, 255, 0, 0, 0]);
  assert.equal(channelValue('Strobe', {dim: 100, strobe: 0}, true), 0);
  assert.ok(channelValue('Shutter strobe', {dim: 100, strobe: 100}, true) > 200);
  assert.deepEqual(fixtureValues(rig.fixtures[2], {dim: 100, colour: '#00ff00'}), [255, 0, 0], 'unknown channels stay at 0');
});

test('lighting: cleaning drops bad references and keeps values in range', () => {
  const d = cleanLighting({...rig, fixtures: [...rig.fixtures, {id: 4, type: 'laser', address: 9000, x: -5}]});
  assert.equal(d.fixtures[3].type, 'par_rgbw');
  assert.equal(d.fixtures[3].address, 512);
  assert.equal(d.fixtures[3].x, 0);
  assert.equal(d.scenes[0].looks[99], undefined, 'look for a missing fixture is dropped');
  assert.equal(d.chases[0].steps.length, 2, 'step for a missing look is dropped');
  assert.deepEqual(cleanLighting(null), {fixtures: [], scenes: [], chases: []});
});

test('lighting: patch problems and next free address', () => {
  assert.deepEqual(patchProblems(rig.fixtures), ['Fogger runs past channel 512 (address 511, 3 channels)']);
  const overlap = [...rig.fixtures.slice(0, 2), {id: 9, name: 'Late PAR', type: 'par_rgb', universe: 1, address: 3}];
  assert.match(patchProblems(overlap)[0], /Late PAR overlaps Front PAR 1/);
  assert.equal(nextAddress(rig.fixtures, 1, 4), 14);
  assert.equal(nextAddress(rig.fixtures, 3, 4), 1);
});

test('lighting: QLC+ workspace has fixtures, scenes, chasers and buttons', () => {
  const {name, text} = qlcWorkspace(rig);
  assert.equal(name, 'Beach Fest  co.qxw');
  assert.match(text, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<!DOCTYPE Workspace>/);
  // Generic fixtures with 0-based universe and address; the fixture past 512 is left out.
  assert.match(text, /<Name>Mover 1<\/Name>\n   <Universe>0<\/Universe>\n   <Address>4<\/Address>\n   <Channels>9<\/Channels>/);
  assert.doesNotMatch(text, /Fogger/);
  assert.match(text, /<Function ID="0" Type="Scene" Name="Red">/);
  assert.match(text, /<FixtureVal ID="0">0,255,1,0,2,0,3,0<\/FixtureVal>/);
  assert.match(text, /<Function ID="2" Type="Chaser" Name="Red\/blue">/);
  assert.match(text, /<Step Number="0" FadeIn="500" Hold="1000" FadeOut="0">0<\/Step>\n   <Step Number="1" FadeIn="0" Hold="250" FadeOut="0">1<\/Step>\n  <\/Function>/);
  assert.equal((text.match(/<Button /g) || []).length, 3);
  assert.match(text, /<Workspace xmlns="http:\/\/www.qlcplus.org\/Workspace"/);
  // Names are escaped; tags balance.
  const x = qlcWorkspace({...rig, scenes: [{id: 1, name: 'A "big" <look> & more', looks: {}}]}).text;
  assert.match(x, /Name="A &quot;big&quot; &lt;look&gt; &amp; more"/);
  for (const tag of ['Workspace', 'Engine', 'Fixture', 'Function', 'VirtualConsole', 'Button', 'Frame'])
    assert.equal((x.match(new RegExp('<' + tag + '(>| [^>]*[^/]>)', 'g')) || []).length, (x.match(new RegExp('</' + tag + '>', 'g')) || []).length, tag);
});

const band = {name: 'Band', desk: 'X32', channels: [{name: 'Kick In', colour: 'red', source: 'Local 1', mic: 'Beta 91A'}, {name: 'OH L', colour: 'red', phantom: true, source: 'Local 9', notes: 'Condenser, "small"'}, {name: '=SUM(A1)', colour: 'pink'}], outputs: [{name: 'Mon 1', feeds: 'Wedge DS'}, {name: 'Verb', feeds: 'FX 1'}], matrices: [{name: 'Delays', feeds: 'Towers'}], groups: [{name: 'Drums', feeds: 'Ch 1-10'}]};

test('mixer: cleaning keeps the desk\'s input limit and known colours', () => {
  const d = cleanMixer(band);
  assert.equal(d.channels[2].colour, 'off');
  assert.equal(d.channels[2].source, '');
  assert.equal(cleanMixer({desk: 'QU16', channels: Array.from({length: 40}, () => ({name: 'x'}))}).channels.length, 16);
  assert.equal(cleanMixer({desk: 'nope'}).desk, 'SQ5');
  // Older setups with one "mixes" list are sorted into outputs, matrix and groups.
  const old = cleanMixer({desk: 'SQ5', mixes: [{name: 'Mon 1', type: 'Aux'}, {name: 'Verb', type: 'FX'}, {name: 'Delays', type: 'Matrix'}, {name: 'Drums', type: 'Group'}]});
  assert.deepEqual([old.outputs.map((x) => x.name), old.outputs[1].feeds, old.matrices[0].name, old.groups[0].name], [['Mon 1', 'Verb'], 'FX send', 'Delays', 'Drums']);
});

test('mixer: a show sheet pads to 48 inputs, 16 outputs, 6 matrix and 8 groups', () => {
  const p = padSheet(band);
  assert.deepEqual([p.channels.length, p.outputs.length, p.matrices.length, p.groups.length], [32, 16, 6, 8], 'the X32 has 32 inputs');
  const q = padSheet({...band, desk: 'SQ5'});
  assert.equal(q.channels.length, 48);
  assert.equal(q.channels[0].name, 'Kick In');
  assert.equal(q.channels[47].name, '');
  assert.equal(padSheet({desk: 'QU16'}).channels.length, 16);
});

test('mixer: CSV show sheet, safe for spreadsheets', () => {
  const csv = mixerCsv(band);
  assert.match(csv, /^Ch,Name,Mic \/ DI,Stand,48V,Source,Colour,Group,Notes\r\n1,Kick In,Beta 91A,,,Local 1,Red,,\r\n2,OH L,,,Yes,Local 9,Red,,"Condenser, ""small"""\r\n/);
  assert.match(csv, /3,"'=SUM\(A1\)"/);
  assert.match(csv, /\r\nOutput,Name,Feeds,Notes\r\n1,Mon 1,Wedge DS,\r\n2,Verb,FX 1,/);
  assert.match(csv, /\r\nMatrix,Name,Feeds,Notes\r\n1,Delays,Towers,/);
  assert.match(csv, /\r\nGroup \/ bus,Name,Contains,Notes\r\n1,Drums,Ch 1-10,/);
});

test('mixer: X32 scene sets names, colours, sources and 48V', () => {
  const {name, text} = x32Scene(band);
  assert.equal(name, 'Band.scn');
  const lines = text.trim().split('\n');
  assert.match(lines[0], /^#4\.0# "Band" /);
  assert.ok(lines.includes('/ch/01/config "Kick In" 1 RD 1'));
  assert.ok(lines.includes('/ch/02/config "OH L" 1 RD 9'));
  assert.ok(lines.includes('/headamp/001 +0.0 ON'));
  assert.ok(lines.includes('/bus/01/config "Mon 1" 1 OFF'));
  assert.ok(lines.includes('/bus/02/config "Verb" 1 OFF'));
  assert.ok(lines.includes('/mtx/01/config "Delays" 1 OFF'));
});

// ---- AI helper, through the worker ----
const {publicKey, privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const jwk = {...publicKey.export({format: 'jwk'}), kid: 'k1', alg: 'RS256'};
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const token = (email) => { const now = Math.floor(Date.now() / 1000); const body = b64({alg: 'RS256', kid: 'k1'}) + '.' + b64({iss: 'https://hd.cloudflareaccess.com', aud: 'a', exp: now + 600, sub: 'u', email}); return body + '.' + createSign('RSA-SHA256').update(body).sign(privateKey).toString('base64url'); };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => String(url).endsWith('/cdn-cgi/access/certs') ? new Response(JSON.stringify({keys: [jwk]})) : realFetch(url, init);
const O = 'https://hq.example';
const call = (env, email, body) => worker.fetch(new Request(O + '/api/ai/show', {method: 'POST', headers: {'Cf-Access-Jwt-Assertion': token(email), 'content-type': 'application/json', origin: O}, body: JSON.stringify(body)}), env);
async function env(extra = {}) {
  const e = {ACCESS_TEAM: 'hd', ACCESS_AUD: 'a', OWNER_EMAIL: 'huw@example.com', DB: makeD1(), BACKUPS: makeR2(), FILES: makeR2(), ASSETS: assets, ...extra};
  seedLegacy(e, sampleState());
  await worker.fetch(new Request(O + '/api/migrate', {method: 'POST', headers: {'Cf-Access-Jwt-Assertion': token('huw@example.com'), 'content-type': 'application/json', origin: O}, body: '{}'}), e);
  return e;
}

test('AI helper: builds a desk setup from a description, cleaned before it is returned', async () => {
  const seen = [];
  const answer = {reply: 'Here are 2 channels.', design: {channels: [{name: 'Kick', colour: 'red', phantom: 'yes'}, {name: 'Vox', colour: 'blue'}], outputs: [{name: 'Mon 1', feeds: 'Wedge'}]}};
  const e = await env({AI: {run: async (model, input) => { seen.push({model, input}); return {response: 'Sure!\n```json\n' + JSON.stringify(answer) + '\n```'}; }}});
  const r = await call(e, 'huw@example.com', {kind: 'mixer', prompt: '2 channels for an SQ-5', design: {desk: 'SQ5', channels: []}});
  assert.equal(r.status, 200, await r.clone().text());
  const out = await r.json();
  assert.equal(out.reply, 'Here are 2 channels.');
  assert.equal(out.design.desk, 'SQ5', 'keeps the chosen desk');
  assert.deepEqual(out.design.channels.map((c) => [c.name, c.colour, c.phantom]), [['Kick', 'red', false], ['Vox', 'blue', false]]);
  assert.equal(out.design.outputs[0].feeds, 'Wedge');
  assert.match(seen[0].input.messages[0].content, /matrices/);
  assert.equal(seen[0].model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.match(seen[0].input.messages[0].content, /SQ5/);
  assert.match(seen[0].input.messages[1].content, /2 channels for an SQ-5/);
});

test('AI helper: plain answers, JSON-mode answers, and errors', async () => {
  const plain = await env({AI: {run: async () => ({response: 'Patch each PAR in 4-channel mode.'})}});
  assert.deepEqual(await (await call(plain, 'huw@example.com', {kind: 'lighting', prompt: 'What mode?', design: rig})).json(), {reply: 'Patch each PAR in 4-channel mode.', design: null});
  const obj = await env({AI: {run: async () => ({response: {reply: 'Added a look.', design: {fixtures: rig.fixtures, scenes: [{id: 1, name: 'Pink', looks: {1: {dim: 300, colour: 'pink'}}}], chases: []}}})}});
  const out = await (await call(obj, 'huw@example.com', {kind: 'lighting', prompt: 'Add a pink look', design: rig})).json();
  assert.deepEqual(out.design.scenes[0].looks[1], {dim: 100, colour: '#ffffff', strobe: 0, pan: 0, tilt: 50});
  const off = await env();
  assert.equal((await call(off, 'huw@example.com', {kind: 'mixer', prompt: 'hi'})).status, 503);
  const ok = await env({AI: {run: async () => ({response: 'x'})}});
  assert.equal((await call(ok, 'huw@example.com', {kind: 'video', prompt: 'hi'})).status, 400);
  assert.equal((await call(ok, 'huw@example.com', {kind: 'mixer', prompt: ''})).status, 400);
  assert.equal((await call(ok, 'sam@example.com', {kind: 'mixer', prompt: 'hello'})).status, 403, 'crew cannot use it');
  const broken = await env({AI: {run: async () => { throw Error('capacity'); }}});
  assert.equal((await call(broken, 'huw@example.com', {kind: 'mixer', prompt: 'hello'})).status, 502);
});
