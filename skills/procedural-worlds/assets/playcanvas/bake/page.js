// The test page: one moment of an island, drawn by three.js and by PlayCanvas.
import * as THREE from 'three/webgpu';
import { AppBase, AppOptions, CameraComponentSystem, createGraphicsDevice, FILLMODE_NONE, LightComponentSystem, RenderComponentSystem, RESOLUTION_FIXED } from 'playcanvas';
import { generateWorld } from '@engine/world/generate.js';
import { buildWorld } from '@engine/world/build.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { loadCodes } from '@ports/codes.js';
import { createThree } from '@pixijs/bake/reference.js';
import { stand } from '@pixijs/bake/spots.js';
import { createIsland } from '../src/island.js';

const params = new URLSearchParams(location.search), text = (name, usual) => params.get(name) ?? usual, number = (name, usual) => Number(params.get(name) ?? usual), api = text('api', 'webgpu'), quality = text('quality', 'high');
const W = Math.round(1200 * number('size', 1)), H = Math.round(W * 0.6), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); }, pause = () => new Promise(requestAnimationFrame);
const canvas = Object.assign(document.createElement('canvas'), { id: 'playcanvas', width: W, height: H }); canvas.style.cssText = `width:${W}px;height:${H}px`; document.body.append(canvas);
const device = await createGraphicsDevice(canvas, { deviceTypes: [api === 'webgpu' ? 'webgpu' : 'webgl2'], antialias: false }), options = Object.assign(new AppOptions(), { graphicsDevice: device, componentSystems: [CameraComponentSystem, LightComponentSystem, RenderComponentSystem] });
const app = new AppBase(canvas); app.init(options); app.setCanvasFillMode(FILLMODE_NONE, W, H); app.setCanvasResolution(RESOLUTION_FIXED, W, H);
const atmosphere = createAtmosphere({ hour: number('hour', 15.5) }), world = generateWorld(text('world', 'village'), number('seed', 26)), view = buildWorld(world, { atmosphere });
const three = params.has('quick') ? null : await createThree(api, [W, H]), coder = await loadCodes(api);
const island = createIsland(app, { coder, atmosphere, quality, width: W, height: H }), { camera } = island, spot = stand(text('at', 'street'), { world, view, atmosphere }), { seconds } = spot;
if (params.has('reach')) spot.reach = number('reach', spot.reach);
camera.position.copy(spot.position); camera.lookAt(spot.target); camera.updateMatrixWorld();
const GRASS = { low: 0.35, medium: 0.7, high: 1 }[quality]; for (let i = 0; i < 2; i++) view.update(seconds, camera, GRASS);
const draw = () => app.render(); Object.assign(window, { draw, THREE, app, device, V: { world, view, camera, atmosphere, island, spot } });
let again = null; if (three) { again = await three.reference({ atmosphere, view, world, camera, quality, ...spot }); await pause(); }
window.AGAIN = again; log('shown', JSON.stringify(island.show(world, view))); await island.update(seconds, { ...spot, passed: 60 });
await island.settle(() => { island.update(seconds, { ...spot, passed: 60 }); draw(); });
for (let i = 0; i < 4; i++) { await island.update(seconds, { ...spot, passed: 60 }); draw(); await pause(); }
log('ready', island.isReady(), JSON.stringify(island.counts), 'draws', app.stats?.drawCalls?.total); draw();
if (params.has('speed') && again) {
  // Both engines draw the same moments by turns, each picture from a place of its own, and the clock stops when the graphics card is done.
  const gl = three.renderer.getContext?.(), one = new Uint8Array(4), done = { three: () => (api === 'webgpu' ? three.renderer.backend.device.queue.onSubmittedWorkDone() : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)), playcanvas: () => (api === 'webgpu' ? device.wgpu.queue.onSubmittedWorkDone() : device.gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)) };
  const home = camera.position.clone(), n = number('speed', 30) || 30, sums = { three: [], playcanvas: [] }, draws = []; let t = seconds;
  const one60 = { three: (now) => again(now, undefined, GRASS), playcanvas: (now) => { island.update(now, { ...spot, passed: 1 / 60 }); draw(); } };
  for (let round = 0; round < 7; round++) for (const who of round % 2 ? ['playcanvas', 'three'] : ['three', 'playcanvas']) {
    await done[who](); let script = 0; const from = performance.now();
    for (let i = 0; i < n; i++) { t += 1 / 60; camera.position.copy(home); camera.position.x += Math.sin(i / 9) * 0.6; camera.updateMatrixWorld(); const a = performance.now(); one60[who](t); script += performance.now() - a; if (i % 3 === 2) await done[who](); }
    await done[who](); if (round) sums[who].push([(performance.now() - from) / n, script / n]); await pause();
  }
  const least = (who) => sums[who].map((x) => x[0]).sort((a, b) => a - b)[0], middle = (who, k) => sums[who].map((x) => x[k]).sort((a, b) => a - b)[3], r = (x) => x.toFixed(2); log(`speed ${api} ${text('at', 'street')}: three.js ${r(middle('three', 0))} ms (script ${r(middle('three', 1))}), PlayCanvas ${r(middle('playcanvas', 0))} ms (script ${r(middle('playcanvas', 1))}), ${r(middle('playcanvas', 0) / middle('three', 0))} times; at best ${r(least('three'))} and ${r(least('playcanvas'))}, ${r(least('playcanvas') / least('three'))} times`);
}
window.DONE = true;
