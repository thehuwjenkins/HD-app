import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScript, words} from '../public/script.js';
import {Follower} from '../public/follower.js';

const SCRIPT = `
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
[GO]
# ACT 1, SCENE 2: The garden
MARY: The roses have never looked so tired.
JOHN: Neither have I, my love. Neither have I.
`;

// Feeds heard words in small bursts, the way interim speech results arrive.
function speak(f, text, {chunk = 3} = {}) {
  const ws = text.split(/\s+/).filter(Boolean);
  const fired = [], missed = [];
  for (let i = chunk; i < ws.length + chunk; i += chunk) {
    const r = f.hear(ws.slice(0, Math.min(i, ws.length)).join(' '), false);
    fired.push(...r.fire); missed.push(...r.missed);
  }
  const r = f.hear(text, true);
  fired.push(...r.fire); missed.push(...r.missed);
  return {fired, missed};
}

const describeCues = (cs) => cs.map((c) => c.raw);

test('the script is split into headings, speakers, spoken words and cues', () => {
  const s = parseScript(SCRIPT);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.aliases.OFFSTAGE, {target: 'CH', n: 12});
  assert.equal(s.lines[1].kind, 'heading');
  const john = s.lines.find((l) => l.speaker === 'JOHN');
  assert.equal(s.words[john.start].w, 'i');
  const voice = s.lines.find((l) => l.speaker?.startsWith('VOICE'));
  assert.equal(voice.speaker, 'VOICE (offstage)');
  // Stage directions and speakers are not spoken words.
  assert.ok(!s.words.some((w) => w.w === 'whispering' || w.w === 'voice'));
  assert.equal(s.cues.length, 4);
  const [mute0, unmute, mute, go] = s.cues;
  assert.equal(mute0.at, 0);
  assert.deepEqual(unmute.actions, [{type: 'mute', target: 'CH', n: 12, alias: 'OFFSTAGE', mute: false}]);
  assert.equal(s.words[unmute.at - 1].w, 'house'); // fires after "...in this house."
  assert.equal(s.words[mute.at - 1].w, 'open');
  assert.deepEqual(go.actions, [{type: 'recall', what: 'SCENE', n: 1, go: true}]);
});

test('GO numbers follow on, and an explicit scene resets them', () => {
  const s = parseScript('A: one [GO]\nB: two [GO]\nC: three [SCENE 10]\nD: four [GO; UNMUTE 3, DCA 2]', {goStart: 4});
  assert.deepEqual(s.cues.flatMap((c) => c.actions.filter((a) => a.type === 'recall').map((a) => a.n)), [4, 5, 10, 11]);
  // The unmutes on the last line are split off to fire early; the GO stays at the end.
  assert.deepEqual(s.cues.flatMap((c) => c.actions.filter((a) => a.type === 'mute')), [{type: 'mute', target: 'CH', n: 3, mute: false}, {type: 'mute', target: 'DCA', n: 2, mute: false}]);
  assert.equal(parseScript('A: x [GO]', {goMode: 'CUE', goStart: 0}).cues[0].actions[0].what, 'CUE');
});

test('mistakes in cues are reported with their line number', () => {
  const s = parseScript('@MIC = CH 40\nA: hi [UNMUTE NOBODY]\nB: [SCENE 300] [WIBBLE] [NOTE Standby LX, cue 5]');
  assert.deepEqual(s.errors.map((e) => e.line), [1, 2, 3, 3]);
  assert.equal(s.cues.length, 1);
  assert.deepEqual(s.cues[0].actions, [{type: 'note', text: 'Standby LX, cue 5'}]);
});

test('words compare like for like', () => {
  assert.deepEqual(words("Don't — it's 2 o'clock... OK?"), ['dont', 'its', 'two', 'oclock', 'okay']);
});

