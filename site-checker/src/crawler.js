// Visits every page of the site once, gently, and records whether it works.
import {syntheticHeaders} from './config.js';
import {parsePage, auditPage, robotsAllows, issue} from './audit.js';

const SEARCH_AND_AI = ['Googlebot', 'Bingbot', 'Google-Extended', 'GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot'];
const CONCURRENCY = 4;
const MAX_BODY = 5_000_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const percentile = (values, p) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
};

async function readText(res) {
  if (!res.body) return {text: '', bytes: 0};
  const chunks = [];
  let bytes = 0;
  for await (const c of res.body) {
    bytes += c.length;
    if (bytes > MAX_BODY) break;
    chunks.push(c);
  }
  return {text: Buffer.concat(chunks).toString('utf8'), bytes};
}

const errorText = (e) => e?.name === 'TimeoutError' ? 'Timed out' : String(e?.cause?.code || e?.cause?.message || e?.message || e).slice(0, 200);

// Follows redirects by hand so they can be reported. Retries once, so a brief blip is not reported as a fault.
async function get(url, {origin, timeout = 20000, attempts = 2, read = true}) {
  let last;
  for (let i = 0; i < attempts; i++) {
    if (i) await sleep(1000);
    const started = performance.now();
    try {
      let at = url, hops = 0;
      for (;;) {
        const res = await fetch(at, {redirect: 'manual', headers: syntheticHeaders('daily-check'), signal: AbortSignal.timeout(timeout)});
        const to = res.status >= 300 && res.status < 400 && res.headers.get('location');
        if (to) {
          await res.body?.cancel();
          if (++hops > 5) { last = {url, finalUrl: at, status: null, error: 'Too many redirects', ms: Math.round(performance.now() - started)}; break; }
          at = new URL(to, at).href;
          // The site's own page forwards elsewhere: that is a working redirect, not a page to audit.
          if (origin && new URL(at).origin !== origin) return {url, finalUrl: at, status: res.status, offsite: true, bytes: 0, ms: Math.round(performance.now() - started)};
          continue;
        }
        const {text, bytes} = read ? await readText(res) : (await res.body?.cancel(), {text: '', bytes: 0});
        last = {url, finalUrl: at, status: res.status, text, bytes, type: res.headers.get('content-type') || '', xRobots: res.headers.get('x-robots-tag') || '', ms: Math.round(performance.now() - started)};
        break;
      }
    } catch (e) {
      last = {url, finalUrl: url, status: null, error: errorText(e), ms: Math.round(performance.now() - started)};
    }
    if (last.status && last.status < 500 && last.status !== 429) return last;
  }
  return last;
}

async function pool(queue, worker) {
  const active = new Set();
  while (queue.length || active.size) {
    while (queue.length && active.size < CONCURRENCY) {
      const p = worker(queue.shift()).finally(() => active.delete(p));
      active.add(p);
    }
    await Promise.race(active);
  }
}

const unescapeXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

async function readSitemaps(start, origin) {
  const urls = new Set(), queue = [start], seen = new Set(queue);
  let ok = false;
  while (queue.length && seen.size <= 50) {
    const r = await get(queue.shift(), {origin});
    if (r.status !== 200) continue;
    const locs = [...r.text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*<\/loc>/gs)].map((m) => unescapeXml(m[1].trim()));
    if (/<sitemapindex[\s>]/.test(r.text)) {
      for (const l of locs) if (!seen.has(l) && URL.canParse(l) && new URL(l).origin === origin) { seen.add(l); queue.push(l); }
    } else if (/<urlset[\s>]/.test(r.text)) {
      ok = true;
      for (const l of locs) if (URL.canParse(l) && new URL(l).origin === origin) urls.add(new URL(l).href);
    }
  }
  return {ok, urls};
}

