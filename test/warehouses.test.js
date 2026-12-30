import test from 'node:test';
import assert from 'node:assert/strict';
import {shortages, freeAt, freeFor, stockAt, validate} from '../public/app/stock.js';


const wh = [{id: 1, name: 'Main'}, {id: 2, name: 'North'}, {id: 3, name: 'West'}];
const job = (id, qty, o = {}) => ({id, title: 'J' + id, stage: 'booked', booking: 'Reserved', start: '2027-02-02T09:00', end: '2027-02-03T22:00', kit: [{item: 'SQ5', qty, category: 'Audio'}], ...o});
const state = (jobs, o = {}) => ({plans: [], jobs, inventory: [{id: 7, name: 'SQ5', qty: 10, service: 1, at: {2: 4, 3: 1}}], staff: [], clients: [], tasks: [], projects: [], packages: [], crewInvites: [], crossHires: [], quotes: [], warehouses: wh, ...o});
const sq = (l) => l.find((s) => s.name === 'SQ5');

test('stock splits by warehouse without changing the total', () => {
  const s = state([]);
  assert.deepEqual(stockAt(s.inventory[0], s).map((w) => w.qty), [5, 4, 1]);
  assert.deepEqual(freeAt(job(1, 1), s, 'SQ5').map((w) => w.free), [4, 4, 1], 'service comes off the main warehouse');
  assert.equal(freeFor(job(1, 1), s, 'SQ5'), 9);
});
test('one warehouse, or none, works exactly as before', () => {
  const j = job(1, 12), inv = [{id: 7, name: 'SQ5', qty: 10, service: 1}];
  const plain = shortages(j, state([j], {warehouses: undefined, inventory: inv}));
  assert.deepEqual(shortages(j, state([j], {warehouses: wh.slice(0, 1), inventory: inv})), plain);
  assert.equal(plain[0].short, 3);
  assert.ok(!('toHire' in plain[0]));
});
test('other warehouses are offered first, then hire for the rest', () => {
  const j = job(1, 11), s = sq(shortages(j, state([j])));
  assert.equal(s.short, 7);
  assert.deepEqual(s.from.map((w) => [w.name, w.send]), [['North', 4], ['West', 1]]);
  assert.equal(s.toHire, 2);
  assert.equal(sq(shortages(job(1, 4), state([]))), undefined);
});
test('a transfer covers the job and is held from other jobs until this one is back', () => {
  const a = job(1, 7, {transfers: [{id: 5, item: 'SQ5', qty: 3, from: 2, status: 'Requested'}]});
  assert.equal(sq(shortages(a, state([a]))), undefined);
  const b = job(2, 3, {warehouseId: 2});
  let s = sq(shortages(b, state([a, b])));
  assert.deepEqual([s.owned, s.short, s.from.map((w) => w.send), s.toHire], [1, 2, [1], 1], 'North has 1 left, Main none, West 1');
  const later = {...b, start: '2027-02-10T09:00', end: '2027-02-11T09:00'};
  assert.equal(sq(shortages(later, state([a, later]))), undefined);
  const back = {...a, stage: 'returned', booking: 'Returned'};
  assert.equal(sq(shortages(b, state([back, b]))), undefined);
});
test('kit still out stays off its warehouse after the return date', () => {
  const a = job(1, 6, {transfers: [{id: 5, item: 'SQ5', qty: 2, from: 2, status: 'Received'}], movements: [{item: 'SQ5', dir: 'out', qty: 6}, {item: 'SQ5', dir: 'in', qty: 3}]});
  const later = job(2, 1, {start: '2027-02-10T09:00', end: '2027-02-11T09:00'});
  assert.deepEqual(freeAt(later, state([a, later]), 'SQ5').map((w) => w.free), [3, 2, 1]);
});
test('two jobs cannot both claim the same stock without one being short', () => {
  for (let x = 0; x <= 12; x++) for (let y = 0; y <= 12; y++) for (const w of [1, 2]) {
    const a = job(1, x), b = job(2, y, {warehouseId: w}), st = state([a, b]);
    if (x + y > 9) assert.ok(shortages(a, st).length || shortages(b, st).length, `${x}+${y} from ${w}`);
  }
});
test('bad warehouse data is refused', () => {
  assert.doesNotThrow(() => validate(state([])));
  const inv = (at) => ({inventory: [{id: 7, name: 'SQ5', qty: 10, service: 1, at}]});
  assert.throws(() => validate(state([], inv({2: 11}))), /more kept at other warehouses/);
  assert.throws(() => validate(state([], inv({9: 1}))), /invalid warehouse/);
  assert.throws(() => validate(state([], inv({1: 1}))), /invalid warehouse/);
  assert.throws(() => validate(state([], {warehouses: [wh[0], {id: 2, name: 'main'}], ...inv(undefined)})), /own name/);
});