test('following a clean read fires each cue at the end of its line, in order', () => {
  const s = parseScript(SCRIPT);
  const f = new Follower(s);
  assert.deepEqual(describeCues(f.start().fire), ['MUTE OFFSTAGE']);
  assert.deepEqual(speak(f, 'I told you already nobody is coming to dinner tonight').fired, []);
  assert.deepEqual(speak(f, 'then why have you laid the table for six people').fired, []);
  assert.deepEqual(describeCues(speak(f, 'habit I suppose old habits die hard in this house').fired), ['UNMUTE OFFSTAGE']);
  assert.deepEqual(describeCues(speak(f, 'hello is anybody home the door was open').fired), ['MUTE OFFSTAGE']);
  speak(f, 'John you said nobody was coming');
  assert.deepEqual(describeCues(speak(f, 'I said nobody was invited that is not the same thing at all').fired), ['GO']);
});

test('with early unmutes off, a cue does not fire part way through its line', () => {
  const f = new Follower(parseScript(SCRIPT, {earlyUnmute: false}));
  f.start();
  speak(f, 'I told you already nobody is coming to dinner tonight then why have you laid the table for six people');
  assert.deepEqual(speak(f, 'habit I suppose old habits die').fired, []);
  assert.equal(f.state[1], 'pending');
});

test('copes with misheard, missing and extra words', () => {
  const f = new Follower(parseScript(SCRIPT));
  f.start();
  speak(f, 'I told ya already nobody is coming for dinner to night');
  speak(f, 'um then why have you laid the tables for six');
  const r = speak(f, 'habits I suppose all habits die hard in the house');
  assert.deepEqual(describeCues(r.fired), ['UNMUTE OFFSTAGE']);
});

test('common little words alone do not move the place', () => {
  const f = new Follower(parseScript(SCRIPT));
  f.start();
  speak(f, 'I told you already nobody is coming to dinner tonight');
  const at = f.position;
  speak(f, 'and the is it a');
  speak(f, 'cough cough sorry');
  assert.equal(f.position, at);
});

test('a skipped page is found again; cues far behind the jump are marked missed, not fired', () => {
  const f = new Follower(parseScript(SCRIPT));
  f.start();
  speak(f, 'I told you already nobody is coming to dinner tonight');
  const r = speak(f, 'the roses have never looked so tired');
  assert.deepEqual(describeCues(r.missed), ['UNMUTE OFFSTAGE', 'MUTE OFFSTAGE']);
  assert.deepEqual(describeCues(r.fired), ['GO']); // the scene change just before the line heard
  assert.equal(f.words[f.position], 'tired');
});

test('a repeated phrase is matched at the nearest place ahead', () => {
  const f = new Follower(parseScript('A: neither have I my love\nB: something else entirely here\nC: neither have I my love [GO]'));
  speak(f, 'neither have I my love');
  assert.equal(f.position, 4);
  assert.equal(f.state[0], 'pending');
});

test('jumping by hand resets cues ahead and fires nothing', () => {
  const s = parseScript(SCRIPT);
  const f = new Follower(s);
  f.start();
  speak(f, 'habit I suppose old habits die hard in this house hello is anybody home the door was open');
  assert.equal(f.state[2], 'fired');
  const back = s.lines.find((l) => l.speaker === 'MARY');
  const r = f.moveTo(back.start - 1, {manual: true});
  assert.deepEqual(r.fire, []);
  assert.deepEqual(f.state, ['fired', 'pending', 'pending', 'pending']);
});

