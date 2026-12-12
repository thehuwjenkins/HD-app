import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// planner-docs.js is a plain browser script: run it with the one helper it uses.
const ctx = vm.createContext({fmtDay: (d) => d, db: {company: {name: 'HD Events'}}});
vm.runInContext(readFileSync(new URL('../public/app/planner-docs.js', import.meta.url), 'utf8') + ';this.docStarter=docStarter;this.DOC_BODIES=DOC_BODIES;', ctx);
const tpl = readFileSync(new URL('../public/app/planner-template.js', import.meta.url), 'utf8');

test('every document kind used by the templates has full text and blank event details', () => {
  const kinds = [...tpl.matchAll(/doc: "(\w+)"/g)].map((m) => m[1]);
  assert.ok(kinds.length > 5);
  for (const k of new Set(kinds)) {
    const t = ctx.docStarter(k, null, '');
    assert.match(t, /EVENT DETAILS/);
    assert.match(t, /\nEvent: \n/);
    assert.ok(t.length > 1200, k + ' is too short');
  }
});

test('event details come from the plan and variants follow the item title', () => {
  const p = {title: 'Beach Fest', eventDate: '2027-07-24', endDate: '2027-07-25', venue: 'Aberavon Beach', capacity: 3000};
  const t = ctx.docStarter('ra', p, 'Event risk assessment');
  assert.match(t, /Event: Beach Fest/);
  assert.match(t, /Date\(s\): 2027-07-24 to 2027-07-25/);
  assert.match(t, /Venue \/ site: Aberavon Beach/);
  assert.match(t, /Expected capacity: 3000/);
  assert.match(ctx.docStarter('ra', p, 'Special effects, laser and pyrotechnics risk assessment'), /SPECIAL EFFECTS RISK ASSESSMENT/);
  assert.match(ctx.docStarter('ms', p, 'Rigging plan and method statement'), /RIGGING AND WIND-UP STANDS/);
  assert.match(ctx.docStarter('ms', p, 'Staging and structures method statement'), /STAGING AND TEMPORARY STRUCTURES/);
  assert.match(ctx.docStarter('ms', p, 'Build and derig method statement'), /BUILD, SHOW AND DERIG/);
  assert.equal(ctx.docStarter('other', p, 'Anything'), '');
});

test('no freelancer names: documents refer to roles', () => {
  for (const [k, body] of Object.entries(ctx.DOC_BODIES)) assert.doesNotMatch(body, /\$\{|undefined/, k);
});
