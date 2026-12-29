// Strength test: pretend visitors browse the site in growing numbers until the peak, or until the site struggles.
// Each one waits about a second between pages, like a quick reader.
import {syntheticHeaders, MAX_VISITORS, MAX_REQUESTS} from './config.js';
import {percentile} from './crawler.js';

const MAX_ERROR_RATE = .05, MAX_P95_MS = 3000, MIN_SAMPLE = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function loadTest(urls, {peak, stageMs = 20000, thinkMs = 1000, maxRequests = MAX_REQUESTS, timeout = 15000, onStage = async () => {}}) {
  if (!urls.length) throw Object.assign(Error('Run a page check first, so there are working pages to test.'), {status: 409});
  if (!Number.isInteger(peak) || peak < 1 || peak > MAX_VISITORS) throw Object.assign(Error(`Visitors must be a whole number from 1 to ${MAX_VISITORS}.`), {status: 400});
  const levels = [...new Set([.1, .25, .5, 1].map((f) => Math.max(1, Math.round(peak * f))))];
  const stages = [];
  let total = 0, stopReason = null;
  for (const visitors of levels) {
    const times = [], end = performance.now() + stageMs, started = performance.now();
    let errors = 0, limited = 0, requests = 0;
    const troubled = () => {
      if (requests < MIN_SAMPLE) return null;
      if (errors / requests > MAX_ERROR_RATE) return limited > errors / 2 ? 'The site began limiting the test traffic' : 'Too many requests failed';
      if (percentile(times, .95) > MAX_P95_MS) return 'Pages became too slow';
      return null;
    };
    await Promise.all(Array.from({length: visitors}, async (_, n) => {
      await sleep(thinkMs * n / visitors);
      for (let i = n; performance.now() < end && !stopReason; i++) {
        if (total >= maxRequests) { stopReason = `Reached the safety limit of ${maxRequests} requests`; break; }
        total++;
        const t = performance.now();
        let status = 0;
        try {
          const res = await fetch(urls[i % urls.length], {headers: syntheticHeaders('load-test'), signal: AbortSignal.timeout(timeout)});
          status = res.status;
          await res.arrayBuffer();
        } catch { status = 0; }
        requests++;
        times.push(performance.now() - t);
        if (status === 0 || status >= 400) errors++;
        if (status === 429) limited++;
        stopReason ||= troubled();
        await sleep(thinkMs * (.75 + Math.random() * .5));
      }
    }));
    // A short stage may never reach the live sample size, so judge it once more at the end.
    if (!stopReason && requests && errors / requests > MAX_ERROR_RATE) stopReason = 'Too many requests failed';
    const stage = {visitors, requests, errors, rps: requests / ((performance.now() - started) / 1000), p50: percentile(times, .5), p95: percentile(times, .95)};
    stages.push(stage);
    await onStage(stage);
    if (stopReason) break;
  }
  const finished = stages.length === levels.length && !stopReason;
  return {stages, passed: finished, reason: finished ? `Coped with ${peak} visitors at once` : stopReason};
}
