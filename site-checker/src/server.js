import {createServer} from 'node:http';
import {createHash, timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {loadConfig, MAX_VISITORS} from './config.js';
import {openDb, clearInterrupted, overview, runDetail} from './db.js';
import {createJobs} from './jobs.js';

const hash = (s) => createHash('sha256').update(s).digest();
const page = new URL('../public/index.html', import.meta.url);

export function createApp(db, cfg, jobs) {
  const signedIn = (req) => {
    if (!cfg.password) return true;
    const m = /^Basic (.+)$/i.exec(req.headers.authorization || '');
    const given = m ? Buffer.from(m[1], 'base64').toString() : '';
    return timingSafeEqual(hash(given.slice(given.indexOf(':') + 1)), hash(cfg.password));
  };
  return createServer(async (req, res) => {
    const send = (status, body, type = 'application/json', extra = {}) => {
      res.writeHead(status, {'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', ...extra});
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    try {
      const path = new URL(req.url, 'http://local').pathname;
      if (path === '/healthz') { await db.query('select 1'); return send(200, {ok: true}); }
      if (!signedIn(req)) return send(401, {error: 'Password needed'}, 'application/json', {'www-authenticate': 'Basic realm="Site checker", charset="UTF-8"'});
      if (req.method === 'GET' && path === '/') return send(200, await readFile(page), 'text/html; charset=utf-8');
      if (req.method === 'GET' && path === '/api/overview')
        return send(200, {...await overview(db, cfg.site), running: jobs.running(), checkTime: cfg.checkTime, maxVisitors: MAX_VISITORS});
      const m = /^\/api\/runs\/(\d{1,15})$/.exec(path);
      if (req.method === 'GET' && m) {
        const d = await runDetail(db, cfg.site, Number(m[1]));
        return d ? send(200, d) : send(404, {error: 'Not found'});
      }
      if (req.method === 'POST' && (path === '/api/check' || path === '/api/load')) {
        // Browsers only let this site's own page send this header, so other sites cannot start tests.
        if (req.headers['x-site-checker'] !== '1') return send(403, {error: 'Forbidden'});
        let raw = '';
        for await (const c of req) { raw += c; if (raw.length > 1000) return send(413, {error: 'Too large'}); }
        let body;
        try { body = raw ? JSON.parse(raw) : {}; } catch { return send(400, {error: 'Invalid request'}); }
        const job = path === '/api/check' ? await jobs.check('manual') : await jobs.load(body?.visitors);
        return send(202, {id: job.id});
      }
      send(404, {error: 'Not found'});
    } catch (e) {
      if (e.status) return send(e.status, {error: e.message});
      console.error(e);
      if (!res.headersSent) send(500, {error: 'Something went wrong. See the app log.'}); else res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cfg = loadConfig();
  if (!cfg.password && !['127.0.0.1', 'localhost', '::1'].includes(cfg.host)) throw Error('Set DASHBOARD_PASSWORD before opening the dashboard to other devices.');
  const db = await openDb(cfg.databaseUrl);
  await clearInterrupted(db, cfg.site);
  const jobs = createJobs(db, cfg);
  const server = createApp(db, cfg, jobs).listen(cfg.port, cfg.host, () => console.log(`Checking ${cfg.site} daily at ${cfg.checkTime} (${cfg.timeZone}). Dashboard on port ${cfg.port}.`));
  const tick = () => jobs.tick().catch((e) => console.error('Scheduler:', e.message));
  tick();
  setInterval(tick, 60_000);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); process.exit(0); });
}
