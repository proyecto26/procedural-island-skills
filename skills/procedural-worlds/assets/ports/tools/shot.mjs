// Takes the pictures of one moment: that of three.js and that of the port. Ends with 1 if anything went wrong: an error of the page or of the graphics card, no end in time, or a picture
// that is missing or of one colour.
import { open } from './browser.mjs';

/** `port` is where the pages of the port are served, and `own` its name there. */
export async function shot({ port, own, query = '', name = 'a' }) {
  const wrong = [], seen = new Map(), QUIET = /console\.groupEnd|GL Driver Message|\[HMR\]|favicon/, BAD = /Invalid|validation|WebGL: INVALID|GL_INVALID|error|FAIL|uniform\?|refused|not supported|Device lost|no code for/i;
  const b = await open(), p = await b.newPage({ viewport: { width: 1200, height: 1440 } }), end = async () => {
    let n = 0; for (const [t, c] of seen) if (n++ < 16) console.log(c > 1 ? `x${c}` : '', t); for (const w of [...new Set(wrong)].slice(0, 12)) console.log('WRONG', w); await Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(wrong.length ? 1 : 0); };
  setTimeout(() => { wrong.push('too slow'); end(); }, 110000);
  p.on('console', (m) => { const t = m.text().slice(0, 600); if (QUIET.test(t)) return; seen.set(t.slice(0, 420), (seen.get(t.slice(0, 420)) ?? 0) + 1); if (m.type() === 'error' || BAD.test(t)) wrong.push(t); }); p.on('requestfailed', (r) => wrong.push(`not loaded ${r.url()}`));
  let broken; const stop = new Promise((r) => { broken = r; }); p.on('pageerror', (e) => { wrong.push(e.stack.slice(0, 1200)); broken(); }); p.on('crash', () => { wrong.push('the page crashed'); broken(); });
  const sole = /\bsole\b/.test(query); for (let i = 0; i < 100 && !await fetch(`http://localhost:${port}/index.html`).then((r) => r.ok, () => false); i++) await new Promise((r) => setTimeout(r, 200));
  await p.goto(`http://localhost:${port}/${sole ? own : 'index'}.html?strict=1&${query}`, { waitUntil: 'commit' }); await Promise.race([stop, p.waitForFunction(() => window.DONE, null, { timeout: 95000 }).catch(() => wrong.push('not done'))]);
  for (const id of sole || /\bquick\b/.test(query) ? [own] : ['three', own]) {
    if (!await p.$(`#${id}`)) { wrong.push(`no picture of ${id}`); continue; } const png = await p.locator(`#${id}`).screenshot({ path: `out/${name}-${id}.png` });
    // How much the picture varies. A canvas that nothing was drawn to has one colour.
    const spread = await p.evaluate(async (data) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), c = new OffscreenCanvas(60, 36), x = c.getContext('2d'); x.drawImage(i, 0, 0, 60, 36); const d = x.getImageData(0, 0, 60, 36).data; let m = 0, s = 0; const n = d.length / 4; for (let k = 0; k < d.length; k += 4) m += d[k + 1] / n; for (let k = 0; k < d.length; k += 4) s += (d[k + 1] - m) ** 2 / n; return Math.sqrt(s); }, png.toString('base64')).catch((e) => { wrong.push(e.message); return 99; });
    if (spread < 2) wrong.push(`the picture of ${id} has one colour`);
  }
  await end();
}
