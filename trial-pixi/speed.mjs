// speed.mjs [webgpu|webgl …]: how long PixiJS and three.js take for each picture on this computer. 60 frames to warm up, then three runs of 100 each, the engines taking turns; of each number the worst run counts.
// Ends with 1 if PixiJS takes more than LIMIT times as long as three.js, also while the hour goes on, and with 2 if the computer is too busy to tell.
import { cpus, loadavg } from 'node:os';
import { open } from './browser.mjs';
const LIMIT = { middle: 1.2, slow: 1.3 }, apis = process.argv.slice(2).length ? process.argv.slice(2) : ['webgpu', 'webgl']; let bad = 0; const quiet = () => { if (loadavg()[0] > cpus().length * 1.5) { console.log(`too busy: load ${loadavg()[0].toFixed(0)}`); process.exit(2); } }; quiet();
for (const api of apis) for (const at of ['street', 'far', 'whale']) {
  const b = await open(), p = await b.newPage(); await p.goto(`http://localhost:5694/index.html?at=${at}&api=${api}&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
  const r = await p.evaluate(async () => {
    const { island, spot, atmosphere } = V, one = (c) => { const g = document.createElement('canvas'); g.width = g.height = 1; const x = g.getContext('2d', { willReadFrequently: true }); return () => { x.drawImage(c, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); }; }, sorted = (a) => a.sort((x, y) => x - y);
    // The picture is read back after each frame, so the time holds the work of the graphics card too.
    const run = async (draw, read, n) => { const all = []; for (let i = 0; i < n; i++) { const t = performance.now(); await draw(i); read(); all.push(performance.now() - t); await new Promise(requestAnimationFrame); } sorted(all); return [all[n >> 1], all[Math.floor(n * 0.95)]]; };
    const frame = await REF(), pixi = [(i) => { island.update(spot.seconds + i / 60, { ...spot, passed: 1 / 60 }); APP.render(); }, one(APP.canvas)], three = [(i) => frame(spot.seconds + i / 60), one(document.querySelector('#three'))], out = { pixi: [0, 0], three: [0, 0] };
    await run(...pixi, 60); await run(...three, 60); for (let k = 0; k < 3; k++) for (const [n, it] of Object.entries({ pixi, three })) out[n] = (await run(...it, 100)).map((v, i) => Math.max(v, out[n][i]));
    const from = atmosphere.hour; out.hour = await run((i) => { atmosphere.setHour(from + i * 0.02); pixi[0](i); }, pixi[1], 100); out.other = await run((i) => frame(spot.seconds + i / 60, from + i * 0.02), three[1], 100); return out;
  });
  const [m, s] = [0, 1].map((i) => r.pixi[i] / r.three[i]), ok = m <= LIMIT.middle && s <= LIMIT.slow && r.hour[0] / r.other[0] <= LIMIT.middle, n = (a) => a.map((v) => v.toFixed(1)).join(' / '); if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'SLOW', api, at.padEnd(7), `middle / 95 %, ms: PixiJS ${n(r.pixi)}, three.js ${n(r.three)}, with the hour going on ${n(r.hour)} and ${n(r.other)}; ${m.toFixed(2)} and ${s.toFixed(2)} times three.js`); await b.close(); quiet();
}
process.exit(bad ? 1 : 0);
