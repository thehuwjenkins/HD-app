// Writes .worker/index.js: a small Cloudflare Worker with every file in public/ packed inside it.
// (Uploading files separately with Workers static assets needs its own sign-in, which Claude's cloud sessions can't use.)
import {readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join, extname, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), pub = join(root, 'public'), out = join(root, '.worker');
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2'};
rmSync(out, {recursive: true, force: true}); mkdirSync(out);
const files = readdirSync(pub, {recursive: true, withFileTypes: true}).filter(f => f.isFile() && f.name !== '_headers').map(f => join(f.parentPath, f.name).slice(pub.length + 1).replaceAll('\\', '/')).sort();
const rows = files.map((f, i) => {
  const type = TYPES[extname(f)]; if (!type) throw new Error('No content type for ' + f);
  copyFileSync(join(pub, f), join(out, `f${i}.bin`));
  return {i, path: '/' + f, type, tag: '"' + createHash('sha256').update(readFileSync(join(pub, f))).digest('hex').slice(0, 20) + '"'};
});
writeFileSync(join(out, 'index.js'), `${rows.map(r => `import f${r.i} from './f${r.i}.bin';`).join('\n')}
const FILES = {${rows.map(r => `${JSON.stringify(r.path)}: [f${r.i}, ${JSON.stringify(r.type)}, ${JSON.stringify(r.tag)}]`).join(',\n')}};
const SAFE = {'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY'};
export default {fetch(req) {
  const url = new URL(req.url), p = url.pathname;
  if (url.hostname === 'digitallecterns.com') return new Response(null, {status: 301, headers: {location: 'https://www.digitallecterns.com' + p + url.search, ...SAFE}});
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', {status: 405, headers: {allow: 'GET, HEAD', ...SAFE}});
  const move = to => new Response(null, {status: 301, headers: {location: to + url.search, ...SAFE}});
  if (p === '/index.html') return move('/');
  if (p.endsWith('.html') && Object.hasOwn(FILES, p) && p !== '/404.html') return move(p.slice(0, -5));
  if (p.length > 1 && p.endsWith('/') && Object.hasOwn(FILES, p.slice(0, -1) + '.html')) return move(p.slice(0, -1));
  const key = p === '/' ? '/index.html' : Object.hasOwn(FILES, p) ? p : p + '.html';
  const found = Object.hasOwn(FILES, key) && key !== '/404.html', [body, type, tag] = FILES[found ? key : '/404.html'];
  const headers = {'content-type': type, 'cache-control': found && p.startsWith('/assets/') ? 'public, max-age=604800' : 'public, max-age=0, must-revalidate', ...SAFE};
  if (found) {
    headers.etag = tag;
    if ((req.headers.get('if-none-match') || '').replace('W/', '') === tag) return new Response(null, {status: 304, headers});
  }
  return new Response(req.method === 'HEAD' ? null : body, {status: found ? 200 : 404, headers});
}};
`);
console.log(`Packed ${rows.length} files into .worker`);
