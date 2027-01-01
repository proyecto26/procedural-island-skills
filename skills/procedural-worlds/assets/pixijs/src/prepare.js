// PixiJS makes each pipeline of WebGPU and each program of WebGL at the first draw that needs it, one after the other, and an island needs about a hundred at once.
// Here they are asked for all together beforehand, in the way that leaves the browser free, and the picture waits for them. For WebGPU only `getPipeline` and `draw` of PixiJS are used, for WebGL its shader and geometry systems. It does not cure the loss of the graphics card in Safari 27 (IPAD.md).
const ready = new WeakMap(), turns = new WeakMap();

/** Does `work` when all that was asked for before on this renderer is done, well or not. Two islands must not prepare their shaders at once, as both change how PixiJS draws meanwhile. */
export function inTurn(renderer, work) { const mine = Promise.resolve(turns.get(renderer)).then(work); turns.set(renderer, mine.catch(() => {})); return mine; }

/** What PixiJS 3D draws once and keeps, the table for reflections and the filtered light from around, may not be left out: it would stay empty. `on.whole` tells when one of them is drawn. */
function heedOnce({ environment3d: around }, on) {
  const once = ['getBrdfLut', 'getPrefilteredEnvironment'];
  for (const k of once) around[k] = (...a) => { const before = on.whole; on.whole = true; try { return Object.getPrototypeOf(around)[k].apply(around, a); } finally { on.whole = before; } };
  return () => { for (const k of once) delete around[k]; };
}

/** For WebGL: all programs are given to the driver before the first is asked about, so that it can work on several at once. Then PixiJS gets each as if it had just made it. */
async function link(renderer, draw) {
  const { gl, shader, geometry } = renderer, waiting = new Map(), on = { whole: false }, stop = heedOnce(renderer, on), done = gl.getExtension('KHR_parallel_shader_compile'), pending = (program) => program && waiting.has(program._key); let asking = true;
  const make = (program) => { const part = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); return s; }, shaders = [part(gl.VERTEX_SHADER, program.vertex), part(gl.FRAGMENT_SHADER, program.fragment)], made = gl.createProgram(); for (const s of shaders) gl.attachShader(made, s); gl.linkProgram(made); waiting.set(program._key, { program, made, shaders }); };
  const { bind, _getProgramData: data } = shader, { bind: place, draw: paint } = geometry;
  shader.bind = (s, ...a) => { const p = s.glProgram; if (asking && !on.whole && !shader._programDataHash[p._key] && !pending(p) && !p.transformFeedbackVaryings) make(p); if (pending(p)) shader._activeProgram = p; else bind.call(shader, s, ...a); };
  shader._getProgramData = (p) => (pending(p) ? { uniformData: {} } : data.call(shader, p));
  geometry.bind = (g, p) => { if (!pending(p)) place.call(geometry, g, p); }; geometry.draw = (...a) => (pending(shader._activeProgram) ? geometry : paint.apply(geometry, a));
  const restore = () => { stop(); for (const k of ['bind', '_getProgramData']) delete shader[k]; for (const k of ['bind', 'draw']) delete geometry[k]; shader.resetState(); };
  // The driver may never be done. A slow phone takes half a minute.
  let late = false; const limit = setTimeout(() => { late = true; }, 120000);
  try {
    draw(); asking = false; const n = waiting.size;
    while (done && [...waiting.values()].some(({ made }) => !gl.getProgramParameter(made, done.COMPLETION_STATUS_KHR))) { if (late) throw new Error('The shaders were not ready within two minutes.'); await new Promise((r) => setTimeout(r, 16)); }
    if (gl.isContextLost()) throw new Error('The graphics card was lost while shaders were made.');
    for (const [key, { program, made, shaders }] of [...waiting]) {
      // What PixiJS would do to make it is done already. It may link once more, if it wants the attributes in another order.
      let linked = false; const nothing = () => {}, { linkProgram } = gl, own = { createProgram: () => made, createShader: () => shaders.shift(), shaderSource: nothing, compileShader: nothing, attachShader: nothing, linkProgram: (p) => { if (linked) linkProgram.call(gl, p); linked = true; } };
      waiting.delete(key); Object.assign(gl, own); try { data.call(shader, program); } finally { for (const k of Object.keys(own)) delete gl[k]; }
    }
    return n;
  } finally { clearTimeout(limit); restore(); for (const { made, shaders } of waiting.values()) { gl.deleteProgram(made); for (const s of shaders) gl.deleteShader(s); } }
}

/** Has whatever `draw` needs made before it is needed. Nothing of that picture is drawn, so take it again afterwards, with all that is only drawn now and then. */
export async function prepare(renderer, draw) {
  if (!renderer.gpu) return link(renderer, draw);
  const { pipeline, encoder, gpu: { device } } = renderer, waiting = [];
  let made = ready.get(renderer);
  if (!made) {
    made = new Map(); made.busy = 0; ready.set(renderer, made); const get = pipeline.getPipeline.bind(pipeline);
    // PixiJS keeps the place of a pipeline that was never ready, as when `prepare` failed. Whoever needs it afterwards gets it made at once.
    pipeline.getPipeline = (...a) => { const p = get(...a), it = made.get(p); if (it) return it; if (!p.waits || made.busy) return p; const now = p.make(); made.set(p, now); return now; };
  }
  const get = pipeline.getPipeline, own = ['draw', 'drawIndirect', 'endBundle'].map((k) => [k, encoder[k]]), create = device.createRenderPipeline;
  const places = [], ask = (place) => { places.push(place); place.asked = true; waiting.push(device.createRenderPipelineAsync(place.waits).catch(place.make).then((p) => made.set(place, p))); return place; }, later = (d) => ask({ waits: d, make: () => create.call(device, d) });
  // PixiJS 3D keeps the draws of a batch in a bundle, and records it again only when the batch changes. One without all its draws may not outlive this: a batch of a game that stands still would never be seen.
  let asking = true, short = false; const halves = [], end = encoder.endBundle;
  encoder.endBundle = () => { const bundle = end.call(encoder); if (short) halves.push(bundle); short = false; return bundle; };
  const on = { whole: false }, stop = heedOnce(renderer, on);
  for (const [k, original] of own.slice(0, 2)) encoder[k] = (o) => {
    if (on.whole) { original.call(encoder, o); return; }
    // Only what is asked for by a draw waits. PixiJS makes some of its own, for smaller sizes of a picture, and uses them at once.
    if (asking) device.createRenderPipeline = later; let p; try { p = get(o.geometry, o.shader.gpuProgram, o.state, o.topology, o.shader._overrides); } finally { device.createRenderPipeline = create; }
    // Left over from a time that failed.
    if (asking && p.waits && !p.asked) ask(p);
    // A game may go on drawing meanwhile: what is not ready stays away.
    if (!asking && !p.waits) original.call(encoder, o); else short = true;
  };
  // Safari says that its graphics process has gone only when it is asked for something, and the promises then stay open for ever.
  let beat, late; const gone = new Promise((_, no) => { device.lost.then(() => no(new Error('The graphics card was lost while shaders were made.'))); beat = setInterval(() => device.queue.submit([]), 1000); late = setTimeout(() => no(new Error('The shaders were not ready within a minute.')), 60000); });
  made.busy++; try { draw(); asking = false; await Promise.race([Promise.all(waiting), gone]); } finally { made.busy--; for (const place of places) place.asked = false; for (const bundle of halves) bundle.stateKey = null; clearInterval(beat); clearTimeout(late); gone.catch(() => {}); for (const [k, original] of own) encoder[k] = original; stop(); }
  return waiting.length;
}
