// speed.mjs: how long PixiJS and three.js take for each picture on this computer, one after the other, and what the page keeps in memory. Nothing else should be running.
import { open } from './browser.mjs';
for (const api of ['webgpu', 'webgl']) for (const at of ['street', 'far']) {
  const b = await open(), p = await b.newPage(); await p.goto(`http://localhost:5694/index.html?at=${at}&api=${api}&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
  const r = await p.evaluate(async () => {
    const { island, spot, view, world, camera, atmosphere } = V, one = (c) => { const g = document.createElement('canvas'); g.width = g.height = 1; const x = g.getContext('2d', { willReadFrequently: true }); return () => { x.drawImage(c, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); }; }, middle = (a) => a.sort((x, y) => x - y)[a.length >> 1].toFixed(1);
    // The picture is read back after each frame, so the time holds the work of the graphics card too.
    const time = async (draw, canvas) => { const read = one(canvas), cpu = [], all = []; for (let i = 0; i < 50; i++) { const t = performance.now(); await draw(i); cpu.push(performance.now() - t); read(); all.push(performance.now() - t); await new Promise(requestAnimationFrame); } return { cpu: middle(cpu.slice(10)), all: middle(all.slice(10)) }; };
    const pixi = await time((i) => { island.update(spot.seconds + i / 60, { ...spot, passed: 1 / 60 }); APP.render(); }, APP.canvas), other = document.querySelector('#three'), frame = await REF(); return { pixi, three: await time((i) => frame(spot.seconds + i / 60), other) };
  }); console.log(api, at, JSON.stringify(r)); await b.close();
}
// The app with PixiJS only.
for (const api of ['webgpu', 'webgl']) { const b = await open(), p = await b.newPage(); await p.goto(`http://localhost:5694/app.html?still=1&api=${api}`); await p.waitForFunction(() => window.READY, null, { timeout: 60000 }); const c = await p.context().newCDPSession(p); await c.send('HeapProfiler.collectGarbage'); const { usedSize, backingStorageSize } = await c.send('Runtime.getHeapUsage'); console.log('app', api, Math.round(usedSize / 1e6), 'MB of objects,', Math.round((backingStorageSize ?? 0) / 1e6), 'MB of buffers, ready after', await p.evaluate(() => Math.round(performance.now())), 'ms at most'); await b.close(); }
process.exit(0);
