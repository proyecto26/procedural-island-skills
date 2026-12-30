// Serves out/ on port 5694.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises';
createServer(async (q, r) => { try { const p = new URL(q.url, 'http://x').pathname, body = await readFile(`${import.meta.dirname}/out${p.replaceAll('..', '')}`); r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(body); } catch { r.writeHead(404); r.end(); } }).listen(5694, '127.0.0.1');
