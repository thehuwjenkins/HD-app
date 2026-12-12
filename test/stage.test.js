import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanStage, cableNeeded, stockLength, cableSchedule, cableTotals, inputList, monitorList, powerList, placement, starterPlot, runLength} from '../public/app/stagefile.js';

test('stage plot: anything unknown or out of range is dropped or capped', () => {
  const p = cleanStage({stage: {w: 999, d: -3, h: 'x'}, items: [{type: 'bogus'}, {type: 'wedge', x: 2, y: 3, rot: -90, label: '<b>x'}], cables: [{type: 'xlr', points: [[0, 0]]}, {type: 'xlr', points: [[0, 0], [3, 4]]}], dims: [{a: [0, 0], b: [0, 0]}]});
  assert.equal(p.stage.w, 60);
  assert.equal(p.stage.d, 1);
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].rot, 270);
  assert.equal(p.items[0].power, true, 'wedges need power by default');
  assert.equal(p.cables.length, 1, 'a cable needs two points');
  assert.equal(p.dims.length, 0, 'zero-length measurement dropped');
  // IDs stay unique.
  const q = cleanStage({items: [{id: 1, type: 'vocal'}, {id: 1, type: 'vocal'}]});
  assert.notEqual(q.items[0].id, q.items[1].id);
});

test('stage plot: cable length is the run plus 10% plus drops, rounded up to a stock length', () => {
  const c = {type: 'xlr', points: [[0, 0], [3, 0], [3, 4]], extra: 1};
  assert.equal(runLength(c.points), 7);
  assert.equal(cableNeeded(c), 8.7);
  assert.equal(stockLength('xlr', 8.7).text, '10 m');
  assert.equal(stockLength('xlr', 0.5).text, '1.5 m');
  assert.equal(stockLength('xlr', 72).text, '50 m + 30 m', 'past the longest stock length, lengths are joined');
});

test('stage plot: schedules name cable ends, count cables to pack, list inputs, mixes and power', () => {
  const p = starterPlot('band');
  const s = cableSchedule(p);
  const vox = s.find((x) => x.label === 'Lead vocal');
  assert.equal(vox.from, 'Stage box 1');
  assert.match(vox.to, /Mic stand|Lead vocal/);
  const snake = s.find((x) => x.type === 'multicore');
  assert.equal(snake.to, 'FOH mix position');
  assert.equal(snake.ramps, 1, 'the multicore crosses the cable ramp');
  const totals = cableTotals(p);
  assert.ok(totals.every((t) => t.count >= 1 && t.length > 0));
  assert.equal(totals.reduce((n, t) => n + t.count, 0) >= s.length, true);
  const ins = inputList(p);
  assert.equal(ins[0].ch, '1-8', 'inputs in channel order');
  assert.ok(monitorList(p).some((m) => m.mix === 'Mix 1' && m.who === 'Lead vocal'), 'a wedge is matched to the performer in front of it');
  const pw = powerList(p);
  assert.ok(pw.find((x) => /Bass amp/.test(x.what)).from.startsWith('Distro'));
  const it = p.items.find((i) => i.label === 'Lead vocal');
  assert.deepEqual(placement(p, it), {fromSR: 5, fromSL: 5, fromFront: 2, fromBack: 5, fromCentre: 0});
});
