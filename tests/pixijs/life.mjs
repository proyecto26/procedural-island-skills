// life.mjs [webgpu|webgl]: what happens to the app around the island: fingers, another size of window, another quality, a graphics card that gives up. Ends with 1 if anything is not as it should be.
import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs';
const api = process.argv[2] ?? 'webgpu', wrong = [], b = await open(), must = (ok, what) => { console.log(ok ? 'ok   ' : 'WRONG', what); if (!ok) wrong.push(what); };
const end = async () => { await Promise.race([b.close(), new Promise((r) => setTimeout(r, 3000))]); console.log(api, wrong.length ? 'WRONG' : 'ok'); process.exit(wrong.length ? 1 : 0); }; setTimeout(() => { must(false, 'ready in time'); end(); }, 150000);
const page = async (more, options) => {
  const context = await b.newContext(options), p = await context.newPage(), said = [], went = []; p.on('pageerror', (e) => said.push(e.message.slice(0, 300))); p.on('framenavigated', (f) => { if (f === p.mainFrame()) went.push(f.url()); });
  p.on('console', (m) => { if (m.type() === 'error' || /Invalid|GL_INVALID|no code/.test(m.text())) said.push(m.text().slice(0, 300)); }); await p.goto(`http://localhost:5694/app.html?api=${api}&${more}`); await ready(p); return { context, p, said, went };
};
const ready = (p) => p.waitForFunction(() => window.READY && window.__WORLD__, null, { timeout: 60000 }), W = (p, f, ...a) => p.evaluate(f, ...a);

{ // Fingers, on a screen like that of a phone.
  const { context, p, said } = await page('still=1&quality=low', { viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), cdp = await context.newCDPSession(p);
  const go = (s) => W(p, (n) => { for (let t = 0; t < n; t += 0.05) window.__WORLD__.step(0.05); }, s), at = () => W(p, () => { const { camera: c, controls, walker } = window.__WORLD__; return { p: c.position.toArray(), q: c.quaternion.toArray(), far: c.position.distanceTo(controls.target), w: walker.on ? { ...walker.position } : null }; });
  const touch = async (from, to, hold = 0) => { const pts = (list) => list.map(([x, y], id) => ({ x, y, id })); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from.map(([x, y], k) => [x + (to[k][0] - x) * i / 8, y + (to[k][1] - y) * i / 8])) }); if (hold) await go(hold); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await go(0.5); };
  const away = (a, c) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]); let a = await at(), c; await touch([[120, 400]], [[280, 400]]); c = await at(); must(away(a.p, c.p) > 3 && Math.abs(a.far - c.far) < 1, 'one finger turns the view around the island');
  a = c; await touch([[180, 400], [230, 400]], [[80, 400], [330, 400]]); c = await at(); must(c.far < a.far * 0.8, 'two fingers bring the island closer');
  await p.tap('#walk'); await go(0.5); a = await at(); must(a.w, 'a tap starts the walk'); await touch([[200, 400]], [[300, 400]]); c = await at(); const turned = 2 * Math.acos(Math.min(1, Math.abs(a.q.reduce((sum, v, i) => sum + v * c.q[i], 0)))); must(Math.abs(turned - 0.42) < 0.05 && Math.hypot(a.w.x - c.w.x, a.w.z - c.w.z) < 0.05, `one finger looks around: ${turned.toFixed(3)} rad, ${Math.hypot(a.w.x - c.w.x, a.w.z - c.w.z).toFixed(3)} m`);
  a = c; await touch([[150, 500], [260, 500]], [[151, 500], [261, 500]], 2); c = await at(); must(Math.hypot(a.w.x - c.w.x, a.w.z - c.w.z) > 0.7, 'two fingers walk'); await p.tap('#walk'); must(!(await at()).w, 'a tap ends the walk'); must(!said.length, `nothing said ${said.slice(0, 2)}`); await context.close();
}
{ // Sizes of the window, then another quality.
  const { context, p, said, went } = await page('still=1&quality=medium&world=town&seed=7', { viewport: { width: 900, height: 600 }, deviceScaleFactor: 2 });
  for (const [width, height] of [[1300, 500], [500, 900], [900, 600]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(100); const s = await W(p, () => { const { app, camera, island, step } = window.__WORLD__; step(0.05); app.render(); const c = app.canvas; return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, aspect: camera.aspect, shown: island.view3d.camera.aspect }; });
    must(Math.abs(s.w - width * 1.25) <= 1 && Math.abs(s.h - height * 1.25) <= 1 && s.cw === width && s.ch === height && Math.abs(s.aspect - width / height) < 0.01, `${width} × ${height}: ${JSON.stringify(s)}`);
  }
  await p.selectOption('#quality', 'low'); await p.waitForFunction(() => new URLSearchParams(location.search).get('quality') === 'low' && window.READY, null, { timeout: 60000 }); const s = await W(p, () => ({ seed: window.__WORLD__.world.seed, recipe: window.__WORLD__.world.recipe, w: window.__WORLD__.app.canvas.width, q: document.querySelector('#quality').value }));
  must(s.seed === 7 && s.recipe === 'town' && s.w === 900 && s.q === 'low', `another quality keeps the world: ${JSON.stringify(s)}`); must(went.filter((u, i) => u !== went[i - 1]).length <= 4, `${went.length} addresses: ${went.map((u) => new URL(u).search)}`); must(!said.length, `nothing said ${said.slice(0, 2)}`); await context.close();
}
{ // The process of the graphics card ends, twice.
  const { p, went } = await page('world=alpine&seed=7', { viewport: { width: 700, height: 500 } }), root = await b.newBrowserCDPSession(), before = went.length, crash = () => root.send('Browser.crashGpuProcess').catch(() => {}); await p.waitForTimeout(500); await crash();
  if (api === 'webgpu') {
    await p.waitForFunction(() => new URLSearchParams(location.search).get('api') === 'webgl' && window.READY, null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500);
    const s = await W(p, () => ({ engine: document.querySelector('#engine').textContent, seed: window.__WORLD__?.world.seed, recipe: window.__WORLD__?.world.recipe, lost: document.querySelector('#lost').hidden })); must(/WebGL/.test(s.engine) && s.seed === 7 && s.recipe === 'alpine' && s.lost, `starts again with WebGL 2: ${JSON.stringify(s)}`);
    must(new Set(went.slice(before).map((u) => new URL(u).searchParams.get('api'))).size === 1, 'only to WebGL 2'); await crash();
  }
  const now = went.length; await p.waitForFunction(() => !document.querySelector('#lost').hidden, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(3000); must(await W(p, () => !document.querySelector('#lost').hidden), 'tells the visitor when WebGL 2 gives up'); must(went.length === now, 'and does not start again by itself');
}
await end();
