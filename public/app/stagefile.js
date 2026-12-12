// Stage plots: a stage drawn to scale (metres) with performers, backline, monitors, power, cable ramps and
// cable runs. Shared by the browser (the editor in stageplot.js) and the tests. Coordinates are metres from
// the back corner on the audience's left: x runs across the stage as the audience sees it (so x = 0 is the
// STAGE RIGHT edge, the performers' right), y runs upstage → downstage, and the audience is at the bottom.

// What can be placed. w × d is the footprint in metres; `power` means it needs a mains feed by default;
// `ch` / `mix` mean it usually takes mixer inputs / a monitor mix.
export const STAGE_ITEMS = {
  // People
  vocal: { label: 'Vocalist', group: 'Band', shape: 'person', w: 0.6, d: 0.6, ch: true },
  guitar: { label: 'Guitarist', group: 'Band', shape: 'person', w: 0.6, d: 0.6 },
  bass: { label: 'Bassist', group: 'Band', shape: 'person', w: 0.6, d: 0.6 },
  keys: { label: 'Keys player', group: 'Band', shape: 'person', w: 0.6, d: 0.6 },
  drummer: { label: 'Drummer', group: 'Band', shape: 'person', w: 0.6, d: 0.6 },
  presenter: { label: 'Presenter', group: 'Band', shape: 'person', w: 0.6, d: 0.6, ch: true },
  person: { label: 'Performer', group: 'Band', shape: 'person', w: 0.6, d: 0.6 },
  // Backline
  drumkit: { label: 'Drum kit', group: 'Backline', shape: 'kit', w: 1.8, d: 1.6, ch: true },
  gtramp: { label: 'Guitar amp', group: 'Backline', shape: 'amp', w: 0.7, d: 0.3, power: true, ch: true },
  bassamp: { label: 'Bass amp', group: 'Backline', shape: 'amp', w: 0.6, d: 0.5, power: true, ch: true },
  keyboard: { label: 'Keyboard', group: 'Backline', shape: 'keyboard', w: 1.35, d: 0.45, power: true, ch: true },
  djtable: { label: 'DJ table', group: 'Backline', shape: 'table', w: 1.8, d: 0.75, power: true, ch: true },
  laptop: { label: 'Playback / laptop', group: 'Backline', shape: 'table', w: 0.6, d: 0.45, power: true, ch: true },
  // Monitors and audio
  wedge: { label: 'Wedge monitor', group: 'Monitors', shape: 'wedge', w: 0.6, d: 0.45, power: true, mix: true },
  drumfill: { label: 'Drum fill', group: 'Monitors', shape: 'speaker', w: 0.6, d: 0.6, power: true, mix: true },
  sidefill: { label: 'Side fill', group: 'Monitors', shape: 'speaker', w: 0.6, d: 0.6, power: true, mix: true },
  iem: { label: 'IEM pack', group: 'Monitors', shape: 'small', w: 0.25, d: 0.2, mix: true, tag: 'IEM' },
  micstand: { label: 'Mic stand', group: 'Audio', shape: 'stand', w: 0.35, d: 0.35, ch: true },
  di: { label: 'DI box', group: 'Audio', shape: 'small', w: 0.2, d: 0.15, ch: true, tag: 'DI' },
  stagebox: { label: 'Stage box', group: 'Audio', shape: 'box', w: 0.5, d: 0.35, power: true, tag: 'SB' },
  pa: { label: 'PA speaker', group: 'Audio', shape: 'speaker', w: 0.6, d: 0.6, power: true },
  sub: { label: 'Subwoofer', group: 'Audio', shape: 'speaker', w: 0.7, d: 0.8, power: true },
  foh: { label: 'FOH mix position', group: 'Audio', shape: 'box', w: 2, d: 1.2, power: true, tag: 'FOH' },
  mondesk: { label: 'Monitor desk', group: 'Audio', shape: 'box', w: 1.4, d: 0.9, power: true, tag: 'MON' },
  // Power and cabling
  distro: { label: 'Power distro', group: 'Power & cables', shape: 'box', w: 0.5, d: 0.3, tag: 'PD' },
  socket: { label: 'Mains socket / drop', group: 'Power & cables', shape: 'small', w: 0.25, d: 0.25, tag: '13A' },
  gen: { label: 'Generator', group: 'Power & cables', shape: 'box', w: 1.6, d: 0.9, tag: 'GEN' },
  ramp: { label: 'Cable ramp', group: 'Power & cables', shape: 'ramp', w: 0.9, d: 0.6 },
  mat: { label: 'Cable mat / cover', group: 'Power & cables', shape: 'ramp', w: 3, d: 0.4 },
  // Staging
  deck: { label: 'Stage deck 8×4', group: 'Staging', shape: 'riser', w: 2.44, d: 1.22 },
  riser: { label: 'Drum riser', group: 'Staging', shape: 'riser', w: 2.44, d: 1.83 },
  steps: { label: 'Steps', group: 'Staging', shape: 'steps', w: 1, d: 0.9 },
  lectern: { label: 'Lectern', group: 'Staging', shape: 'lectern', w: 0.6, d: 0.5, ch: true },
  table: { label: 'Table', group: 'Staging', shape: 'table', w: 1.8, d: 0.75 },
  chair: { label: 'Chair', group: 'Staging', shape: 'small', w: 0.45, d: 0.45 },
  screen: { label: 'Screen', group: 'Staging', shape: 'screen', w: 3, d: 0.3, power: true },
  // Lighting
  truss: { label: 'Truss', group: 'Lighting', shape: 'truss', w: 6, d: 0.3 },
  ltstand: { label: 'Lighting stand', group: 'Lighting', shape: 'stand', w: 0.5, d: 0.5, power: true },
  fixture: { label: 'Light', group: 'Lighting', shape: 'light', w: 0.35, d: 0.35, power: true },
  // Notes
  text: { label: 'Text label', group: 'Notes', shape: 'text', w: 1.5, d: 0.3 },
};
export const ITEM_GROUPS = ['Band', 'Backline', 'Monitors', 'Audio', 'Power & cables', 'Staging', 'Lighting', 'Notes'];

