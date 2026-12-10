// Show Caller page: shows the script, listens, follows the place and fires cues.
import {parseScript} from './script.js';
import {Follower} from './follower.js';
import {oscFor, oscText, describe} from './x32.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

const SAMPLE = `// Example: replace with your own script. Lines starting // are notes to yourself.
@OFFSTAGE = CH 12
@BAND = DCA 2
[MUTE OFFSTAGE]

# ACT 1, SCENE 1: The kitchen
JOHN: I told you already, nobody is coming to dinner tonight.
MARY: Then why have you laid the table for six people?
JOHN: Habit, I suppose. Old habits die hard in this house.
[UNMUTE OFFSTAGE]
VOICE (offstage): Hello? Is anybody home? The door was open.
[MUTE OFFSTAGE]
MARY: (whispering) John, you said nobody was coming.
JOHN: I said nobody was invited. That is not the same thing at all.
[GO; NOTE Standby band]

# ACT 1, SCENE 2: The garden
MARY: The roses have never looked so tired.
JOHN: Neither have I, my love. Neither have I. [UNMUTE BAND]
`;

const store = {
  get: (k, d) => { try { const v = localStorage.getItem('showcaller.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => localStorage.setItem('showcaller.' + k, JSON.stringify(v)),
};

const app = {
  text: store.get('script', SAMPLE),
  settings: {goMode: 'SCENE', goStart: 1, lang: 'en-GB', deskHost: '', earlyUnmute: true, ...store.get('settings', {})},
  live: false,
  hold: false,
  listening: false,
  script: null,
  follower: null,
  wordEls: [], // span for each script word
  lineEls: [],
  shown: -1, // last word drawn as heard
  mics: {}, // last mute state sent to each named mic: 'open' | 'shut'
};

// ---------- Cue labels ----------

const short = {CH: 'Ch', AUX: 'Aux', FX: 'FX', BUS: 'Bus', MTX: 'Mtx', DCA: 'DCA', MG: 'Mute group', MAIN: 'Main LR', MONO: 'Mono'};
const targetText = (a) => `${short[a.target] || a.target}${a.n ? ' ' + a.n : ''}`;
const targetKey = (a) => `${a.target}${a.n || ''}`;

// What kind of cue this is, for its colour: GO wins, then mutes, then unmutes.
function cueKind(c) {
  const t = c.actions;
  if (t.some((a) => a.type === 'recall')) return 'go';
  if (t.some((a) => a.type === 'mute' && a.mute)) return 'mute';
  if (t.some((a) => a.type === 'mute')) return 'unmute';
  if (t.some((a) => a.type === 'osc')) return 'osc';
  return 'note';
}

// Short words for one action, e.g. {main: 'Unmute OFFSTAGE', sub: 'Ch 12'}.
function label(a) {
  if (a.type === 'mute') {
    const verb = a.target === 'MG' ? (a.mute ? 'Engage' : 'Release') : (a.mute ? 'Mute' : 'Unmute');
    return a.alias ? {main: `${verb} ${a.alias}`, sub: targetText(a)} : {main: `${verb} ${targetText(a)}`, sub: ''};
  }
  if (a.type === 'recall') {
    const what = {SCENE: 'Scene', CUE: 'Cue', SNIPPET: 'Snippet'}[a.what];
    return a.go ? {main: 'GO', sub: `${what} ${a.n}`} : {main: `${what} ${a.n}`, sub: ''};
  }
  if (a.type === 'note') return {main: a.text, sub: ''};
  return {main: 'OSC', sub: a.address};
}

// ---------- Script ----------

function loadScript({keepPlace = false} = {}) {
  const place = keepPlace && app.follower ? app.follower.position : -1;
  app.script = parseScript(app.text, app.settings);
  app.follower = new Follower(app.script);
  if (place >= 0) app.follower.moveTo(place, {manual: true});
  // Cues already behind the place stay quiet after an edit.
  app.script.cues.forEach((c, i) => { if (c.trigger <= app.follower.position && place >= 0) app.follower.state[i] = 'fired'; });
  renderScript();
  renderErrors();
  renderQuick();
  update();
}

function renderScript() {
  const view = $('#script-view');
  const {lines, cues} = app.script;
  app.wordEls = new Array(app.script.words.length);
  app.lineEls = [];
  app.shown = -1;
  if (!lines.length) { view.innerHTML = '<p class="empty">No script yet.<br>Paste one in under <b>Script &amp; settings</b>.</p>'; return; }
  view.innerHTML = lines.map((l, li) => {
    if (l.kind === 'heading') return `<h3 class="scene-head" data-line="${li}">${esc(l.text)}</h3>`;
    const body = l.parts.map((p) => {
      if (p.kind === 'word') return `<span class="w" data-w="${p.first}" data-last="${p.last}">${esc(p.text)}</span>`;
      if (p.kind === 'cue') return cueChip(cues[p.cue]);
      if (p.kind === 'direction') return `<i class="dir">${esc(p.text)}</i>`;
      return esc(p.text);
    }).join('');
    const m = (l.speaker || '').match(/^(.*?)\s*(\(.*\))?$/);
    const who = l.speaker ? `${esc(m[1])}${m[2] ? `<small>${esc(m[2].slice(1, -1))}</small>` : ''}` : '';
    return `<div class="sl${l.kind === 'cue' ? ' cue-row' : ''}" data-line="${li}"><div class="who">${who}</div><div class="txt">${body}</div></div>`;
  }).join('');
  view.querySelectorAll('.w').forEach((el) => {
    for (let i = Number(el.dataset.w); i <= Number(el.dataset.last); i++) app.wordEls[i] = el;
  });
  view.querySelectorAll('[data-line]').forEach((el) => { app.lineEls[Number(el.dataset.line)] = el; });
}

function cueChip(c) {
  const parts = c.actions.map(label);
  const text = parts.map((p) => `${esc(p.main)}${p.sub ? ` <span class="sub">${esc(p.sub)}</span>` : ''}`).join(' · ');
  const tip = `${c.actions.map(describe).join('; ')}. ${c.early ? 'Fires as soon as the line above starts. ' : ''}Click to fire now.`;
  return `<button class="cue k-${cueKind(c)}" data-cue="${c.id}" title="${esc(tip)}"><i class="dot"></i>${text}${c.early ? '<span class="early">line early</span>' : ''}</button>`;
}

function renderErrors() {
  const {errors, lines, cues} = app.script;
  $('#errors').innerHTML = errors.map((e) => `<li><b>Line ${e.line}</b>${esc(e.message)}</li>`).join('');
  const n = errors.length;
  $('[data-tab="script"]').innerHTML = `Script &amp; settings${n ? `<span class="count">${n}</span>` : ''}`;
  const spoken = lines.filter((l) => l.kind === 'line' && l.end > l.start).length;
  $('#script-summary').innerHTML = `${spoken} lines · ${cues.length} cues · ${n ? `<span class="amber">${n} to fix below</span>` : '<span class="ok">ready</span>'}`;
}

function renderQuick() {
  const names = Object.entries(app.script.aliases);
  if (!names.length) { $('#quick').innerHTML = '<p class="muted small">Name your mics at the top of the script, e.g. <code>@OFFSTAGE = CH 12</code>, to get buttons here.</p>'; return; }
  $('#quick').innerHTML = names.map(([name, t]) => {
    const st = app.mics[targetKey(t)];
    return `<div class="mic-row"><div><b>${esc(name)}</b><small>${esc(targetText(t))}${st ? `<span class="state ${st}">${st === 'open' ? 'ON' : 'MUTED'}</span>` : ''}</small></div>
    <div class="seg"><button class="open${st === 'open' ? ' active' : ''}" data-q="${esc(name)}" data-mute="0">Unmute</button><button class="shut${st === 'shut' ? ' active' : ''}" data-q="${esc(name)}" data-mute="1">Mute</button></div></div>`;
  }).join('');
}

// ---------- Following ----------

function update() {
  const f = app.follower;
  const pos = f.position;
  // Colour words heard so far (only the part that changed).
  const lo = Math.min(app.shown, pos), hi = Math.max(app.shown, pos);
  for (let i = Math.max(0, lo); i <= hi; i++) app.wordEls[i]?.classList.toggle('said', i <= pos);
  if (app.shown < 0 || pos < 0) app.wordEls.forEach((el, i) => el.classList.toggle('said', i <= pos));
  app.shown = pos;
  document.querySelectorAll('.w.now').forEach((el) => el.classList.remove('now'));
  if (pos >= 0) app.wordEls[pos]?.classList.add('now');
  document.querySelectorAll('.sl.current').forEach((el) => el.classList.remove('current'));
  const li = pos >= 0 ? app.script.words[pos].line : -1;
  const lineEl = app.lineEls[li];
  if (lineEl) {
    lineEl.classList.add('current');
    const view = $('#script-view');
    const top = lineEl.offsetTop - view.offsetTop;
    if (top < view.scrollTop + 40 || top > view.scrollTop + view.clientHeight * 0.55) view.scrollTo({top: top - view.clientHeight * 0.3, behavior: 'smooth'});
  }
  // Which scene the actors are in: the last heading at or before the place.
  const heads = app.script.lines.map((l, i) => [l, i]).filter(([l, i]) => l.kind === 'heading' && i <= Math.max(li, 0));
  $('#scene-now').textContent = heads.length ? heads[heads.length - 1][0].text : '';
  document.querySelectorAll('.cue[data-cue]').forEach((el) => {
    const s = f.state[Number(el.dataset.cue)];
    el.classList.toggle('fired', s === 'fired');
    el.classList.toggle('missed', s === 'missed');
  });
  const next = f.nextCue();
  if (next) {
    const ws = app.script.words;
    const when = next.trigger < 0 ? 'at the start of the show'
      : next.early ? `as soon as it hears “${ws.slice(next.trigger, next.trigger + 4).map((w) => w.w).join(' ')}…”`
      : `after “…${ws.slice(Math.max(0, next.trigger - 3), next.trigger + 1).map((w) => w.w).join(' ')}”`;
    const what = next.actions.map(label).map((p) => `<span>${esc(p.main)}${p.sub ? ` <small class="muted">${esc(p.sub)}</small>` : ''}</span>`).join('');
    $('#next-cue').className = `next-cue k-${cueKind(next)}`;
    $('#next-cue').innerHTML = `<div class="what">${what}</div><div class="when">${esc(when[0].toUpperCase() + when.slice(1))}${f.state[next.id] === 'missed' ? ' · <b class="amber">missed</b>' : ''}</div>`;
    const after = app.script.cues.filter((c) => c.id !== next.id && f.state[c.id] === 'pending' && c.trigger >= next.trigger).sort((a, b) => a.trigger - b.trigger)[0];
    $('#then-cue').textContent = after ? `Then: ${after.actions.map((a) => { const p = label(a); return p.sub ? `${p.main} (${p.sub})` : p.main; }).join(', ')}` : '';
  } else {
    $('#next-cue').className = 'next-cue';
    $('#next-cue').innerHTML = `<p class="done">${app.script.cues.length ? 'All cues done.' : 'No cues in the script yet.'}</p>`;
    $('#then-cue').textContent = '';
  }
  $('#fire-next').disabled = !next;
}

function handle(result) {
  for (const c of result.missed || []) log(`Missed (skipped ahead): ${c.actions.map(describe).join(' · ')}`, 'warn');
  for (const c of result.fire || []) {
    if (app.hold) { app.follower.state[c.id] = 'missed'; log(`Held, fire by hand: ${c.actions.map(describe).join(' · ')}`, 'warn'); continue; }
    fire(c, 'auto');
  }
  update();
}

function hear(text, isFinal) {
  $('#heard').textContent = text || 'Nothing yet';
  handle(app.follower.hear(text, isFinal));
}

// ---------- Sending ----------

async function fire(cue, how) {
  app.follower.markFired(cue.id);
  update();
  const notes = cue.actions.filter((a) => a.type === 'note');
  const send = cue.actions.filter((a) => a.type !== 'note');
  if (notes.length) flash(notes.map((n) => n.text).join(' · '), 'note');
  await sendActions(send, how === 'auto' ? 'Auto' : 'Manual');
}

async function sendActions(actions, how = '') {
  if (!actions.length) return;
  const text = actions.map(describe).join(' · ');
  const detail = actions.map((a) => oscText(oscFor(a))).join('  ');
  if (!app.live) { log(text, 'rehearsal', detail, `${how} · rehearsal`); return; }
  try {
    const r = await api('/api/send', {actions});
    log(text, 'sent', detail, `${how} · sent`);
    // Remember what each mic was last told, for the Mics panel.
    for (const a of actions) if (a.type === 'mute') app.mics[targetKey(a)] = (a.target === 'MG' ? !a.mute : a.mute) ? 'shut' : 'open';
    renderQuick();
    return r;
  } catch (e) {
    log(`Failed: ${text} (${e.message})`, 'error', detail);
    flash(`Desk command failed: ${e.message}`, 'error');
  }
}

async function api(path, body) {
  const res = await fetch(path, body ? {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)} : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function log(text, kind = 'info', detail = '', tag = '') {
  const li = document.createElement('li');
  li.className = kind;
  li.innerHTML = `<time>${new Date().toLocaleTimeString('en-GB')}</time><div>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${esc(text)}${detail ? `<span class="detail">${esc(detail)}</span>` : ''}</div>`;
  const list = $('#log');
  list.prepend(li);
  while (list.children.length > 200) list.lastChild.remove();
}

let flashTimer;
function flash(text, kind = '') {
  const el = $('#flash');
  el.textContent = text;
  el.className = `flash ${kind}`;
  el.hidden = false;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.hidden = true; }, kind === 'note' ? 8000 : 5000);
}

// ---------- Desk ----------

let desk = {connected: false};
async function checkDesk(host) {
  try {
    desk = host === undefined ? await api('/api/desk') : await api('/api/desk', {host});
  } catch (e) {
    desk = {connected: false, reason: e.message.includes('fetch') ? 'Show Caller server is not running (npm start)' : e.message};
  }
  const el = $('#desk-status');
  el.className = `desk ${desk.connected ? 'on' : 'off'}`;
  el.querySelector('span').textContent = desk.connected ? `${desk.model} · ${desk.name || desk.host}` : 'Desk not connected';
  el.title = desk.connected ? `${desk.host}, firmware ${desk.firmware || '?'}` : desk.reason || '';
  return desk;
}

async function setLive(on) {
  if (on && !app.live) {
    const d = await checkDesk();
    if (!d.connected && !confirm(`The desk is not answering (${d.reason || 'no reply'}).\n\nGo Live anyway? Commands will be tried but may not arrive.`)) return;
  }
  app.live = on;
  $('#mode-live').classList.toggle('on', on);
  $('#mode-rehearsal').classList.toggle('on', !on);
  $('#live-banner').hidden = !on;
  log(on ? 'Live: cues now go to the desk' : 'Rehearsal: nothing is sent to the desk', on ? 'warn' : 'info');
}

// ---------- Listening (Chrome's speech recognition) ----------

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, wakeLock = null;

function setListening(on) {
  if (on && !Recognition) { flash('This browser cannot listen. Use Google Chrome (or Microsoft Edge).', 'error'); return; }
  app.listening = on;
  $('#listen span').textContent = on ? 'Stop listening' : 'Start listening';
  $('#listen').classList.toggle('active', on);
  if (on) {
    const started = app.follower.start();
    handle(started);
    startRec();
    navigator.wakeLock?.request('screen').then((l) => { wakeLock = l; }).catch(() => {});
  } else {
    rec?.abort();
    rec = null;
    wakeLock?.release().catch(() => {});
    micState('Microphone off');
  }
}

function startRec() {
  rec = new Recognition();
  rec.lang = app.settings.lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.onstart = () => micState('Listening…', 'on');
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) hear(t, true);
      else interim += t;
    }
    if (interim) hear(interim, false);
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    const why = {'not-allowed': 'Microphone blocked: allow it in Chrome (padlock in the address bar)', 'audio-capture': 'No microphone found', network: 'No internet: Chrome needs it for speech recognition'}[e.error] || e.error;
    micState(why, 'error');
    log(`Listening problem: ${why}`, 'error');
    if (e.error === 'not-allowed' || e.error === 'audio-capture') setListening(false);
  };
  // Chrome stops listening every so often; start again straight away while we are meant to listen.
  rec.onend = () => { if (app.listening) setTimeout(() => app.listening && startRec(), 150); };
  try { rec.start(); } catch { /* already starting */ }
}

