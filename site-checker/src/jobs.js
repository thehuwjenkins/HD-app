// Runs checks and load tests, one at a time, so a load test never distorts a page check.
import {crawl} from './crawler.js';
import {loadTest} from './loadtest.js';
import {MAX_VISITORS} from './config.js';
import * as store from './db.js';

export function localNow(timeZone, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
    .formatToParts(now).map((x) => [x.type, x.value]));
  return {day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`};
}

const busyError = () => Object.assign(Error('Something is already running. Try again when it finishes.'), {status: 409});

export function createJobs(db, cfg, {crawlOptions = {}, loadOptions = {}} = {}) {
  let running = null;
  const claim = (name) => { if (running) throw busyError(); running = name; };

  // Resolves once the job is recorded; `done` resolves when it finishes.
  async function check(kind = 'manual') {
    claim('check');
    let id;
    try { id = await store.startRun(db, cfg.site, kind, localNow(cfg.timeZone).day); }
    catch (e) { running = null; throw e; }
    if (id === null) { running = null; return null; }
    const done = (async () => {
      try {
        const result = await crawl(cfg.site, {maxPages: cfg.maxPages, ...crawlOptions});
        await store.finishRun(db, id, result);
        console.log(`Check ${id}: ${result.summary.pages} pages, ${result.summary.broken} broken, ${result.summary.errors} errors, ${result.summary.warnings} warnings`);
        return result;
      } catch (e) {
        console.error(`Check ${id} failed:`, e);
        await store.failRun(db, id, String(e.message).slice(0, 500)).catch(() => {});
        return null;
      } finally { running = null; }
    })();
    return {id, done};
  }

  async function load(peak) {
    if (!Number.isInteger(peak) || peak < 1 || peak > MAX_VISITORS) throw Object.assign(Error(`Visitors must be a whole number from 1 to ${MAX_VISITORS}.`), {status: 400});
    claim('load');
    let id, urls;
    try {
      urls = await store.workingPages(db, cfg.site);
      if (!urls.length) throw Object.assign(Error('Run a page check first, so there are working pages to test.'), {status: 409});
      id = await store.startLoad(db, cfg.site, peak);
    } catch (e) { running = null; throw e; }
    const done = (async () => {
      try {
        const result = await loadTest(urls, {peak, ...loadOptions, onStage: (s) => store.saveStage(db, id, s)});
        await store.finishLoad(db, id, result);
        console.log(`Load test ${id}: ${result.reason}`);
        return result;
      } catch (e) {
        console.error(`Load test ${id} failed:`, e);
        await store.finishLoad(db, id, {status: 'failed', reason: String(e.message).slice(0, 500)}).catch(() => {});
        return null;
      } finally { running = null; }
    })();
    return {id, done};
  }

  // Called every minute. If the computer was asleep at the set time, the check runs when it wakes.
  async function tick(now = new Date()) {
    const {day, time} = localNow(cfg.timeZone, now);
    if (running || time < cfg.checkTime) return null;
    const had = await db.query(`select 1 from runs where site=$1 and kind='scheduled' and local_day=$2`, [cfg.site, day]);
    return had.rowCount || running ? null : check('scheduled');
  }

  return {check, load, tick, running: () => running};
}
