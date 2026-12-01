// Show designer: lighting rigs (exported as a QLC+ workspace) and mixing desk channel lists
// (exported as a channel sheet, CSV, or an X32/M32 scene). Shared by the server (AI checks) and the browser.

// ---------- Lighting ----------
// Fixture types and their DMX channel order. Anything else can be entered as a custom channel list.
export const FIXTURE_TYPES = {
  par_rgbw: { label: 'LED PAR, RGBW (4 ch)', channels: ['Red', 'Green', 'Blue', 'White'], beam: 'wash' },
  par_rgb: { label: 'LED PAR, RGB (3 ch)', channels: ['Red', 'Green', 'Blue'], beam: 'wash' },
  par_dim: { label: 'LED PAR, Dim RGBW Strobe (6 ch)', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe'], beam: 'wash' },
  batten: { label: 'LED batten, RGB (3 ch)', channels: ['Red', 'Green', 'Blue'], beam: 'batten' },
  wash: { label: 'Moving head wash (9 ch)', channels: ['Pan', 'Tilt', 'Speed', 'Dimmer', 'Strobe', 'Red', 'Green', 'Blue', 'White'], beam: 'mover' },
  spot: { label: 'Moving head spot (6 ch)', channels: ['Pan', 'Tilt', 'Dimmer', 'Strobe', 'Colour wheel', 'Gobo'], beam: 'spot' },
  strobe: { label: 'Strobe (2 ch)', channels: ['Dimmer', 'Strobe'], beam: 'strobe' },
  dimmer: { label: 'Generic dimmer / tungsten (1 ch)', channels: ['Dimmer'], beam: 'wash' },
  blinder: { label: 'Blinder (1 ch)', channels: ['Dimmer'], beam: 'blinder' },
  hazer: { label: 'Hazer (2 ch)', channels: ['Haze', 'Fan'], beam: 'haze' },
  custom: { label: 'Custom (type the channel list)', channels: [], beam: 'wash' },
};
export const LIGHT_POSITIONS = ['Front truss', 'Mid truss', 'Back truss', 'Side left', 'Side right', 'Floor', 'Audience'];
const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (n, lo, hi, d = lo) => (Number.isFinite(Number(n)) && n !== '' && n !== null ? Math.min(hi, Math.max(lo, Number(n))) : d);
const text = (s, max = 80) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

export function fixtureChannels(f) {
  if (f?.type === 'custom' || !FIXTURE_TYPES[f?.type]) return (Array.isArray(f?.channels) ? f.channels : []).map((c) => text(c, 30)).filter(Boolean).slice(0, 64);
  return FIXTURE_TYPES[f.type].channels;
}
export const defaultLook = () => ({ dim: 0, colour: '#ffffff', strobe: 0, pan: 0, tilt: 50 });
export function cleanLook(l) {
  return { dim: Math.round(clamp(l?.dim, 0, 100, 0)), colour: HEX.test(l?.colour || '') ? l.colour.toLowerCase() : '#ffffff', strobe: Math.round(clamp(l?.strobe, 0, 100, 0)), pan: Math.round(clamp(l?.pan, -100, 100, 0)), tilt: Math.round(clamp(l?.tilt, 0, 100, 50)) };
}
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

// DMX value (0-255) for one channel of a fixture showing a look. Names are matched loosely, so custom
// channel lists using the usual words (Dimmer, Red, Pan, ...) work too; anything unknown stays at 0.
export function channelValue(name, look, hasDimmer) {
  const n = String(name).toLowerCase(), l = cleanLook(look);
  const [r, g, b] = rgb(l.colour), level = hasDimmer ? 1 : l.dim / 100;
  const v = (x) => Math.round(Math.min(255, Math.max(0, x)));
  if (/fine/.test(n)) return 0;
  if (/^(dimmer|intensity|master|dim)\b/.test(n)) return v((l.dim * 255) / 100);
  if (/^(red|r)$/.test(n)) return v(r * level);
  if (/^(green|g)$/.test(n)) return v(g * level);
  if (/^(blue|b)$/.test(n)) return v(b * level);
  if (/^(white|w)$/.test(n)) return v(Math.min(r, g, b) * level);
  if (/^amber/.test(n)) return v(Math.max(0, Math.min(r, g * 2) - b) * 0.5 * level);
  if (/strobe|shutter/.test(n)) return l.strobe ? v(10 + l.strobe * 2.45) : 0;
  if (/^pan/.test(n)) return v(128 + l.pan * 1.27);
  if (/^tilt/.test(n)) return v((l.tilt * 255) / 100);
  if (/haze|fog|fan|output/.test(n)) return v((l.dim * 255) / 100);
  return 0;
}
export function fixtureValues(f, look) {
  const ch = fixtureChannels(f), hasDimmer = ch.some((c) => /^(dimmer|intensity|master|dim)\b/i.test(c));
  return ch.map((c) => channelValue(c, look || defaultLook(), hasDimmer));
}

export function cleanLighting(d) {
  const fixtures = (Array.isArray(d?.fixtures) ? d.fixtures : []).slice(0, 200).map((f, i) => {
    const type = FIXTURE_TYPES[f?.type] ? f.type : 'par_rgbw';
    const out = { id: Number.isSafeInteger(f?.id) ? f.id : i + 1, name: text(f?.name, 40) || 'Fixture ' + (i + 1), type, universe: Math.round(clamp(f?.universe, 1, 16, 1)), address: Math.round(clamp(f?.address, 1, 512, 1)), position: text(f?.position, 30) || 'Front truss', x: clamp(f?.x, 0, 100, 50), y: clamp(f?.y, 0, 100, 15) };
    if (type === 'custom') out.channels = fixtureChannels({ type, channels: f?.channels });
    return out;
  });
  const ids = new Set(fixtures.map((f) => f.id));
  const scenes = (Array.isArray(d?.scenes) ? d.scenes : []).slice(0, 200).map((s, i) => ({
    id: Number.isSafeInteger(s?.id) ? s.id : i + 1,
    name: text(s?.name, 40) || 'Look ' + (i + 1),
    looks: Object.fromEntries(Object.entries(s?.looks && typeof s.looks === 'object' ? s.looks : {}).filter(([k]) => ids.has(Number(k))).map(([k, l]) => [k, cleanLook(l)])),
  }));
  const sceneIds = new Set(scenes.map((s) => s.id));
  const chases = (Array.isArray(d?.chases) ? d.chases : []).slice(0, 100).map((c, i) => ({
    id: Number.isSafeInteger(c?.id) ? c.id : i + 1,
    name: text(c?.name, 40) || 'Chase ' + (i + 1),
    steps: (Array.isArray(c?.steps) ? c.steps : []).filter((s) => sceneIds.has(Number(s?.scene))).slice(0, 200).map((s) => ({ scene: Number(s.scene), fade: Math.round(clamp(s.fade, 0, 600000, 0)), hold: Math.round(clamp(s.hold, 0, 600000, 1000)) })),
  }));
  return { fixtures, scenes, chases };
}

// Fixtures whose DMX channels go past 512 or overlap another fixture's.
export function patchProblems(fixtures) {
  const out = [], used = new Map();
  for (const f of fixtures) {
    const n = fixtureChannels(f).length;
    if (!n) { out.push(f.name + ' has no channels'); continue; }
    if (f.address + n - 1 > 512) out.push(`${f.name} runs past channel 512 (address ${f.address}, ${n} channels)`);
    for (let c = f.address; c < f.address + n && c <= 512; c++) {
      const k = f.universe + ':' + c;
      if (used.has(k) && used.get(k) !== f.name) { out.push(`${f.name} overlaps ${used.get(k)} at U${f.universe}.${c}`); break; }
      used.set(k, f.name);
    }
  }
  return out;
}
// Next free start address in a universe for a fixture with n channels.
export function nextAddress(fixtures, universe, n) {
  let end = 0;
  for (const f of fixtures) if (f.universe === universe) end = Math.max(end, f.address + fixtureChannels(f).length - 1);
  return end + n <= 512 ? end + 1 : 1;
}

const xml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
// QLC+ workspace (.qxw). Every fixture is patched as a QLC+ "Generic" fixture with the same channel
// count, so the file opens without needing fixture definitions installed; the DMX values match the
// channel order of the real fixture. Looks become Scenes, chases become Chasers, and the Virtual
// Console gets a button for each.
export function qlcWorkspace(design) {
  const d = cleanLighting(design), name = text(design?.name, 60) || 'HD Events show';
  const fx = d.fixtures.filter((f) => fixtureChannels(f).length && f.address + fixtureChannels(f).length - 1 <= 512);
  const fid = new Map(fx.map((f, i) => [f.id, i]));
  const universes = [...new Set(fx.map((f) => f.universe))].sort((a, b) => a - b);
  if (!universes.length) universes.push(1);
  const L = [];
  L.push('<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE Workspace>', '<Workspace xmlns="http://www.qlcplus.org/Workspace" CurrentWindow="VirtualConsole">');
  L.push(' <Creator>', '  <Name>Q Light Controller Plus</Name>', '  <Version>4.12.7</Version>', '  <Author>HD Events HQ</Author>', ' </Creator>');
  L.push(' <Engine>', '  <InputOutputMap>', '   <BeatGenerator BeatType="Disabled" BPM="0"/>');
  for (let u = 1; u <= Math.max(...universes); u++) L.push(`   <Universe Name="Universe ${u}" ID="${u - 1}"/>`);
  L.push('  </InputOutputMap>');
  for (const f of fx) {
    const n = fixtureChannels(f).length;
    L.push('  <Fixture>', '   <Manufacturer>Generic</Manufacturer>', '   <Model>Generic</Model>', `   <Mode>${n} Channel</Mode>`, `   <ID>${fid.get(f.id)}</ID>`, `   <Name>${xml(f.name)}</Name>`, `   <Universe>${f.universe - 1}</Universe>`, `   <Address>${f.address - 1}</Address>`, `   <Channels>${n}</Channels>`, '  </Fixture>');
  }
  let nextId = 0;
  const sceneFn = new Map(), buttons = [];
  for (const s of d.scenes) {
    const id = nextId++;
    sceneFn.set(s.id, id);
    buttons.push([s.name, id]);
    L.push(`  <Function ID="${id}" Type="Scene" Name="${xml(s.name)}">`, '   <Speed FadeIn="0" FadeOut="0" Duration="0"/>');
    for (const f of fx) {
      const vals = fixtureValues(f, s.looks[f.id]);
      L.push(`   <FixtureVal ID="${fid.get(f.id)}">${vals.map((v, c) => c + ',' + v).join(',')}</FixtureVal>`);
    }
    L.push('  </Function>');
  }
  for (const c of d.chases) {
    if (!c.steps.length) continue;
    const id = nextId++;
    buttons.push([c.name, id]);
    L.push(`  <Function ID="${id}" Type="Chaser" Name="${xml(c.name)}">`, '   <Speed FadeIn="0" FadeOut="0" Duration="0"/>', '   <Direction>Forward</Direction>', '   <RunOrder>Loop</RunOrder>', '   <SpeedModes FadeIn="PerStep" FadeOut="PerStep" Duration="PerStep"/>');
    c.steps.forEach((s, i) => L.push(`   <Step Number="${i}" FadeIn="${s.fade}" Hold="${s.hold}" FadeOut="0">${sceneFn.get(s.scene)}</Step>`));
    L.push('  </Function>');
  }
  L.push(' </Engine>');
  const look = (pad) => [`${pad}<Appearance>`, `${pad} <FrameStyle>None</FrameStyle>`, `${pad} <ForegroundColor>Default</ForegroundColor>`, `${pad} <BackgroundColor>Default</BackgroundColor>`, `${pad} <BackgroundImage>None</BackgroundImage>`, `${pad} <Font>Default</Font>`, `${pad}</Appearance>`];
  L.push(' <VirtualConsole>', '  <Frame Caption="">', ...look('   '));
  buttons.forEach(([label, fn], i) => {
    L.push(`   <Button Caption="${xml(label)}" ID="${i}" Icon="">`, `    <WindowState Visible="False" X="${10 + (i % 8) * 130}" Y="${10 + Math.floor(i / 8) * 80}" Width="120" Height="70"/>`, ...look('    '), `    <Function ID="${fn}"/>`, '    <Action>Toggle</Action>', '    <Intensity Adjust="False">100</Intensity>', '   </Button>');
  });
  L.push('  </Frame>', '  <Properties>', '   <Size Width="1920" Height="1080"/>', '   <GrandMaster ChannelMode="Intensity" ValueMode="Reduce" SliderMode="Normal"/>', '  </Properties>', ' </VirtualConsole>');
  L.push(' <SimpleDesk>', '  <Engine/>', ' </SimpleDesk>', '</Workspace>', '');
  return { name: name.replace(/[^\w .-]+/g, '').trim() + '.qxw', text: L.join('\n') };
}

// ---------- Mixing desks ----------
export const DESKS = {
  SQ5: { label: 'Allen & Heath SQ-5', inputs: 48, mixes: 12 },
  SQ6: { label: 'Allen & Heath SQ-6', inputs: 48, mixes: 12 },
  SQ7: { label: 'Allen & Heath SQ-7', inputs: 48, mixes: 12 },
  QU5: { label: 'Allen & Heath Qu-5', inputs: 38, mixes: 12 },
  AVANTIS: { label: 'Allen & Heath Avantis', inputs: 64, mixes: 42 },
  QU16: { label: 'Allen & Heath Qu-16', inputs: 16, mixes: 10 },
  QU24: { label: 'Allen & Heath Qu-24', inputs: 24, mixes: 10 },
  CQ20B: { label: 'Allen & Heath CQ-20B', inputs: 16, mixes: 6 },
  QL5: { label: 'Yamaha QL5', inputs: 72, mixes: 16 },
  CL5: { label: 'Yamaha CL5', inputs: 80, mixes: 24 },
  DM7: { label: 'Yamaha DM7', inputs: 120, mixes: 48 },
  X32: { label: 'Behringer X32', inputs: 32, mixes: 16, scene: true },
  M32: { label: 'Midas M32', inputs: 32, mixes: 16, scene: true },
  WING: { label: 'Behringer Wing', inputs: 48, mixes: 16 },
  OTHER: { label: 'Other desk', inputs: 64, mixes: 24 },
};
// Channel colours, named as most desks name them. Code is the X32/M32 scene file code.
export const DESK_COLOURS = { off: ['Off', '#3a3d4a', 'OFF'], red: ['Red', '#e5484d', 'RD'], green: ['Green', '#46a758', 'GN'], yellow: ['Yellow', '#f5d90a', 'YE'], blue: ['Blue', '#3e63dd', 'BL'], purple: ['Purple', '#8e4ec6', 'MG'], cyan: ['Light blue', '#3fc6e0', 'CY'], white: ['White', '#eeeeee', 'WH'] };
export const MIX_TYPES = ['Aux', 'Group', 'FX', 'Matrix', 'Main'];

// A show sheet: inputs, outputs (aux/mix sends to wedges, IEMs, PA), matrix sends and groups/buses.
export const SHEET_SIZES = { channels: 48, outputs: 16, matrices: 6, groups: 8 };
export const SHEET_MAX = { outputs: 64, matrices: 16, groups: 32 };
const slot = (x) => ({ name: text(x?.name, 24), feeds: text(x?.feeds, 40), notes: text(x?.notes, 120) });
const list = (a, max) => (Array.isArray(a) ? a : []).slice(0, max).map(slot);
export function cleanMixer(d) {
  const desk = DESKS[d?.desk] ? d.desk : 'SQ5', max = DESKS[desk].inputs;
  const channels = (Array.isArray(d?.channels) ? d.channels : []).slice(0, max).map((c) => ({
    name: text(c?.name, 24), source: text(c?.source, 30), mic: text(c?.mic, 40), stand: text(c?.stand, 30), colour: DESK_COLOURS[c?.colour] ? c.colour : 'off', phantom: c?.phantom === true, group: text(c?.group, 24), notes: text(c?.notes, 120),
  }));
  let { outputs, matrices, groups } = d || {};
  // Earlier desk setups (and some AI answers) have one "mixes" list: sort it into the sections.
  if (!Array.isArray(outputs) && !Array.isArray(matrices) && !Array.isArray(groups) && Array.isArray(d?.mixes)) {
    const m = d.mixes.filter((x) => x && typeof x === 'object');
    outputs = m.filter((x) => !['Matrix', 'Group'].includes(x.type)).map((x) => ({ ...x, feeds: x.feeds || (x.type === 'FX' ? 'FX send' : x.type === 'Main' ? 'Main PA' : '') }));
    matrices = m.filter((x) => x.type === 'Matrix');
    groups = m.filter((x) => x.type === 'Group');
  }
  return { desk, channels, outputs: list(outputs, SHEET_MAX.outputs), matrices: list(matrices, SHEET_MAX.matrices), groups: list(groups, SHEET_MAX.groups) };
}
// Pad a show sheet to its standard size (48 / 16 / 6 / 8, or fewer inputs if the desk has fewer).
export function padSheet(d) {
  const m = cleanMixer(d), n = Math.min(SHEET_SIZES.channels, DESKS[m.desk].inputs);
  const pad = (a, size, blank) => [...a, ...Array.from({ length: Math.max(0, size - a.length) }, blank)];
  return {
    ...m,
    channels: pad(m.channels, n, () => ({ name: '', source: '', mic: '', stand: '', colour: 'off', phantom: false, group: '', notes: '' })),
    outputs: pad(m.outputs, SHEET_SIZES.outputs, () => slot()),
    matrices: pad(m.matrices, SHEET_SIZES.matrices, () => slot()),
    groups: pad(m.groups, SHEET_SIZES.groups, () => slot()),
  };
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s; };
export function mixerCsv(design) {
  const d = cleanMixer(design);
  const rows = [['Ch', 'Name', 'Mic / DI', 'Stand', '48V', 'Source', 'Colour', 'Group', 'Notes'], ...d.channels.map((c, i) => [i + 1, c.name, c.mic, c.stand, c.phantom ? 'Yes' : '', c.source, DESK_COLOURS[c.colour][0], c.group, c.notes])];
  for (const [title, key] of [['Output', 'outputs'], ['Matrix', 'matrices'], ['Group / bus', 'groups']])
    if (d[key].length) rows.push([], [title, 'Name', key === 'groups' ? 'Contains' : 'Feeds', 'Notes'], ...d[key].map((x, i) => [i + 1, x.name, x.feeds, x.notes]));
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
// X32 / M32 scene (.scn): channel names, colours, input sources and phantom power. Load it with
// X32-Edit or M32-Edit, or from a USB stick on the desk (Scenes > Import). Gains start at 0 dB.
export function x32Scene(design) {
  const d = cleanMixer(design), name = text(design?.name, 30) || 'HD Events';
  const q = (s) => '"' + String(s).replace(/"/g, "'") + '"';
  const L = [`#4.0# ${q(name)} ${q('Made in HD Events HQ')} %000000000 1`];
  d.channels.slice(0, 32).forEach((c, i) => {
    const nn = String(i + 1).padStart(2, '0'), src = Number(/(\d+)\s*$/.exec(c.source)?.[1]) || i + 1;
    L.push(`/ch/${nn}/config ${q(c.name.slice(0, 12))} 1 ${DESK_COLOURS[c.colour][2]} ${Math.min(64, Math.max(1, src))}`);
  });
  d.channels.slice(0, 32).forEach((c, i) => L.push(`/headamp/${String(i).padStart(3, '0')} +0.0 ${c.phantom ? 'ON' : 'OFF'}`));
  d.outputs.slice(0, 16).forEach((m, i) => L.push(`/bus/${String(i + 1).padStart(2, '0')}/config ${q(m.name.slice(0, 12))} 1 OFF`));
  d.matrices.slice(0, 6).forEach((m, i) => L.push(`/mtx/${String(i + 1).padStart(2, '0')}/config ${q(m.name.slice(0, 12))} 1 OFF`));
  return { name: name.replace(/[^\w .-]+/g, '').trim() + '.scn', text: L.join('\n') + '\n' };
}

if (typeof window !== 'undefined') Object.assign(window, { FIXTURE_TYPES, LIGHT_POSITIONS, fixtureChannels, defaultLook, cleanLook, channelValue, fixtureValues, cleanLighting, patchProblems, nextAddress, qlcWorkspace, DESKS, DESK_COLOURS, MIX_TYPES, cleanMixer, padSheet, SHEET_SIZES, SHEET_MAX, mixerCsv, x32Scene });
