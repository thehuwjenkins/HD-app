import test from 'node:test';
import assert from 'node:assert/strict';
import {crawl} from '../src/crawler.js';
import {robotsAllows, parsePage} from '../src/audit.js';
import {practiceSite, html} from './fixture.js';

test('finds every page and reports the faults on it', async (t) => {
  const routes = {};
  const site = await practiceSite(routes);
  t.after(site.close);
  const o = site.origin;
  let blips = 0;
  Object.assign(routes, {
    '/robots.txt': `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: ${o}/sitemap.xml`,
    '/sitemap.xml': `<urlset><url><loc>${o}/</loc></url><url><loc>${o}/hidden</loc></url><url><loc>${o}/gone</loc></url><url><loc>${o}/blip</loc></url></urlset>`,
    '/': html({title: 'Home', desc: 'Same', head: `<link rel="canonical" href="${o}/"><script type="application/ld+json">{"a":1}</script>`, body: '<a href="/about#team">About</a><a href="/missing">x</a><a href="/old">old</a><a href="mailto:a@b.c">m</a><a href="/cdn-cgi/l/email-protection">e</a>'}),
    '/about': html({desc: 'Same', h1: '', body: '<img src="a.jpg"><img src="b.jpg" alt="">'}),
    '/hidden': html({title: 'Hidden', head: '<meta name="robots" content="noindex">'}),
    '/old': {status: 301, headers: {location: '/about'}},
    '/blip': () => blips++ ? html({title: 'Blip', desc: 'Blip'}) : {status: 503},
  });
  const r = await crawl(o, {delay: 0});
  const has = (path, code) => r.issues.some((i) => i.url === o + path && i.code === code);
  assert.deepEqual(r.pages.map((p) => p.url.slice(o.length)).sort(), ['/', '/about', '/blip', '/gone', '/hidden', '/missing', '/old']);
  assert.ok(has('/', 'broken-link'), 'names the page holding the bad link');
  assert.ok(has('/gone', 'broken-page') && has('/missing', 'broken-page'));
  assert.ok(has('/hidden', 'noindex') && has('/about', 'no-title') && has('/about', 'no-h1') && has('/about', 'duplicate-description'));
  assert.equal(r.issues.find((i) => i.code === 'no-alt').message, '1 image(s) with no alt text');
  assert.ok(has('/old', 'redirect') && has('/robots.txt', 'bot-blocked') && !has('/', 'no-canonical'));
  assert.ok(!has('/blip', 'broken-page'), 'a brief blip is retried');
  assert.equal(r.summary.broken, 2);
  assert.equal(site.seen.filter((s) => s.url === '/about').length, 2, 'once itself, once through the redirect');
  assert.ok(site.seen.every((s) => /^HDSiteChecker\/1\.0 \(synthetic monitoring/.test(s.agent) && s.label === 'daily-check'), 'every request is labelled');
});

test('a site that is down is reported, not crashed on', async () => {
  const site = await practiceSite({});
  site.close();
  const r = await crawl(site.origin, {delay: 0});
  assert.equal(r.summary.broken, 1);
  assert.match(r.issues.find((i) => i.code === 'broken-page').message, /ECONNREFUSED/);
});

test('page limit holds', async (t) => {
  const site = await practiceSite({'/': html({body: Array.from({length: 20}, (_, i) => `<a href="/p${i}">p</a>`).join('')})});
  t.after(site.close);
  const r = await crawl(site.origin, {delay: 0, maxPages: 5});
  assert.equal(r.pages.length, 5);
  assert.ok(r.issues.some((i) => i.code === 'page-limit'));
});

test('robots rules', () => {
  assert.equal(robotsAllows('User-agent: *\nDisallow: /', 'Googlebot'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /\nUser-agent: Googlebot\nAllow: /', 'Googlebot'), true);
  assert.equal(robotsAllows('User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /', 'ClaudeBot'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /admin\nDisallow:', 'Googlebot'), true);
});

test('scripts do not count as words, and bad structured data is spotted', () => {
  const p = parsePage('<html><head><title>A &amp; B</title><script type="application/ld+json">{bad</script></head><body><script>one two</script><p>three</p></body></html>', 'http://x/');
  assert.equal(p.words, 1);
  assert.equal(p.badJsonLd, 1);
  assert.equal(p.title, 'A & B');
});
