// The part of the public page that draws, with PlayCanvas: it does what stage.js of the page does with three.js. All that is the same for both is in viewer.js there.
import { AppBase, AppOptions, CameraComponentSystem, createGraphicsDevice, FILLMODE_NONE, LightComponentSystem, RenderComponentSystem, RESOLUTION_FIXED } from 'playcanvas';
import { QUALITY } from '@engine/render/pipeline.js';
import { loadCodes } from '@ports/codes.js';
import { createIsland } from '@islands/island.js';

export const engine = 'playcanvas';

export async function createStage({ parent, camera, atmosphere, quality, prefer = 'webgpu', onStop }) {
  // As with the others, a browser without WebGPU draws with WebGL 2. A canvas that one of them has used is no good for the other.
  let canvas, device = null; const gives = prefer === 'webgpu' && navigator.gpu ? ['webgpu', 'webgl2'] : ['webgl2'];
  for (const api of gives) if (!device) try { canvas = Object.assign(document.createElement('canvas'), { width: 2, height: 2 }); device = await createGraphicsDevice(canvas, { deviceTypes: [api], antialias: false, powerPreference: 'high-performance' }); } catch (cause) { if (api === gives.at(-1)) throw new Error('No graphics card can be used', { cause }); console.warn(cause); }
  const webgpu = device.isWebGPU, { gl } = device; if (gl && !['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some((name) => gl.getExtension(name))) throw new Error('This graphics card cannot draw into half-float pictures');
  const coder = await loadCodes(webgpu ? 'webgpu' : 'webgl'), app = new AppBase(canvas);
  app.init(Object.assign(new AppOptions(), { graphicsDevice: device, componentSystems: [CameraComponentSystem, LightComponentSystem, RenderComponentSystem] })); app.setCanvasFillMode(FILLMODE_NONE, 2, 2); app.setCanvasResolution(RESOLUTION_FIXED, 2, 2);
  let stopped = false, leaving = false; const stop = () => { if (stopped || leaving) return; stopped = true; onStop?.({ api: webgpu ? 'WebGPU' : 'WebGL' }); }; addEventListener('pagehide', () => { leaving = true; }); addEventListener('pageshow', () => { leaving = false; });
  // PlayCanvas says nothing of a card that was taken away for good, so WebGPU is asked itself.
  device.on('devicelost', stop); device.wgpu?.lost.then(stop); parent.prepend(canvas);
  const size = { width: 2, height: 2, ratio: 1 }, extras = new Set(); let island = null, shown = null, given = null, moment = null, each = null, last = null, name = quality;
  requestAnimationFrame(function turn(ms) { if (stopped) return; requestAnimationFrame(turn); each?.(ms); });
  const draw = () => app.render(), pixels = () => [Math.max(1, Math.floor(size.width * size.ratio)), Math.max(1, Math.floor(size.height * size.ratio))];
  function bring() { if (!island || !given || shown === given) return; shown = given; island.show(given.world, given.view); island.sweep(); }
  /** What was drawn last, over the canvas, until there is something new: while shaders are made there is only a part of it to see. */
  function keep() {
    if (!moment || !island || last) return; draw(); last = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }); last.getContext('2d').drawImage(canvas, 0, 0); Object.assign(last.style, { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }); canvas.after(last);
  }
  return {
    app, canvas, webgpu, device, get island() { return island; }, get finest() { return QUALITY[name].pixelRatio; },
    /** Takes note of an entity of the page, which is in the app already, so that its shader is made with the others. */
    add(entity) { extras.add(entity); },
    loop(next) { each = next; },
    setQuality(next) { name = next; keep(); island?.dispose(); shown = null; const [width, height] = pixels(); island = createIsland(app, { coder, atmosphere, quality: next, camera, width, height }); },
    setSize(width, height, ratio) { Object.assign(size, { width, height, ratio }); const [w, h] = pixels(); if (canvas.width !== w || canvas.height !== h) { app.setCanvasResolution(RESOLUTION_FIXED, w, h); island?.resize(w, h); } Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` }); },
    light() {},
    show(world, view) { given = { world, view }; bring(); }, renew(world) { given = { world, view: given.view }; bring(); },
    async prepare() {
      bring(); const was = [...extras].map((entity) => [entity, entity.enabled]), ends = () => { if (stopped) throw new Error('The graphics card stopped'); }; for (const entity of extras) entity.enabled = true;
      try { await island.settle(() => { island.update(moment.seconds, { ...moment, passed: 0, everything: true }); draw(); }, ends); } finally { for (const [entity, on] of was) entity.enabled = on; }
      island.update(moment.seconds, { ...moment, passed: 0 }); draw(); await device.wgpu?.queue.onSubmittedWorkDone(); last?.remove(); last = null;
    },
    /** While shaders are made everything stays as it is. `render` is not called then, so the island is only brought to the moment there. */
    update(next) { moment = { ...next, target: next.target.clone() }; },
    render() { if (!island || !shown) return; island.update(moment.seconds, moment); draw(); },
  };
}