test('with many words dropped or misheard, cues still fire in order and never early', () => {
  const s = parseScript(SCRIPT);
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const junk = ['uh', 'yeah', 'right', 'okay', 'sorry', 'banana', 'listen', 'hmm'];
  let early = 0, fired = 0, late = 0;
  for (let run = 0; run < 40; run++) {
    const f = new Follower(s);
    f.start();
    let spoken = -1; // last script word actually said
    for (const line of s.lines.filter((l) => l.kind === 'line' && l.end > l.start)) {
      const said = [];
      for (let i = line.start; i < line.end; i++) {
        const r = rand();
        spoken = i;
        if (r < 0.15) continue; // not caught by the recogniser
        said.push(r < 0.25 ? junk[Math.floor(rand() * junk.length)] : s.words[i].w);
        const out = f.hear(said.join(' '));
        for (const c of out.fire) { fired++; if (c.trigger > spoken) early++; }
      }
      const out = f.hear(said.join(' '), true);
      for (const c of out.fire) { fired++; if (c.trigger > spoken) early++; }
      // By the end of the next line every cue up to here should have gone.
      s.cues.forEach((c, i) => { if (c.trigger < line.start && f.state[i] === 'pending') late++; });
    }
  }
  assert.equal(early, 0);
  assert.ok(fired >= 40 * 3 * 0.9, `fired ${fired}`);
  assert.ok(late <= 4, `late ${late}`);
});

test('a pause one word short of a cue fires it (the last word is often not caught)', () => {
  const f = new Follower(parseScript(SCRIPT, {earlyUnmute: false}));
  f.start();
  speak(f, 'then why have you laid the table for six people');
  f.hear('habit I suppose old habits die hard in this'); // still speaking
  assert.equal(f.state[1], 'pending');
  const r = f.hear('old habits die hard in this', true);
  assert.deepEqual(describeCues(r.fire), ['UNMUTE OFFSTAGE']);
});

test('an unmute after a line fires as soon as that line starts; the mute waits for the end', () => {
  const s = parseScript(SCRIPT);
  const f = new Follower(s);
  f.start();
  speak(f, 'I told you already nobody is coming to dinner tonight then why have you laid the table for six people');
  assert.equal(f.state[1], 'pending');
  // Two or three words into the line before the offstage voice, the mic opens.
  assert.deepEqual(describeCues(speak(f, 'habit I suppose').fired), ['UNMUTE OFFSTAGE']);
  assert.deepEqual(speak(f, 'old habits die hard in this house hello is anybody home').fired.map((c) => c.raw), []);
  assert.deepEqual(describeCues(speak(f, 'the door was open').fired), ['MUTE OFFSTAGE']);
});

test('a mixed cue after a line is split: unmutes early, the GO at the end', () => {
  const s = parseScript('A: the weather has been dreadful all week\nB: we should go inside before the storm arrives\n[GO; UNMUTE 5; MUTE 6]\nC: next scene words');
  assert.deepEqual(s.cues.map((c) => [c.early || false, c.actions.map((a) => a.type + (a.mute === false ? '-un' : ''))]),
    [[true, ['mute-un']], [false, ['recall', 'mute']]]);
  const b = s.lines[1];
  assert.equal(s.cues[0].trigger, b.start);
  assert.equal(s.cues[1].trigger, b.end - 1);
  assert.deepEqual(s.lines[2].parts.filter((p) => p.kind === 'cue').map((p) => p.cue), [0, 1]);
  // Mid-line unmutes stay exactly where they are put.
  const mid = parseScript('A: one two three [UNMUTE 4] four five six');
  assert.equal(mid.cues[0].early, undefined);
  assert.equal(mid.cues[0].trigger, 2);
});

test('an early unmute does not jump back across a scene GO', () => {
  const s = parseScript('@OFF = CH 9\nWENDY: Close your eyes and dream.\n(SONG)\n[SCENE 29]\n[UNMUTE OFF]\nPETER: Tinkerbelle, where are you?\n[MUTE OFF]\n');
  const unmute = s.cues.find((c) => c.raw === 'UNMUTE OFF');
  const peter = s.lines.find((l) => l.speaker === 'PETER');
  assert.equal(unmute.early, undefined);
  assert.ok(unmute.trigger >= peter.start - 1, `trigger ${unmute.trigger} should be at the end of the song, not back at Wendy`);
});
