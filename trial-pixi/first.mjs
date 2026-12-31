// first.mjs: which API the app starts with: WebGL 2 in Safari 27, WebGPU in Safari 28 and in Chrome, and always the one that the address asks for.
import { open } from './browser.mjs';
const safari = (v) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Safari/605.1.15`, b = await open(['--enable-unsafe-webgpu']); let bad = 0;
for (const [what, userAgent, ask, want] of [['Safari 27.2', safari('27.2'), '', 'WebGL 2'], ['Safari 27.2, asked', safari('27.2'), '&api=webgpu', 'WebGPU'], ['Safari 28', safari('28.0'), '', 'WebGPU'], ['Chrome', undefined, '', 'WebGPU'], ['Chrome, asked', undefined, '&api=webgl', 'WebGL 2']]) {
  const c = await b.newContext({ userAgent, viewport: { width: 640, height: 400 } }), p = await c.newPage(); await p.goto(`http://localhost:5694/app.html?quality=low${ask}`); await p.waitForFunction(() => window.__WORLD__, null, { timeout: 90000 }).catch(() => {});
  const [engine, ready] = await p.evaluate(() => [document.querySelector('#engine').textContent, Boolean(window.__WORLD__)]), ok = ready && engine === `PixiJS 3D, ${want}`; bad += !ok; console.log(what.padEnd(20), engine, ready ? '' : 'not ready', ok ? 'ok' : 'WRONG'); await c.close();
}
await b.close(); process.exit(bad ? 1 : 0);
