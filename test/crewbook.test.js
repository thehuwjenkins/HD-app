import test from 'node:test';
import assert from 'node:assert/strict';
import {crewNeeds, canDoRole, validate} from '../public/app/stock.js';
import {crewPage} from '../src/pages.js';
import {eventFor} from '../src/calendar.js';

const crewLine = (item, qty) => ({item, qty, time: 1, unit: 'day', price: 300, category: 'Labour / Crew', external: true});
test('roles come from the quote and the Crew tab; a decline frees the place', () => {
  const main = {id: 1, kit: [crewLine('Sound engineer', 2), {item: 'SQ5', qty: 9, category: 'Audio'}], crewRoles: [{role: 'sound ENGINEER', qty: 1}, {role: 'Driver', qty: 1}]};
  const extra = {id: 2, kit: [crewLine('Driver', 1)]};
  const inv = (id, role, status) => ({id, role, status});
  const n = crewNeeds([main, extra], [inv(1, 'Sound engineer', 'Accepted'), inv(2, 'Sound engineer', 'Declined'), inv(3, 'Sound engineer', 'Invited'), inv(4, undefined, 'Accepted')]);
  assert.deepEqual(n.roles.map((r) => [r.role, r.need, r.onQuote, r.accepted, r.waiting, r.open]), [['Sound engineer', 3, 2, 1, 1, 1], ['Driver', 2, 1, 0, 0, 2]]);
  assert.equal(n.open, 3);
  assert.deepEqual(n.others.map((i) => i.id), [4]);
  assert.deepEqual(crewNeeds([{}], []), {roles: [], others: [], open: 0});
});
test('who can do a role', () => {
  assert.ok(canDoRole({role: 'AUDIO ENGINEER'}, 'Sound engineer'));
  assert.ok(canDoRole({role: 'Audio and broadcast engineer'}, 'Sound tech'));
  assert.ok(!canDoRole({role: 'AUDIO ENGINEER'}, 'Lighting engineer'));
  assert.ok(!canDoRole({role: 'Manager'}, 'Driver'));
  assert.ok(canDoRole({role: 'Manager', skills: ['Driver']}, 'Driver'));
  assert.ok(!canDoRole({role: 'Audio engineer', skills: ['Driver']}, 'Sound engineer'), 'ticked roles win');
});
test('crew roles are checked, shown on the invitation, and leave Google Calendar events alone', () => {
  const job = {id: 9, title: 'Gala', stage: 'booked', booking: 'Draft', start: '2027-02-02T09:00', end: '2027-02-03T22:00', kit: []};
  const state = (r) => ({plans: [], jobs: [{...job, stage: 'enquiry', crewRoles: r}], inventory: [], staff: [], clients: [], tasks: [], projects: [], packages: [], crewInvites: [], crossHires: [], quotes: []});
  assert.doesNotThrow(() => validate(state([{role: 'Driver', qty: 1}])));
  assert.throws(() => validate(state([{role: 'Driver', qty: 0}])), /crew role/);
  const s = {jobs: [job], staff: [{id: 1, name: 'Sam', email: 'sam@example.com'}], crewInvites: [{id: 5, jobId: 9, staffId: 1, status: 'Invited', role: '<b>Driver', fee: 1}]};
  assert.match(crewPage(s, 'sam@example.com', '2027-01-01'), /<b>Role:<\/b> &lt;b&gt;Driver/);
  const at = (role) => JSON.stringify(eventFor(job, {...s, crewInvites: [{...s.crewInvites[0], status: 'Accepted', role}]}, undefined, '2027-01-01'));
  assert.equal(at('Driver'), at(undefined));
});
