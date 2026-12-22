import test from 'node:test';
import assert from 'node:assert/strict';
import {makeD1} from './fakes.js';
import {isBot, device, recordView, viewSummary} from '../src/tracking.js';
import {SCOPES} from '../src/google.js';
import {buildMime, parseRecipients, sendMail, syncReplies, mailSummary, notifyOwner} from '../src/gmail.js';
import {eventFor} from '../src/calendar.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const OWNER = 'owner@example.com';
const req = (ua, city = 'Swansea') => Object.assign(new Request('https://hq.example/q/x/seen', {headers: {'user-agent': ua}}), {cf: {city}});

test('views: link scanners and chat previews are ignored; devices are named', () => {
  for (const ua of ['WhatsApp/2.23', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'Microsoft Office/16.0 (Windows NT 10.0; Microsoft Outlook)', 'python-requests/2.31', '']) assert.ok(isBot(ua), ua);
  assert.ok(!isBot(IPHONE));
  assert.equal(device(IPHONE), 'iPhone');
  assert.equal(device(MAC), 'Mac');
});

test('views: the first view is flagged; repeat looks on the same device within 30 minutes are one visit', async () => {
  const env = {DB: makeD1()};
  const t0 = new Date('2026-12-03T10:00:00Z');
  assert.equal((await recordView(env, req(IPHONE), 5, 'quote', t0)).first, true);
  assert.equal((await recordView(env, req(IPHONE), 5, 'quote', new Date(+t0 + 5 * 60000))).first, false);
  assert.equal((await recordView(env, req(MAC, 'Cardiff'), 5, 'quote', new Date(+t0 + 6 * 60000))).first, false);
  await recordView(env, req(IPHONE), 5, 'quote', new Date(+t0 + 3 * 3600000));
  assert.equal((await recordView(env, req('WhatsApp/2'), 5, 'quote', t0)).ignored, true);
  const s = (await viewSummary(env))['5'].quote;
  assert.equal(s.visits, 3);
  assert.equal(s.device, 'iPhone');
  assert.equal(s.first, t0.toISOString());
});

test('email: recipients are checked; the message is UTF-8 with an encoded subject and reply headers', () => {
  assert.throws(() => parseRecipients(''), /Add an email/);
  assert.throws(() => parseRecipients('bob@x.com, not-an-email'), /Not a valid/);
  assert.deepEqual(parseRecipients('a@b.co.uk; c@d.com'), ['a@b.co.uk', 'c@d.com']);
  const raw = buildMime({from: OWNER, fromName: 'HD Events', to: ['a@b.com'], subject: 'Quotation: Gŵyl £500', text: 'Hello\nLink: https://x', inReplyTo: '<m1@mail.gmail.com>'});
  assert.ok(raw.startsWith('From: "HD Events" <' + OWNER + '>\r\n'));
  assert.match(raw, /Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=/);
  assert.match(raw, /In-Reply-To: <m1@mail\.gmail\.com>/);
  const body = raw.split('\r\n\r\n')[1].replace(/\r\n/g, '');
  assert.equal(Buffer.from(body, 'base64').toString('utf8'), 'Hello\r\nLink: https://x');
  // Header injection through the subject is flattened onto one line.
  assert.doesNotMatch(buildMime({from: 'a@b.com', to: ['c@d.com'], subject: 'Hi\r\nBcc: evil@x.com', text: 'x'}), /\r\nBcc:/);
});

// A fake Google for sending and reading.
function fakeGoogle({scopes}) {
  const sent = [];
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    const ok = (v) => new Response(JSON.stringify(v), {status: 200});
    if (url === 'https://oauth2.googleapis.com/token') return ok({access_token: 'tok', scope: scopes});
    if (url.endsWith('/messages/send')) { const b = JSON.parse(init.body); sent.push(b); return ok({id: 'm' + sent.length, threadId: b.threadId || 't' + sent.length}); }
    const mm = url.match(/\/messages\/(m\d+)\?/);
    if (mm) return ok({id: mm[1], payload: {headers: [{name: 'Message-ID', value: '<' + mm[1] + '@mail.gmail.com>'}]}});
    if (/\/threads\/t1\?/.test(url)) return ok({messages: [
      {id: 'm1', internalDate: String(Date.now() + 3600000), snippet: 'Hello', payload: {headers: [{name: 'From', value: 'HD Events <' + OWNER + '>'}]}},
      {id: 'm2', internalDate: String(Date.now() + 2 * 3600000), snippet: 'Any news?', payload: {headers: [{name: 'From', value: 'HD Events <' + OWNER + '>'}]}},
      {id: 'r1', internalDate: String(Date.now() + 3 * 3600000), snippet: 'Looks great, we&#39;ll go ahead', payload: {headers: [{name: 'From', value: 'Client <c@d.com>'}, {name: 'Subject', value: 'Re: Quotation: Gala'}]}},
    ]});
    throw Error('unexpected fetch ' + url);
  };
  return {sent};
}
async function connectedEnv(scopes) {
  const env = {DB: makeD1(), GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret'};
  // Store a sealed refresh token the way finishConnect does.
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hq-google-drive:secret'));
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, k, new TextEncoder().encode('refresh'));
  const b = (x) => Buffer.from(x).toString('base64');
  await env.DB.prepare('INSERT INTO integrations (name,data,updated_at) VALUES (?,?,?)').bind('google', JSON.stringify({refresh: b(iv) + '.' + b(new Uint8Array(ct)), account: OWNER, scopes}), 'now').run();
  return env;
}

