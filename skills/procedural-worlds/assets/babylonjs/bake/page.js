// The test page: one moment of an island, drawn by three.js and by Babylon.js.
import * as THREE from 'three/webgpu';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { generateWorld } from '@engine/world/generate.js';
import { buildWorld } from '@engine/world/build.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { createCode } from '@pixijs/src/code-baked.js';
import { createThree } from '@pixijs/bake/reference.js';
import { stand } from '@pixijs/bake/spots.js';
import { createIsland } from '../src/island.js';

const params = new URLSearchParams(location.search), text = (name, usual) => params.get(name) ?? usual, number = (name, usual) => Number(params.get(name) ?? usual), api = text('api', 'webgpu'), quality = text('quality', 'high');
const W = Math.round(1200 * number('size', 1)), H = Math.round(W * 0.6), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); }, pause = () => new Promise(requestAnimationFrame);
const canvas = Object.assign(document.createElement('canvas'), { id: 'babylon', width: W, height: H }); canvas.style.cssText = `width:${W}px;height:${H}px`; document.body.append(canvas);
const engine = api === 'webgpu' ? new WebGPUEngine(canvas, { antialias: false, enableAllFeatures: true }) : new Engine(canvas, false, { preserveDrawingBuffer: true, antialias: false }); await engine.initAsync?.(); engine.useReverseDepthBuffer = false; if (params.has('blocks')) engine.disableUniformBuffers = false; if (params.has('loose')) engine.compatibilityMode = false;
const scene = new Scene(engine), atmosphere = createAtmosphere({ hour: number('hour', 15.5) }), world = generateWorld(text('world', 'village'), number('seed', 26)), view = buildWorld(world, { atmosphere });
const three = params.has('quick') ? null : await createThree(api, [W, H]), coder = await createCode(api);
const island = await createIsland(scene, { coder, atmosphere, quality, width: W, height: H }), { camera } = island, spot = stand(text('at', 'street'), { world, view, atmosphere }), { seconds } = spot;
if (params.has('reach')) spot.reach = number('reach', spot.reach);
camera.position.copy(spot.position); camera.lookAt(spot.target); camera.updateMatrixWorld();
const GRASS = { low: 0.35, medium: 0.7, high: 1 }[quality]; for (let i = 0; i < 2; i++) view.update(seconds, camera, GRASS);
const draw = () => { engine.beginFrame(); scene.render(); engine.endFrame(); }; Object.assign(window, { draw, THREE, scene, engine, V: { world, view, camera, atmosphere, island, spot } });
let again = null; if (three) { again = await three.reference({ atmosphere, view, world, camera, quality, ...spot }); await pause(); }
window.AGAIN = again; log('shown', JSON.stringify(island.show(world, view))); await island.update(seconds, { ...spot, passed: 60 });
// By the clock: a busy computer draws many pictures before all programs are ready.
for (let i = 0, from = performance.now(); performance.now() - from < 45000; i++) { draw(); await pause(); if (i > 5 && island.isReady()) break; }
if (!island.isReady()) log('WRONG not ready');
for (let i = 0; i < 4; i++) { await island.update(seconds, { ...spot, passed: 60 }); draw(); await pause(); }
log('ready', island.isReady(), JSON.stringify(island.counts), 'draws', engine._drawCalls?.current); draw();
if (params.has('speed') && again) {
  // Both engines draw the same moments by turns, each picture from a place of its own, and the clock stops when the graphics card is done.
  const gl = three.renderer.getContext?.(), one = new Uint8Array(4), done = { three: () => (api === 'webgpu' ? three.renderer.backend.device.queue.onSubmittedWorkDone() : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)), babylon: () => (api === 'webgpu' ? engine._device.queue.onSubmittedWorkDone() : engine._gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)) };
  const home = camera.position.clone(), n = number('speed', 30) || 30, sums = { three: [], babylon: [] }, draws = []; let t = seconds;
  const one60 = { three: (now) => again(now, undefined, GRASS), babylon: (now) => { island.update(now, { ...spot, passed: 1 / 60 }); draw(); } };
  for (let round = 0; round < 7; round++) for (const who of round % 2 ? ['babylon', 'three'] : ['three', 'babylon']) {
    await done[who](); let script = 0; const from = performance.now();
    for (let i = 0; i < n; i++) { t += 1 / 60; camera.position.copy(home); camera.position.x += Math.sin(i / 9) * 0.6; camera.updateMatrixWorld(); const a = performance.now(); one60[who](t); script += performance.now() - a; if (i % 3 === 2) await done[who](); }
    await done[who](); if (round) sums[who].push([(performance.now() - from) / n, script / n]); await pause();
  }
  const least = (who) => sums[who].map((x) => x[0]).sort((a, b) => a - b)[0], middle = (who, k) => sums[who].map((x) => x[k]).sort((a, b) => a - b)[3], r = (x) => x.toFixed(2); log(`speed ${api} ${text('at', 'street')}: three.js ${r(middle('three', 0))} ms (script ${r(middle('three', 1))}), Babylon.js ${r(middle('babylon', 0))} ms (script ${r(middle('babylon', 1))}), ${r(middle('babylon', 0) / middle('three', 0))} times; at best ${r(least('three'))} and ${r(least('babylon'))}, ${r(least('babylon') / least('three'))} times`);
}
window.DONE = true;
