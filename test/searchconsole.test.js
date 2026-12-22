import test from 'node:test';
import assert from 'node:assert/strict';
import {makeD1} from './fakes.js';
import {connectRedirect, finishConnect, googleStatus, SCOPES} from '../src/google.js';
import {submitSitemap, sitemapStatus} from '../src/searchconsole.js';

let map = '<urlset><url><loc>https://x/</loc></url></urlset>', mapStatus = 200, googleFails = false, scope = '';
const puts = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url === 'https://oauth2.googleapis.com/token') return Response.json({access_token: 'tok', refresh_token: 'r', scope});
  if (url === 'https://www.hd-events.co.uk/sitemap.xml') return new Response(map, {status: mapStatus});
  if (url.startsWith('https://www.googleapis.com/webmasters/')) {
    puts.push({url, method: init.method, auth: init.headers.authorization});
    return googleFails ? Response.json({error: {message: 'API is disabled'}}, {status: 403}) : new Response(null, {status: 204});
  }
  throw Error('unexpected ' + url);
};
const env = {DB: makeD1(), GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 's'};
async function connect(s) {
  scope = s;
  const state = 'b'.repeat(32), cb = new URL('https://hq.example/api/google/callback?code=c&state=' + state);
  await finishConnect(new Request(cb, {headers: {cookie: 'hq_google_state=' + state}}), env, cb, 'owner');
}
const mail = [SCOPES.drive, SCOPES.send, SCOPES.read, SCOPES.calendar].join(' ');

test('connecting asks for Search Console; an older connection keeps working without it and nothing is sent', async () => {
  const to = new URL(connectRedirect(env, new URL('https://hq.example/api/google/connect')).headers.get('location'));
  assert.ok(to.searchParams.get('scope').split(' ').includes('https://www.googleapis.com/auth/webmasters'));
  await connect(mail);
  const s = await googleStatus(env);
  assert.equal(s.searchConsole, false);
  assert.equal(s.needsReconnect, false, 'mail and calendar are not flagged as broken');
  assert.deepEqual(await submitSitemap(env), {skipped: 'not connected'});
  await assert.rejects(submitSitemap(env, {force: true}), /Reconnect Google/);
  assert.equal(puts.length, 0);
});
test('a new sitemap is submitted once, then only when it changes or when asked', async () => {
  await connect(mail + ' ' + SCOPES.search);
  assert.equal((await submitSitemap(env)).pages, 1);
  assert.deepEqual(puts[0], {url: 'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Ahd-events.co.uk/sitemaps/https%3A%2F%2Fwww.hd-events.co.uk%2Fsitemap.xml', method: 'PUT', auth: 'Bearer tok'});
  assert.deepEqual(await submitSitemap(env), {skipped: 'unchanged'});
  map = map.replace('</urlset>', '<url><loc>https://x/new</loc></url></urlset>');
  assert.equal((await submitSitemap(env)).pages, 2);
  assert.equal((await submitSitemap(env, {force: true})).ok, true);
  assert.equal(puts.length, 3);
});
test('a failure is recorded, retried after 6 hours, and cleared by a success', async () => {
  map += '<!-- v3 -->'; googleFails = true;
  const t = Date.now(), n = puts.length;
  await assert.rejects(submitSitemap(env, {now: t}), /API is disabled/);
  assert.match((await sitemapStatus(env)).error, /disabled/);
  assert.deepEqual(await submitSitemap(env, {now: t + 600000}), {skipped: 'waiting to retry'});
  assert.equal(puts.length, n + 1);
  googleFails = false;
  assert.equal((await submitSitemap(env, {now: t + 7 * 3600000})).ok, true);
  assert.equal((await sitemapStatus(env)).error, '');
});
test('a broken or empty sitemap is never sent', async () => {
  const n = puts.length;
  map = '<html>oops</html>'; await assert.rejects(submitSitemap(env, {force: true}), /not a sitemap/);
  mapStatus = 500; await assert.rejects(submitSitemap(env, {force: true}), /did not load/);
  assert.equal(puts.length, n);
});