// Cable types: colour and dash on the drawing, and the stock lengths to round up to.
export const CABLE_TYPES = {
  xlr: { label: 'XLR (audio)', colour: '#1d5fd6', dash: '', lengths: [1.5, 3, 5, 10, 15, 20, 30, 50] },
  speaker: { label: 'Speaker (NL4)', colour: '#e07b00', dash: '', lengths: [1.5, 5, 10, 15, 20, 30] },
  power: { label: 'Power 13A / 16A', colour: '#d42020', dash: '', lengths: [3, 5, 10, 14, 20, 25, 50] },
  power32: { label: 'Power 32A / 63A', colour: '#7d0000', dash: '10 4', lengths: [5, 10, 15, 25, 50] },
  multicore: { label: 'Multicore / stage box', colour: '#7a3fd1', dash: '', lengths: [10, 20, 30, 50, 75, 100], wide: true },
  data: { label: 'Data (Cat / DMX)', colour: '#178a3a', dash: '6 3', lengths: [1.5, 3, 5, 10, 20, 30, 50, 75] },
  rf: { label: 'Antenna / RF', colour: '#0a9b9b', dash: '2 3', lengths: [1, 3, 5, 10, 20] },
};

export const STAGE_SIZES = [
  { label: '4 × 3 m', w: 4, d: 3 },
  { label: '6 × 4 m', w: 6, d: 4 },
  { label: '8 × 6 m', w: 8, d: 6 },
  { label: '10 × 8 m', w: 10, d: 8 },
  { label: '12 × 10 m', w: 12, d: 10 },
  { label: '24 × 16 ft decks (7.32 × 4.88 m)', w: 7.32, d: 4.88 },
];

const LIMIT = { items: 300, cables: 300, dims: 100, points: 40, coord: 200 };
const num = (n, lo, hi, d) => (Number.isFinite(Number(n)) && n !== '' && n !== null ? Math.min(hi, Math.max(lo, Number(n))) : d);
const text = (s, max = 60) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const r2 = (n) => Math.round(n * 100) / 100;
const point = (p) => [r2(num(p?.[0], -LIMIT.coord, LIMIT.coord, 0)), r2(num(p?.[1], -LIMIT.coord, LIMIT.coord, 0))];
const intId = (v, i) => (Number.isSafeInteger(v) && v > 0 ? v : i + 1);

