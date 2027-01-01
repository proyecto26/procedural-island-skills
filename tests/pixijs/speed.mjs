// speed.mjs [webgpu|webgl] [high|medium|low] [place …] [day]: how long PixiJS and three.js take for a picture on this computer, in the way the app draws: one picture in each frame of the browser, nothing read back.
// Before any time counts, both have to have the same work: size, camera, clock, numbers of the quality, and copies of every kind in sight. `fault` gives three.js all plants, as this tool once did at medium, and must be refused.
// First without the limit of the screen, in twelve pairs of short blocks, the engines taking turns, so that both meet the same clock of the graphics card and the same heat: the time of a whole block counts, from an
// empty queue to an empty queue, as a graphics card works several frames behind. Then at 60 frames a second, three times, of which the worst counts. It fails when PixiJS
// - takes more than LIMIT times as long as three.js, or has more than LATE more late frames in a hundred;
// - has a median over 16.9 ms or 95 % over 20 ms;
// - has a frame over WORST ms as the day goes on, whatever three.js does.
// Ends with 1 then, and with 2 if the computer was busy or on battery at the start or the work differs. One place takes about a minute; never run two at once, they share the graphics card. Results go to out/speed/.
// Two ways that mislead: reading every picture back, and not only the last one of a block, measures how early an engine hands its work over, not how much it can draw; and more than one picture in a frame of the browser flatters three.js, which makes its shadows once in each.
import { createHash } from 'node:crypto'; import { mkdir, readFile, writeFile } from 'node:fs/promises'; import { cpus, loadavg } from 'node:os';
import { execFileSync } from 'node:child_process'; import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs';
const LIMIT = 1.3, LATE = 2, WORST = 33.4, asked = process.argv.slice(2), pick = (all) => { const own = asked.filter((a) => all.includes(a)); return own.length ? own : all; }, PLACES = ['street', 'inside', 'far', 'whale'], APIS = ['webgpu', 'webgl'], QUALITIES = ['high', 'medium', 'low'];
const unknown = asked.filter((a) => ![...PLACES, ...APIS, ...QUALITIES, 'fault'].includes(a)); if (unknown.length) { console.log('not known:', unknown.join()); process.exit(2); }
const fault = asked.includes('fault'), qualities = asked.some((a) => QUALITIES.includes(a)) ? pick(QUALITIES) : ['high', 'medium']; let bad = 0;
if (loadavg()[0] > cpus().length * 0.8) { console.log(`too busy: load ${loadavg()[0].toFixed(0)}`); process.exit(2); }
// On battery a Mac slows its graphics card, and below 20 % Chrome draws 30 times a second.
if (process.platform === 'darwin' && /Battery Power/.test(execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' }))) { console.log('on battery: plug it in'); process.exit(2); }
await mkdir('out/speed', { recursive: true }); const hash = createHash('sha256').update(await readFile('out/page.js')).digest('hex').slice(0, 16);
const measure = async (api, at, quality, free) => {
  const b = await open(free ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), p = await b.newPage(); try {
    await p.goto(`http://localhost:5694/index.html?at=${at}&api=${api}&quality=${quality}&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
    return await p.evaluate(async ({ free, fault }) => {
      const { island, spot, atmosphere, density, view, camera } = V, frame = await REF(), noon = atmosphere.hour; const clock = { pixi: 0, three: 0 };
      // Each engine has a clock of its own, so that in every pair of blocks both draw the very same moments and hours. A day of four minutes: 0.1 hours a second.
      const E = { pixi: (i, day) => { if (day) atmosphere.setHour(noon + i / 600); island.update(spot.seconds + i / 60, { ...spot, passed: 1 / 60 }); APP.render(); }, three: (i, day) => frame(spot.seconds + i / 60, day ? noon + i / 600 : undefined, fault ? 1 : density) };
      const canvas = { pixi: APP.canvas, three: document.querySelector('#three') }, sorted = (o) => Object.fromEntries(Object.entries(o).sort());
      const work = (name) => { E[name](0, false); const kinds = {}; view.root.traverseVisible((o) => { if (o.isMesh) kinds[o.name || o.material.name || 'none'] = (kinds[o.name || o.material.name || 'none'] ?? 0) + (o.isInstancedMesh ? o.count : 1); }); const { width, height } = canvas[name]; return { width, height, eye: camera.matrixWorld.elements.map((v) => v.toFixed(3)).join(), numbers: sorted(name === 'pixi' ? island.quality : frame.quality), copies: Object.values(kinds).reduce((a, n) => a + n, 0), kinds: sorted(kinds) }; };
      const [mine, theirs] = [work('pixi'), work('three')], differs = Object.keys(mine).filter((k) => JSON.stringify(mine[k]) !== JSON.stringify(theirs[k])); if (differs.length) return { differs: differs.map((k) => `${k}: ${JSON.stringify(mine[k]).slice(0, 160)} and ${JSON.stringify(theirs[k]).slice(0, 160)}`) };
      const one = (c) => { const g = document.createElement('canvas'); g.width = g.height = 1; const x = g.getContext('2d', { willReadFrequently: true }); return () => { x.drawImage(c, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); }; }, empty = { pixi: one(canvas.pixi), three: one(canvas.three) };
      const block = async (name, n, day) => { const all = []; let last = 0, from = 0; for (let i = 0; i < n + 8; i++) { await new Promise(requestAnimationFrame); if (i === 8) { empty[name](); from = performance.now(); } const now = performance.now(); if (i > 8) all.push(now - last); last = now; E[name](clock[name]++, day); } empty[name](); all.each = (performance.now() - from) / n; return all; };
      const part = (a, k) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))], out = { copies: mine.copies }; for (const n of ['pixi', 'three']) await block(n, 60, false);
      for (const day of [false, true]) {
        const got = { pixi: [], three: [] }; for (let k = 0; k < (free ? 12 : 3); k++) for (const n of k % 2 ? ['three', 'pixi'] : ['pixi', 'three']) { const all = await block(n, free ? 40 : 200, day); got[n].push(free ? all.each : { median: part(all, 0.5), most: part(all, 0.95), worst: Math.max(...all), late: (all.filter((v) => v > 20).length / all.length) * 100 }); }
        const worst = (a) => Object.fromEntries(['median', 'most', 'worst', 'late'].map((k) => [k, Math.max(...a.map((r) => r[k]))]));
        out[day ? 'day' : 'still'] = free ? { pixi: part(got.pixi, 0.5), three: part(got.three, 0.5), times: part(got.pixi.map((v, i) => v / got.three[i]), 0.5) } : { pixi: worst(got.pixi), three: worst(got.three) };
      }
      if (clock.pixi !== clock.three) return { differs: [`moments: ${clock.pixi} and ${clock.three}`] }; return out;
    }, { free, fault });
  } finally { await b.close(); }
};
for (const api of pick(APIS)) for (const quality of qualities) for (const at of pick(PLACES)) {
  const free = await measure(api, at, quality, true); if (free.differs) { console.log('NOT THE SAME WORK', api, quality, at, free.differs.join('; ')); process.exit(2); }
  const held = await measure(api, at, quality, false), results = {};
  for (const k of ['still', 'day']) {
    const f = free[k], { pixi: a, three: b } = held[k], wrong = [f.times > LIMIT && 'times', a.late > b.late + LATE && 'late', a.median > 16.9 && 'median', a.most > 20 && '95 %', k === 'day' && a.worst > WORST && 'worst'].filter(Boolean); if (wrong.length) bad++; results[k] = { ...f, held: held[k], wrong };
    const line = (r) => `${r.median.toFixed(1)}/${r.most.toFixed(1)}/${r.worst.toFixed(0)} ms, ${r.late.toFixed(1)} % late`; console.log(wrong.length ? 'SLOW' : 'ok  ', api, quality.padEnd(6), at.padEnd(6), k.padEnd(5), `${f.times.toFixed(2)} times (${f.pixi.toFixed(1)} and ${f.three.toFixed(1)} ms); at 60 Hz PixiJS ${line(a)}, three.js ${line(b)}`, wrong.join(', '));
  }
  await writeFile(`out/speed/${api}-${quality}-${at}.json`, JSON.stringify({ page: hash, at: new Date().toISOString(), load: loadavg()[0], copies: free.copies, ...results }, null, 1));
}
process.exit(bad ? 1 : 0);
