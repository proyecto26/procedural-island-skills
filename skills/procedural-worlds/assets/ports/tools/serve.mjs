// Serves the pages of a port. A page on a tablet or phone tells what it measured with POST /report?name=…, which is kept in reports/ and never served.
// Behind a tunnel, give its host: TRIAL_HOST=name.example.com npm run serve
import { createServer } from 'node:http'; import { mkdir, readFile, writeFile } from 'node:fs/promises';
const TYPES = { js: 'text/javascript', html: 'text/html', json: 'application/json', png: 'image/png', jpg: 'image/jpeg' };

/** `folder` is that of the port: its pages are in out/. */
export async function serve(folder, port) {
  const kept = `${folder}/reports`, tunnel = process.env.TRIAL_HOST; await mkdir(kept, { recursive: true });
  // The names this server answers to, and the one origin that may report under each: other sites open in the same browser may do neither.
  const origins = new Map([...['localhost', '127.0.0.1'].map((name) => [`${name}:${port}`, `http://${name}:${port}`]), ...(tunnel ? [[tunnel, `https://${tunnel}`]] : [])]);
  createServer(async (q, r) => {
    const end = (code, type, body) => { r.writeHead(code, { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...(type && { 'content-type': type }) }); r.end(body); };
    try {
      const origin = origins.get(q.headers.host); if (!origin) return end(403);
      const { pathname: p, searchParams } = new URL(q.url, 'http://x');
      if (q.method === 'POST') {
        const name = searchParams.get('name') ?? ''; if (p !== '/report' || q.headers.origin !== origin || !/^[\w-]{1,50}\.(json|jpg)$/.test(name)) return end(403);
        const parts = []; let size = 0; for await (const c of q) { size += c.length; if (size > 4e6) return end(413); parts.push(c); }
        await writeFile(`${kept}/${name}`, Buffer.concat(parts)); return end(204);
      }
      const body = await readFile(`${folder}/out${p.replaceAll('..', '')}`); end(200, TYPES[p.split('.').pop()] ?? 'application/octet-stream', body);
    } catch { end(404); }
  }).listen(port, '127.0.0.1');
}