test('email: sending needs the Gmail permission, then goes from the connected address, threads reminders, and files replies', async () => {
  const real = globalThis.fetch;
  try {
    fakeGoogle({scopes: 'https://www.googleapis.com/auth/drive.file'});
    let env = await connectedEnv('https://www.googleapis.com/auth/drive.file');
    await assert.rejects(sendMail(env, {jobId: 7, to: 'c@d.com', subject: 'Quotation: Gala', text: 'Hi'}), /Reconnect Google/);
    const all = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
    const g = fakeGoogle({scopes: all});
    env = await connectedEnv(all);
    const r = await sendMail(env, {jobId: 7, kind: 'quote', to: 'c@d.com', subject: 'Quotation: Gala', text: 'Hi', fromName: 'HD Events', by: 'owner'});
    assert.equal(r.threadId, 't1');
    assert.ok(Buffer.from(g.sent[0].raw, 'base64url').toString().includes('From: "HD Events" <' + OWNER + '>'));
    // A reminder replies in the same thread.
    await sendMail(env, {jobId: 7, kind: 'reminder', to: 'c@d.com', subject: 'Re: Quotation: Gala', text: 'Any news?', thread: true});
    assert.equal(g.sent[1].threadId, 't1');
    assert.match(Buffer.from(g.sent[1].raw, 'base64url').toString(), /In-Reply-To: <m1@mail\.gmail\.com>/);
    // The client's reply is picked up once, and the job shows the client has replied.
    assert.equal((await syncReplies(env, new Date(Date.now() + 86400000))).added, 1);
    assert.equal((await syncReplies(env, new Date(Date.now() + 86400000))).added, 0);
    const s = (await mailSummary(env))['7'];
    assert.equal(s.received, 1);
    assert.equal(s.sent, 2);
    assert.equal(s.replied, true);
    assert.ok(s.lastReminder);
  } finally { globalThis.fetch = real; }
});

test('calendar: only booked jobs, all-day or timed, with crew who accepted invited', () => {
  const state = {staff: [{id: 1, name: 'Ali', email: 'ali@x.com'}, {id: 2, name: 'Bea', email: 'bea@x.com'}, {id: 3, name: 'No Email'}],
    crewInvites: [{jobId: 9, staffId: 1, status: 'Accepted'}, {jobId: 9, staffId: 2, status: 'Pending'}, {jobId: 9, staffId: 3, status: 'Accepted'}]};
  const today = '2026-12-01';
  assert.equal(eventFor({id: 9, title: 'Gala', stage: 'quote', start: '2026-12-10'}, state, undefined, today), null);
  const allDay = eventFor({id: 9, title: 'Gala', client: 'Acme', venue: 'Brangwyn Hall', stage: 'booked', start: '2026-12-10', end: '2026-12-11'}, state, undefined, today);
  assert.deepEqual(allDay.start, {date: '2026-12-10'});
  assert.deepEqual(allDay.end, {date: '2026-12-12'});
  assert.deepEqual(allDay.attendees, [{email: 'ali@x.com'}]);
  assert.equal(allDay.summary, 'Gala · Acme');
  const timed = eventFor({id: 9, title: 'Gala', stage: 'out', start: '2026-12-10T08:00', end: '2026-12-10T23:30'}, state, undefined, today);
  assert.deepEqual(timed.start, {dateTime: '2026-12-10T08:00:00', timeZone: 'Europe/London'});
  assert.equal(eventFor({id: 9, title: 'Old', stage: 'invoiced', start: '2026-09-01'}, state, undefined, today), null, 'long past');
});

