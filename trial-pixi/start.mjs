// start.mjs [webgpu|webgl] [openings] [quality]: from opening the page to the first picture that answers, of both apps, in Chrome on this computer. Cold is a browser with an empty profile, warm the same page again in that browser.
// macOS keeps compiled shaders of its own too, so the first opening after a change of shaders is the only one that is cold all through; it is shown apart. It fails over LIMIT times three.js, or when one opening of either does not come to a picture.
import { readFile } from 'node:fs/promises'; import { open } from './browser.mjs';
const [api = 'webgpu', times = '10', quality = 'high'] = process.argv.slice(2), LIMIT = 1.3, early = await readFile('watch-start.js', 'utf8'), got = { pixi: { cold: [], warm: [] }, three: { cold: [], warm: [] } }; let bad = 0;
const page = { pixi: `app.html?api=${api}&quality=${quality}&world=village&seed=26`, three: `three.html?${api}&quality=${quality}&world=village&seed=26` }, part = (a, k = 0.5) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))];
for (let k = 0; k < Number(times); k++) for (const engine of k % 2 ? ['three', 'pixi'] : ['pixi', 'three']) {
  const b = await open(), c = await b.newContext({ viewport: { width: 1200, height: 720 } }); await c.addInitScript(early);
  for (const kind of ['cold', 'warm']) { const p = await c.newPage(); await p.goto(`http://localhost:5694/${page[engine]}`); const ok = await p.waitForFunction(() => window.FRAMES.usable, null, { timeout: 25000 }).then((h) => h.jsonValue(), () => 0), drawn = await p.evaluate(() => (window.__WORLD__?.renderer?.backend ? (__WORLD__.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl') : /WebGPU/.test(document.querySelector('#engine')?.textContent) ? 'webgpu' : 'webgl')); if (!ok || drawn !== api) { bad++; console.log('BAD', engine, kind, ok ? `draws with ${drawn}` : 'no picture'); } else got[engine][kind].push(ok); await p.close(); }
  await b.close();
}
for (const kind of ['cold', 'warm']) { const [a, b] = [got.pixi[kind], got.three[kind]], t = part(a) / part(b), ok = t <= LIMIT; if (!ok) bad++; const s = (v) => `${(part(v) / 1000).toFixed(2)} s (first ${(v[0] / 1000).toFixed(2)}, slowest ${(Math.max(...v) / 1000).toFixed(2)})`; console.log(ok ? 'ok ' : 'BAD', api, quality, kind, `${t.toFixed(2)} times: PixiJS ${s(a)}, three.js ${s(b)}`); }
process.exit(bad ? 1 : 0);
