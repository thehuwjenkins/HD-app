// A pretend Gmail holding the given threads: {id: [subject, client address]}, one message each.
import {makeD1} from './fakes.js';
const OWNER = 'owner@example.com';
export async function connectedEnv(threads) {
  const scopes = 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
  const env = {DB: makeD1(), GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret'};
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hq-google-drive:secret'));
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, k, new TextEncoder().encode('refresh'));
  const b = (x) => Buffer.from(x).toString('base64');
  await env.DB.prepare('INSERT INTO integrations (name,data,updated_at) VALUES (?,?,?)').bind('google', JSON.stringify({refresh: b(iv) + '.' + b(new Uint8Array(ct)), account: OWNER, scopes}), 'now').run();
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url)), ok = (v) => new Response(JSON.stringify(v), {status: 200});
    if (u.href === 'https://oauth2.googleapis.com/token') return ok({access_token: 'tok', scope: scopes});
    const one = u.pathname.match(/\/threads\/(\w+)$/);
    if (one) {
      const [subject, client] = threads[one[1]];
      return ok({id: one[1], messages: [{id: 'm-' + one[1], internalDate: '1766000000000', snippet: 'Hello', payload: {mimeType: 'text/plain', headers: [{name: 'From', value: OWNER}, {name: 'To', value: client}, {name: 'Subject', value: subject}], body: {data: Buffer.from('Hello').toString('base64url')}}}]});
    }
    if (u.pathname.endsWith('/threads')) {
      const q = u.searchParams.get('q'), nums = [...q.matchAll(/subject:"([^"]+)"/g)].map((m) => m[1]);
      return ok({threads: Object.entries(threads).filter(([, [s, c]]) => (nums.length ? nums.some((n) => s.includes(n)) : q.includes(c))).map(([id]) => ({id}))});
    }
    throw Error('unexpected fetch ' + url);
  };
  return {env, restore: () => { globalThis.fetch = real; }};
}
