// leaks.mjs [webgpu|webgl]: ten rounds through the islands. What lives on the graphics card and in the script after the last round has to be what it was after the second. Ends with 1 if not, or if a number is missing.
import { chromium } from '../../skills/procedural-worlds/assets/pixijs/browser.mjs';
const api = process.argv[2] ?? 'webgpu', ROUNDS = 10, count = () => {
  const L = window.LIVE = { buffers: 0, textures: 0, bytes: 0, made: 0 }, size = new WeakMap(), born = (kind, o, n = 0) => { if (!o) return o; L[kind]++; L.made++; L.bytes += n; size.set(o, [kind, n]); return o; }, gone = (o) => { const s = o && size.get(o); if (!s) return; size.delete(o); L[s[0]]--; L.bytes -= s[1]; };
  const PX = { rgba16float: 8, rgba32float: 16, rgba32uint: 16, r8unorm: 1 }, wrap = (P, n, f) => { const old = P[n]; P[n] = function (...a) { return f.call(this, old, a); }; };
  if (window.GPUDevice) { const D = GPUDevice.prototype;
    wrap(D, 'createBuffer', function (f, a) { return born('buffers', f.apply(this, a), a[0].size); }); wrap(D, 'createTexture', function (f, a) { const { size: z, format, sampleCount = 1, mipLevelCount = 1 } = a[0], [w, h = 1, l = 1] = Array.isArray(z) ? z : [z.width, z.height, z.depthOrArrayLayers]; return born('textures', f.apply(this, a), Math.round(w * h * l * (PX[format] ?? 4) * sampleCount * (mipLevelCount > 1 ? 1.33 : 1))); });
    for (const P of [GPUBuffer.prototype, GPUTexture.prototype]) wrap(P, 'destroy', function (f, a) { gone(this); return f.apply(this, a); }); }
  // Programs and pipelines: how many were ever made. After two rounds none may be new, as each island was there before.
  L.programs = 0; if (window.GPUDevice) for (const n of ['createRenderPipeline', 'createRenderPipelineAsync']) wrap(GPUDevice.prototype, n, function (f, a) { L.programs++; return f.apply(this, a); });
  const G = WebGL2RenderingContext.prototype, bound = new Map(); wrap(G, 'linkProgram', function (f, a) { L.programs++; return f.apply(this, a); }); wrap(G, 'createBuffer', function (f, a) { return born('buffers', f.apply(this, a)); }); wrap(G, 'createTexture', function (f, a) { return born('textures', f.apply(this, a)); });
  wrap(G, 'bindBuffer', function (f, a) { bound.set(a[0], a[1]); return f.apply(this, a); }); wrap(G, 'bufferData', function (f, a) { const o = bound.get(a[0]), s = o && size.get(o); if (s) { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0; L.bytes += n - s[1]; s[1] = n; } return f.apply(this, a); });
  for (const n of ['deleteBuffer', 'deleteTexture']) wrap(G, n, function (f, a) { gone(a[0]); return f.apply(this, a); });
};
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal'] }), p = await b.newPage({ viewport: { width: 900, height: 600 } }), wrong = []; p.on('pageerror', (e) => wrong.push(e.message)); await p.addInitScript(count);
await p.goto(`http://localhost:5694/app.html?still=1&quality=low&api=${api}`); await p.waitForFunction(() => window.READY, null, { timeout: 60000 }); const cdp = await p.context().newCDPSession(p), rows = [];
for (let i = 1; i <= ROUNDS; i++) {
  await p.evaluate(async () => { const go = () => { const w = window.__WORLD__; for (let k = 0; k < 4; k++) { w.step(0.05); w.app.render(); } }; for (const r of ['town', 'alpine', 'village']) { await window.__WORLD__.show(r, 7); go(); } });
  await p.waitForTimeout(100); await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); rows.push({ round: i, heap: Math.round(usedSize / 1e6), ...await p.evaluate(() => ({ ...window.LIVE })) }); console.log(JSON.stringify(rows.at(-1)));
}
const a = rows[1], z = rows.at(-1); if (!(z.buffers > 10 && z.programs > 20 && z.textures > 5 && z.bytes > 1e6 && z.made > a.made)) wrong.push('nothing was counted');
for (const [n, most] of [['buffers', 1], ['textures', 1], ['bytes', 1.01], ['heap', 1.05], ['programs', 1]]) if (!(z[n] <= a[n] * most)) wrong.push(`${n}: ${a[n]} after two rounds, ${z[n]} after ${ROUNDS}`); for (const w of wrong) console.log('WRONG', w); console.log(api, wrong.length ? 'WRONG' : 'ok'); await b.close(); process.exit(wrong.length ? 1 : 0);
