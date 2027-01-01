// passes.mjs [high|medium] [place]: how long the graphics card takes for each pass of a picture, in both engines, with WebGPU. Middle of 60 pictures.
import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs';
const [quality = 'high', at = 'far'] = process.argv.slice(2), b = await open(['--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-dawn-features=timestamp_quantization', '--enable-dawn-features=allow_unsafe_apis']), p = await b.newPage();
p.on('pageerror', (e) => console.log('error', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
await p.addInitScript(() => {
  const ask = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = function (d = {}) { return ask.call(this, { ...d, requiredFeatures: [...new Set([...(d.requiredFeatures ?? []), 'timestamp-query'])] }); };
  const T = (window.T = { on: false, list: [] }), sets = new WeakMap(), setOf = (d) => { if (!sets.has(d)) sets.set(d, { q: d.createQuerySet({ type: 'timestamp', count: 256 }), n: 0, names: [] }); return sets.get(d); };
  const make = GPUDevice.prototype.createCommandEncoder; GPUDevice.prototype.createCommandEncoder = function (...a) { const e = make.apply(this, a); e.own = this; return e; };
  const view = GPUTexture.prototype.createView; GPUTexture.prototype.createView = function (...a) { const v = view.apply(this, a); v.of = `${this.label || ''} ${this.width}x${this.height}${this.depthOrArrayLayers > 1 ? `x${this.depthOrArrayLayers}` : ''} ${this.format}${this.sampleCount > 1 ? ` ms${this.sampleCount}` : ''}`; return v; };
  for (const k of ['beginRenderPass', 'beginComputePass']) { const begin = GPUCommandEncoder.prototype[k]; GPUCommandEncoder.prototype[k] = function (d = {}) {
    if (!T.on) return begin.call(this, d); const s = setOf(this.own), i = s.n; if (i > 250) return begin.call(this, d); s.n += 2; s.names.push(k === 'beginComputePass' ? `compute ${d.label ?? ''}` : `${d.label ?? ''} [${[...(d.colorAttachments ?? [])].filter(Boolean).map((c) => `${(c.view.of ?? c.view.label ?? '?')} ${c.loadOp}/${c.storeOp}${c.resolveTarget ? ' resolve' : ''}`).join(' + ')}] ${d.depthStencilAttachment ? `depth ${d.depthStencilAttachment.view.of} ${d.depthStencilAttachment.depthLoadOp}/${d.depthStencilAttachment.depthStoreOp}` : ''}`);
    return begin.call(this, { ...d, timestampWrites: { querySet: s.q, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } });
  }; }
  T.read = async (d) => { const s = setOf(d), n = s.n; if (!n) return null; const size = n * 8, from = d.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), to = d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = make.call(d); e.resolveQuerySet(s.q, 0, n, from, 0); e.copyBufferToBuffer(from, 0, to, 0, size); d.queue.submit([e.finish()]); await to.mapAsync(GPUMapMode.READ); const t = [...new BigUint64Array(to.getMappedRange())].map(Number); to.destroy(); from.destroy(); const names = s.names; s.n = 0; s.names = []; return names.map((name, i) => ({ name, from: t[i * 2], to: t[i * 2 + 1] })); };
  const got = GPUCanvasContext.prototype.configure; T.devices = new Set(); GPUCanvasContext.prototype.configure = function (c) { T.devices.add(c.device); return got.call(this, c); };
});
await p.goto(`http://localhost:5694/index.html?at=${at}&api=webgpu&quality=${quality}&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
const out = await p.evaluate(async () => {
  const { island, spot } = V, frame = await REF(); let clock = 0; const E = { pixi: (i) => { island.update(spot.seconds + i / 60, { ...spot, passed: 1 / 60 }); APP.render(); }, three: (i) => frame(spot.seconds + i / 60, undefined, V.density) }, result = {};
  for (const name of ['pixi', 'three']) {
    for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); E[name](clock++); }
    const rows = new Map(), whole = [], cpu = []; let count = 0;
    for (let i = 0; i < 60; i++) { await new Promise(requestAnimationFrame); T.on = true; const t = performance.now(); E[name](clock++); cpu.push(performance.now() - t); T.on = false; for (const d of T.devices) { const r = await T.read(d); if (!r) continue; count = r.length; whole.push((Math.max(...r.map((x) => x.to)) - Math.min(...r.map((x) => x.from))) / 1e6); r.forEach((x, k) => { const id = `${k} ${x.name}`; if (!rows.has(id)) rows.set(id, []); rows.get(id).push((x.to - x.from) / 1e6); }); } }
    const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1]; result[name] = { whole: mid(whole), cpu: mid(cpu), count, rows: [...rows].filter(([, a]) => a.length > 30).map(([n, a]) => [n, mid(a)]) };
  }
  return result;
});
for (const [n, r] of Object.entries(out)) { console.log(`== ${n}: ${r.whole.toFixed(2)} ms on the card, ${r.cpu.toFixed(2)} ms of script, ${r.count} passes`); for (const [k, v] of r.rows) if (v > 0.03) console.log(v.toFixed(2).padStart(6), k.slice(0, 260)); }
await b.close();