// Make any stage plot safe and complete (fills defaults, drops unknown types, caps sizes).
export function cleanStage(d) {
  const st = d?.stage || {};
  const stage = { w: r2(num(st.w, 1, 60, 8)), d: r2(num(st.d, 1, 40, 6)), h: r2(num(st.h, 0, 3, 0.6)), front: text(st.front, 40) || 'Audience' };
  const seen = new Set();
  const uniq = (id, i) => { let v = intId(id, i); while (seen.has(v)) v++; seen.add(v); return v; };
  const items = (Array.isArray(d?.items) ? d.items : []).filter((it) => STAGE_ITEMS[it?.type]).slice(0, LIMIT.items).map((it, i) => {
    const t = STAGE_ITEMS[it.type];
    return {
      id: uniq(it.id, i), type: it.type,
      x: r2(num(it.x, -LIMIT.coord, LIMIT.coord, stage.w / 2)), y: r2(num(it.y, -LIMIT.coord, LIMIT.coord, stage.d / 2)),
      w: r2(num(it.w, 0.05, 40, t.w)), d: r2(num(it.d, 0.05, 40, t.d)), rot: ((Math.round(num(it.rot, -3600, 3600, 0)) % 360) + 360) % 360,
      label: text(it.label ?? t.label, 40), who: text(it.who, 40), ch: text(it.ch, 30), mix: text(it.mix, 30),
      power: it.power === undefined ? !!t.power : !!it.power, note: text(it.note, 120),
    };
  });
  const cables = (Array.isArray(d?.cables) ? d.cables : []).filter((c) => CABLE_TYPES[c?.type] && Array.isArray(c.points) && c.points.length >= 2).slice(0, LIMIT.cables).map((c, i) => ({
    id: uniq(c.id, 1000 + i), type: c.type, points: c.points.slice(0, LIMIT.points).map(point), label: text(c.label, 40),
    extra: r2(num(c.extra, 0, 50, 1)), note: text(c.note, 120),
  }));
  const dims = (Array.isArray(d?.dims) ? d.dims : []).slice(0, LIMIT.dims).map((m, i) => ({ id: uniq(m?.id, 2000 + i), a: point(m?.a), b: point(m?.b) })).filter((m) => dist(m.a, m.b) > 0.01);
  return { stage, items, cables, dims, notes: text(d?.notes, 2000), venue: text(d?.venue, 80), date: /^\d{4}-\d{2}-\d{2}$/.test(d?.date || '') ? d.date : '', drawnBy: text(d?.drawnBy, 60), rev: text(d?.rev, 10) || 'A' };
}

export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const runLength = (points) => points.slice(1).reduce((s, p, i) => s + dist(points[i], p), 0);
// Cable needed: the run on the drawing plus 10% for dressing round things, plus the drops at each end.
export const cableNeeded = (c) => r2(runLength(c.points) * 1.1 + (Number(c.extra) || 0));
// The stock length to use: the shortest that covers the need; past the longest, joined lengths.
export function stockLength(type, need) {
  const L = CABLE_TYPES[type]?.lengths || [5, 10, 20, 50];
  const one = L.find((l) => l >= need);
  if (one) return { lengths: [one], text: fmtM(one) };
  const max = L[L.length - 1], n = Math.floor(need / max), rest = need - n * max;
  const parts = Array(n).fill(max).concat(rest > 0.01 ? [L.find((l) => l >= rest)] : []);
  return { lengths: parts, text: parts.map(fmtM).join(' + ') };
}
export const fmtM = (m) => (Math.round(m * 100) / 100).toString().replace(/\.0+$/, '') + ' m';

// The item nearest a point (within `within` metres of its footprint), to name the ends of a cable run.
export function itemAt(plot, p, within = 0.6) {
  let best = null, bd = Infinity;
  for (const it of plot.items) {
    if (['text', 'ramp', 'mat', 'riser', 'deck'].includes(it.type)) continue;
    const dx = Math.max(0, Math.abs(p[0] - it.x) - Math.max(it.w, it.d) / 2), dy = Math.max(0, Math.abs(p[1] - it.y) - Math.max(it.w, it.d) / 2);
    const d = Math.hypot(dx, dy);
    if (d <= within && d < bd) { bd = d; best = it; }
  }
  return best;
}
const nameOf = (it) => (it ? [it.label, it.who].filter(Boolean).join(' · ') : '');
// Ramps a cable crosses (the run passes through a ramp's footprint).
function rampsCrossed(plot, c) {
  return plot.items.filter((it) => (it.type === 'ramp' || it.type === 'mat') && c.points.some((p, i) => i > 0 && segHitsBox(c.points[i - 1], p, it)));
}
function segHitsBox(a, b, it) {
  for (let k = 0; k <= 20; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / 20, y = a[1] + ((b[1] - a[1]) * k) / 20;
    const rad = (-it.rot * Math.PI) / 180, dx = x - it.x, dy = y - it.y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad), ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(lx) <= it.w / 2 && Math.abs(ly) <= it.d / 2) return true;
  }
  return false;
}

