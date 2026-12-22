import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentStatus, withPayments, quoteSummary} from '../public/app/stock.js';

const job = (extra = {}) => ({title: 'Gala', start: '2027-06-12T10:00', kit: [{item: 'PA', qty: 1, price: 1000}], ...extra});
const pay = (amount, kind = 'payment') => ({at: '2027-01-01T12:00:00.000Z', amount, method: 'bank', kind});

test('discount: a fixed amount plus a percentage', () => {
  assert.equal(quoteSummary(job({discountPct: 10})).gross, 900);
  assert.equal(quoteSummary(job({discountPct: 10, discount: 50})).gross, 850);
  assert.equal(quoteSummary(job({discountPct: 150})).gross, 0, 'never below zero');
});

test('payment status: due, deposit, part paid, paid, overpaid, refunds', () => {
  assert.equal(paymentStatus(job()).status, 'Payment due');
  const dep = job({depositPct: 50});
  let ps = paymentStatus(dep);
  assert.deepEqual([ps.status, ps.deposit, ps.depositOwed, ps.balanceDate], ['Deposit due', 500, 500, '2027-06-05']);
  assert.equal(paymentStatus(dep, {company: {balanceDays: 14}}).balanceDate, '2027-05-29');
  assert.equal(paymentStatus({...dep, payments: [pay(200)]}).status, 'Deposit due');
  ps = paymentStatus({...dep, payments: [pay(500, 'deposit')]});
  assert.deepEqual([ps.status, ps.due, ps.depositOwed], ['Part paid', 500, 0]);
  assert.equal(paymentStatus({...dep, payments: [pay(500, 'deposit'), pay(500)]}).status, 'Paid');
  ps = paymentStatus({...dep, payments: [pay(1100)]});
  assert.deepEqual([ps.status, ps.overpaid], ['Overpaid', 100]);
  assert.equal(paymentStatus({...dep, payments: [pay(1100), pay(100, 'refund')]}).status, 'Paid');
  assert.equal(paymentStatus(job({paidAt: '2027-01-01'})).status, 'Paid', 'marked paid before payments existed');
  assert.equal(paymentStatus(job({kit: []})).status, 'No charge');
  assert.equal(paymentStatus(job(), {vatRegistered: true}).total, 1200);
});

test('withPayments keeps paidAt in step with the payments', () => {
  let j = withPayments(job(), [pay(400)]);
  assert.equal(j.paidAt, undefined);
  j = withPayments(j, [...j.payments, pay(600)]);
  assert.ok(j.paidAt);
  const at = j.paidAt;
  assert.equal(withPayments(j, [...j.payments, pay(10)]).paidAt, at, 'stays the date it was first paid');
  j = withPayments(j, [...j.payments, pay(600, 'refund')]);
  assert.equal(j.paidAt, undefined, 'a refund can make it unpaid again');
  assert.equal(withPayments(j, []).payments, undefined);
});

test('quote references start at HDE0082 and count up', async () => {
  const {nextQuoteNo, quoteRef} = await import('../public/app/stock.js');
  assert.equal(nextQuoteNo([]), 'HDE0082');
  assert.equal(nextQuoteNo([{quoteNo: 'HDE0082'}, {quoteNo: 'HDE0090'}, {}]), 'HDE0091');
  assert.equal(quoteRef({id: 5, quoteNo: 'HDE0083'}), 'HDE0083');
  assert.equal(quoteRef({id: 5}), 'Ref 5');
});

test('a confirmed cross-hire covers a shortage; an unconfirmed one does not', async () => {
  const {shortages} = await import('../public/app/stock.js');
  const job = {id: 1, title: 'Gig', booking: 'Reserved', start: '2027-01-01T10:00', end: '2027-01-02T10:00', kit: [{item: 'XLR', qty: 20}]};
  const state = {inventory: [{name: 'XLR', qty: 10, service: 0}], jobs: [job], packages: [], crossHires: []};
  assert.equal(shortages(job, state)[0].short, 10);
  state.crossHires.push({id: 5, jobId: 1, item: 'XLR', qty: 6, supplier: 'Mate', status: 'Asked'});
  assert.equal(shortages(job, state)[0].short, 10, 'asked is not relied on');
  state.crossHires[0].status = 'Confirmed';
  assert.equal(shortages(job, state)[0].short, 4);
  assert.equal(shortages(job, state)[0].hiredIn, 6);
  state.crossHires.push({id: 6, jobId: 1, item: 'XLR', qty: 4, supplier: 'Shop', status: 'Collected'});
  assert.equal(shortages(job, state).length, 0);
});

