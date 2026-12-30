// speed.mjs [webgpu|webgl …]: how long PixiJS and three.js take for a picture on this computer, in the way the app draws: one picture in each frame of the browser, nothing read back.
// First without the limit of the screen, in twelve short blocks of 40 frames each, the engines taking turns, so that both meet the same clock of the graphics card and the same heat: the time of a whole block counts, from an
// empty queue to an empty queue, as a graphics card works several frames behind. Then at 60 frames a second: how many frames come late. Ends with 1 if PixiJS takes more than LIMIT times as long as three.js or has more than LATE more late frames
// in a hundred, standing still or as the day goes on, and with 2 if the computer is already busy at the start: this keeps it busy itself.
// Two ways that mislead: reading every picture back, and not only the last one of a block, measures how early an engine hands its work over, not how much it can draw; and more than one picture in a frame of the browser flatters three.js, which makes its shadows once in each.
import { cpus, loadavg } from 'node:os';
import { open } from './browser.mjs';
const LIMIT = 1.3, LATE = 2, apis = process.argv.slice(2).length ? process.argv.slice(2) : ['webgpu', 'webgl']; let bad = 0;
const quiet = () => { if (loadavg()[0] > cpus().length * 1.5) { console.log(`too busy: load ${loadavg()[0].toFixed(0)}`); process.exit(2); } }; quiet();
const measure = async (api, at, free) => {
  const b = await open(free ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), p = await b.newPage(); await p.goto(`http://localhost:5694/index.html?at=${at}&api=${api}&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
  const r = await p.evaluate(async (free) => {
    const { island, spot, atmosphere } = V, frame = await REF(), noon = atmosphere.hour; let clock = 0;
    // A day of four minutes: 0.1 hours a second.
    const E = { pixi: (i, day) => { if (day) atmosphere.setHour(noon + i / 600); island.update(spot.seconds + i / 60, { ...spot, passed: 1 / 60 }); APP.render(); }, three: (i, day) => frame(spot.seconds + i / 60, day ? noon + i / 600 : undefined) };
    const one = (c) => { const g = document.createElement('canvas'); g.width = g.height = 1; const x = g.getContext('2d', { willReadFrequently: true }); return () => { x.drawImage(c, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); }; }, empty = { pixi: one(APP.canvas), three: one(document.querySelector('#three')) };
    const block = async (name, n, day) => { const all = []; let last = 0, from = 0; for (let i = 0; i < n + 8; i++) { await new Promise(requestAnimationFrame); if (i === 8) { empty[name](); from = performance.now(); } const now = performance.now(); if (i > 8) all.push(now - last); last = now; E[name](clock++, day); } empty[name](); all.each = (performance.now() - from) / n; return all; };
    const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1], out = {}; for (const n of ['pixi', 'three']) await block(n, 60, false);
    for (const day of [false, true]) {
      const got = { pixi: [], three: [] }, times = []; for (let k = 0; k < (free ? 12 : 2); k++) { const pair = {}; for (const n of k % 2 ? ['three', 'pixi'] : ['pixi', 'three']) { const all = await block(n, free ? 40 : 150, day); pair[n] = all.each; got[n].push(...(free ? [pair[n]] : all)); } times.push(pair.pixi / pair.three); }
      const late = (a) => (a.filter((v) => v > 20).length / a.length) * 100; out[day ? 'day' : 'still'] = free ? { pixi: mid(got.pixi), three: mid(got.three), times: mid(times) } : { pixi: late(got.pixi), three: late(got.three), worst: [Math.max(...got.pixi), Math.max(...got.three)] };
    }
    return out;
  }, free); await b.close(); return r;
};
for (const api of apis) for (const at of ['street', 'far', 'whale']) {
  const free = await measure(api, at, true), held = await measure(api, at, false);
  for (const k of ['still', 'day']) {
    const f = free[k], h = held[k], ok = f.times <= LIMIT && h.pixi <= h.three + LATE; if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'SLOW', api, at.padEnd(7), k.padEnd(6), `PixiJS ${f.pixi.toFixed(1)} ms, three.js ${f.three.toFixed(1)} ms, ${f.times.toFixed(2)} times; late at 60 Hz ${h.pixi.toFixed(1)} % and ${h.three.toFixed(1)} %, worst ${h.worst.map((v) => v.toFixed(0)).join(' and ')} ms`);
  }
}
process.exit(bad ? 1 : 0);
