// A small practice site with known faults.
import {createServer} from 'node:http';
export const html = ({title = '', desc = '', h1 = 'Heading', head = '', body = '', words = 200} = {}) =>
  `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width">${title && `<title>${title}</title>`}${desc && `<meta name="description" content="${desc}">`}${head}</head><body>${h1 && `<h1>${h1}</h1>`}<p>${'word '.repeat(words)}</p>${body}</body></html>`;

export async function practiceSite(routes) {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({url: req.url, agent: req.headers['user-agent'], label: req.headers['x-synthetic-traffic']});
    const r = routes[req.url];
    const v = typeof r === 'function' ? r(seen) : r;
    if (v === undefined) { res.writeHead(404, {'content-type': 'text/html'}); return res.end('nope'); }
    const {status = 200, headers = {}, body = '', delay = 0} = typeof v === 'string' ? {body: v} : v;
    setTimeout(() => { res.writeHead(status, {'content-type': req.url.endsWith('.xml') ? 'application/xml' : req.url.endsWith('.txt') ? 'text/plain' : 'text/html', ...headers}); res.end(body); }, delay);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {origin: `http://127.0.0.1:${server.address().port}`, seen, close: () => { server.closeAllConnections(); server.close(); }};
}
