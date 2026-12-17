// Reads a show script typed or pasted in plain text, with cues in square brackets:
//
//   @OFFSTAGE = CH 12            a name for a channel, used in cues below
//   # ACT 1, SCENE 1             a heading (not spoken)
//   JOHN: Who's at the door?     a spoken line; "JOHN:" is the speaker and is not spoken
//   [UNMUTE OFFSTAGE]            a cue: fires once the line before it has been heard
//   VOICE: It's only me. (Knocks.)   (stage directions in brackets are not spoken)
//   [MUTE OFFSTAGE]
//   JOHN: Come in then. [GO]      a cue mid-line fires once the words before it are heard
//
// The spoken words become one long list; each cue is pinned to a place in that list.

import {TARGETS, RECALLS} from './x32.js';

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const SPELLINGS = {ok: 'okay', alright: 'allright', mr: 'mister', mrs: 'missus', dr: 'doctor', st: 'saint', till: 'til', until: 'til'};

// Lower case, no punctuation or apostrophes, small numbers as words, so the script and what the
// speech recogniser writes compare like for like ("Don't" = "dont", "2" = "two").
export function normWord(w) {
  let s = String(w).toLowerCase().replace(/[’‘`]/g, "'").replace(/'/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  if (/^\d+$/.test(s) && Number(s) <= 20) s = NUMBER_WORDS[Number(s)];
  return SPELLINGS[s] || s;
}

export function words(text) {
  return String(text).split(/[\s—–-]+|\.{3}|…/).map(normWord).filter(Boolean);
}

const SPEAKER = /^\s*([A-Za-z][\w .'’&-]{0,30}?)\s*(\([^)]*\))?\s*:\s+/;

// Parses the whole script. Options: goMode 'SCENE' | 'CUE' (what [GO] recalls), goStart (number
// the first [GO] recalls). Each [GO] takes the next number, so a GO always recalls the same scene
// wherever the show is restarted from. [SCENE 5] recalls scene 5 and the next [GO] follows on at 6.
//
// earlyUnmute (on by default): an unmute placed after a line fires as soon as that line is
// recognised as started, not at its last word, so the mic is open well before the offstage line.
// Mutes, GOs and everything else still wait for the end of the line. Cues placed mid-line fire
// exactly where they are put.
export function parseScript(text, {goMode = 'SCENE', goStart = 1, earlyUnmute = true} = {}) {
  const aliases = {};
  const lines = [];
  const scriptWords = [];
  const cues = [];
  const errors = [];
  let goNext = goStart;
  const src = String(text || '').replace(/\r\n?/g, '\n').split('\n');

  // Aliases first, so a cue can use a name defined further down.
  src.forEach((raw, i) => {
    const m = raw.match(/^\s*@\s*([A-Za-z][\w-]*)\s*=\s*(.+?)\s*$/);
    if (!m) return;
    const target = parseTarget(m[2].trim().toUpperCase().split(/\s+/), {});
    if (target.error) errors.push({line: i + 1, message: `@${m[1]}: ${target.error}`});
    else aliases[m[1].toUpperCase()] = target;
  });

  src.forEach((raw, i) => {
    const lineNo = i + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || /^\s*@/.test(raw)) return;
    if (trimmed.startsWith('#')) {
      lines.push({kind: 'heading', text: trimmed.replace(/^#+\s*/, ''), lineNo, start: scriptWords.length, end: scriptWords.length});
      return;
    }
    let rest = trimmed;
    let speaker = '';
    const sm = rest.match(SPEAKER);
    if (sm && sm[1].trim().split(/\s+/).length <= 4) {
      speaker = sm[1].trim() + (sm[2] ? ' ' + sm[2] : '');
      rest = rest.slice(sm[0].length);
    }
    const line = {kind: 'line', speaker, parts: [], lineNo, start: scriptWords.length, end: 0};
    // Split into spoken text, (stage directions) and [cues], keeping their order.
    const re = /\[([^\]]*)\]|\(([^)]*)\)|([^[(]+)/g;
    let m;
    while ((m = re.exec(rest))) {
      if (m[1] !== undefined) {
        const cue = {id: cues.length, at: scriptWords.length, lineNo, raw: m[1].trim(), actions: []};
        // Actions are separated by ; or , (a NOTE keeps its commas).
        const pieces = m[1].split(';').flatMap((s) => (/^\s*(NOTE|OSC)\b/i.test(s) ? [s] : s.split(',')));
        let verb = '';
        for (const piece of pieces.map((s) => s.trim()).filter(Boolean)) {
          // "UNMUTE 3, 4, DCA 2" carries the UNMUTE on to the pieces after it.
          let parsed = parseAction(piece, aliases);
          if (parsed.error && verb) { const again = parseAction(`${verb} ${piece}`, aliases); if (!again.error) parsed = again; }
          if (!parsed.error) verb = parsed.type === 'mute' ? (parsed.mute ? 'MUTE' : 'UNMUTE') : '';
          if (parsed.error) { errors.push({line: lineNo, message: `[${piece}]: ${parsed.error}`}); continue; }
          if (parsed.type === 'go') {
            cue.actions.push({type: 'recall', what: goMode, n: goNext, go: true});
            goNext++;
          } else {
            cue.actions.push(parsed);
            if (parsed.type === 'recall' && parsed.what === goMode) goNext = parsed.n + 1;
          }
        }
        if (cue.actions.length) { cues.push(cue); line.parts.push({kind: 'cue', cue: cue.id}); }
      } else if (m[2] !== undefined) {
        line.parts.push({kind: 'direction', text: `(${m[2]})`});
      } else {
        // Keep the text's own spacing for display, with each word linked to its place in the list.
        for (const tok of m[3].split(/(\s+)/)) {
          const ws = words(tok);
          if (!ws.length) { if (tok) line.parts.push({kind: 'text', text: tok}); continue; }
          const first = scriptWords.length;
          for (const w of ws) scriptWords.push({w, line: lines.length});
          line.parts.push({kind: 'word', text: tok, first, last: scriptWords.length - 1});
        }
      }
    }
    line.end = scriptWords.length;
    // A line that is only a cue (no words, no speaker) is shown as a cue on its own row.
    if (line.end === line.start && !speaker && line.parts.every((p) => p.kind === 'cue' || (p.kind === 'text' && !p.text.trim()))) line.kind = 'cue';
    if (line.parts.length || speaker) lines.push(line);
  });

  for (const c of cues) c.trigger = c.at - 1; // index of the word that must be heard first
  const finalCues = earlyUnmute ? splitEarly(lines, cues) : cues;
  return {lines, words: scriptWords, cues: finalCues, aliases, errors};
}

const isUnmute = (a) => a.type === 'mute' && !a.mute;

// Moves unmutes that sit after a line to the start of that line, splitting a cue such as
// [GO; UNMUTE 12] into an early unmute and a GO at the end of the line. Renumbers the cues and
// keeps each line's cue chips pointing at them.
function splitEarly(lines, cues) {
  const spoken = lines.filter((l) => l.kind === 'line' && l.end > l.start);
  const out = [];
  const newIds = cues.map((c) => {
    // The line this cue comes straight after: one ending exactly where the cue sits.
    // Not across a scene change: a GO or recall between that line and this cue keeps the unmute where it is.
    const crossesGo = cues.some((o) => o.id < c.id && o.at === c.at && o.actions.some((a) => a.type === 'recall'));
    const before = c.at > 0 && !crossesGo && spoken.find((l) => l.end === c.at);
    const early = before ? c.actions.filter(isUnmute) : [];
    const parts = early.length && early.length < c.actions.length
      ? [{...c, actions: early}, {...c, actions: c.actions.filter((a) => !isUnmute(a))}]
      : [c];
    return parts.map((part) => {
      const cue = {...part, id: out.length};
      if (early.length && part.actions.every(isUnmute)) { cue.trigger = before.start; cue.early = true; }
      out.push(cue);
      return cue.id;
    });
  });
  for (const l of lines) if (l.parts) l.parts = l.parts.flatMap((p) => (p.kind === 'cue' ? newIds[p.cue].map((id) => ({kind: 'cue', cue: id})) : [p]));
  return out;
}

// One cue action, e.g. "UNMUTE 12", "MUTE OFFSTAGE", "GO", "SCENE 4", "NOTE Standby LX 5",
// "OSC /ch/01/mix/fader 0.75".
export function parseAction(text, aliases = {}) {
  const t = text.trim();
  const up = t.toUpperCase().split(/\s+/);
  const verb = up[0];
  if (verb === 'NOTE') return {type: 'note', text: t.slice(4).trim()};
  if (verb === 'GO' && up.length === 1) return {type: 'go'};
  if (verb === 'MUTE' || verb === 'UNMUTE') {
    const target = parseTarget(up.slice(1), aliases);
    if (target.error) return target;
    return {type: 'mute', ...target, mute: verb === 'MUTE'};
  }
  if (RECALLS[verb]) {
    const n = Number(up[1]);
    const r = RECALLS[verb];
    if (up.length !== 2 || !Number.isInteger(n) || n < r.min || n > r.max) return {error: `${r.label} number should be ${r.min} to ${r.max}`};
    return {type: 'recall', what: verb, n};
  }
  if (verb === 'OSC') {
    const parts = t.split(/\s+/).slice(1);
    const address = parts.shift();
    if (!address || !address.startsWith('/')) return {error: 'OSC needs an address starting with /'};
    const args = parts.map((p) => {
      if (/^".*"$/.test(p)) return {type: 's', value: p.slice(1, -1)};
      if (/^-?\d+$/.test(p)) return {type: 'i', value: Number(p)};
      if (/^-?\d*\.\d+$/.test(p)) return {type: 'f', value: Number(p)};
      return {type: 's', value: p};
    });
    return {type: 'osc', address, args};
  }
  return {error: 'not a cue I know. Try UNMUTE 12, MUTE 12, GO, SCENE 4, CUE 7, NOTE text or OSC /address value'};
}

// "12", "CH 12", "DCA 2", "MAIN", "MG 1", or an alias name.
function parseTarget(up, aliases) {
  if (!up.length || !up[0]) return {error: 'say what to mute, e.g. 12 or CH 12 or DCA 2'};
  if (up.length === 1 && aliases[up[0]]) return {...aliases[up[0]], alias: up[0]};
  if (/^\d+$/.test(up[0])) up = ['CH', ...up];
  let [kind, num] = up;
  if (kind === 'CHANNEL') kind = 'CH';
  if (kind === 'MUTEGROUP') kind = 'MG';
  const t = TARGETS[kind];
  if (!t) return {error: `"${up.join(' ')}" is not a channel, a known name (@NAME = CH 12), or one of ${Object.keys(TARGETS).join(', ')}`};
  if (!t.max) return up.length === 1 ? {target: kind} : {error: `${t.label} takes no number`};
  const n = Number(num);
  if (up.length !== 2 || !Number.isInteger(n) || n < 1 || n > t.max) return {error: `${t.label} number should be 1 to ${t.max}`};
  return {target: kind, n};
}
