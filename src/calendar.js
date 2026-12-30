// Booked jobs on the owner's Google Calendar, with the crew who accepted the job invited.
// Runs every 10 minutes: creates, updates or removes one event per booked job. An event is only
// written when something on it changes (time, venue, title, crew), so crew get an update email only then.
import {accessToken, getRow, SCOPES} from './google.js';
import {loadState} from './store.js';
import {stageOf, crewTimesText} from '../public/app/stock.js';

const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const BOOKED = ['booked', 'out', 'returned', 'invoiced'];
const MAX_CHANGES = 20; // per run; the rest follow on the next run
const DAY = /^\d{4}-\d{2}-\d{2}$/, TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

async function hash(o) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(o)));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const nextDay = (d) => new Date(Date.parse(d + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);

// The calendar event for a job, or null when it shouldn't be on the calendar.
export function eventFor(job, state, origin = 'https://hq.hd-events.co.uk', today = new Date().toISOString().slice(0, 10)) {
  if (!BOOKED.includes(stageOf(job))) return null;
  const s = String(job.start || ''), e = String(job.end || job.start || '');
  if (!DAY.test(s.slice(0, 10)) || !DAY.test(e.slice(0, 10))) return null;
  if (e.slice(0, 10) < new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10)) return null; // long past
  let start, end;
  if (TIME.test(s) && TIME.test(e) && e.slice(0, 16) > s.slice(0, 16)) {
    start = {dateTime: s.slice(0, 16) + ':00', timeZone: 'Europe/London'};
    end = {dateTime: e.slice(0, 16) + ':00', timeZone: 'Europe/London'};
  } else {
    const a = s.slice(0, 10), b = e.slice(0, 10) < a ? a : e.slice(0, 10);
    start = {date: a}; end = {date: nextDay(b)};
  }
  const staff = new Map((state.staff || []).map((p) => [String(p.id), p]));
  const crew = (state.crewInvites || []).filter((i) => String(i.jobId) === String(job.id) && i.status === 'Accepted')
    .map((i) => staff.get(String(i.staffId))).filter((p) => p && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(p.email || '').trim()));
  const emails = [...new Set(crew.map((p) => String(p.email).trim().toLowerCase()))].sort();
  return {
    summary: job.title + (job.client ? ' · ' + job.client : ''),
    location: job.venue || '',
    description: [job.client && 'Client: ' + job.client, job.venue && 'Venue: ' + job.venue, crewTimesText(job), crew.length && 'Crew: ' + crew.map((p) => p.name || p.email).join(', '), 'Open in HQ: ' + origin + '/#Pipeline'].filter(Boolean).join('\n'),
    start, end,
    attendees: emails.map((email) => ({email})),
    extendedProperties: {private: {hqJob: String(job.id)}},
    reminders: {useDefault: true},
  };
}

async function cal(token, path, init = {}) {
  const r = await fetch(API + path, {...init, headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(init.headers || {})}});
  if (r.status === 404 || r.status === 410) return null;
  const d = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error('Google Calendar said: ' + (d.error?.message || r.status)), {status: 502});
  return d;
}

export async function syncCalendar(env, {force = false, origin} = {}) {
  const g = await getRow(env, 'google');
  if (!g?.refresh || !String(g.scopes || '').split(' ').includes(SCOPES.calendar)) return {skipped: 'calendar not connected'};
  const {state} = await loadState(env);
  const {results} = await env.DB.prepare("SELECT name,data FROM integrations WHERE name LIKE 'gcal:%'").all();
  const known = new Map(results.map((r) => [r.name.slice(5), JSON.parse(r.data)]));
  const want = new Map();
  for (const j of state.jobs || []) { const ev = eventFor(j, state, origin); if (ev) want.set(String(j.id), ev); }
  const todo = [];
  for (const [id, ev] of want) { const h = await hash(ev); if (force || known.get(id)?.hash !== h) todo.push({id, ev, h}); }
  for (const [id, k] of known) if (!want.has(id)) todo.push({id, remove: k});
  if (!todo.length) return {changed: 0};
  const {token} = await accessToken(env);
  let changed = 0;
  for (const t of todo.slice(0, MAX_CHANGES)) {
    const k = known.get(t.id);
    if (t.remove) {
      if (k?.id) await cal(token, `/${encodeURIComponent(k.id)}?sendUpdates=all`, {method: 'DELETE'});
      await env.DB.prepare('DELETE FROM integrations WHERE name=?').bind('gcal:' + t.id).run();
    } else {
      let d = k?.id ? await cal(token, `/${encodeURIComponent(k.id)}?sendUpdates=all`, {method: 'PATCH', body: JSON.stringify(t.ev)}) : null;
      if (!d) d = await cal(token, '?sendUpdates=all', {method: 'POST', body: JSON.stringify(t.ev)});
      await env.DB.prepare('INSERT INTO integrations (name,data,updated_at) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at')
        .bind('gcal:' + t.id, JSON.stringify({id: d.id, hash: t.h, link: d.htmlLink || ''}), new Date().toISOString()).run();
    }
    changed++;
  }
  return {changed, pending: Math.max(0, todo.length - MAX_CHANGES)};
}
