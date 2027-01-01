// The test page: one moment of an island, drawn by three.js and by Babylon.js.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { trial } from '@ports/tools/page.js';
import { createIsland } from '../src/island.js';

await trial('babylon', async ({ api, canvas }) => {
  const engine = api === 'webgpu' ? new WebGPUEngine(canvas, { antialias: false, enableAllFeatures: true }) : new Engine(canvas, false, { preserveDrawingBuffer: true, antialias: false }), one = new Uint8Array(4); await engine.initAsync?.();
  // Uniform blocks, which Babylon.js uses with WebGL on Windows but not in Chrome on a Mac.
  if (new URLSearchParams(location.search).has('blocks')) engine.disableUniformBuffers = false;
  const scene = new Scene(engine), gl = engine._gl;
  return { engine, scene, island: (options) => createIsland(scene, options), draw: () => { engine.beginFrame(); scene.render(); engine.endFrame(); }, done: () => (gl ? gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one) : engine._device.queue.onSubmittedWorkDone()) };
});
