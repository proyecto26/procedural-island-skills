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
const engine = api === 'webgpu' ? new WebGPUEngine(canvas, { antialias: false, enableAllFeatures: true }) : new Engine(canvas, false, { preserveDrawingBuffer: true, antialias: false }); await engine.initAsync?.(); engine.useReverseDepthBuffer = false;
const scene = new Scene(engine), atmosphere = createAtmosphere({ hour: number('hour', 15.5) }), world = generateWorld(text('world', 'village'), number('seed', 26)), view = buildWorld(world, { atmosphere });
const three = params.has('quick') ? null : await createThree(api, [W, H]), coder = await createCode(api);
const island = await createIsland(scene, { coder, atmosphere, quality, width: W, height: H }), { camera } = island, spot = stand(text('at', 'street'), { world, view, atmosphere }), { seconds } = spot;
camera.position.copy(spot.position); camera.lookAt(spot.target); camera.updateMatrixWorld();
const GRASS = { low: 0.35, medium: 0.7, high: 1 }[quality]; for (let i = 0; i < 2; i++) view.update(seconds, camera, GRASS);
const draw = () => { engine.beginFrame(); scene.render(); engine.endFrame(); }; Object.assign(window, { draw, THREE, scene, engine, V: { world, view, camera, atmosphere, island, spot } });
if (three) { await three.reference({ atmosphere, view, world, camera, quality, ...spot }); await pause(); }
log('shown', JSON.stringify(island.show(world, view))); await island.update(seconds, { ...spot, passed: 60 });
for (let i = 0; i < number('frames', 60); i++) { draw(); await pause(); if (i > 5 && island.isReady()) break; }
for (let i = 0; i < 4; i++) { await island.update(seconds, { ...spot, passed: 60 }); draw(); await pause(); }
log('ready', island.isReady(), JSON.stringify(island.counts), 'draws', engine._drawCalls?.current); draw(); window.DONE = true;
