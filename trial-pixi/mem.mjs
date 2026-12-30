// mem.mjs "query"…: how much memory each page has taken, in MB: of the script, of buffers and pictures on the graphics card (counted as they are made), and of the processes.
import { chromium } from 'playwright-core'; import { execSync } from 'node:child_process';
const count = () => {
  const G = window.GPU_USE = { buffers: 0, textures: 0, big: [] }, B = { depth24plus: 4, depth32float: 4, rgba16float: 8, r8unorm: 1, rgba32float: 16, rgba32uint: 16, rg11b10ufloat: 4 };
  const note = (kind, n, what) => { G[kind] += n; if (n > 4e6) G.big.push(`${(n / 1048576).toFixed(0)} ${what}`); };
  if (window.GPUDevice) { const b = GPUDevice.prototype.createBuffer, t = GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createBuffer = function (d) { note('buffers', d.size, `buffer ${d.label ?? ''}`); return b.call(this, d); };
    GPUDevice.prototype.createTexture = function (d) { const [w, h = 1, l = 1] = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height, d.size.depthOrArrayLayers]; note('textures', w * h * l * (B[d.format] ?? 4) * (d.sampleCount ?? 1) * (d.mipLevelCount > 1 ? 1.33 : 1), `texture ${w}x${h}x${l} ${d.format} x${d.sampleCount ?? 1} ${d.label ?? ''}`); return t.call(this, d); }; }
  const P = WebGL2RenderingContext.prototype, bd = P.bufferData; P.bufferData = function (t, d, ...r) { note('buffers', typeof d === 'number' ? d : d?.byteLength ?? 0, 'gl buffer'); return bd.call(this, t, d, ...r); };
  for (const [k, at] of [['texStorage2D', 2], ['texStorage3D', 2], ['renderbufferStorageMultisample', 2], ['texImage2D', 2], ['texImage3D', 2]]) { const f = P[k]; P[k] = function (...a) { const s = a[k.startsWith('texImage') ? 2 : at], w = k.startsWith('texImage') ? (a.length > 6 ? a[3] : a[5]?.width) : a[at + 1], h = k.startsWith('texImage') ? (a.length > 6 ? a[4] : a[5]?.height) : a[at + 2], l = k.endsWith('3D') ? a[k === 'texImage3D' ? 5 : 5] : 1, n = k.startsWith('render') ? a[1] : 1; note('textures', (w ?? 0) * (h ?? 0) * l * n * ({ 34842: 8, 34836: 16, 36208: 16, 33321: 1 }[s] ?? 4), `${k} ${w}x${h}x${l} 0x${s?.toString(16)} x${n}`); return f.apply(this, a); }; }
};
for (const query of process.argv.slice(2)) {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--enable-precise-memory-info', '--js-flags=--expose-gc'] }), p = await b.newPage({ viewport: { width: 1200, height: 1440 } }); await p.addInitScript(count);
  await p.goto(`http://localhost:5694/${/\bsole\b/.test(query) ? 'pixi' : 'index'}.html?${query}`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
  const s = await p.evaluate(() => { const before = performance.memory.usedJSHeapSize; window.gc?.(); return { before, after: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize, ...window.GPU_USE }; }), mb = (n) => Math.round(n / 1048576), cdp = await b.newBrowserCDPSession(), { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
  const rss = processInfo.map(({ type, id }) => `${type} ${mb(Number(execSync(`ps -o rss= -p ${id}`)) * 1024)}`).join(', ');
  console.log(`\n${query}\n script ${mb(s.before)}, after cleaning ${mb(s.after)}; buffers ${mb(s.buffers)}; pictures ${mb(s.textures)}\n processes ${rss}\n ${s.big.map((t) => t).sort((x, y) => parseFloat(y) - parseFloat(x)).slice(0, 16).join('\n ')}`); await b.close();
}
