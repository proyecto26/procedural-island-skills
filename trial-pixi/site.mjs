// site.mjs [part/parts] [name ...]: the public page with PixiJS against itself with three.js, at the same moment, for every case below. Serve the checkout of gh-pages first; SITE says where, or http://localhost:8791/.
import { open } from './browser.mjs'; import { compare, tell, within } from './compare.mjs'; import { mkdir } from 'node:fs/promises';
const at = process.env.SITE ?? 'http://localhost:8791/', out = `${import.meta.dirname}/out/site`; await mkdir(out, { recursive: true });
const CASES = {
  village: {}, night: { q: 'hour=22' }, dusk: { q: 'hour=18.6' }, walk: { mode: 'walk' }, house: { mode: 'house' }, 'house-night': { mode: 'house', q: 'hour=22' }, whale: { mode: 'whale' }, fading: { fade: 1, patch: 45 }, // PixiJS mirrors the name in the sea only once it is all there
  low: { q: 'quality=low', patch: 30 }, // at one mouth of a river three.js shows foam in this quality, and what it shows in the others here
  medium: { q: 'quality=medium' }, town: { q: 'world=town&seed=12' }, alpine: { q: 'world=alpine&seed=17' }, volcanic: { q: 'world=volcanic&seed=4' }, 'volcanic-night': { q: 'world=volcanic&seed=4&hour=22' }, tall: { size: [420, 900] },
};
const args = process.argv.slice(2), [part, parts] = /^\d+\/\d+$/.test(args[0]) ? args.shift().split('/').map(Number) : [1, 1], wanted = args, jobs = ['webgpu', 'webgl'].flatMap((api) => Object.entries(CASES).map(([n, c]) => ({ ...c, name: `${api}-${n}`, api }))).filter(({ name }) => !wanted.length || wanted.some((w) => name.includes(w))).filter((j, i) => i % parts === part - 1), b = await open(); let bad = 0;
async function shoot({ api, name, q = '', mode, fade, size: [width, height] = [1280, 860] }, engine) {
  const p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' }), wrong = [], path = `${out}/${name}-${engine}.png`; p.on('pageerror', (e) => wrong.push(e.message)); p.on('requestfailed', (r) => wrong.push(`not loaded ${r.url()}`)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|favicon|willReadFrequently/.test(m.text())) wrong.push(m.text().slice(0, 300)); });
  try {
    await p.goto(`${at}?quality=high&${q}&${api}${engine === 'pixi' ? '&pixi' : ''}`.replace(/quality=high&(?=.*quality=)/, ''), { waitUntil: 'commit' }); await p.waitForFunction(() => window.__READY__, null, { timeout: 80000 });
    const is = await p.evaluate(async ({ mode, fade }) => {
      const v = window.__WORLD__; await v.idle; v.loop(null); let t = 60000; const next = () => new Promise(requestAnimationFrame), go = async (n) => { for (let i = 0; i < n; i++) { await next(); v.frame(t += 33); } }; await go(1); /* a canvas only shows what is drawn in turns of the browser */
      if (mode) v.setMode(mode === 'house' ? 'walk' : mode); if (mode === 'house') { const { at, into } = v.view.rooms[0].door; v.walker.enter(v.world, { x: at.x + into.x * 1.4, y: at.y, z: at.z + into.z * 1.4 }, { x: at.x + into.x * 5, z: at.z + into.z * 5 }); }
      await go(fade ? 1 : mode ? 110 : 40); if (fade) { /* the name on its way back in, where it stood */ const { camera, controls } = v, eye = camera.position.clone(), to = controls.target.clone(); v.setMode('walk'); await go(40); v.setMode('air'); camera.position.copy(eye); controls.target.copy(to); await go(16); } await next(); await next();
      document.head.append(Object.assign(document.createElement('style'), { textContent: '#drawn, #caption { visibility: hidden }' })); return { engine: v.engine, webgpu: v.webgpu };
    }, { mode, fade });
    if (is.engine !== engine || is.webgpu !== (api === 'webgpu')) wrong.push(`it is ${JSON.stringify(is)}`); await p.screenshot({ path });
  } catch (e) { wrong.push(e.message.slice(0, 300)); }
  await p.close(); if (wrong.length) throw new Error(`${engine}: ${[...new Set(wrong)].slice(0, 4).join(' | ')}`); return path;
}
await Promise.all([0, 1].map(async () => { while (jobs.length) { const job = jobs.shift(); let ok = false, said; try { const r = await compare(...await Promise.all([shoot(job, 'three'), shoot(job, 'pixi')])); ok = within({ ...r, patch: r.patch > (job.patch ?? 0) ? r.patch : 0 }); said = tell(r); } catch (e) { said = e.message; } bad += !ok; console.log(ok ? 'same   ' : 'DIFFERS', job.name.padEnd(22), said); } }));
await b.close(); console.log(bad, 'bad'); process.exit(bad ? 1 : 0);