// Cable schedule: each run with its ends, measured length and the stock cable(s) to take.
export function cableSchedule(plot) {
  return plot.cables.map((c) => {
    const from = itemAt(plot, c.points[0]), to = itemAt(plot, c.points[c.points.length - 1]), need = cableNeeded(c);
    return { id: c.id, type: c.type, typeLabel: CABLE_TYPES[c.type].label, label: c.label, from: nameOf(from), to: nameOf(to), run: r2(runLength(c.points)), need, stock: stockLength(c.type, need), ramps: rampsCrossed(plot, c).length };
  });
}
// Totals to pack: how many of each cable type and length.
export function cableTotals(plot) {
  const out = {};
  for (const s of cableSchedule(plot)) for (const l of s.stock.lengths) { const k = s.type + '|' + l; out[k] = (out[k] || 0) + 1; }
  return Object.entries(out).map(([k, n]) => { const [type, l] = k.split('|'); return { type, typeLabel: CABLE_TYPES[type].label, length: Number(l), count: n }; })
    .sort((a, b) => a.typeLabel.localeCompare(b.typeLabel) || a.length - b.length);
}
// Inputs (channel column filled in), in channel order.
export function inputList(plot) {
  const first = (s) => Number(/\d+/.exec(s)?.[0]) || 999;
  return plot.items.filter((it) => it.ch).map((it) => ({ ch: it.ch, what: it.label, who: it.who, note: it.note })).sort((a, b) => first(a.ch) - first(b.ch));
}
export function monitorList(plot) {
  return plot.items.filter((it) => STAGE_ITEMS[it.type].mix).map((it) => ({ what: it.label, mix: it.mix, who: it.who || nameOf(nearestPerson(plot, it)), note: it.note }));
}
function nearestPerson(plot, it) {
  let best = null, bd = 2.5;
  for (const p of plot.items) if (STAGE_ITEMS[p.type].shape === 'person') { const d = dist([p.x, p.y], [it.x, it.y]); if (d < bd) { bd = d; best = p; } }
  return best;
}
// Mains: everything that needs power, its nearest distro or socket and how far away it is.
export function powerList(plot) {
  const feeds = plot.items.filter((it) => ['distro', 'socket', 'gen'].includes(it.type));
  return plot.items.filter((it) => it.power).map((it) => {
    let best = null, bd = Infinity;
    for (const f of feeds) { const d = dist([f.x, f.y], [it.x, it.y]); if (d < bd) { bd = d; best = f; } }
    return { what: nameOf(it), from: best ? nameOf(best) : '', distance: best ? r2(bd) : null };
  });
}
// Where an item sits: from each edge of the stage to its centre (SR = x 0 edge, SL = far edge).
export function placement(plot, it) {
  return { fromSR: r2(it.x), fromSL: r2(plot.stage.w - it.x), fromFront: r2(plot.stage.d - it.y), fromBack: r2(it.y), fromCentre: r2(it.x - plot.stage.w / 2) };
}

