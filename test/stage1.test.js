// The seven faults from the HQ upgrade brief, Stage 1 (the parts that run without a browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import {applyChanges, loadState, replaceAll} from '../src/store.js';
import {acceptedJob, acceptanceEmail} from '../src/clientlink.js';
import {subjectIsJob} from '../src/gmail.js';
import {paymentStatus, nextInvoiceNo, nextQuoteNo} from '../public/app/stock.js';
import {makeD1} from './fakes.js';

const job = (id, o = {}) => ({id, title: 'Job ' + id, booking: 'Draft', stage: 'enquiry', kit: [], ...o});
const put = (data, version = 0) => ({collection: 'jobs', id: data.id, op: 'put', version, data});
const save = (env, changes, o) => applyChanges(env, 'test@example.com', [].concat(changes), o);

test('deleting a job never frees its quote or invoice number', async () => {
  const env = {DB: makeD1()};
  await save(env, put(job(1, {quoteNo: 'HDE0085', invoiceNo: 'HD-1002'})));
  await save(env, {collection: 'jobs', id: 1, op: 'delete', version: 1});
  const {state, numbers} = await loadState(env);
  assert.equal(state.jobs.length, 0);
  assert.equal(nextQuoteNo(state.jobs, numbers), 'HDE0086');
  assert.equal(nextInvoiceNo(state.jobs, numbers), 'HD-1003');
});

test('numbers of jobs deleted before HQ kept a record are found in the history', async () => {
  const env = {DB: makeD1()};
  await save(env, put(job(1, {quoteNo: 'HDE0099', invoiceNo: 'HD-1009'})));
  await save(env, {collection: 'jobs', id: 1, op: 'delete', version: 1});
  env.DB.raw.exec("DELETE FROM meta WHERE key='numbers_used'");
  const r = await save(env, put(job(2, {quoteNo: 'HDE0082'})));
  assert.deepEqual(r.numbers, {quoteNo: 100, invoiceNo: 1009});
  assert.equal((await loadState(env)).state.jobs[0].quoteNo, 'HDE0100');
});

test('two devices picking the same number get different ones, and saved numbers never change', async () => {
  const env = {DB: makeD1()};
  await save(env, put(job(1, {quoteNo: 'HDE0090'})));
  const r = await save(env, [put(job(2, {quoteNo: 'HDE0090'})), put(job(3, {quoteNo: 'HDE0091'}))]);
  assert.deepEqual(r.renumbered.map((x) => [x.id, x.value]), [[2, 'HDE0091'], [3, 'HDE0092']]);
  const again = await save(env, put(job(1, {quoteNo: 'HDE0090', title: 'Renamed'}), 1));
  assert.deepEqual(again.renumbered, []);
  await assert.rejects(save(env, put(job(4, {quoteNo: 'HDE0091'})), {fixedNumbers: true}), {status: 409});
});

test('restoring a backup keeps the numbers in it, and still never reuses later ones', async () => {
  const env = {DB: makeD1()};
  await save(env, put(job(1, {quoteNo: 'HDE0085'})));
  const old = structuredClone((await loadState(env)).state);
  await save(env, put(job(2, {quoteNo: 'HDE0086'})));
  await replaceAll(env, 'test@example.com', old);
  const {state, numbers} = await loadState(env);
  assert.deepEqual(state.jobs.map((j) => j.quoteNo), ['HDE0085']);
  assert.equal(nextQuoteNo(state.jobs, numbers), 'HDE0087');
});

const kit = [{item: 'PA', qty: 1, price: 1000}];
test('a late booking is due in full now, never by a date that has gone', () => {
  const late = {title: 'Gala', kit, depositPct: 20, start: '2026-12-21T11:00', acceptedAt: '2026-12-18T11:00:00Z', invoiceNo: 'HD-1', invoiceDate: '2026-12-18'};
  const ps = paymentStatus(late, {today: '2026-12-18'});
  assert.equal(ps.dueNow, true);
  assert.equal(ps.depositOwed, 0);
  assert.deepEqual(ps.nextDue, {kind: 'full', amount: 1000, date: '2026-12-18'});
  const m = acceptanceEmail({company: {}, clients: []}, {...late, quoteToken: 'x', kit}, 'https://x');
  assert.match(m.text, /full amount of £1,?000\.00 is due now/);
  assert.doesNotMatch(m.text, /14 December|balance of/);
  const noDeposit = paymentStatus({...late, depositPct: 0}, {today: '2026-12-18'});
  assert.equal(noDeposit.balanceDate, '2027-01-17');
});

test('an early booking keeps its deposit, then its balance, then goes overdue', () => {
  const early = {title: 'Gala', kit, depositPct: 20, start: '2027-03-10T11:00', acceptedAt: '2027-01-05T11:00:00Z', invoiceDate: '2027-01-05'};
  assert.deepEqual(paymentStatus(early, {today: '2027-01-06'}).nextDue, {kind: 'deposit', amount: 200, date: '2027-01-05'});
  const part = {...early, payments: [{amount: 200, at: '2027-01-06', kind: 'deposit'}]};
  assert.deepEqual(paymentStatus(part, {today: '2027-01-07'}).nextDue, {kind: 'balance', amount: 800, date: '2027-03-03'});
  assert.deepEqual(paymentStatus(early, {today: '2027-03-05'}).nextDue, {kind: 'full', amount: 1000, date: '2027-03-03'});
  assert.equal(paymentStatus({...early, payments: [{amount: 1000, at: '2027-01-06'}]}, {today: '2027-03-05'}).nextDue, null);
});

