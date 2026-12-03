// Local preview: runs the real app (worker code, database, Drive saving) on your computer before deploying.
//   npm run preview            then open http://localhost:8787
// - You are signed in as the owner automatically (no Cloudflare Access).
// - The database is a fresh local copy with sample jobs; it is wiped when you stop the preview.
// - Google Drive is pretend: "Connect Google Drive" (Branding) works, and everything "saved to Drive"
//   is written into ./preview-drive/ with the same folders it would get in your real Drive.
// - AI: canned answers, unless CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (a token with
//   "Workers AI: Read") are set, in which case the real Workers AI models answer (normal Workers AI charges).
// Nothing here touches the live app, its data or your real Google Drive.
import http from 'node:http';
import {generateKeyPairSync, createSign} from 'node:crypto';
import {mkdirSync, writeFileSync, rmSync, readdirSync, statSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeD1, makeR2, sampleState, seedLegacy, assets} from '../test/fakes.js';
import worker from '../src/worker.js';

const PORT = Number(process.env.PORT) || 8787;
const OWNER = 'owner@preview.local';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DRIVE_DIR = join(ROOT, 'preview-drive');

// ---------- Pretend sign-in (Cloudflare Access) ----------
const {publicKey, privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const jwk = {...publicKey.export({format: 'jwk'}), kid: 'preview', alg: 'RS256'};
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function token(email) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64({alg: 'RS256', kid: 'preview'}) + '.' + b64({iss: 'https://preview.cloudflareaccess.com', aud: 'preview', exp: now + 3600, sub: 'preview', email});
  return body + '.' + createSign('RSA-SHA256').update(body).sign(privateKey).toString('base64url');
}

// ---------- Pretend Google Drive: files land in ./preview-drive ----------
rmSync(DRIVE_DIR, {recursive: true, force: true});
mkdirSync(DRIVE_DIR, {recursive: true});
const driveItems = new Map(); // id -> {name, folder, parent, ext}
let driveNext = 1;
const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '-');
const pathOf = (id) => { const it = driveItems.get(id); return it ? join(it.parent ? pathOf(it.parent) : DRIVE_DIR, safe(it.name) + (it.ext || '')) : DRIVE_DIR; };
const EXT = {'application/vnd.google-apps.document': '.html', 'application/vnd.google-apps.spreadsheet': '.csv'};
const AS = {'.html': ' (a Google Doc in real Drive)', '.csv': ' (a Google Sheet in real Drive)'};
function parseMultipart(bytes, type) {
  const boundary = /boundary=(\S+)/.exec(type)[1], text = Buffer.from(bytes).toString('utf8');
  const parts = text.split('--' + boundary).slice(1, -1).map((p) => p.slice(p.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, ''));
  return {meta: JSON.parse(parts[0]), body: parts[1]};
}
async function fakeGoogle(url, init) {
  const ok = (v) => new Response(JSON.stringify(v), {status: 200, headers: {'content-type': 'application/json'}});
  if (url === 'https://oauth2.googleapis.com/token') return ok({access_token: 'preview', refresh_token: 'preview-refresh', id_token: 'x.' + Buffer.from(JSON.stringify({email: 'you@preview (pretend Drive)'})).toString('base64url') + '.y'});
  if (url.startsWith('https://oauth2.googleapis.com/revoke')) return ok({});
  const m = url.match(/^https:\/\/www\.googleapis\.com(\/upload)?\/drive\/v3\/files(?:\/([^?]+))?/);
  if (!m) return null;
  const method = init.method || 'GET';
  if (m[2] && method === 'GET') return driveItems.has(m[2]) ? ok({id: m[2], trashed: false}) : new Response('{}', {status: 404});
  if (m[2] && method === 'PATCH') {
    const {body} = parseMultipart(init.body, init.headers['content-type']);
    writeFileSync(pathOf(m[2]), body);
    console.log('  Drive: updated ' + pathOf(m[2]).slice(ROOT.length));
    return ok({id: m[2], webViewLink: 'https://drive.google.com/file/d/' + m[2] + '/view'});
  }
  const id = 'd' + driveNext++;
  if (!m[1]) {
    const meta = JSON.parse(init.body);
    driveItems.set(id, {name: meta.name, parent: meta.parents?.[0]});
    mkdirSync(pathOf(id), {recursive: true});
  } else {
    const {meta, body} = parseMultipart(init.body, init.headers['content-type']);
    driveItems.set(id, {name: meta.name, parent: meta.parents?.[0], ext: EXT[meta.mimeType] || ''});
    writeFileSync(pathOf(id), body);
    console.log('  Drive: saved   ' + pathOf(id).slice(ROOT.length) + (AS[driveItems.get(id).ext] || ''));
  }
  return ok({id, webViewLink: 'https://drive.google.com/file/d/' + id + '/view'});
}

