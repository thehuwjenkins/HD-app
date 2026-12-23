import test from 'node:test';
import assert from 'node:assert/strict';
import {validate, fingerprint} from '../public/app/stock.js';
import {prepareChanges} from '../src/roles.js';
import {sampleState} from './fakes.js';

const withJob = (extra) => { const s = sampleState(); Object.assign(s.jobs[0], extra); return s; };
const doc = (o = {}) => ({id: 5, kind: 'ra', title: 'Risk assessment', content: 'Text', status: 'draft', ...o});
const approved = doc({status: 'approved', approval: {by: 'A Person', at: '2027-01-01T00:00:00Z', hash: fingerprint('Text')}});

test('a job can hold documents, and approval must match the text', () => {
  validate(withJob({docs: [doc()]}));
  validate(withJob({docs: [approved]}));
  assert.throws(() => validate(withJob({docs: [{...approved, content: 'Changed'}]})), /approved again/);
  assert.throws(() => validate(withJob({docs: [doc({status: 'approved'})]})), /named approver/);
  assert.throws(() => validate(withJob({docs: [doc({kind: 'x'})]})), /invalid document/);
});

test('job files must be uploads, and a quote cannot belong to itself', () => {
  validate(withJob({files: [{name: 'a.pdf', url: '/files/plan/' + 'a'.repeat(64) + '.pdf'}]}));
  assert.throws(() => validate(withJob({files: [{name: 'a', url: 'javascript:alert(1)'}]})), /invalid file/);
  const s = sampleState();
  assert.throws(() => validate(withJob({parentJobId: s.jobs[0].id})), /invalid main job/);
});

test('only the owner can approve or change an approved job document', () => {
  const who = {kind: 'member', money: true, write: new Set(['jobs'])};
  const put = (state, docs) => prepareChanges([{collection: 'jobs', id: state.jobs[0].id, op: 'put', data: {...state.jobs[0], docs}}], state, who);
  put(withJob({}), [doc()]);
  assert.throws(() => put(withJob({}), [approved]), /Only Huw/);
  assert.throws(() => put(withJob({docs: [approved]}), []), /Only Huw/);
  assert.equal(put(withJob({docs: [approved]}), [approved]).length, 1);
});