test('accepting uses the next number after every number ever used', () => {
  const r = acceptedJob({jobs: []}, job(1, {kit, start: '2027-03-10T11:00', end: '2027-03-11T11:00'}), 'Sam', 'client link', {quoteNo: 90, invoiceNo: 1006});
  assert.equal(r.job.invoiceNo, 'HD-1007');
});

test('an email belongs to a job by its number and name together', () => {
  const j = {title: 'Huw uuw', quoteNo: 'HDE0086', invoiceNo: 'HD-1002'};
  assert.equal(subjectIsJob('Re: Invoice HD-1002: Huw uuw', j), true);
  assert.equal(subjectIsJob('Invoice HD-1002: huw full test', j), false);
  assert.equal(subjectIsJob('Invoice HD-10021: Huw uuw', j), false);
  assert.equal(subjectIsJob('Driver booking', j), false);
});

test('a job shows only its own emails; others with the client are listed apart and can be moved', async () => {
  const {jobThread, otherThreads, attachThread} = await import('../src/gmail.js');
  const {connectedEnv} = await import('./gmailfake.js');
  const threads = {
    aaaaaaaa01: ['Quotation HDE0086: Huw uuw', 'client@example.com'],
    aaaaaaaa02: ['Invoice HD-1002: huw full test', 'client@example.com'], // the reused number, another job
    aaaaaaaa03: ['Driver booking', 'client@example.com'],
    aaaaaaaa04: ['Invoice HD-1002: Huw uuw', 'client@example.com'], // sent from Gmail directly
  };
  const {env, restore} = await connectedEnv(threads);
  try {
    const mine = {id: 7, title: 'Huw uuw', quoteNo: 'HDE0086', invoiceNo: 'HD-1002'}, jobs = [mine, {id: 8, title: 'Other'}];
    await env.DB.prepare("INSERT INTO mail_log (job_id,kind,direction,at,from_addr,subject,gmail_id,thread_id) VALUES ('7','quote','out','2026-12-18T11:00:00Z','owner@example.com','Quotation HDE0086: Huw uuw','m-aaaaaaaa01','aaaaaaaa01')").run();
    const subjects = async () => (await jobThread(env, 7, mine)).messages.map((m) => m.subject).sort();
    assert.deepEqual(await subjects(), ['Invoice HD-1002: Huw uuw', 'Quotation HDE0086: Huw uuw']);
    const others = (await otherThreads(env, mine, jobs, 'client@example.com')).threads;
    assert.deepEqual(others.map((t) => t.subject).sort(), ['Driver booking', 'Invoice HD-1002: huw full test']);
    await attachThread(env, mine, 'aaaaaaaa03', jobs);
    assert.equal((await subjects()).length, 3);
    await assert.rejects(attachThread(env, jobs[1], 'aaaaaaaa03', jobs), /already on another job/);
    // The number on the Emails tab (from the mail log) is the number shown.
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM mail_log WHERE job_id='7'").get().n, 3);
  } finally { restore(); }
});

test('menu: every page is in one of the eight sections, and nowhere else', async () => {
  const {readFileSync} = await import('node:fs');
  const src = readFileSync(new URL('../public/app/core.js', import.meta.url), 'utf8');
  const nav = Function(src.slice(src.indexOf('const navSections'), src.indexOf('const allPages')) + 'return navSections')();
  const listed = nav.flatMap(([, items]) => items.map(([n]) => n));
  const block = src.slice(src.indexOf('const pages = {'), src.indexOf('\nfunction render()'));
  const pages = [...block.matchAll(/^  "?([^":\n]+?)"?: \(\) =>/gm)].map((m) => m[1]).filter((n) => n !== 'Sign-ups');
  assert.equal(nav.length, 8);
  assert.deepEqual([...listed].sort(), pages.sort());
});

test('picking list: the same item across packages, accessories and loose kit is one line with its total', async () => {
  const {pickLines} = await import('../public/app/stock.js');
  const rows = pickLines([{item: 'Stand', qty: 2, package: 'Small PA'}, {item: 'Stand', qty: 4, package: 'Big PA'}, {item: 'Stand', qty: 1}, {item: 'XLR', qty: 3, accessoryOf: 'SQ5'}, {item: 'Stand', qty: 5, external: true}]);
  assert.deepEqual(rows.map((r) => [r.item, r.qty]), [['Stand', 7], ['XLR', 3], ['Stand', 5]]);
  assert.deepEqual(rows[0].from, [{where: 'in Small PA', qty: 2}, {where: 'in Big PA', qty: 4}, {where: 'on its own', qty: 1}]);
  assert.equal(rows[1].from[0].where, 'with SQ5');
});
