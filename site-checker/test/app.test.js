// Needs a PostgreSQL database it may wipe: TEST_DATABASE_URL.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb, clearInterrupted, overview, runDetail} from '../src/db.js';
import {createJobs, localNow} from '../src/jobs.js';
import {createApp} from '../src/server.js';
import {practiceSite, html} from './fixture.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';

async function setup(t, routes, password = '') {
  const site = await practiceSite(routes);
  const db = await openDb(url);
  await db.query('truncate runs, load_tests restart identity cascade');
  const cfg = {site: site.origin, maxPages: 50, timeZone: 'Europe/London', checkTime: '06:30', password};
  const jobs = createJobs(db, cfg, {crawlOptions: {delay: 0}, loadOptions: {stageMs: 200, thinkMs: 20}});
  t.after(async () => { site.close(); await db.end(); });
  return {site, db, cfg, jobs};
}

test('checks are stored, and new problems are marked against the day before', {skip}, async (t) => {
  const routes = {'/': html({title: 'Home', desc: 'd', body: '<a href="/a">a</a>'}), '/a': html({title: 'A', desc: 'a'})};
  const {db, cfg, jobs} = await setup(t, routes);
  await (await jobs.check()).done;
  delete routes['/a'];
  const second = await jobs.check();
  await second.done;
  const d = await runDetail(db, cfg.site, second.id);
  assert.equal(d.issues.find((i) => i.code === 'broken-page').is_new, true);
  assert.equal(d.issues.find((i) => i.code === 'no-robots').is_new, false);
  const o = await overview(db, cfg.site);
  assert.deepEqual(o.runs.map((r) => [r.status, r.pages, r.broken]), [['done', 2, 1], ['done', 2, 0]]);
  assert.equal(await runDetail(db, 'http://other', second.id), null);
});

test('the daily check runs once a day, late if need be', {skip}, async (t) => {
  const {db, cfg, jobs} = await setup(t, {'/': html({title: 'Home'})});
  assert.equal(await jobs.tick(new Date('2027-01-05T06:29:00Z')), null, 'too early');
  // Whatever today is, the claim is made against today's date in London.
  const late = new Date(`${localNow(cfg.timeZone).day}T22:00:00Z`);
  const job = await jobs.tick(late);
  assert.ok(job);
  await job.done;
  assert.equal(await jobs.tick(late), null, 'already done');
  assert.equal(await jobs.check('scheduled'), null, 'the database refuses a second one');
  assert.equal(jobs.running(), null);
  assert.equal((await db.query('select count(*) from runs')).rows[0].count, 1);
  assert.deepEqual(localNow('Europe/London', new Date('2027-07-01T23:30:00Z')), {day: '2027-07-02', time: '00:30'});
});

test('a load test needs a check first, is stored, and one job runs at a time', {skip}, async (t) => {
  const {db, cfg, jobs} = await setup(t, {'/': html({title: 'Home'})});
  await assert.rejects(jobs.load(5), /page check first/);
  const c = await jobs.check();
  await assert.rejects(jobs.load(5), /already running/);
  await c.done;
  await (await jobs.load(10)).done;
  const [lt] = (await overview(db, cfg.site)).loadTests;
  assert.equal(lt.passed, true);
  assert.deepEqual(lt.stages.map((s) => s.visitors), [1, 3, 5, 10]);
  await db.query(`insert into runs (site,kind,local_day) values ($1,'manual','2027-01-01')`, [cfg.site]);
  await clearInterrupted(db, cfg.site);
  assert.equal((await overview(db, cfg.site)).runs[0].status, 'failed');
});

test('the dashboard needs the password, and other sites cannot start tests', {skip}, async (t) => {
  const {db, cfg, jobs} = await setup(t, {'/': html({title: 'Home'})}, 'pa:ss');
  const app = createApp(db, cfg, jobs);
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => { app.closeAllConnections(); app.close(); });
  const base = `http://127.0.0.1:${app.address().port}`, auth = (p) => ({authorization: 'Basic ' + Buffer.from('me:' + p).toString('base64')});
  const status = async (path, opt) => { const r = await fetch(base + path, opt); await r.arrayBuffer(); return r.status; };
  assert.equal(await status('/healthz'), 200);
  assert.equal(await status('/'), 401);
  assert.equal(await status('/api/overview', {headers: auth('wrong')}), 401);
  assert.equal(await status('/', {headers: auth('pa:ss')}), 200);
  assert.equal(await status('/api/check', {method: 'POST', headers: auth('pa:ss')}), 403);
  const go = {...auth('pa:ss'), 'x-site-checker': '1'};
  assert.equal(await status('/api/load', {method: 'POST', headers: go, body: '{"visitors":1000}'}), 400);
  assert.equal(await status('/api/load', {method: 'POST', headers: go, body: 'null'}), 400);
  assert.equal(await status('/api/check', {method: 'POST', headers: go}), 202);
  while (jobs.running()) await new Promise((r) => setTimeout(r, 20));
  assert.equal(await status('/api/runs/1', {headers: auth('pa:ss')}), 200);
  assert.equal(await status('/api/runs/99', {headers: auth('pa:ss')}), 404);
});
