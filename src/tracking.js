// Quote / invoice link views: when a client opens their /q/<token> page, the page pings /q/<token>/seen
// after a couple of seconds on screen. Link scanners and chat-app previews fetch the page but rarely run
// its script or stay, and known bots are ignored, so a view means a person looked.
// Views from the same device within 30 minutes count as one visit.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|skype|slack|linkedin|twitter|pinterest|embedly|outlook|microsoft office|ms-office|safelinks|proofpoint|mimecast|barracuda|symantec|scanner|headless|phantom|python|curl|wget|go-http|java\/|okhttp|axios|node-fetch|lighthouse/i;
const SESSION_MS = 30 * 60 * 1000;
export const isBot = (ua) => !ua || !/mozilla/i.test(ua) || BOT.test(ua);
export function device(ua = '') {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua))) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/CrOS/.test(ua)) return 'Chromebook';
  return 'Computer';
}
// Record one view. Returns {first: true} the first time this job's quote (or invoice) is seen.
export async function recordView(env, req, jobId, kind, now = new Date()) {
  const ua = req.headers.get('user-agent') || '';
  if (isBot(ua)) return {ignored: true};
  const dev = device(ua), place = String(req.cf?.city || '').slice(0, 60), at = now.toISOString();
  const id = String(jobId);
  const last = await env.DB.prepare('SELECT id,last_at,device FROM link_views WHERE job_id=? AND kind=? ORDER BY last_at DESC LIMIT 1').bind(id, kind).first();
  if (last && last.device === dev && now - Date.parse(last.last_at) < SESSION_MS) {
    await env.DB.prepare('UPDATE link_views SET last_at=?, hits=hits+1 WHERE id=?').bind(at, last.id).run();
    return {first: false};
  }
  await env.DB.prepare('INSERT INTO link_views (job_id,kind,first_at,last_at,hits,device,place) VALUES (?,?,?,?,1,?,?)').bind(id, kind, at, at, dev, place).run();
  return {first: !last};
}
// Per job and kind: number of visits, first and last time, and the last device and town.
export async function viewSummary(env) {
  const {results} = await env.DB.prepare(`SELECT v.job_id, v.kind, COUNT(*) AS visits, MIN(v.first_at) AS first, MAX(v.last_at) AS last,
      (SELECT device FROM link_views w WHERE w.job_id=v.job_id AND w.kind=v.kind ORDER BY last_at DESC LIMIT 1) AS device,
      (SELECT place FROM link_views w WHERE w.job_id=v.job_id AND w.kind=v.kind ORDER BY last_at DESC LIMIT 1) AS place
    FROM link_views v GROUP BY v.job_id, v.kind`).all();
  const out = {};
  for (const r of results) (out[r.job_id] ||= {})[r.kind] = {visits: r.visits, first: r.first, last: r.last, device: r.device || '', place: r.place || ''};
  return out;
}
export async function jobViews(env, jobId) {
  return (await env.DB.prepare('SELECT kind,first_at AS first,last_at AS last,hits,device,place FROM link_views WHERE job_id=? ORDER BY last_at DESC LIMIT 50').bind(String(jobId)).all()).results;
}
