// play.mjs [api] [quality]: uses the app as a person would: looks, swims along with the whale, walks into a house, changes hour, wind and world. Ends with 1 if anything is not as it should be.
import { open } from './browser.mjs';
const [api = 'webgpu', quality = 'high'] = process.argv.slice(2), wrong = [], b = await open(), p = await b.newPage({ viewport: { width: 1200, height: 720 } });
const end = async () => { for (const w of [...new Set(wrong)].slice(0, 12)) console.log('WRONG', w); await Promise.race([b.close(), new Promise((r) => setTimeout(r, 3000))]); console.log(api, quality, wrong.length ? 'WRONG' : 'ok'); process.exit(wrong.length ? 1 : 0); };
setTimeout(() => { wrong.push('too slow'); end(); }, 100000);
p.on('pageerror', (e) => wrong.push(e.stack.slice(0, 900))); p.on('requestfailed', (r) => wrong.push(`not loaded ${r.url()}`));
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /Invalid|GL_INVALID|refused|no code/.test(t)) wrong.push(t.slice(0, 600)); });
await p.goto(`http://localhost:5694/app.html?still=1&api=${api}&quality=${quality}`); await p.waitForFunction(() => window.READY, null, { timeout: 60000 }).catch(() => wrong.push('not ready')); if (wrong.length) await end();
const must = (ok, what) => { if (!ok) wrong.push(what); }, on = (f, ...a) => p.evaluate(f, ...a), go = (seconds) => on((s) => { const w = window.__WORLD__; for (let t = 0; t < s; t += 0.05) w.step(0.05); w.app.render(); }, seconds);
const shot = async (name) => { await on(() => { window.__WORLD__.app.render(); }); await p.screenshot({ path: `out/play-${api}-${quality}-${name}.png` }); };
const where = () => on(() => { const w = window.__WORLD__; return { camera: w.camera.position.toArray(), whale: w.view.whale ? { ...w.view.whale.pose } : null, walker: w.walker.on && { ...w.walker.position }, indoors: w.walker.indoors, seed: w.world.seed, recipe: w.world.recipe, hour: w.atmosphere.hour, night: w.atmosphere.night, times: w.times, copies: w.island.stats.copies, sizes: { ...w.island.counts } }; });
let a = await where(), c; console.log(JSON.stringify(a.times), a.copies, 'copies', JSON.stringify(a.sizes)); must(a.seed === 26 && a.recipe === 'village', 'the usual world is not village 26'); must((await p.textContent('#engine')).includes(api === 'webgpu' ? 'WebGPU' : 'WebGL 2'), 'another API'); await go(0.2); await shot('1-view');
// The whale: the camera goes along with it.
await p.click('#whale'); await go(2.6); a = await where(); await shot('2-whale'); await go(3); c = await where(); must(Math.hypot(c.whale.x - a.whale.x, c.whale.z - a.whale.z) > 1, 'the whale does not swim'); must(Math.abs(Math.hypot(c.camera[0] - c.whale.x, c.camera[2] - c.whale.z) - Math.hypot(a.camera[0] - a.whale.x, a.camera[2] - a.whale.z)) < 0.5, 'the camera does not go along'); await p.click('#whale');
// On foot, with the keys.
await p.click('#walk'); a = await where(); must(a.walker, 'nobody walks'); await go(0.5); await shot('3-walk'); await p.keyboard.down('KeyW'); await go(2); await p.keyboard.up('KeyW'); c = await where(); must(Math.hypot(c.walker.x - a.walker.x, c.walker.z - a.walker.z) > 1, 'the walker stands still');
// Into the first house: its door opens as somebody comes near.
const door = await on(() => { const w = window.__WORLD__, { doors } = w.view; return { n: doors?.length ?? 0, keys: Object.keys(w.view).join() }; }); if (!door.n) console.log('view has', door.keys);
const inside = await on(() => { const w = window.__WORLD__, t = window.SPOTS?.inside?.(w); if (!t) return null; w.walk(false); w.walker.enter(w.world, { x: t.from[0], z: t.from[2] }, { x: t.to[0], z: t.to[2] }); return true; }); if (inside) { await go(1.5); c = await where(); must(c.indoors, 'not indoors'); await shot('4-inside'); }
await p.keyboard.press('Escape'); must(!(await where()).walker, 'Escape does not stop the walk');
// Night and a strong wind.
await on(() => { const h = document.querySelector('#hour'), w = document.querySelector('#wind'); h.value = 22; h.dispatchEvent(new Event('input')); w.value = 3; w.dispatchEvent(new Event('input')); }); await go(3); c = await where(); must(c.night > 0.5 && Math.abs(c.hour - 22) < 0.2, 'it is not night'); await shot('5-night');
// Other worlds, one after the other: nothing may pile up.
const sizes = []; for (const recipe of ['town', 'alpine', 'volcanic', 'village', 'town', 'village']) { await p.selectOption('#recipe', recipe); await go(0.1); c = await where(); must(c.recipe === recipe, `${recipe} is not shown`); sizes.push([recipe, c.times.build, c.times.show, ...Object.values(c.sizes)].join(' ')); if (sizes.length < 4) await shot(`6-${recipe}`); } console.log(sizes.join('\n'));
const count = (i) => sizes[i].split(' ').slice(3).map(Number); must(count(5).every((n, i) => n <= count(3)[i] * 1.05), 'the second village leaves more behind than the first'); await p.click('#next'); must((await where()).seed !== 26, 'no new seed');
await p.setViewportSize({ width: 800, height: 900 }); await go(0.2); await shot('7-narrow'); await end();
