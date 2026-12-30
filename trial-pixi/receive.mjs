// receive.mjs <address in the local network>:<port> <key> <address of pixi.html> "name|query"…: takes the results of a tablet whose page is served
// elsewhere, one after the other in the same tab, and stops after the last one. The first address to open is printed.
import { createServer } from 'node:http'; import { mkdir, writeFile } from 'node:fs/promises';
const [at, key, page, ...tests] = process.argv.slice(2), [host, port] = at.split(':'), left = tests.map((t) => t.split('|')), kept = `${import.meta.dirname}/reports`; await mkdir(kept, { recursive: true });
const url = ([name, query]) => `${page}?${query}&fps=1&back=${at}&key=${key}&name=${name}`; let now = left.shift();
const server = createServer({ maxHeaderSize: 131072 }, async (q, r) => {
  const { pathname, searchParams: s } = new URL(q.url, 'http://x'); if (q.method === 'GET' && pathname === '/start' && s.get('key') === key && now) { console.log('begun'); r.writeHead(302, { location: url(now) }); return r.end(); }
  if (q.method !== 'GET' || pathname !== '/result' || q.headers.host !== at || s.get('key') !== key || s.get('name') !== now?.[0]) { r.writeHead(403); return r.end(); }
  const name = now[0]; now = left.shift(); await writeFile(`${kept}/${name}.txt`, `${s.get('agent')}\n${s.get('lines')}\n`); await writeFile(`${kept}/${name}.jpg`, Buffer.from(s.get('picture') ?? '', 'base64')); console.log(`== ${name}\n${s.get('lines')}`);
  if (now) { r.writeHead(302, { location: url(now) }); return r.end(); }
  r.writeHead(200, { 'content-type': 'text/html' }); r.end('<meta name="viewport" content="width=device-width"><h1 style="font:2em sans-serif">Done. You can close this tab.</h1>'); server.close(); setTimeout(() => process.exit(0), 500);
}); server.listen(Number(port), host, () => console.log(`http://${at}/start?key=${key}`));
