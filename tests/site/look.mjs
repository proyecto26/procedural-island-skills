// look.mjs [part/parts] [name ...]: the public page with PixiJS against itself with three.js, at the same moment, for every case below. Serve the checkout of gh-pages first; SITE says where, or http://localhost:8791/. ENGINE=babylon or ENGINE=playcanvas takes that one instead of PixiJS. SLOW=1 has the programs of WebGL ready up to four seconds late, one after the other, as on a busy computer.
import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs'; import { compare, tell, within } from '../../skills/procedural-worlds/assets/ports/tools/compare.mjs'; import { mkdir } from 'node:fs/promises';
const OTHER = process.env.ENGINE ?? 'pixi', at = process.env.SITE ?? 'http://localhost:8791/', out = `${process.cwd()}/out/site`; await mkdir(out, { recursive: true });
const CASES = {
  village: {}, night: { q: 'hour=22' }, dusk: { q: 'hour=18.6' }, walk: { mode: 'walk' }, house: { mode: 'house' }, 'house-night': { mode: 'house', q: 'hour=22' }, whale: { mode: 'whale' }, fading: { fade: 1, patch: 45 }, // PixiJS and PlayCanvas mirror the name in the sea only once it is all there
  low: { q: 'quality=low' },
  medium: { q: 'quality=medium' }, town: { q: 'world=town&seed=12' }, alpine: { q: 'world=alpine&seed=17' }, volcanic: { q: 'world=volcanic&seed=4' }, 'volcanic-night': { q: 'world=volcanic&seed=4&hour=22' }, tall: { size: [420, 900] },
  // Screens with more than one pixel for one of CSS, as nearly all phones and many computers have.
  'fine': { fine: 2, river: 1, patch: 30 }, // the soft edge of a shadow on foam, a few pixels wide: each engine blurs its shadows in its own way
   'fine-walk': { fine: 2, mode: 'walk' }, 'phone': { fine: 3, river: 1, patch: 30, size: [390, 740], q: 'quality=low' }, 'fine-whale': { fine: 2, mode: 'whale' }, 'river': { river: 1 },
  // A narrow window sees little at once, so what an engine wrongly takes for out of sight is missing here.
  'thin-whale': { size: [390, 740], q: 'quality=low', mode: 'whale' }, 'thin-walk': { size: [390, 740], q: 'quality=low', mode: 'walk' }, ...Object.fromEntries([0, 60, 120, 180, 240, 300].map((turn) => [`turn-${turn}`, { size: [390, 740], q: 'quality=low', turn }])),
};
const args = process.argv.slice(2), [part, parts] = /^\d+\/\d+$/.test(args[0]) ? args.shift().split('/').map(Number) : [1, 1], wanted = args, jobs = ['webgpu', 'webgl'].flatMap((api) => Object.entries(CASES).map(([n, c]) => ({ ...c, name: `${api}-${n}`, api }))).filter(({ name }) => !wanted.length || wanted.some((w) => name.includes(w))).filter((j, i) => i % parts === part - 1), b = await open(); let bad = 0;
const late = () => {
  const G = WebGL2RenderingContext.prototype, { linkProgram, getProgramParameter } = G, from = new WeakMap(); let n = 0; G.linkProgram = function (p) { from.set(p, performance.now() + (n++ * 370) % 4000); return linkProgram.call(this, p); };
  G.getProgramParameter = function (p, what) { return what === 0x91B1 && performance.now() < from.get(p) ? false : getProgramParameter.call(this, p, what); };
};
async function shoot({ api, name, q = '', mode, fade, river, turn, fine = 1, size: [width, height] = [1280, 860] }, engine) {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: fine, reducedMotion: 'reduce' }); if (process.env.SLOW) await p.addInitScript(late); const wrong = [], path = `${out}/${name}-${engine}.png`; p.on('pageerror', (e) => wrong.push(e.message)); p.on('requestfailed', (r) => wrong.push(`not loaded ${r.url()}`)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|favicon|willReadFrequently/.test(m.text())) wrong.push(m.text().slice(0, 300)); });
  try {
    await p.goto(`${at}?quality=high&${q}&renderer=${api}${engine === 'three' ? '' : `&engine=${engine}`}`.replace(/quality=high&(?=.*quality=)/, ''), { waitUntil: 'commit' }); await p.waitForFunction(() => window.__READY__, null, { timeout: 80000 });
    const is = await p.evaluate(async ({ mode, fade, river, turn }) => {
      const v = window.__WORLD__; await v.idle; v.loop(null); let t = 60000; const next = () => new Promise(requestAnimationFrame), go = async (n) => { for (let i = 0; i < n; i++) { await next(); v.frame(t += 33); } }; await go(1); /* a canvas only shows what is drawn in turns of the browser */
      if (mode) v.setMode(mode === 'house' ? 'walk' : mode); if (mode === 'house') { const { at, into } = v.view.rooms[0].door; v.walker.enter(v.world, { x: at.x + into.x * 1.4, y: at.y, z: at.z + into.z * 1.4 }, { x: at.x + into.x * 5, z: at.z + into.z * 5 }); }
      // Over a bridge, where one looks through the water.
      if (river) { const { x, from: y, z } = v.world.bridges[0]; v.controls.target.set(x, y, z); v.camera.position.set(x + 9, y + 17, z + 12); v.controls.update(); }
      // From above the middle of the island outwards.
      if (turn !== undefined) { const a = turn * Math.PI / 180, { x, z } = v.world.center ?? { x: 0, z: 0 }; v.controls.target.set(x + Math.cos(a) * 40, 4, z + Math.sin(a) * 40); v.camera.position.set(x, 24, z); v.controls.update(); }
      await go(fade ? 1 : mode ? 110 : 40); if (fade) { /* the name on its way back in, where it stood */ const { camera, controls } = v, eye = camera.position.clone(), to = controls.target.clone(); v.setMode('walk'); await go(40); v.setMode('air'); camera.position.copy(eye); controls.target.copy(to); await go(16); } await next(); await next();
      document.head.append(Object.assign(document.createElement('style'), { textContent: '#drawn, #caption { visibility: hidden }' })); return { engine: v.engine, webgpu: v.webgpu };
    }, { mode, fade, river, turn });
    if (is.engine !== engine || is.webgpu !== (api === 'webgpu')) wrong.push(`it is ${JSON.stringify(is)}`); await p.screenshot({ path });
  } catch (e) { wrong.push(e.message.slice(0, 300)); }
  await p.close(); if (wrong.length) throw new Error(`${engine}: ${[...new Set(wrong)].slice(0, 4).join(' | ')}`); return path;
}
await Promise.all([0, 1].map(async () => { while (jobs.length) { const job = jobs.shift(); let ok = false, said; try { const r = await compare(...await Promise.all([shoot(job, 'three'), shoot(job, OTHER)])); ok = within({ ...r, patch: r.patch > (job.patch ?? 0) ? r.patch : 0 }); said = tell(r); } catch (e) { said = e.message; } bad += !ok; console.log(ok ? 'same   ' : 'DIFFERS', job.name.padEnd(22), said); } }));
await b.close(); console.log(bad, 'bad'); process.exit(bad ? 1 : 0);
