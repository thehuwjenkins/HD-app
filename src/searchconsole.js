// Google Search Console: tell Google when the website's sitemap changes.
// Uses the owner's Google connection (google.js) with the Search Console permission. Every 10 minutes HQ
// reads the live sitemap; if it differs from the one last sent, it is submitted. Only this one sitemap,
// on this one property, is ever sent, and nothing is removed.
import {accessToken, getRow, putRow, googleStatus} from './google.js';

export const PROPERTY = 'sc-domain:hd-events.co.uk';
export const SITEMAP = 'https://www.hd-events.co.uk/sitemap.xml';
const RETRY_MS = 6 * 3600000; // after a failure, wait before trying the same sitemap again
const API = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(PROPERTY)}/sitemaps/${encodeURIComponent(SITEMAP)}`;
const fail = (msg, status = 502) => Object.assign(Error(msg), {status});

async function readSitemap() {
  const r = await fetch(SITEMAP, {headers: {'cache-control': 'no-cache'}});
  if (!r.ok) throw fail('The website sitemap did not load (' + r.status + ').');
  const text = await r.text(), pages = (text.match(/<loc>/g) || []).length;
  if (!/<urlset[\s>]/.test(text) || !pages) throw fail('The website sitemap is empty or not a sitemap.');
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return {pages, hash: [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('')};
}
// What the Branding page shows.
export async function sitemapStatus(env) {
  const s = await getRow(env, 'sitemap');
  return s ? {at: s.at || '', pages: s.pages || 0, error: s.error || '', triedAt: s.triedAt || ''} : null;
}
export async function submitSitemap(env, {force = false, now = Date.now()} = {}) {
  if (!(await googleStatus(env)).searchConsole) {
    if (force) throw fail('Reconnect Google first, and tick the Search Console box.', 409);
    return {skipped: 'not connected'};
  }
  const prev = (await getRow(env, 'sitemap')) || {};
  let map = null;
  try {
    map = await readSitemap();
    if (!force) {
      if (map.hash === prev.hash) return {skipped: 'unchanged'};
      if (prev.error && prev.triedHash === map.hash && now - Date.parse(prev.triedAt) < RETRY_MS) return {skipped: 'waiting to retry'};
    }
    const {token} = await accessToken(env);
    const r = await fetch(API, {method: 'PUT', headers: {authorization: 'Bearer ' + token}});
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw fail('Google Search Console said: ' + (d.error?.message || r.status));
    }
    const at = new Date(now).toISOString();
    await putRow(env, 'sitemap', {hash: map.hash, pages: map.pages, at});
    return {ok: true, at, pages: map.pages};
  } catch (e) {
    await putRow(env, 'sitemap', {...prev, error: String(e?.message || e).slice(0, 300), triedHash: map?.hash || '', triedAt: new Date(now).toISOString()});
    throw e;
  }
}