test('packages can only be built from inventory items', async () => {
  const {validate} = await import('../public/app/stock.js');
  const base = {jobs: [], inventory: [{id: 1, name: 'PS10', qty: 4, service: 0, price: 40}], staff: [], clients: [], tasks: [], projects: [], crewInvites: [], crossHires: [], quotes: [], jobTemplates: [], shows: []};
  assert.doesNotThrow(() => validate({...base, packages: [{id: 9, name: 'Small PA', items: [{id: 1, qty: 2}]}]}));
  assert.throws(() => validate({...base, packages: [{id: 9, name: 'Small PA', items: [{id: 1, qty: 2}, {id: 777, qty: 1}]}]}), /only use items from your inventory/);
  assert.throws(() => validate({...base, packages: [{id: 9, name: 'Empty', items: []}]}), /at least one item/);
  assert.throws(() => validate({...base, packages: [{id: 9, name: 'Small PA', items: [{id: 1, qty: 0}]}]}), /quantity/);
});

test('bank details for invoices: separate fields, or the older free text', async () => {
  const {bankText} = await import('../public/app/stock.js');
  assert.equal(bankText({}), '');
  assert.equal(bankText({bankDetails: ' Old text '}), 'Old text');
  assert.equal(bankText({bankAccountName: 'Example Ltd', bankSortCode: '123456', bankAccountNo: '12345678'}), 'Account name: Example Ltd\nSort code: 12-34-56\nAccount number: 12345678');
});

test('detailed quote: a package is its own heading at its package price, with normal rates and the saving', async () => {
  const {quoteItemLines, quoteSummary} = await import('../public/app/stock.js');
  const inventory = [{name: 'PS10', price: 60}, {name: 'Stand', price: 10}, {name: 'Case', price: 20}];
  const job = {kit: [
    {item: 'PS10', qty: 2, price: 135, category: 'Audio', package: 'Small PA', pkg: 7, listPrice: 60},
    {item: 'Stand', qty: 2, price: 0, category: 'Audio', package: 'Small PA', pkg: 7}, // older line: rate from inventory
    {item: 'Case', qty: 1, price: 0, category: 'Transport', package: 'Small PA', pkg: 7, included: true, listPrice: 20},
    {item: 'XLR', qty: 4, price: 2, category: 'Audio'},
  ]};
  const [pkg, audio] = quoteItemLines(job, inventory);
  assert.equal(pkg.name, 'Small PA'); assert.equal(pkg.package, true);
  assert.equal(pkg.total, 270); // the package price actually charged
  assert.equal(pkg.listTotal, 160); // 2×60 + 2×10 + 1×20
  assert.equal(pkg.saving, 0); // dearer than separate hire: no saving shown
  assert.deepEqual(pkg.lines.map((l) => l.rate), [60, 10, 20]);
  assert.equal(audio.name, 'Audio'); assert.equal(audio.total, 8);
  assert.equal(quoteSummary(job).sub, 278); // totals unchanged
  const cheap = quoteItemLines({kit: job.kit.map((k) => k.package ? {...k, price: k.item === 'PS10' ? 50 : 0} : k)}, inventory)[0];
  assert.equal(cheap.total, 100); assert.equal(cheap.saving, 60);
});

test('a stand-alone invoice in a project: valid without stock, itemised total, no shortages', async () => {
  const {validate, shortages} = await import('../public/app/stock.js');
  const inv = {id: 5, title: 'Panto week 1', projectId: 3, invoiceOnly: true, stage: 'invoiced', booking: 'Returned', terms: 'none', start: '2027-12-10T09:00', end: '2027-12-10T17:00',
    invoiceNo: 'HD-1001', acceptedAt: '2027-12-01T10:00:00Z', quoteStyle: 'itemised',
    kit: [{item: 'Sound engineer, 3 shows', qty: 3, price: 300, category: 'Services', external: true}, {item: 'Batteries', qty: 1, price: 25, category: 'Services', external: true}]};
  const state = {jobs: [inv], inventory: [], staff: [], clients: [], tasks: [], projects: [{id: 3, name: 'Panto', status: 'Active'}], packages: [], crewInvites: [], crossHires: [], quotes: [], jobTemplates: []};
  assert.doesNotThrow(() => validate(state));
  assert.equal(quoteSummary(inv).gross, 925);
  assert.deepEqual(shortages(inv, state), []);
});
