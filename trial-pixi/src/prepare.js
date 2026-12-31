// PixiJS asks for each pipeline of WebGPU at the first draw that needs it, and an island needs about a hundred at once.
// Here they are asked for all together beforehand, in the way that leaves the browser free, and the picture waits for them. Only `getPipeline` and `draw` of PixiJS are used. It does not cure the loss of the graphics card in Safari 27 (IPAD.md).
const ready = new WeakMap();

/** Has whatever `draw` needs made before it is needed. Nothing of that picture is drawn, so take it again afterwards, with all that is only drawn now and then. */
export async function prepare(renderer, draw) {
  if (!renderer.gpu) { draw(); return 0; }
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
  // What PixiJS 3D draws once and keeps, the table for reflections and the filtered light from around, may not be left out either: it would stay empty.
  const { environment3d: around } = renderer, once = ['getBrdfLut', 'getPrefilteredEnvironment']; let whole = false;
  for (const k of once) around[k] = (...a) => { const before = whole; whole = true; try { return Object.getPrototypeOf(around)[k].apply(around, a); } finally { whole = before; } };
  for (const [k, original] of own.slice(0, 2)) encoder[k] = (o) => {
    if (whole) { original.call(encoder, o); return; }
    // Only what is asked for by a draw waits. PixiJS makes some of its own, for smaller sizes of a picture, and uses them at once.
    if (asking) device.createRenderPipeline = later; let p; try { p = get(o.geometry, o.shader.gpuProgram, o.state, o.topology, o.shader._overrides); } finally { device.createRenderPipeline = create; }
    // Left over from a time that failed.
    if (asking && p.waits && !p.asked) ask(p);
    // A game may go on drawing meanwhile: what is not ready stays away.
    if (!asking && !p.waits) original.call(encoder, o); else short = true;
  };
  // Safari says that its graphics process has gone only when it is asked for something, and the promises then stay open for ever.
  let beat, late; const gone = new Promise((_, no) => { device.lost.then(() => no(new Error('The graphics card was lost while shaders were made.'))); beat = setInterval(() => device.queue.submit([]), 1000); late = setTimeout(() => no(new Error('The shaders were not ready within a minute.')), 60000); });
  made.busy++; try { draw(); asking = false; await Promise.race([Promise.all(waiting), gone]); } finally { made.busy--; for (const place of places) place.asked = false; for (const bundle of halves) bundle.stateKey = null; clearInterval(beat); clearTimeout(late); gone.catch(() => {}); for (const [k, original] of own) encoder[k] = original; for (const k of once) delete around[k]; }
  return waiting.length;
}
