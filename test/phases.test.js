import test from 'node:test';
import assert from 'node:assert/strict';
import {phasesOn, datesWithPhases, crewTimes, crewTimesText, movePhases, validate} from '../public/app/stock.js';
import {eventFor} from '../src/calendar.js';
import {crewPage} from '../src/pages.js';

const phases = [
  {type: 'takedown', start: '2027-02-03T22:30', end: '2027-02-04T01:00'},
  {type: 'setup', start: '2027-02-02T09:00', end: '2027-02-02T13:00'},
  {type: 'show', start: '2027-02-02T19:00', end: '2027-02-03T22:00'},
];
const job = {id: 9, title: 'Gala', stage: 'booked', booking: 'Reserved', start: '2027-02-02T09:00', end: '2027-02-03T22:00', venue: 'Hall', kit: [], phases};

test('phases show on every day they cover', () => {
  assert.deepEqual(phasesOn(job, '2027-02-02').map((p) => p.label + ' ' + p.time), ['Setup 09:00–13:00', 'Show from 19:00']);
  assert.deepEqual(phasesOn(job, '2027-02-03').map((p) => p.label + ' ' + p.time), ['Show until 22:00', 'Take down from 22:30']);
  assert.deepEqual(phasesOn(job, '2027-02-04').map((p) => p.label + ' ' + p.time), ['Take down until 01:00']);
  assert.deepEqual(phasesOn({phases: [{type: 'show', start: '2027-02-02T19:00', end: '2027-02-03T00:00'}]}, '2027-02-03'), []);
  assert.deepEqual(phasesOn({}, '2027-02-02'), []);
});
test('job dates stretch to cover a phase outside them, and stay put otherwise', () => {
  assert.deepEqual(datesWithPhases(job), {start: '2027-02-02T09:00', end: '2027-02-04T01:00'});
  assert.deepEqual(datesWithPhases({start: '2027-02-01', end: '2027-02-04', phases}), {start: '2027-02-01', end: '2027-02-04'});
  assert.deepEqual(datesWithPhases({phases}), {start: '2027-02-02T09:00', end: '2027-02-04T01:00'});
  assert.deepEqual(datesWithPhases({start: 'x'}), {start: 'x', end: ''});
});
test('crew times and moving a job', () => {
  assert.deepEqual(crewTimes(job).map((t) => t.at), ['2027-02-02T09:00', '2027-02-02T19:00', '2027-02-03T22:30']);
  assert.equal(crewTimesText(job).split('\n')[0], 'Call time: Tue 2 Feb 09:00');
  assert.equal(movePhases(phases, 27)[0].end, '2027-03-03T01:00');
  assert.equal(movePhases([{type: 'show', start: '2027-02-02T19:00', end: ''}], 1)[0].end, '');
});
test('invalid times are refused', () => {
  const state = (p) => ({plans: [], jobs: [{...job, stage: 'enquiry', booking: 'Draft', phases: p}], inventory: [], staff: [], clients: [], tasks: [], projects: [], packages: [], crewInvites: [], crossHires: [], quotes: []});
  assert.doesNotThrow(() => validate(state(phases)));
  for (const bad of [{type: 'nope', start: phases[0].start}, {type: 'show', start: '2027-02-02'}, {type: 'show', start: '2027-02-02T19:00', end: '2027-02-02T18:00'}]) assert.throws(() => validate(state([bad])), /time|before it starts/);
});
test('crew see the times; calendar events for jobs without times are unchanged', () => {
  const state = {jobs: [job], staff: [{id: 1, name: 'Sam Lee', email: 'sam@example.com'}], crewInvites: [{id: 5, jobId: 9, staffId: 1, status: 'Accepted'}]};
  const html = crewPage(state, 'sam@example.com', '2027-01-01');
  assert.match(html, /<b>Call time:<\/b> Tue 2 Feb 09:00/);
  assert.match(html, /<b>Load-out:<\/b> Wed 3 Feb 22:30/);
  assert.match(eventFor(job, state, undefined, '2027-01-01').description, /Show starts: Tue 2 Feb 19:00/);
  const {phases: _, ...plain} = job;
  assert.equal(eventFor(plain, state, undefined, '2027-01-01').description, 'Venue: Hall\nCrew: Sam Lee\nOpen in HQ: https://hq.hd-events.co.uk/#Pipeline');
  assert.doesNotMatch(crewPage({...state, jobs: [plain]}, 'sam@example.com', '2027-01-01'), /Call time|All times/);
});
