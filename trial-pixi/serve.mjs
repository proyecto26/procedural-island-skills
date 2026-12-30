// Serves out/ on port 5694. A page on a tablet or phone tells what it measured with POST /report?name=…, which is kept in out/reports/.
import { createServer } from 'node:http'; import { mkdir, readFile, writeFile } from 'node:fs/promises';
const kept = `${import.meta.dirname}/out/reports`; await mkdir(kept, { recursive: true });
createServer(async (q, r) => {
  try {
    const { pathname: p, searchParams } = new URL(q.url, 'http://x');
    if (q.method === 'POST' && p === '/report') { const parts = []; let size = 0; for await (const c of q) { size += c.length; if (size > 4e6) throw new Error('too large'); parts.push(c); } await writeFile(`${kept}/${(searchParams.get('name') ?? 'report').replace(/[^\w.-]/g, '_').slice(0, 60)}`, Buffer.concat(parts)); r.writeHead(204); r.end(); return; }
    const body = await readFile(`${import.meta.dirname}/out${p.replaceAll('..', '')}`); r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html', 'cache-control': 'no-store' }); r.end(body);
  } catch { r.writeHead(404); r.end(); }
}).listen(5694, '127.0.0.1');
