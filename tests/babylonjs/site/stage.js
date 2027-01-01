// The part of the public page that draws, with Babylon.js: it does what stage.js of the page does with three.js. All that is the same for both is in viewer.js there.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { QUALITY } from '@engine/render/pipeline.js';
import { codesFrom } from '@pixijs/src/code-baked.js';
import { createIsland } from '@islands/island.js';

export const engine = 'babylon';

export async function createStage({ parent, camera, atmosphere, quality, prefer = 'webgpu', onStop }) {
  // As with the others, a browser without WebGPU draws with WebGL 2. A canvas that one of them has used is no good for the other.
  const settings = { antialias: false, powerPreference: 'high-performance', doNotHandleContextLost: true }, gpu = prefer === 'webgpu' && await WebGPUEngine.IsSupportedAsync; let canvas, drawn, webgpu = false;
  const blank = () => Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
  if (gpu) try { canvas = blank(); drawn = new WebGPUEngine(canvas, settings); await drawn.initAsync(); webgpu = true; } catch (error) { console.warn(error); drawn = null; }
  if (!drawn) try { canvas = blank(); drawn = new Engine(canvas, false, settings); if (drawn.version < 2) throw new Error('There is no WebGL 2'); } catch (cause) { throw new Error('No graphics card can be used', { cause }); }
  const gl = webgpu ? null : drawn._gl; if (gl && !['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some((name) => gl.getExtension(name))) throw new Error('This graphics card cannot draw into half-float pictures');
  const from = new URL(`code-${webgpu ? 'webgpu' : 'webgl'}.json`, import.meta.url), got = await fetch(from); if (!got.ok) throw new Error(`No shaders at ${from}: ${got.status}`); const coder = codesFrom(await got.json());
  let stopped = false, leaving = false; const stop = () => { if (stopped || leaving) return; stopped = true; onStop?.({ api: webgpu ? 'WebGPU' : 'WebGL' }); }; addEventListener('pagehide', () => { leaving = true; }); addEventListener('pageshow', () => { leaving = false; });
  if (webgpu) drawn._device.lost.then(stop); else canvas.addEventListener('webglcontextlost', stop);
  parent.prepend(canvas);
  const scene = new Scene(drawn), size = { width: 2, height: 2, ratio: 1 }, extras = new Set(); let island = null, building = null, shown = null, given = null, moment = null, each = null, last = null, name = quality, fitted = '';
  requestAnimationFrame(function turn(ms) { if (stopped) return; requestAnimationFrame(turn); each?.(ms); });
  const draw = () => { drawn.beginFrame(); scene.render(); drawn.endFrame(); }, pixels = () => [Math.max(1, Math.floor(size.width * size.ratio)), Math.max(1, Math.floor(size.height * size.ratio))];
  const fit = () => { const [w, h] = pixels(); if (!island || fitted === `${[w, h]}`) return undefined; fitted = `${[w, h]}`; return island.resize(w, h); };
  function bring() { if (!island || !given || shown === given) return; shown = given; island.show(given.world, given.view); island.sweep(); }
  /** What was drawn last, over the canvas, until there is something new: while shaders are made there is only a part of it to see. */
  function keep() {
    if (!moment || !island || last) return; draw(); last = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }); last.getContext('2d').drawImage(canvas, 0, 0); Object.assign(last.style, { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }); canvas.after(last);
  }
  return {
    scene, canvas, webgpu, get engine() { return drawn; }, get island() { return island; }, get finest() { return QUALITY[name].pixelRatio; },
    /** Takes note of a mesh of the page, which is in the scene already, so that its shader is made with the others. */
    add(mesh) { extras.add(mesh); },
    loop(next) { each = next; },
    setQuality(next) { name = next; keep(); island?.dispose(); island = null; shown = null; const [width, height] = pixels(), is = `${[width, height]}`, mine = building = createIsland(scene, { coder, atmosphere, quality: next, camera, width, height }).then((made) => { if (building !== mine) { made.dispose(); return; } island = made; fitted = is; }); mine.catch(() => {}); },
    setSize(width, height, ratio) { Object.assign(size, { width, height, ratio }); const [w, h] = pixels(); Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` }); if (canvas.width === w && canvas.height === h) return; drawn.setSize(w, h); fit(); },
    light() {},
    show(world, view) { given = { world, view }; bring(); }, renew(world) { given = { world, view: given.view }; bring(); },
    async prepare() {
      await building; bring(); await fit();
      const was = [...extras].map((mesh) => [mesh, mesh.isEnabled()]), late = performance.now() + 120000; for (const mesh of extras) mesh.setEnabled(true);
      try { do { island.update(moment.seconds, { ...moment, passed: 0, everything: true }); draw(); await new Promise((r) => setTimeout(r, 16)); if (stopped) throw new Error('The graphics card stopped'); if (performance.now() > late) throw new Error('The shaders were not ready within two minutes'); } while (!island.isReady()); } finally { for (const [mesh, on] of was) mesh.setEnabled(on); }
      island.update(moment.seconds, { ...moment, passed: 0 }); draw(); await drawn._device?.queue.onSubmittedWorkDone(); last?.remove(); last = null;
    },
    /** While shaders are made everything stays as it is. `render` is not called then, so the island is only brought to the moment there. */
    update(next) { moment = { ...next, target: next.target.clone() }; },
    render() { if (!island || !shown) return; island.update(moment.seconds, moment); draw(); },
  };
}