export async function crawl(site, {maxPages = 300, delay = 150} = {}) {
  const origin = new URL(site).origin, home = origin + '/';
  const pages = new Map(), issues = [], linkedFrom = new Map(), external = new Map();
  const add = (url, i) => issues.push({url, ...i});

  const robots = await get(origin + '/robots.txt', {origin});
  const robotsOk = robots.status === 200 && !/html/.test(robots.type);
  if (!robotsOk) add(origin + '/robots.txt', issue('warning', 'no-robots', 'robots.txt is missing or not readable'));
  else for (const bot of SEARCH_AND_AI) if (!robotsAllows(robots.text, bot)) add(origin + '/robots.txt', issue(/Googlebot|Bingbot/.test(bot) ? 'error' : 'warning', 'bot-blocked', `robots.txt blocks ${bot}`));
  const named = robotsOk && /^\s*sitemap\s*:\s*(\S+)/im.exec(robots.text)?.[1];
  const sitemapUrl = named && URL.canParse(named) && new URL(named).origin === origin ? named : origin + '/sitemap.xml';
  const sitemap = await readSitemaps(sitemapUrl, origin);
  if (!sitemap.ok) add(sitemapUrl, issue('warning', 'no-sitemap', 'Sitemap is missing or not readable'));

  const queued = new Set([home, ...sitemap.urls]), queue = [...queued].slice(0, maxPages);
  let truncated = queued.size > maxPages;
  await pool(queue, async (url) => {
    const r = await get(url, {origin});
    const inSitemap = sitemap.urls.has(url);
    const works = r.offsite || (r.status !== null && r.status < 400);
    const page = {url, status: r.status, ok: works, ms: r.ms, bytes: r.bytes || 0, title: '', words: null, error: r.error || null};
    pages.set(url, page);
    if (!works) add(url, issue('error', 'broken-page', r.status ? `Page returns error ${r.status}` : `Page did not load: ${r.error}`));
    else if (r.offsite || r.finalUrl !== url) {
      add(url, issue(inSitemap ? 'warning' : 'info', 'redirect', `Redirects to ${r.finalUrl}`));
      if (!r.offsite) enqueue(r.finalUrl, url);
    } else if (/text\/html/.test(r.type)) {
      const parsed = parsePage(r.text, url);
      Object.assign(page, {title: parsed.title, description: parsed.description, words: parsed.words, html: true, noindex: /noindex|none/.test(parsed.robots)});
      for (const i of auditPage(parsed, {url, ms: r.ms, inSitemap, xRobots: r.xRobots})) add(url, i);
      for (const link of parsed.links) {
        const u = new URL(link);
        if (u.origin === origin) enqueue(link, url);
        else if (external.size < 300 || external.has(link)) external.set(link, (external.get(link) || new Set()).add(url));
      }
    }
    if (delay) await sleep(delay);
  });

  function enqueue(url, from) {
    // Cloudflare's own helper addresses (such as hidden email links) are not pages.
    if (new URL(url).pathname.startsWith('/cdn-cgi/')) return;
    if (!linkedFrom.has(url)) linkedFrom.set(url, new Set());
    if (from !== url) linkedFrom.get(url).add(from);
    if (queued.has(url)) return;
    if (queued.size >= maxPages) { truncated = true; return; }
    queued.add(url);
    queue.push(url);
  }

  for (const [url, from] of linkedFrom) {
    const p = pages.get(url);
    if (p && !p.ok) for (const f of from) add(f, issue('error', 'broken-link', `Links to a broken page: ${url}`));
  }
  for (const [field, code] of [['title', 'duplicate-title'], ['description', 'duplicate-description']]) {
    const groups = Map.groupBy([...pages.values()].filter((p) => p[field] && !p.noindex), (p) => p[field]);
    for (const g of groups.values()) if (g.length > 1) for (const p of g) add(p.url, issue('warning', code, `Same ${field} as ${g.length - 1} other page(s)`));
  }
  // Other sites often refuse automated visits, so only a clear "not found" counts as broken.
  await pool([...external.keys()], async (url) => {
    const r = await get(url, {read: false, timeout: 10000, attempts: 1});
    if (r.status === 404 || r.status === 410 || r.error === 'ENOTFOUND') for (const f of external.get(url)) add(f, issue('warning', 'broken-external-link', `Links to a missing page on another site: ${url}`));
  });
  if (truncated) add(home, issue('info', 'page-limit', `Stopped at the limit of ${maxPages} pages`));

  const list = [...pages.values()], times = list.filter((p) => p.ok).map((p) => p.ms);
  return {pages: list, issues, summary: {
    pages: list.length, broken: list.filter((p) => !p.ok).length,
    errors: issues.filter((i) => i.severity === 'error').length, warnings: issues.filter((i) => i.severity === 'warning').length,
    medianMs: percentile(times, .5), p95Ms: percentile(times, .95)}};
}
