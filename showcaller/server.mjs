// Show Caller: runs on the sound laptop, on the same network as the desk.
//   node server.mjs [--port 8032] [--desk 192.168.1.50]
// Then open http://localhost:8032 in Chrome. The page listens, follows the script and asks this
// server to send commands; this server sends them to the X32/M32 over UDP (port 10023).
// It only answers on this computer (localhost), and only to its own page.

import {createServer} from 'node:http';
import {createSocket} from 'node:dgram';
import {readFile} from 'node:fs/promises';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {encode, decode} from './osc.mjs';
import {oscFor, DESK_PORT} from './public/x32.js';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml'};

export function startServer({port = 8032, deskHost = '', deskPort = DESK_PORT, log = console.log} = {}) {
  const desk = {host: deskHost, port: deskPort};
  const udp = createSocket('udp4');
  const waiting = new Set(); // replies being waited for
  udp.on('message', (buf) => {
    let msg;
    try { msg = decode(buf); } catch { return; }
    for (const w of waiting) w(msg);
  });
  udp.on('error', (e) => log('UDP error:', e.message));
  udp.bind(0);

  const send = (m) => new Promise((resolve, reject) => {
    if (!desk.host) return reject(new Error('Set the desk IP address first'));
    udp.send(encode(m.address, m.args), desk.port, desk.host, (err) => (err ? reject(err) : resolve()));
  });

  // Asks the desk who it is. X32/M32 replies to /info with version, name, model and firmware.
  const probe = () => new Promise((resolve) => {
    if (!desk.host) return resolve({connected: false, reason: 'No desk IP address set'});
    const done = (r) => { clearTimeout(timer); waiting.delete(onMsg); resolve(r); };
    const onMsg = (msg) => {
      if (msg.address !== '/info') return;
      const [, name, model, firmware] = msg.args.map((a) => a.value);
      done({connected: true, name, model, firmware});
    };
    const timer = setTimeout(() => done({connected: false, reason: `No reply from ${desk.host}. Check the IP address (Setup > Network on the desk) and that this laptop is on the same network.`}), 800);
    waiting.add(onMsg);
    send({address: '/info', args: []}).catch((e) => done({connected: false, reason: e.message}));
  });

  const server = createServer(async (req, res) => {
    const json = (code, body) => { res.writeHead(code, {'content-type': 'application/json', 'cache-control': 'no-store'}); res.end(JSON.stringify(body)); };
    try {
      const url = new URL(req.url, 'http://localhost');
      // Only this computer's own page may drive the desk: refuse other websites and other hosts.
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return json(403, {error: 'Open Show Caller at http://localhost'});
      if (url.pathname.startsWith('/api/')) {
        const origin = req.headers.origin;
        if (origin && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) return json(403, {error: 'Not allowed from another site'});
        if (req.method === 'POST' && !String(req.headers['content-type'] || '').startsWith('application/json')) return json(415, {error: 'Send JSON'});
        const body = req.method === 'POST' ? JSON.parse(await readBody(req) || '{}') : {};
        if (url.pathname === '/api/desk' && req.method === 'GET') return json(200, {host: desk.host, ...(await probe())});
        if (url.pathname === '/api/desk' && req.method === 'POST') {
          const h = String(body.host || '').trim();
          if (h && !/^[\w.-]{1,253}$/.test(h)) return json(400, {error: 'That does not look like an IP address'});
          desk.host = h;
          log(`Desk set to ${h || '(none)'}`);
          return json(200, {host: desk.host, ...(await probe())});
        }
        if (url.pathname === '/api/send' && req.method === 'POST') {
          const actions = Array.isArray(body.actions) ? body.actions : [];
          const messages = actions.map(oscFor).filter(Boolean); // checks every action before sending any
          for (const m of messages) await send(m);
          if (messages.length) log('Sent', messages.map((m) => `${m.address} ${m.args.map((a) => a.value).join(' ')}`).join(' | '));
          return json(200, {sent: messages});
        }
        return json(404, {error: 'Not found'});
      }
      const path = url.pathname === '/' ? '/index.html' : url.pathname;
      if (!TYPES[extname(path)] || path.includes('..')) return json(404, {error: 'Not found'});
      const data = await readFile(join(PUBLIC, path)).catch(() => null);
      if (!data) return json(404, {error: 'Not found'});
      res.writeHead(200, {'content-type': TYPES[extname(path)], 'cache-control': 'no-cache'});
      res.end(data);
    } catch (e) {
      json(400, {error: e.message});
    }
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({port: server.address().port, desk, close: () => { server.close(); udp.close(); }});
    });
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 100000) { reject(new Error('Too much data')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const {port} = await startServer({port: Number(arg('--port') || 8032), deskHost: arg('--desk') || ''});
  console.log(`Show Caller is running. Open http://localhost:${port} in Chrome.`);
}
