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
export async function notifyOwner(env, subject, text) {
  try {
    const {g} = await accessToken(env);
    if (!hasScope(g, 'send') || !g.account) return false;
    await sendMail(env, {to: g.account, subject, text, kind: 'alert', fromName: 'HD Events HQ', by: 'HQ'});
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