// Starter plots.
export function starterPlot(kind) {
  const P = (type, x, y, more = {}) => ({ type, x, y, ...more });
  if (kind === 'band') return cleanStage({
    stage: { w: 10, d: 7, h: 0.6 },
    items: [
      P('riser', 5, 1.4), P('drumkit', 5, 1.5, { ch: '1-8' }), P('drummer', 5, 0.62, { label: 'Drums' }), P('drumfill', 6.5, 1.0, { mix: 'Mix 5', rot: 270 }),
      P('vocal', 5, 5, { ch: '17', label: 'Lead vocal' }), P('micstand', 5, 5.45), P('wedge', 4.55, 6.4, { mix: 'Mix 1' }), P('wedge', 5.45, 6.4, { mix: 'Mix 1' }),
      P('guitar', 2.2, 4.4, { label: 'Guitar' }), P('gtramp', 2.2, 2.9, { ch: '9' }), P('micstand', 2.2, 4.85, { ch: '18', label: 'BV mic' }), P('wedge', 2.2, 5.9, { mix: 'Mix 2' }),
      P('bass', 7.8, 4.4, { label: 'Bass' }), P('bassamp', 7.8, 2.9, { ch: '10' }), P('di', 8.35, 3.4, { ch: '11', label: 'Bass DI' }), P('wedge', 7.8, 5.9, { mix: 'Mix 3' }),
      P('keyboard', 8.5, 0.9, { ch: '12-13' }), P('keys', 8.5, 1.5, { label: 'Keys' }), P('di', 9.5, 0.9, { ch: '12-13', label: 'Keys DI' }), P('wedge', 8.5, 2.25, { mix: 'Mix 4' }),
      P('stagebox', 0.6, 0.4, { label: 'Stage box 1' }), P('distro', 0.6, 1.1, { label: 'Distro SR' }), P('distro', 9.4, 0.3, { label: 'Distro SL' }),
      P('sidefill', -0.6, 3.5, { rot: 90 }), P('sidefill', 10.6, 3.5, { rot: 270 }),
      P('pa', -1, 6.3), P('sub', -1, 7.4), P('pa', 11, 6.3), P('sub', 11, 7.4),
      P('ramp', 5, 8.8, { label: 'Ramp' }), P('foh', 5, 16),
    ],
    cables: [
      { type: 'multicore', points: [[0.6, 0.4], [-0.3, 0.4], [-0.3, 8.8], [5, 8.8], [5, 16]], label: 'Stage box to FOH', extra: 3 },
      { type: 'power', points: [[0.6, 1.1], [2.2, 1.1], [2.2, 2.9]], label: 'Guitar amp' }, { type: 'power', points: [[9.4, 0.3], [7.8, 0.3], [7.8, 2.9]], label: 'Bass amp' },
      { type: 'power', points: [[9.4, 0.3], [8.5, 0.3], [8.5, 0.9]], label: 'Keys' },
      { type: 'xlr', points: [[0.6, 0.4], [1.2, 0.4], [1.2, 5.45], [5, 5.45]], label: 'Lead vocal' },
      { type: 'speaker', points: [[0.6, 0.4], [0.6, 6.7], [4.55, 6.7], [4.55, 6.4]], label: 'Mix 1 wedge' },
    ],
    notes: 'Drums on a 2.4 × 1.8 m riser. All wedges on separate mixes.',
  });
  if (kind === 'talk') return cleanStage({
    stage: { w: 6, d: 4, h: 0.4 },
    items: [
      P('screen', 3, 0.3), P('lectern', 5, 2.4, { ch: '1', label: 'Lectern mic' }), P('table', 2.4, 2.4, { label: 'Panel table' }),
      P('chair', 1.4, 1.8), P('chair', 2.1, 1.8), P('chair', 2.8, 1.8), P('chair', 3.5, 1.8),
      P('presenter', 1.4, 1.8, { ch: '2', label: 'Panel 1' }), P('presenter', 2.1, 1.8, { ch: '3', label: 'Panel 2' }), P('presenter', 2.8, 1.8, { ch: '4', label: 'Panel 3' }), P('presenter', 3.5, 1.8, { ch: '5', label: 'Panel 4' }),
      P('steps', 0.6, 4.5), P('distro', 5.7, 0.3), P('pa', -0.7, 3.6), P('pa', 6.7, 3.6), P('foh', 3, 12),
    ],
    cables: [{ type: 'power', points: [[5.7, 0.3], [5, 2.4]], label: 'Lectern light' }, { type: 'multicore', points: [[5.7, 0.3], [6.4, 0.3], [6.4, 12], [3, 12]], label: 'To FOH', extra: 2 }],
  });
  return cleanStage({ stage: { w: 8, d: 6, h: 0.6 } });
}

if (typeof window !== 'undefined') Object.assign(window, { STAGE_ITEMS, ITEM_GROUPS, CABLE_TYPES, STAGE_SIZES, cleanStage, dist, runLength, cableNeeded, stockLength, fmtM, itemAt, cableSchedule, cableTotals, inputList, monitorList, powerList, placement, starterPlot });
