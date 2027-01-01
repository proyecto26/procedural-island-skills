// The test page: one moment of an island, drawn by three.js and by PlayCanvas.
import { AppBase, AppOptions, CameraComponentSystem, createGraphicsDevice, FILLMODE_NONE, LightComponentSystem, RenderComponentSystem, RESOLUTION_FIXED } from 'playcanvas';
import { trial } from '@ports/tools/page.js';
import { createIsland } from '../src/island.js';

await trial('playcanvas', async ({ api, canvas, width, height }) => {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [api === 'webgpu' ? 'webgpu' : 'webgl2'], antialias: false }), app = new AppBase(canvas), { gl } = device, one = new Uint8Array(4);
  if (device.isWebGPU !== (api === 'webgpu')) throw new Error(`PlayCanvas does not draw with ${api}`);
  app.init(Object.assign(new AppOptions(), { graphicsDevice: device, componentSystems: [CameraComponentSystem, LightComponentSystem, RenderComponentSystem] })); app.setCanvasFillMode(FILLMODE_NONE, width, height); app.setCanvasResolution(RESOLUTION_FIXED, width, height);
  return { app, device, island: (options) => createIsland(app, options), settle: (island, update) => island.settle(update), draw: () => app.render(), done: () => (gl ? gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one) : device.wgpu.queue.onSubmittedWorkDone()) };
});
