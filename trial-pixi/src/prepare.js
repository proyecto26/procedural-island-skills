// PixiJS asks for each pipeline of WebGPU at the first draw that needs it, and an island needs about a hundred at once.
// Here they are asked for all together beforehand, in the way that leaves the browser free, and the picture waits for them. Only `getPipeline` and `draw` of PixiJS are used. It does not cure the loss of the graphics card in Safari 27 (IPAD.md).
const ready = new WeakMap();

/** Has whatever `draw` needs made before it is needed. Nothing of that picture is drawn, so take it again afterwards, with all that is only drawn now and then. */
export async function prepare(renderer, draw) {
  if (!renderer.gpu) { draw(); return 0; }
  const { pipeline, encoder, gpu: { device } } = renderer, waiting = [];
  let made = ready.get(renderer);
  if (!made) { made = new Map(); ready.set(renderer, made); const get = pipeline.getPipeline.bind(pipeline); pipeline.getPipeline = (...a) => { const p = get(...a); return made.get(p) ?? p; }; }
  const get = pipeline.getPipeline, own = ['draw', 'drawIndirect'].map((k) => [k, encoder[k]]), create = device.createRenderPipeline;
  const later = (d) => { const place = { waits: true }; waiting.push(device.createRenderPipelineAsync(d).catch(() => create.call(device, d)).then((p) => made.set(place, p))); return place; };
  let asking = true;
  for (const [k, original] of own) encoder[k] = (o) => {
    // Only what is asked for by a draw waits. PixiJS makes some of its own, for smaller sizes of a picture, and uses them at once.
    if (asking) device.createRenderPipeline = later; let p; try { p = get(o.geometry, o.shader.gpuProgram, o.state, o.topology, o.shader._overrides); } finally { device.createRenderPipeline = create; }
    // A game may go on drawing meanwhile: what is not ready stays away.
    if (!asking && !p.waits) original.call(encoder, o);
  };
  // Safari says that its graphics process has gone only when it is asked for something, and the promises then stay open for ever.
  let beat, late; const gone = new Promise((_, no) => { device.lost.then(() => no(new Error('The graphics card was lost while shaders were made.'))); beat = setInterval(() => device.queue.submit([]), 1000); late = setTimeout(() => no(new Error('The shaders were not ready within a minute.')), 60000); });
  try { draw(); asking = false; await Promise.race([Promise.all(waiting), gone]); } finally { clearInterval(beat); clearTimeout(late); gone.catch(() => {}); for (const [k, original] of own) encoder[k] = original; }
  return waiting.length;
}
