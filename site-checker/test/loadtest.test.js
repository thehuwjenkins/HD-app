import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTest} from '../src/loadtest.js';
import {practiceSite} from './fixture.js';

const quick = {stageMs: 300, thinkMs: 20};

test('builds up to the peak on a healthy site, labelled throughout', async (t) => {
  const site = await practiceSite({'/': 'ok', '/a': 'ok'});
  t.after(site.close);
  const r = await loadTest([site.origin + '/', site.origin + '/a'], {peak: 20, ...quick});
  assert.equal(r.passed, true);
  assert.deepEqual(r.stages.map((s) => s.visitors), [2, 5, 10, 20]);
  assert.ok(r.stages.every((s) => s.errors === 0 && s.requests > 0));
  assert.ok(site.seen.every((s) => /load-test/.test(s.agent) && s.label === 'load-test'));
});

test('stops when the site starts failing', async (t) => {
  const site = await practiceSite({'/': (seen) => seen.length > 60 ? {status: 503} : 'ok'});
  t.after(site.close);
  const r = await loadTest([site.origin + '/'], {peak: 100, ...quick});
  assert.equal(r.passed, false);
  assert.equal(r.reason, 'Too many requests failed');
  assert.ok(site.seen.length < 400);
});

test('says so when the site limits the traffic', async (t) => {
  const site = await practiceSite({'/': {status: 429}});
  t.after(site.close);
  assert.match((await loadTest([site.origin + '/'], {peak: 40, ...quick})).reason, /limiting/);
});

test('never passes the request limit or the visitor limit', async (t) => {
  const site = await practiceSite({'/': 'ok'});
  t.after(site.close);
  const r = await loadTest([site.origin + '/'], {peak: 50, ...quick, maxRequests: 30});
  assert.equal(site.seen.length, 30);
  assert.match(r.reason, /safety limit/);
  for (const peak of [0, 101, 2.5, '10', undefined]) await assert.rejects(loadTest(['http://x'], {peak}), /whole number/);
});
