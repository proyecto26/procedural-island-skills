// submits.mjs [quality] [fault]: Safari 27 loses the graphics card when something is submitted while another command buffer still has a pass that was not (github.com/pixijs/pixijs/issues/12344).
// It happens now and then, and only there, so this counts such submits in Chrome, through a whole visit: none may be left. With `fault` the care for Safari is off, and then some must be found.
import { open as browser } from './browser.mjs';
const quality = process.argv[2] ?? 'medium', fault = process.argv[3] === 'fault', count = (careful) => {
  window.CAREFUL = careful;
  const open = new Set(), early = (window.EARLY = {}); window.SUBMITS = 0; const wrap = (P, n, f) => { const o = P.prototype[n]; P.prototype[n] = function (...a) { return f.call(this, o, a); }; };
  wrap(GPUCommandEncoder, 'beginRenderPass', function (o, a) { open.add(this); return o.apply(this, a); }); wrap(GPUCommandEncoder, 'finish', function (o, a) { const b = o.apply(this, a); b.from = this; return b; });
  wrap(GPUQueue, 'submit', function (o, a) { window.SUBMITS++; for (const b of a[0]) open.delete(b.from); if (open.size) { const who = new Error().stack.split('\n').slice(2, 16).map((l) => l.trim().split(' ')[1]).join(' < '); early[who] = (early[who] ?? 0) + 1; } return o.apply(this, a); });
};
const b = await browser(['--enable-unsafe-webgpu']), p = await b.newPage({ viewport: { width: 900, height: 600 } }); await p.addInitScript(count, !fault);
await p.goto(`http://localhost:5694/app.html?api=webgpu&quality=${quality}`); await p.waitForFunction(() => window.READY, null, { timeout: 60000 }); const rows = [], note = async (what) => rows.push([what, await p.evaluate(() => { const e = { ...window.EARLY }; for (const k in window.EARLY) delete window.EARLY[k]; return [window.SUBMITS, e]; })]);
await p.waitForTimeout(1500); await note('start'); await p.evaluate(() => window.__WORLD__.follow(true)); await p.waitForTimeout(1500); await note('whale'); await p.evaluate(() => { window.__WORLD__.follow(false); window.__WORLD__.walk(true); }); await p.waitForTimeout(1000); await note('walk');
await p.evaluate(() => window.__WORLD__.setHour(21)); await p.waitForTimeout(1000); await note('night'); await p.evaluate(() => window.__WORLD__.show('town', 7)); await p.waitForTimeout(1000); await note('town'); await p.setViewportSize({ width: 700, height: 500 }); await p.waitForTimeout(700); await note('smaller window');
let bad = 0, last = 0, idle = (await p.textContent('#engine')).includes('WebGPU') ? 0 : 1; for (const [what, [n, e]] of rows) { if (n < last + 10) { idle++; console.log(what, 'nothing was drawn'); } last = n; const k = Object.values(e).reduce((x, y) => x + y, 0); bad += k; console.log(what.padEnd(15), `${n} submits so far, ${k} too early`); for (const [who, c] of Object.entries(e)) console.log('   ', c, who); }
const ok = !idle && (fault ? bad > 0 : bad === 0); console.log(ok ? 'ok' : 'WRONG'); await b.close(); process.exit(ok ? 0 : 1);