function micState(text, kind = '') {
  const el = $('#mic-state');
  el.textContent = text;
  el.className = `mic ${kind}`;
}

// ---------- Controls ----------

function moveLine(dir) {
  const f = app.follower;
  const lines = app.script.lines.filter((l) => l.kind === 'line' && l.end > l.start);
  const cur = lines.findIndex((l) => f.position < l.end);
  const target = dir > 0 ? lines[cur === -1 ? lines.length - 1 : cur + (f.position >= (lines[cur]?.end ?? 0) - 1 ? 1 : 0)] : lines[Math.max(0, (cur === -1 ? lines.length : cur) - 1)];
  if (!target) return;
  f.moveTo(dir > 0 ? target.end - 1 : target.start - 1, {manual: true});
  update();
}

function bind() {
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    document.querySelectorAll('.tab').forEach((t) => { t.hidden = t.id !== `tab-${b.dataset.tab}`; });
    if (b.dataset.tab === 'show') loadScript({keepPlace: true});
  }));

  $('#listen').onclick = () => setListening(!app.listening);
  $('#hold').onclick = () => toggleHold();
  $('#mode-live').onclick = () => setLive(true);
  $('#mode-rehearsal').onclick = () => setLive(false);
  $('#fire-next').onclick = () => fireNext();

  $('#script-view').addEventListener('click', (e) => {
    const chip = e.target.closest('.cue[data-cue]');
    if (chip) { fire(app.script.cues[Number(chip.dataset.cue)], 'manual'); return; }
    const w = e.target.closest('.w');
    if (w) { app.follower.moveTo(Number(w.dataset.last), {manual: true}); log(`Place set by hand: line ${app.script.lines[app.script.words[Number(w.dataset.w)].line].lineNo}`); update(); }
  });

  $('#quick').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-q]');
    if (!b) return;
    const t = app.script.aliases[b.dataset.q];
    sendActions([{type: 'mute', ...t, alias: b.dataset.q, mute: b.dataset.mute === '1'}], 'Quick: ');
  });

  $('#type-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#type-line').value.trim();
    if (v) hear(v, true);
    $('#type-line').value = '';
  });

  const ta = $('#script-text');
  ta.value = app.text;
  let t;
  ta.addEventListener('input', () => {
    app.text = ta.value;
    store.set('script', app.text);
    clearTimeout(t);
    t = setTimeout(() => { app.script = parseScript(app.text, app.settings); renderErrors(); }, 300);
  });
  $('#load-sample').onclick = () => { if (confirm('Replace the script with the example?')) { ta.value = app.text = SAMPLE; store.set('script', SAMPLE); loadScript(); } };
  $('#save-file').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([app.text], {type: 'text/plain'}));
    a.download = 'show-script.txt';
    a.click();
  };
  $('#load-file').onclick = () => $('#file-input').click();
  $('#file-input').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    ta.value = app.text = await file.text();
    store.set('script', app.text);
    loadScript();
  };

  const s = app.settings;
  $('#go-mode').value = s.goMode;
  $('#go-start').value = s.goStart;
  $('#lang').value = s.lang;
  $('#desk-host').value = s.deskHost;
  $('#early-unmute').checked = s.earlyUnmute;
  const saveSettings = () => {
    s.goMode = $('#go-mode').value;
    s.goStart = Math.max(0, Math.min(499, Number($('#go-start').value) || 0));
    s.lang = $('#lang').value;
    s.deskHost = $('#desk-host').value.trim();
    s.earlyUnmute = $('#early-unmute').checked;
    store.set('settings', s);
    app.script = parseScript(app.text, s);
    renderErrors();
  };
  ['#go-mode', '#go-start', '#lang', '#early-unmute'].forEach((sel) => $(sel).addEventListener('change', saveSettings));
  $('#desk-connect').onclick = async () => {
    saveSettings();
    const d = await checkDesk(s.deskHost);
    flash(d.connected ? `Connected to ${d.model} · ${d.name || d.host}` : d.reason || 'No reply from the desk', d.connected ? '' : 'error');
  };

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if ($('#tab-show').hidden) return;
    if (e.code === 'Space') { e.preventDefault(); fireNext(); }
    else if (e.key === 'Escape') toggleHold();
    else if (e.key === 'l' || e.key === 'L') setListening(!app.listening);
    else if (e.key === 'ArrowDown') { e.preventDefault(); moveLine(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveLine(-1); }
  });
}

function fireNext() {
  const next = app.follower.nextCue();
  if (next) fire(next, 'manual');
}

function toggleHold() {
  app.hold = !app.hold;
  $('#hold span').textContent = app.hold ? 'Auto cues held' : 'Auto cues on';
  $('#hold').classList.toggle('held', app.hold);
  $('#hold').setAttribute('aria-checked', String(!app.hold));
  log(app.hold ? 'Auto cues held: following only, fire by hand' : 'Auto cues back on');
}

bind();
loadScript();
checkDesk(app.settings.deskHost || undefined);
setInterval(() => { if (app.settings.deskHost) checkDesk(); }, 10000);