// The pretend Drive in the browser: Drive links in the app open these pages instead of real Google Drive.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
function drivePage(id) {
  const dir = pathOf(id), rel = dir.slice(DRIVE_DIR.length) || '/';
  const kids = [...driveItems].filter(([, it]) => (it.parent || null) === (id || null));
  const rows = kids.map(([k, it]) => {
    const folder = statSync(pathOf(k)).isDirectory();
    return `<li>${folder ? '📁' : '📄'} <a href="/preview-drive/${folder ? 'folder' : 'file'}/${k}">${esc(it.name + (it.ext || ''))}</a>${AS[it.ext] ? ' <small>' + AS[it.ext] + '</small>' : ''}</li>`;
  }).join('');
  const up = id ? `<p><a href="/preview-drive/folder/${driveItems.get(id).parent || ''}">↑ Up</a></p>` : '';
  return `<!doctype html><meta charset="utf-8"><title>Pretend Google Drive</title><body style="font:16px Arial;margin:30px;max-width:800px">
    <p style="background:#fff3cd;padding:10px;border-radius:8px">Preview only: this is the pretend Google Drive. The same files are in the <b>preview-drive</b> folder in the project. Once deployed, these go to your real Google Drive.</p>
    <h2>My Drive${esc(rel.replace(/\//g, ' › ').replace(/^ › /, ' › '))}</h2>${up}<ul style="line-height:1.9">${rows || '<li>Empty</li>'}</ul>`;
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input?.url || input);
  if (url === 'https://preview.cloudflareaccess.com/cdn-cgi/access/certs') return new Response(JSON.stringify({keys: [jwk]}));
  return (await fakeGoogle(url, init)) || realFetch(input, init);
};

