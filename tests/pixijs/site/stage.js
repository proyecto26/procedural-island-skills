// The part of the public page that draws, with PixiJS 3D: it does what stage.js of the page does with three.js. All that is the same for both is in viewer.js there.
import { Application, RendererType } from 'pixi.js';
import { QUALITY } from '@engine/render/pipeline.js';
import { codesFrom } from '@islands/code-baked.js';
import { createIsland } from '@islands/island.js';
import { prepare } from '@islands/prepare.js';

export const engine = 'pixi';

export async function createStage({ parent, camera, atmosphere, quality, prefer = 'webgpu', onStop }) {
  const app = new Application(); await app.init({ width: 2, height: 2, autoDensity: true, preference: prefer, antialias: QUALITY[quality].samples > 0, useBackBuffer: true, powerPreference: 'high-performance', backgroundColor: 0xbcd9e6 }).catch((cause) => { throw new Error('No graphics card can be used', { cause }); });
  const { renderer, canvas } = app, webgpu = renderer.type === RendererType.WEBGPU, { gl } = renderer; app.ticker.stop();
  if (gl && !['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some((name) => gl.getExtension(name))) throw new Error('This graphics card cannot draw into half-float pictures');
  const from = new URL(`code-${webgpu ? 'webgpu' : 'webgl'}.json`, import.meta.url), got = await fetch(from); if (!got.ok) throw new Error(`No shaders at ${from}: ${got.status}`); const coder = codesFrom(await got.json());
  let stopped = false, leaving = false; const stop = () => { if (stopped || leaving) return; stopped = true; onStop?.({ api: webgpu ? 'WebGPU' : 'WebGL' }); }; addEventListener('pagehide', () => { leaving = true; }); addEventListener('pageshow', () => { leaving = false; });
  if (webgpu) renderer.gpu.device.lost.then(stop); else canvas.addEventListener('webglcontextlost', stop);
  parent.prepend(canvas);
  const size = { width: 2, height: 2, ratio: 1 }, extras = new Set(); let island = null, view = null, moment = null, each = null, last = null, name = quality;
  requestAnimationFrame(function turn(ms) { if (stopped) return; requestAnimationFrame(turn); each?.(ms); });
  const fit = () => island?.resize(size.width, size.height, size.ratio);
  /** What was drawn last, over the canvas, until there is something new: while shaders are made PixiJS has nothing to show. */
  function keep() {
    if (!moment || last) return; app.render(); last = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }); last.getContext('2d').drawImage(canvas, 0, 0); Object.assign(last.style, { width: '100%', height: '100%', pointerEvents: 'none' }); canvas.after(last);
  }
  return {
    app, canvas, webgpu, get island() { return island; }, get finest() { return QUALITY[name].pixelRatio; },
    /** Adds something of the page to the scene. It stays when the island gives way to another. */
    add(thing) { extras.add(thing); island.view3d.root.addChild(thing); },
    loop(next) { each = next; },
    setQuality(next) { name = next; keep(); for (const thing of extras) thing.removeFromParent(); island?.dispose(); island = createIsland(app, { coder, atmosphere, quality: name, camera, ...size }); fit(); for (const thing of extras) island.view3d.root.addChild(thing); },
    setSize(width, height, ratio) { Object.assign(size, { width, height, ratio }); renderer.resize(width, height, ratio); fit(); },
    light() {},
    show(world, next) { view = next; this.renew(world); }, renew(world) { island.show(world, view); island.sweep(); },
    async prepare() {
      const shown = [...extras].map((thing) => [thing, thing.visible]); for (const thing of extras) thing.visible = true;
      try { island.update(moment.seconds, { ...moment, passed: 0, everything: true }); await prepare(renderer, () => app.render()); } finally { for (const [thing, was] of shown) thing.visible = was; }
      island.refresh(); island.update(moment.seconds, { ...moment, passed: 0 }); app.render(); last?.remove(); last = null;
    },
    /** While shaders are made everything stays as it is. `render` is not called then, so the island is only brought to the moment there. */
    update(next) { moment = { ...next, target: next.target.clone() }; },
    render() { island.update(moment.seconds, moment); app.render(); },
  };
}
