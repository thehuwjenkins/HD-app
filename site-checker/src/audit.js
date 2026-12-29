// Reads one page of HTML and reports what search engines and AI assistants would struggle with.
import {parse} from 'node-html-parser';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
export const issue = (severity, code, message) => ({severity, code, message});

export function parsePage(html, url) {
  const root = parse(html, {comment: false});
  const meta = (name) => root.querySelectorAll('meta').find((m) => (m.getAttribute('name') || '').toLowerCase() === name)?.getAttribute('content');
  const baseHref = root.querySelector('base')?.getAttribute('href');
  let base = url;
  try { if (baseHref) base = new URL(baseHref, url).href; } catch {}
  const links = new Set();
  for (const a of root.querySelectorAll('a[href]')) {
    try {
      const u = new URL(a.getAttribute('href').trim(), base);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      u.hash = '';
      links.add(u.href);
    } catch { /* not a usable address */ }
  }
  const jsonLd = root.querySelectorAll('script').filter((s) => (s.getAttribute('type') || '').toLowerCase() === 'application/ld+json');
  let badJsonLd = 0;
  for (const s of jsonLd) { try { JSON.parse(s.rawText); } catch { badJsonLd++; } }
  const canonicalHref = root.querySelectorAll('link').find((l) => (l.getAttribute('rel') || '').toLowerCase().split(/\s+/).includes('canonical'))?.getAttribute('href');
  let canonical = '';
  try { if (canonicalHref) canonical = new URL(canonicalHref, base).href; } catch {}
  const title = clean(root.querySelector('title')?.text);
  const h1s = root.querySelectorAll('h1').map((h) => clean(h.text));
  const lang = root.querySelector('html')?.getAttribute('lang') || '';
  const imagesWithoutAlt = root.querySelectorAll('img').filter((i) => i.getAttribute('alt') === undefined).length;
  const body = root.querySelector('body') || root;
  for (const el of body.querySelectorAll('script,style,noscript,template')) el.remove();
  const text = clean(body.structuredText);
  return {title, description: clean(meta('description')), robots: clean(meta('robots')).toLowerCase(), viewport: !!meta('viewport'),
    canonical, h1s, lang, imagesWithoutAlt, jsonLd: jsonLd.length, badJsonLd, words: text ? text.split(' ').length : 0, links: [...links]};
}

const samePage = (a, b) => a.replace(/\/$/, '') === b.replace(/\/$/, '');

export function auditPage(page, {url, ms, inSitemap, xRobots = ''}) {
  const out = [];
  const noindex = /\b(noindex|none)\b/.test(`${page.robots} ${xRobots.toLowerCase()}`);
  if (noindex && inSitemap) out.push(issue('error', 'noindex', 'In the sitemap but tells search engines not to list it'));
  // A page deliberately kept out of search does not need search-friendly wording.
  if (!noindex) {
    if (!page.title) out.push(issue('error', 'no-title', 'No page title'));
    else if (page.title.length > 65) out.push(issue('info', 'long-title', `Title is ${page.title.length} characters; Google usually cuts it at about 60`));
    if (!page.description) out.push(issue('warning', 'no-description', 'No meta description'));
    else if (page.description.length > 165) out.push(issue('info', 'long-description', `Description is ${page.description.length} characters; Google usually cuts it at about 155`));
    if (!page.h1s.some(Boolean)) out.push(issue('warning', 'no-h1', 'No main heading (h1)'));
    if (!page.canonical) out.push(issue('info', 'no-canonical', 'No canonical address'));
    else if (!samePage(page.canonical, url)) out.push(issue(inSitemap ? 'warning' : 'info', 'canonical-elsewhere', `Points search engines to ${page.canonical}`));
    if (!page.jsonLd) out.push(issue('info', 'no-structured-data', 'No structured data, which helps Google and AI understand the page'));
    if (page.words < 150) out.push(issue('info', 'thin', `Only ${page.words} words of text`));
    if (!inSitemap) out.push(issue('info', 'not-in-sitemap', 'Linked on the site but missing from the sitemap'));
  }
  if (page.badJsonLd) out.push(issue('warning', 'bad-structured-data', 'Structured data is not valid JSON, so it is ignored'));
  if (!page.viewport) out.push(issue('warning', 'no-viewport', 'Not set up for phones (no viewport tag)'));
  if (!page.lang) out.push(issue('info', 'no-lang', 'Page language is not set'));
  if (page.imagesWithoutAlt) out.push(issue('warning', 'no-alt', `${page.imagesWithoutAlt} image(s) with no alt text`));
  if (ms > 2000) out.push(issue('warning', 'slow', `Took ${(ms / 1000).toFixed(1)} seconds to load`));
  return out;
}

// Whether robots.txt lets a crawler read the home page. The most specific matching group wins; on a tie, Allow wins.
export function robotsAllows(text, agent) {
  const groups = [];
  let current = null, lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(raw);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push(current = {agents: [], rules: []});
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      if (current && value) current.rules.push({allow: key === 'allow', path: value});
    }
  }
  const name = agent.toLowerCase();
  const named = groups.filter((g) => g.agents.includes(name));
  const rules = (named.length ? named : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  const home = rules.filter((r) => ['/', '/*', '*', '/$'].includes(r.path));
  return !home.length || home.some((r) => r.allow);
}