// ---------- AI ----------
const {CLOUDFLARE_ACCOUNT_ID: acct, CLOUDFLARE_API_TOKEN: cfToken} = process.env;
const realAI = acct && cfToken && {
  async run(model, input) {
    const r = await realFetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/ai/run/${model}`, {method: 'POST', headers: {authorization: 'Bearer ' + cfToken, 'content-type': 'application/json'}, body: JSON.stringify(input)});
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) throw Error(d.errors?.[0]?.message || 'Workers AI error ' + r.status);
    return d.result;
  },
};
// Canned answers: enough to try asking, applying a change and Undo without an AI account.
const cannedAI = {
  async run(model, input) {
    if (input.prompt) throw Error('Image generation needs the real AI in preview (set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN)');
    const ask = input.messages.at(-1).content.split('Request: ').pop();
    const n = Number(/(\d+)\s*(channels|ch\b)/i.exec(ask)?.[1]);
    if (/desk setup is JSON/.test(input.messages[0].content) && n) {
      const names = ['Kick', 'Snare', 'Hi-Hat', 'Tom 1', 'Tom 2', 'OH L', 'OH R', 'Bass DI', 'Gtr 1', 'Gtr 2', 'Keys L', 'Keys R', 'Lead Vox', 'BV 1', 'BV 2', 'BV 3', 'PB L', 'PB R', 'MC', 'Spare'];
      const colour = (i) => (i < 7 ? 'red' : i < 10 ? 'yellow' : i < 12 ? 'purple' : i < 16 ? 'blue' : 'white');
      const channels = Array.from({length: Math.min(n, 48)}, (_, i) => ({name: names[i] || 'Ch ' + (i + 1), colour: colour(i), phantom: /OH|Hat|Keys|Bass/.test(names[i] || ''), source: 'Local ' + (i + 1), group: '', notes: ''}));
      return {response: JSON.stringify({reply: `[Preview: canned answer] Here are ${channels.length} labelled, colour-coded channels.`, design: {channels, mixes: [{name: 'Mon 1', type: 'Aux'}, {name: 'Reverb', type: 'FX'}]}})};
    }
    return {response: JSON.stringify({reply: '[Preview: canned answer] The real AI answers here once deployed. To try the real one in preview, set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. (Tip: ask for "20 channels" on a desk setup to see a design change and Undo.)', design: null})};
  },
};

// ---------- The app ----------
const env = {ACCESS_TEAM: 'preview', ACCESS_AUD: 'preview', OWNER_EMAIL: OWNER, DB: makeD1(), BACKUPS: makeR2(), FILES: makeR2(), ASSETS: assets, GOOGLE_CLIENT_ID: 'preview.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'preview-only', AI: realAI || cannedAI};
const sample = sampleState();
sample.jobs.push({id: 31, title: 'Aberavon Beach Fest', booking: 'Reserved', start: '2027-07-24T10:00', end: '2027-07-25T23:00', venue: 'Aberavon Beach', kit: [{item: 'Nexo PS10', qty: 2}]});
seedLegacy(env, sample);
const call = (path, init = {}, host = 'localhost:' + PORT) => worker.fetch(new Request('http://' + host + path, {...init, headers: {'Cf-Access-Jwt-Assertion': token(OWNER), ...(init.headers || {})}}), env);
const up = await call('/api/migrate', {method: 'POST', headers: {'content-type': 'application/json', origin: 'http://localhost:' + PORT}, body: '{}'});
if (!up.ok) throw Error('Could not set up the preview database: ' + (await up.text()));

http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = {...req.headers};
    delete headers.host;
    if (req.url.startsWith('/preview-drive/')) {
      const [, , kind, id = ''] = req.url.split('/');
      if (kind === 'file' && driveItems.has(id)) {
        const it = driveItems.get(id), type = it.ext === '.html' ? 'text/html' : 'text/plain';
        res.writeHead(200, {'content-type': type + '; charset=utf-8', ...(it.ext === '.html' ? {} : {'content-disposition': 'inline'})});
        return res.end(readFileSync(pathOf(id)));
      }
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
      return res.end(drivePage(driveItems.has(id) ? id : null));
    }
    const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : 'localhost:' + PORT;
    let r = await call(req.url, {method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined}, host);
    // "Connect Google Drive" would go to Google's sign-in page; in preview, come straight back connected.
    const to = r.headers.get('location') || '';
    if (to.startsWith('https://accounts.google.com/')) {
      const state = new URL(to).searchParams.get('state');
      r = await call('/api/google/callback?code=preview&state=' + state, {headers: {cookie: 'hq_google_state=' + state}}, host);
    }
    const out = {};
    r.headers.forEach((v, k) => { if (k !== 'set-cookie' && k !== 'strict-transport-security') out[k] = v; });
    const cookies = r.headers.getSetCookie?.() || [];
    if (cookies.length) out['set-cookie'] = cookies.map((c) => c.replace(/; Secure/i, ''));
    res.writeHead(r.status, out);
    let body = Buffer.from(await r.arrayBuffer());
    if ((out['content-type'] || '').includes('json')) {
      const t = body.toString('utf8').replace(/https:\/\/drive\.google\.com\/(?:drive\/folders|file\/d)\/(d\d+)(?:\/view)?/g, (m0, id) => `http://${host}/preview-drive/${statSync(pathOf(id)).isDirectory() ? 'folder' : 'file'}/${id}`);
      body = Buffer.from(t);
      delete out['content-length'];
    }
    res.end(body);
  } catch (e) {
    console.error(e);
    res.writeHead(500, {'content-type': 'text/plain'});
    res.end('Preview error: ' + e.message);
  }
}).listen(PORT, () => {
  console.log(`\nHD Events HQ preview running: http://localhost:${PORT}\n`);
  console.log('- Signed in as the owner. Sample data; nothing is saved when you stop it (Ctrl+C).');
  console.log('- Google Drive is pretend: connect it under Branding; saved files appear in ./preview-drive/');
  console.log(realAI ? '- AI: real Workers AI on your Cloudflare account.' : '- AI: canned answers (set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN for the real one).');
  console.log('');
});
