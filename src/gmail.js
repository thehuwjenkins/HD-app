// Email through the owner's Google Workspace account (Gmail API).
// Sending: quotes, invoices and reminders go from the connected address (huw@…) and land in its Sent folder.
// Receiving: every few minutes HQ reads the Gmail threads it started and files new messages (client replies)
// against the job. It never reads other mail: only threads whose ids it saved when sending.
import {accessToken, SCOPES} from './google.js';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const EMAIL = /^[^\s@<>,;"]{1,64}@[^\s@<>,;"]{1,190}\.[a-z]{2,24}$/i;
const fail = (msg, status = 400) => Object.assign(Error(msg), {status});
const utf8 = (s) => new TextEncoder().encode(s);
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const oneLine = (s, max = 300) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
// RFC 2047 encoded word for non-ASCII header text (names, subjects with £ or Welsh characters).
const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + b64(utf8(s)) + '?=');
const quoteName = (s) => (/^[\x20-\x7e]*$/.test(s) ? '"' + s.replace(/["\\]/g, '') + '"' : word(s));

export function parseRecipients(to) {
  const list = String(to || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  if (!list.length) throw fail('Add an email address to send to.');
  if (list.length > 5) throw fail('Send to at most 5 addresses.');
  for (const a of list) if (!EMAIL.test(a)) throw fail('Not a valid email address: ' + a.slice(0, 80));
  return list;
}

// Build the raw message (plain text, UTF-8). Exported for tests.
export function buildMime({from, fromName, to, subject, text, inReplyTo}) {
  const body = b64(utf8(String(text).replace(/\r?\n/g, '\r\n'))).replace(/.{76}/g, '$&\r\n');
  const head = [
    'From: ' + (fromName ? quoteName(oneLine(fromName, 80)) + ' <' + from + '>' : from),
    'To: ' + to.join(', '),
    'Subject: ' + word(oneLine(subject, 250)),
    ...(inReplyTo ? ['In-Reply-To: ' + oneLine(inReplyTo), 'References: ' + oneLine(inReplyTo)] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return head.join('\r\n') + '\r\n\r\n' + body;
}

async function gmail(token, path, init = {}) {
  const r = await fetch(API + path, {...init, headers: {authorization: 'Bearer ' + token, ...(init.headers || {})}});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw fail('Gmail said: ' + (d.error?.message || r.status), r.status === 403 ? 409 : 502);
  return d;
}
const hasScope = (g, k) => String(g.scopes || '').split(' ').includes(SCOPES[k]);
const header = (m, name) => (m.payload?.headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

// Send one email. Replies to the job's last email thread when `thread` is true (reminders), so the client
// sees one conversation. Returns {id, threadId}.
export async function sendMail(env, {jobId = null, kind = 'other', to, subject, text, thread = false, fromName = '', by = '', from = ''}) {
  const recipients = parseRecipients(to);
  if (!oneLine(subject)) throw fail('Add a subject.');
  if (!String(text || '').trim() || String(text).length > 50_000) throw fail('The message is empty or too long.');
  const {token, g} = await accessToken(env);
  if (!hasScope(g, 'send')) throw fail('Reconnect Google under Branding to let HQ send email from ' + (g.account || 'your account') + '.', 409);
  const sender = await senderFor(token, g, from);
  let prev = null;
  if (thread && jobId != null) prev = await env.DB.prepare("SELECT thread_id,message_id FROM mail_log WHERE job_id=? AND thread_id IS NOT NULL ORDER BY at DESC LIMIT 1").bind(String(jobId)).first();
  const raw = b64url(utf8(buildMime({from: sender, fromName, to: recipients, subject, text, inReplyTo: prev?.message_id || ''})));
  const sent = await gmail(token, '/messages/send', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({raw, ...(prev?.thread_id ? {threadId: prev.thread_id} : {})})});
  let messageId = '';
  try { messageId = header(await gmail(token, `/messages/${sent.id}?format=metadata&metadataHeaders=Message-ID`), 'Message-ID'); } catch {}
  await env.DB.prepare('INSERT OR IGNORE INTO mail_log (job_id,kind,direction,at,by_email,from_addr,to_addr,subject,snippet,gmail_id,thread_id,message_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(jobId == null ? null : String(jobId), kind, 'out', new Date().toISOString(), by, sender, recipients.join(', '), oneLine(subject, 250), oneLine(text, 200), sent.id, sent.threadId, messageId).run();
  return {id: sent.id, threadId: sent.threadId};
}

// The address emails go from: the connected account, or another address (e.g. hello@) that is set up in
// that account's Gmail as a verified "Send mail as" address. Gmail would otherwise quietly swap the From
// back to the account's own address, so check first and say how to fix it.
export async function senderFor(token, g, from) {
  const want = String(from || '').trim().toLowerCase();
  if (!want || want === String(g.account || '').toLowerCase()) return g.account;
  if (!EMAIL.test(want)) throw fail('The "send emails from" address under Branding is not a valid email address.');
  let list = [];
  try { list = (await gmail(token, '/settings/sendAs')).sendAs || []; } catch {}
  const hit = list.find((a) => String(a.sendAsEmail || '').toLowerCase() === want);
  if (hit && (hit.isPrimary || hit.verificationStatus === 'accepted')) return hit.sendAsEmail;
  throw fail(`HQ is connected to ${g.account}, which can't send as ${want} yet. Either reconnect Google under Branding signed in as ${want}, or in ${g.account}'s Gmail add ${want} under Settings → Accounts → "Send mail as".`, 409);
}

// A short note to the owner (quote opened, payment in). Quietly skipped when Gmail sending isn't connected.
// `alsoOwner` copies in OWNER_EMAIL when HQ is connected to a different mailbox (e.g. hello@).
export async function notifyOwner(env, subject, text, {alsoOwner = false} = {}) {
  try {
    const {g} = await accessToken(env);
    if (!hasScope(g, 'send') || !g.account) return false;
    const own = alsoOwner && env.OWNER_EMAIL && env.OWNER_EMAIL.toLowerCase() !== g.account.toLowerCase() ? ', ' + env.OWNER_EMAIL : '';
    await sendMail(env, {to: g.account + own, subject, text, kind: 'alert', fromName: 'HD Events HQ', by: 'HQ'});
    return true;
  } catch { return false; }
}

// Pick up new messages on the threads HQ started (newest 25 active in the last 60 days).
export async function syncReplies(env, now = new Date()) {
  const {token, g} = await accessToken(env);
  if (!hasScope(g, 'read')) return {skipped: 'no read permission'};
  const since = new Date(now - 60 * 86400000).toISOString();
  const {results: threads} = await env.DB.prepare("SELECT thread_id, job_id, MAX(at) AS last FROM mail_log WHERE thread_id IS NOT NULL AND kind<>'alert' AND at>? GROUP BY thread_id ORDER BY last DESC LIMIT 25").bind(since).all();
  const ours = (await env.DB.prepare("SELECT DISTINCT from_addr AS a FROM mail_log WHERE direction='out'").all()).results.map((r) => r.a).filter((a) => a && EMAIL.test(a));
  let added = 0;
  for (const t of threads) {
    let d;
    try { d = await gmail(token, `/threads/${t.thread_id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Message-ID`); } catch { continue; }
    for (const m of d.messages || []) {
      const from = header(m, 'From');
      const mine = [g.account, ...ours].some((a) => a && from.toLowerCase().includes(a.toLowerCase()));
      const r = await env.DB.prepare('INSERT OR IGNORE INTO mail_log (job_id,kind,direction,at,by_email,from_addr,to_addr,subject,snippet,gmail_id,thread_id,message_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(t.job_id, mine ? 'other' : 'reply', mine ? 'out' : 'in', new Date(Number(m.internalDate) || now).toISOString(), mine ? g.account : '', oneLine(from, 200), oneLine(header(m, 'To'), 300), oneLine(header(m, 'Subject'), 250), oneLine(decodeEntities(m.snippet || ''), 200), m.id, t.thread_id, header(m, 'Message-ID')).run();
      added += r.meta?.changes || 0;
    }
  }
  return {threads: threads.length, added};
}
const decodeEntities = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// Per job: emails sent and received, the last of each, and whether the latest message is a client reply.
export async function mailSummary(env) {
  const {results} = await env.DB.prepare(`SELECT job_id, SUM(direction='out') AS sent, SUM(direction='in') AS received,
      MAX(CASE WHEN direction='out' THEN at END) AS lastOut, MAX(CASE WHEN direction='in' THEN at END) AS lastIn,
      MAX(CASE WHEN kind='reminder' THEN at END) AS lastReminder
    FROM mail_log WHERE job_id IS NOT NULL AND kind<>'alert' GROUP BY job_id`).all();
  return Object.fromEntries(results.map((r) => [r.job_id, {sent: r.sent, received: r.received, lastOut: r.lastOut || '', lastIn: r.lastIn || '', lastReminder: r.lastReminder || '', replied: !!r.lastIn && (!r.lastOut || r.lastIn > r.lastOut)}]));
}
export async function jobMail(env, jobId) {
  return (await env.DB.prepare("SELECT kind,direction,at,from_addr AS fromAddr,to_addr AS toAddr,subject,snippet,thread_id AS threadId FROM mail_log WHERE job_id=? AND kind<>'alert' ORDER BY at DESC LIMIT 100").bind(String(jobId)).all()).results;
}

// ---------- The email conversation on one job (the job's Email tab) ----------
// Reads the Gmail threads HQ started for this job, in full, oldest first. Falls back to the short copies in
// mail_log when Gmail reading isn't connected (or Gmail can't be reached).
const b64urlText = (s) => { try { const bin = atob(String(s || '').replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); } catch { return ''; } };
const htmlToText = (h) => decodeEntities(String(h)
  .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d|blockquote)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
// The text of a Gmail message (plain text if there is one, else the HTML as text) and its attachment names.
export function messageText(payload) {
  let plain = '', html = '';
  const files = [];
  const walk = (p) => {
    if (!p) return;
    if (p.filename) { files.push(p.filename); return; }
    if (p.mimeType === 'text/plain' && p.body?.data && !plain) plain = b64urlText(p.body.data);
    else if (p.mimeType === 'text/html' && p.body?.data && !html) html = b64urlText(p.body.data);
    (p.parts || []).forEach(walk);
  };
  walk(payload);
  return {text: (plain || htmlToText(html)).replace(/\r\n/g, '\n').trim(), files};
}
// Split a reply from the earlier messages it quotes ("On … wrote:", Outlook's "From: … Sent:", "> " lines).
export function splitQuoted(text) {
  const t = String(text || '');
  const marks = [/\n[ \t]*On [^\n]{0,200}(\n[^\n]{0,200})?wrote:[ \t]*\n/, /\n[ \t]*-{2,}[ \t]*Original Message[ \t]*-{2,}/i, /\n_{8,}\s*\nFrom:/, /\nFrom: [^\n]+\n(Sent|Date): /, /\n[ \t]*Ar [^\n]{0,200}(\n[^\n]{0,200})?ysgrifennodd[^\n]*:[ \t]*\n/];
  let cut = -1;
  for (const re of marks) { const m = ('\n' + t).match(re); if (m && (cut < 0 || m.index < cut)) cut = m.index; }
  if (cut < 0) {
    // Only "> " lines (and blanks) to the end: the quoted earlier message.
    const lines = t.split('\n');
    let i = lines.length;
    while (i > 0 && (/^\s*>/.test(lines[i - 1]) || !lines[i - 1].trim())) i--;
    if (i > 0 && i < lines.length && lines.slice(i).some((l) => /^\s*>/.test(l))) cut = lines.slice(0, i).join('\n').length + 1;
  }
  if (cut <= 0) return {body: t.trim(), quoted: ''};
  return {body: t.slice(0, Math.max(0, cut - 1)).trim(), quoted: t.slice(Math.max(0, cut - 1)).trim()};
}
const addressOf = (s) => (String(s || '').match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] || String(s || '').trim()).toLowerCase();

// Keep a Gmail thread on a job: every message goes in the mail log, so counts and replies include it.
async function logThread(env, jobId, thread, account) {
  const ours = (await env.DB.prepare("SELECT DISTINCT from_addr AS a FROM mail_log WHERE direction='out'").all()).results.map((r) => String(r.a || '').toLowerCase());
  const mine = new Set([String(account || '').toLowerCase(), ...ours].filter(Boolean));
  for (const m of thread.messages || []) {
    const from = header(m, 'From'), out = mine.has(addressOf(from));
    await env.DB.prepare('INSERT OR IGNORE INTO mail_log (job_id,kind,direction,at,by_email,from_addr,to_addr,subject,snippet,gmail_id,thread_id,message_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(String(jobId), out ? 'other' : 'reply', out ? 'out' : 'in', new Date(Number(m.internalDate) || Date.now()).toISOString(), out ? account : '', oneLine(from, 200), oneLine(header(m, 'To'), 300), oneLine(header(m, 'Subject'), 250), oneLine(decodeEntities(m.snippet || ''), 200), m.id, thread.id, header(m, 'Message-ID')).run();
  }
}
const META = '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Message-ID';
const plain = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
// Is this subject about this job? It must carry the job's quote or invoice number and its name: a few early
// numbers were used by two jobs, so the number alone isn't proof.
export function subjectIsJob(subject, job) {
  const s = plain(subject), title = plain(job?.title);
  return !!title && s.includes(title) && [job.quoteNo, job.invoiceNo].some((n) => n && new RegExp('(^|[^a-z0-9-])' + plain(n) + '(?![0-9])').test(s));
}
const mailAddress = (v) => (/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(String(v || '').trim()) ? String(v).trim() : '');

// Other conversations with this client in the last year that aren't on this job (or its other quotes).
export async function otherThreads(env, job, jobs, clientEmail = '') {
  const addr = mailAddress(clientEmail);
  const {token, g} = await accessToken(env);
  if (!addr || !hasScope(g, 'read')) return {threads: []};
  const root = job.parentJobId || job.id;
  const family = new Set(jobs.filter((j) => j.id === root || j.parentJobId === root).map((j) => String(j.id)));
  const {results} = await env.DB.prepare("SELECT DISTINCT thread_id, job_id, kind FROM mail_log WHERE thread_id IS NOT NULL").all();
  const owner = new Map(results.filter((r) => r.job_id != null).map((r) => [r.thread_id, String(r.job_id)]));
  const alerts = new Set(results.filter((r) => r.kind === 'alert').map((r) => r.thread_id));
  const found = (await gmail(token, '/threads?maxResults=15&q=' + encodeURIComponent(`{from:${addr} to:${addr} cc:${addr}} newer_than:1y`))).threads || [];
  const list = found.filter((t) => !alerts.has(t.id) && !family.has(owner.get(t.id)));
  const threads = (await Promise.all(list.map((t) => gmail(token, `/threads/${t.id}${META}`).catch(() => null)))).filter(Boolean).map((d) => {
    const first = d.messages?.[0], last = d.messages?.at(-1), id = owner.get(d.id), other = id && jobs.find((j) => String(j.id) === id);
    return {id: d.id, subject: header(first, 'Subject') || '(no subject)', from: header(last, 'From'), at: new Date(Number(last?.internalDate) || 0).toISOString(), count: d.messages?.length || 0,
      snippet: oneLine(decodeEntities(last?.snippet || ''), 200), ...(other ? {jobId: other.id, jobTitle: other.title} : id ? {deletedJob: true} : {})};
  });
  return {threads: threads.sort((a, b) => b.at.localeCompare(a.at))};
}
// Put a conversation on a job by hand. One that's already on another job stays there.
export async function attachThread(env, job, threadId, jobs) {
  if (!/^[0-9a-f]{8,32}$/i.test(String(threadId))) throw fail('Unknown conversation');
  const {token, g} = await accessToken(env);
  if (!hasScope(g, 'read')) throw fail('Reconnect Google under Branding and allow Gmail first.', 409);
  const {results} = await env.DB.prepare('SELECT DISTINCT job_id FROM mail_log WHERE thread_id=? AND job_id IS NOT NULL').bind(threadId).all();
  if (results.some((r) => String(r.job_id) !== String(job.id) && jobs.some((j) => String(j.id) === String(r.job_id)))) throw fail('That conversation is already on another job.', 409);
  await logThread(env, job.id, {id: threadId, ...(await gmail(token, `/threads/${threadId}${META}`))}, g.account);
  await env.DB.prepare("UPDATE mail_log SET job_id=? WHERE thread_id=? AND kind<>'alert'").bind(String(job.id), threadId).run();
  return {ok: true};
}

// Only this job's emails: the threads HQ sent or was told belong to it, plus any whose subject carries the
// job's number and name (sent from Gmail directly). Everything else with the client is in otherThreads.
export async function jobThread(env, jobId, job = null) {
  const id = String(jobId);
  const {results: rows} = await env.DB.prepare("SELECT kind,direction,at,from_addr AS fromAddr,to_addr AS toAddr,subject,snippet,thread_id AS threadId,gmail_id AS gmailId FROM mail_log WHERE job_id=? AND kind<>'alert' ORDER BY at ASC LIMIT 200").bind(id).all();
  let threads = [...new Set(rows.map((r) => r.threadId).filter(Boolean))].slice(-20);
  let account = '', live = false, messages = [], error = '';
  try {
    const {token, g} = await accessToken(env);
    account = g.account || '';
    const numbers = [job?.quoteNo, job?.invoiceNo].filter(Boolean);
    if (hasScope(g, 'read') && numbers.length) {
      const found = (await gmail(token, '/threads?maxResults=10&q=' + encodeURIComponent(`{${numbers.map((n) => `subject:"${n}"`).join(' ')}} newer_than:1y`))).threads || [];
      for (const t of found.filter((x) => !threads.includes(x.id))) {
        if (await env.DB.prepare('SELECT 1 AS x FROM mail_log WHERE thread_id=? LIMIT 1').bind(t.id).first()) continue; // on another job
        const d = await gmail(token, `/threads/${t.id}${META}`);
        if (!subjectIsJob(header(d.messages?.[0], 'Subject'), job)) continue;
        await logThread(env, id, {...d, id: t.id}, account);
        threads.push(t.id);
      }
    }
    if (hasScope(g, 'read') && threads.length) {
      const ours = new Set([account, ...rows.filter((r) => r.direction === 'out').map((r) => addressOf(r.fromAddr))].filter(Boolean).map((a) => a.toLowerCase()));
      for (const t of threads) {
        const d = await gmail(token, `/threads/${t}?format=full`);
        for (const m of d.messages || []) {
          const from = header(m, 'From');
          const {text, files} = messageText(m.payload);
          const {body, quoted} = splitQuoted(text);
          messages.push({id: m.id, threadId: t, direction: ours.has(addressOf(from)) ? 'out' : 'in', at: new Date(Number(m.internalDate) || Date.now()).toISOString(),
            from, to: header(m, 'To'), subject: header(m, 'Subject'), body: body.slice(0, 20000), quoted: quoted.slice(0, 20000), files});
        }
      }
      live = true;
    }
  } catch (e) { messages = []; live = false; error = String(e.message || e); }
  if (!live) messages = rows.map((r) => ({id: r.gmailId, threadId: r.threadId, direction: r.direction, at: r.at, from: r.fromAddr, to: r.toAddr, subject: r.subject, body: r.snippet, quoted: '', files: [], short: true}));
  const seen = new Set();
  messages = messages.filter((m) => !m.id || (!seen.has(m.id) && seen.add(m.id))).sort((a, b) => a.at.localeCompare(b.at));
  // Who a reply goes to: whoever last wrote in, otherwise whoever HQ last wrote to. Same subject, with "Re:".
  const lastIn = [...messages].reverse().find((m) => m.direction === 'in');
  const lastOut = [...messages].reverse().find((m) => m.direction === 'out');
  const subj = (messages.find((m) => m.subject)?.subject || '').replace(/^\s*((re|fw|fwd|ateb)\s*:\s*)+/i, '');
  return {live, account, messages, ...(error && !messages.length ? {gmailError: error} : {}),
    reply: messages.length ? {to: lastIn ? addressOf(lastIn.from) : String(lastOut?.to || '').split(',').map(addressOf).filter(Boolean).join(', '), subject: subj ? 'Re: ' + subj : ''} : null};
}

// "Test Google connection": try each thing HQ does with Google and report Google's own answer, so a
// switched-off API or a missing "Send mail as" address shows plainly instead of failing quietly later.
export async function googleTest(env, from = '') {
  const out = [];
  const step = async (name, fn) => { try { out.push({name, ok: true, detail: (await fn()) || 'OK'}); } catch (e) { out.push({name, ok: false, detail: String(e.message || e)}); } };
  let token, g;
  await step('Google sign-in', async () => { ({token, g} = await accessToken(env)); return 'Signed in as ' + g.account; });
  if (!token) return out;
  await step('Gmail', async () => 'Mailbox ' + (await gmail(token, '/profile')).emailAddress);
  await step('Send from ' + (from || g.account), async () => 'Emails will go from ' + await senderFor(token, g, from));
  await step('Calendar', async () => {
    const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1', {headers: {authorization: 'Bearer ' + token}});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error('Calendar said: ' + (d.error?.message || r.status));
    return 'Calendar reachable';
  });
  return out;
}
