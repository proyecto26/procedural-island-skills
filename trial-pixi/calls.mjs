// calls.mjs "query"…: what one frame of WebGL asks of the graphics card.
import { chromium } from 'playwright-core';
await Promise.all(process.argv.slice(2).map(async (query) => {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal'] }), p = await b.newPage({ viewport: { width: 1200, height: 1440 } });
  await p.addInitScript(() => { const P = WebGL2RenderingContext.prototype; window.C = {}; const add = (k, n) => { C[k] ??= [0, 0]; C[k][0]++; C[k][1] += n; };
    for (const k of ['drawElementsInstanced', 'drawArraysInstanced', 'drawElements', 'drawArrays', 'texSubImage2D', 'texImage2D', 'bufferSubData', 'bufferData', 'linkProgram', 'bindFramebuffer', 'blitFramebuffer']) { const f = P[k]; P[k] = function (...a) { const big = a.find((v) => ArrayBuffer.isView(v))?.byteLength ?? (k === 'texSubImage2D' ? a[4] * a[5] * 16 : 0); add(k, k.startsWith('draw') ? a[1 + (k.startsWith('drawArrays') ? 1 : 0)] * (k.endsWith('Instanced') ? a[k.startsWith('drawArrays') ? 3 : 4] : 1) / 3 : big); return f.apply(this, a); }; } });
  await p.goto(`http://localhost:5694/pixi.html?${query}`); await p.waitForFunction(() => window.DONE, null, { timeout: 90000 });
  const show = (c) => Object.entries(c).map(([k, [n, v]]) => `${k} ${n} (${k.startsWith('draw') ? `${(v / 1e6).toFixed(2)} M triangles` : `${(v / 1048576).toFixed(1)} MB`})`).join(', ');
  const [all, one] = await p.evaluate(() => { const all = window.C; window.C = {}; APP.render(); return [all, window.C]; }); console.log(`${query}\n  since the start: ${show(all)}\n  one frame: ${show(one)}`); await b.close();
}));
