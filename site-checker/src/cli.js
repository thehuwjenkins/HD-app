// npm run check            check every page now
// npm run load -- 50       load test with up to 50 visitors at once
import {loadConfig} from './config.js';
import {openDb} from './db.js';
import {createJobs} from './jobs.js';

const [command, arg] = process.argv.slice(2);
if (!['check', 'load'].includes(command)) { console.error('Use "check" or "load <visitors>"'); process.exit(2); }
const cfg = loadConfig();
const db = await openDb(cfg.databaseUrl);
try {
  const jobs = createJobs(db, cfg);
  const job = command === 'check' ? await jobs.check() : await jobs.load(Number(arg ?? 25));
  const r = await job.done;
  if (command === 'check' && r) for (const i of r.issues.filter((x) => x.severity !== 'info')) console.log(`${i.severity.toUpperCase()}  ${i.url}  ${i.message}`);
  if (command === 'load' && r) console.table(r.stages.map((s) => ({visitors: s.visitors, requests: s.requests, failed: s.errors, 'per second': s.rps.toFixed(1), 'typical ms': Math.round(s.p50), 'slowest 5% ms': Math.round(s.p95)})));
  process.exitCode = !r || (command === 'check' ? r.summary.errors > 0 : !r.passed) ? 1 : 0;
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await db.end(); }