test('email: sends from the connected account, or from an address set up as "Send mail as" in its Gmail', async () => {
  const {senderFor} = await import('../src/gmail.js');
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({sendAs: [{sendAsEmail: OWNER, isPrimary: true}, {sendAsEmail: 'hello@example.com', verificationStatus: 'accepted'}, {sendAsEmail: 'sales@example.com', verificationStatus: 'pending'}]}), {status: 200});
    const g = {account: OWNER};
    assert.equal(await senderFor('tok', g, ''), OWNER);
    assert.equal(await senderFor('tok', g, 'Hello@Example.com'), 'hello@example.com');
    await assert.rejects(senderFor('tok', g, 'sales@example.com'), /Send mail as/);
    await assert.rejects(senderFor('tok', g, 'nobody@example.com'), /reconnect Google/);
    // Connected directly as the sending address: no check needed.
    assert.equal(await senderFor('tok', {account: 'hello@example.com'}, 'hello@example.com'), 'hello@example.com');
  } finally { globalThis.fetch = real; }
});

test('email tab: a job\'s whole conversation is read from Gmail in full, quoted text split off, with who to reply to', async () => {
  const {jobThread, messageText} = await import('../src/gmail.js');
  const real = globalThis.fetch;
  const b64u = (s) => Buffer.from(s).toString('base64url');
  try {
    const all = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
    fakeGoogle({scopes: all});
    const env = await connectedEnv(all);
    await sendMail(env, {jobId: 7, kind: 'quote', to: 'c@d.com', subject: 'Quotation: Gala', text: 'Hi', fromName: 'HD Events', by: 'owner'});
    const prev = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (/\/threads\/t1\?format=full/.test(String(url))) return new Response(JSON.stringify({messages: [
        {id: 'm1', internalDate: '1765000000000', payload: {mimeType: 'text/plain', headers: [{name: 'From', value: 'HD Events <' + OWNER + '>'}, {name: 'To', value: 'Client <c@d.com>'}, {name: 'Subject', value: 'Quotation: Gala'}], body: {data: b64u('Hi, here is your quote.')}}},
        {id: 'r1', internalDate: '1765003600000', payload: {mimeType: 'multipart/mixed', headers: [{name: 'From', value: 'Client <c@d.com>'}, {name: 'Subject', value: 'Re: Quotation: Gala'}], parts: [
          {mimeType: 'multipart/alternative', parts: [{mimeType: 'text/plain', body: {data: b64u('Looks great, go ahead.\n\nOn Mon, 7 Dec 2026, HD Events <' + OWNER + '> wrote:\n> Hi, here is your quote.')}}, {mimeType: 'text/html', body: {data: b64u('<p>ignored</p>')}}]},
          {mimeType: 'application/pdf', filename: 'PO-123.pdf', body: {attachmentId: 'a1'}}]}},
      ]}), {status: 200});
      return prev(url, init);
    };
    const d = await jobThread(env, 7);
    assert.equal(d.live, true);
    assert.equal(d.messages.length, 2);
    assert.equal(d.messages[0].direction, 'out');
    assert.equal(d.messages[1].direction, 'in');
    assert.equal(d.messages[1].body, 'Looks great, go ahead.');
    assert.match(d.messages[1].quoted, /^On Mon/);
    assert.deepEqual(d.messages[1].files, ['PO-123.pdf']);
    assert.deepEqual(d.reply, {to: 'c@d.com', subject: 'Re: Quotation: Gala'});
    assert.equal(messageText({mimeType: 'text/html', body: {data: b64u('<p>Hello&nbsp;there</p><p>Bob</p>')}}).text, 'Hello there\nBob');
    // Without Gmail reading, the short copies HQ keeps are shown instead.
    globalThis.fetch = async () => { throw Error('offline'); };
    const off = await jobThread(env, 7);
    assert.equal(off.live, false);
    assert.equal(off.messages[0].short, true);
  } finally { globalThis.fetch = real; }
});

test('website enquiry alerts also go to the owner when HQ sends from another mailbox', async () => {
  const all = Object.values(SCOPES).join(' ');
  const env = await connectedEnv(all);
  const {sent} = fakeGoogle({scopes: all});
  const to = (i) => /^To: (.*)$/m.exec(Buffer.from(sent[i].raw, 'base64url').toString())[1].trim();
  env.OWNER_EMAIL = 'boss@example.com';
  assert.equal(await notifyOwner(env, 'Website enquiry', 'Hi', {alsoOwner: true}), true);
  assert.equal(to(0), OWNER + ', boss@example.com');
  await notifyOwner(env, 'Quote opened', 'Hi');
  assert.equal(to(1), OWNER);
  env.OWNER_EMAIL = OWNER;
  await notifyOwner(env, 'Website enquiry', 'Hi', {alsoOwner: true});
  assert.equal(to(2), OWNER);
});
