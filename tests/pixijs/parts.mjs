// parts.mjs [high|medium] [place] [webgpu|webgl]: what each kind of thing costs in both engines. It leaves out one kind at a time, in both, and tells how much faster a picture is without it.
import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs';
const [quality = 'high', at = 'far', api = 'webgpu'] = process.argv.slice(2), b = await open(['--disable-frame-rate-limit', '--disable-gpu-vsync']), p = await b.newPage(); p.on('pageerror', (e) => console.log('error', e.message));
await p.goto(`http://localhost:5694/index.html?at=${at}&api=${api}&quality=${quality}&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
const out = await p.evaluate(async () => {
  const { island, spot, view, density } = V, frame = await REF(); let clock = 0, off = null, sunOff = false; const E = { pixi: (i) => { island.update(spot.seconds + i / 60, { ...spot, passed: 1 / 60 }); APP.render(); }, three: (i) => frame(spot.seconds + i / 60, undefined, density) };
  const canvas = { pixi: APP.canvas, three: document.querySelector('#three') }, one = (c) => { const g = document.createElement('canvas'); g.width = g.height = 1; const x = g.getContext('2d', { willReadFrequently: true }); return () => { x.drawImage(c, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); }; }, empty = { pixi: one(canvas.pixi), three: one(canvas.three) };
  const kind = (o) => { const n = `${o.name} ${o.material?.key ?? ''} ${o.material?.name ?? ''}`; return /cover/i.test(n) ? 'cover' : /leaves/i.test(n) ? 'leaves' : /sea|river/i.test(n) ? 'water' : /ground|terrain/i.test(n) ? 'ground' : /horizon|mountain/i.test(n) ? 'horizon' : /surface:/.test(n) ? `solid${o.isInstancedMesh ? ' copies' : ''}` : 'other'; };
  const things = island.things.map((t) => [t, t.sync, kind(t.o)]), all = []; view.root.traverse((o) => { if (o.isMesh) all.push([o, kind(o)]); }); for (const o of island.water.group.children) all.push([o, 'water']);
  const { sun } = island; const without = (k) => { for (const [t, sync, n] of things) t.sync = n === k ? () => sync(false) : sync; for (const [o, n] of all) o.layers.mask = n === k ? 0 : 1; sun.shadow.update = k === 'shadow' ? 'manual' : 'always'; view.root.parent ?? 0; window.NOSUN = k === 'shadow'; };
  // The sun of three.js is only within reach while a picture is drawn.
  const add = THREE.Object3D.prototype.add; THREE.Object3D.prototype.add = function (...a) { if (a[0] === view.root) for (const c of this.children) if (c.isDirectionalLight) { c.shadow.autoUpdate = !window.NOSUN; } return add.apply(this, a); };
  const block = async (name, n) => { let from; for (let i = 0; i < n + 6; i++) { await new Promise(requestAnimationFrame); if (i === 6) { empty[name](); from = performance.now(); } E[name](clock++); } empty[name](); return (performance.now() - from) / n; }, mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  const kinds = [null, ...new Set([...things.map((t) => t[2]), 'water']), 'shadow'], got = {}; for (const n of ['pixi', 'three']) await block(n, 60);
  for (let r = 0; r < 5; r++) for (const k of kinds) { without(k); for (const n of ['pixi', 'three']) { await block(n, 6); ((got[k ?? 'all'] ??= { pixi: [], three: [] })[n]).push(await block(n, 30)); } }
  return Object.fromEntries(Object.entries(got).map(([k, v]) => [k, { pixi: mid(v.pixi), three: mid(v.three) }]));
});
const { all } = out; console.log(`all          PixiJS ${all.pixi.toFixed(2)} ms, three.js ${all.three.toFixed(2)} ms`); for (const [k, v] of Object.entries(out)) if (k !== 'all') console.log(k.padEnd(14), `PixiJS ${(all.pixi - v.pixi).toFixed(2).padStart(5)}, three.js ${(all.three - v.three).toFixed(2).padStart(5)}`);
await b.close();
