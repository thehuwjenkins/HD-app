// Works out where in the script the actors are from what the speech recogniser hears.
//
// The last few words heard are lined up against the script just ahead of the current place,
// allowing for missed, extra and misheard words. The place only moves forward, and the further
// ahead a match is, the stronger it has to be, so a stray "and the" never jumps a page.

import {normWord} from './script.js';

const COMMON = new Set(('a an and are as at be but by for from had has have he her him his i if in into is it its ' +
  'me my no not of oh on or our she so that the their them then there they this to too up us was we were what ' +
  'when who will with yes you your well just do dont im its thats').split(' '));

export const DEFAULTS = {
  heardWords: 12, // how many of the latest heard words to line up
  lookBehind: 4, // words before the current place that may be matched again
  lookAhead: 150, // furthest ahead (in words) the follower will look
  bigJump: 40, // a move further than this does not fire the cues it passes; they are marked missed
};

const weight = (w) => (COMMON.has(w) || w.length <= 2 ? 0.3 : 1);

// How alike two words are: 1 the same, 0.6 nearly (a letter or two out), otherwise a penalty.
export function similarity(a, b) {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4) {
    if (a.replace(/s$/, '') === b.replace(/s$/, '')) return 0.8;
    const d = editDistance(a, b, 2);
    if (d <= 1 || (d <= 2 && Math.min(a.length, b.length) >= 7)) return 0.6;
  }
  return -0.5;
}

function editDistance(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

const GAP = 0.45;

// Lines up heard words (already normalised) against script words [lo, hi). Returns the best place
// for the last heard word, as {index, score, matched}, or null. The alignment must reach the most
// recent words heard, though it may leave a garbled last word or two unmatched at a small cost.
export function align(scriptWords, heard, lo, hi) {
  const n = heard.length;
  const m = hi - lo;
  if (!n || m <= 0) return null;
  let prev = new Float64Array(m + 1);
  let prevHits = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    const cur = new Float64Array(m + 1);
    const hits = new Int32Array(m + 1);
    const h = heard[i - 1];
    for (let j = 1; j <= m; j++) {
      const w = scriptWords[lo + j - 1];
      const sim = similarity(h, w);
      const diag = prev[j - 1] + (sim > 0 ? sim * weight(w) : sim);
      const up = prev[j] - GAP; // a heard word that is not in the script
      const left = cur[j - 1] - GAP; // a script word that was not heard
      let best = 0, hit = 0;
      if (diag > best) { best = diag; hit = prevHits[j - 1] + (sim > 0 ? 1 : 0); }
      if (up > best) { best = up; hit = prevHits[j]; }
      if (left > best) { best = left; hit = hits[j - 1]; }
      cur[j] = best;
      hits[j] = hit;
    }
    prev = cur;
    prevHits = hits;
  }
  let best = null;
  for (let j = 1; j <= m; j++) {
    if (prev[j] <= 0) continue;
    // End only on a script word that matches one of the last three words heard (the very last
    // word may be garbled or still being recognised), never on a skipped word.
    const w = scriptWords[lo + j - 1];
    if (!heard.slice(-3).some((h) => similarity(h, w) > 0)) continue;
    if (!best || prev[j] > best.score) best = {index: lo + j - 1, score: prev[j], matched: prevHits[j]};
  }
  return best;
}

// How strong a match must be to move this far ahead.
export function needed(distance) {
  if (distance <= 12) return 1.6;
  if (distance <= 40) return 3;
  return 4.5;
}

export class Follower {
  constructor(script, options = {}) {
    this.words = script.words.map((x) => x.w);
    this.cues = script.cues;
    this.opts = {...DEFAULTS, ...options};
    this.position = -1; // index of the last script word heard
    this.state = script.cues.map(() => 'pending'); // pending | fired | missed
    this.finalHeard = []; // words from finished phrases, most recent last
  }

  // Feed in what the recogniser has. `text` is the phrase in progress (or a finished phrase when
  // isFinal). Returns {moved, from, to, fire: [cue], missed: [cue]}.
  hear(text, isFinal = false) {
    const fresh = String(text).split(/\s+/).map(normWord).filter(Boolean);
    const recent = [...this.finalHeard, ...fresh].slice(-this.opts.heardWords);
    if (isFinal) this.finalHeard = recent.slice();
    let to = this.locate(recent);
    // The speaker paused one word short of a cue: the recogniser often drops the last word of a
    // line, so treat the line as finished rather than wait for the next actor to speak.
    if (isFinal && to >= 0 && to === this.position && this.cues.some((c, i) => this.state[i] === 'pending' && !c.early && c.trigger === to + 1)) to += 1;
    return this.moveTo(to);
  }

  // Best place for these heard words, or the current place if nothing is convincing.
  locate(recent) {
    if (!recent.length) return this.position;
    const lo = Math.max(0, this.position - this.opts.lookBehind);
    const hi = Math.min(this.words.length, this.position + 1 + this.opts.lookAhead);
    // Try nearby first, then further: a close match beats a slightly better distant one.
    for (const reach of [16, 45, hi - this.position]) {
      const found = align(this.words, recent, lo, Math.min(hi, this.position + 1 + reach));
      if (!found || found.index <= this.position) {
        if (found && found.score >= needed(1) && reach === 16) return this.position; // still on the same words
        continue;
      }
      const distance = found.index - this.position;
      if (found.score >= needed(distance) && found.matched >= 2) return found.index;
      if (distance <= 2 && found.score >= 1 && found.matched >= 1) return found.index;
    }
    return this.position;
  }

  // Moves the place (forward only, unless `manual`), and says which cues to fire or mark missed.
  moveTo(index, {manual = false} = {}) {
    const from = this.position;
    const to = Math.max(-1, Math.min(this.words.length - 1, index));
    const out = {moved: to !== from, from, to, fire: [], missed: []};
    if (to === from) return out;
    if (to < from && !manual) return {...out, moved: false, to: from};
    this.position = to;
    if (manual) {
      // Jumping by hand: cues ahead of the new place are ready again; nothing fires by itself.
      this.cues.forEach((c, i) => { if (c.trigger > to) this.state[i] = 'pending'; });
      this.finalHeard = [];
      return out;
    }
    const passed = this.cues.filter((c, i) => this.state[i] === 'pending' && c.trigger <= to).sort((a, b) => a.trigger - b.trigger);
    const jumped = to - from > this.opts.bigJump;
    for (const c of passed) {
      // A cue just behind a big jump still fires: the jump happened because its line was heard.
      if (jumped && c.trigger < to - 12) { this.state[c.id] = 'missed'; out.missed.push(c); }
      else { this.state[c.id] = 'fired'; out.fire.push(c); }
    }
    return out;
  }

  // Cues pinned before the first word (e.g. a starting [MUTE OFFSTAGE]) fire when the show starts.
  start() {
    const out = {fire: [], missed: []};
    this.cues.forEach((c, i) => { if (c.trigger <= this.position && this.state[i] === 'pending') { this.state[i] = 'fired'; out.fire.push(c); } });
    return out;
  }

  // The cue Space fires: the first one not yet fired that is ahead, or only just behind (held or
  // missed a moment ago). Cues far behind after a big jump are left for clicking by hand.
  nextCue() {
    const near = this.position - 12;
    let best = null;
    this.cues.forEach((c, i) => { if (this.state[i] !== 'fired' && c.trigger >= near && (!best || c.trigger < best.trigger)) best = c; });
    return best;
  }

  markFired(id) { this.state[id] = 'fired'; }
}
