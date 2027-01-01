// What a game with PlayCanvas gets: `createIslands`. Nothing of three.js has to be known or installed for it.
import { createAtmosphere } from '@engine/render/sky.js';
import { loadCodes } from '@ports/codes.js';
import { createGame, recipes, suitedQuality } from '@ports/game.js';
import { createIsland } from './island.js';

export { recipes, suitedQuality as suited };

/**
 * Grows an island in an app of PlayCanvas, for WebGPU or WebGL 2. `codes` tells where the two files with shaders are, `{ webgpu, webgl }`, if not beside this one: addresses, or what is in them.
 * `quality` is 'low', 'medium' or 'high'. The app gets a camera with frame passes and a sun. What the game puts into its World layer is drawn with the island.
 * What it gives is in ports/game.js, and the sun and the camera, two entities. The camera follows `look` and `walk`. Call `update` in the app's own `update`.
 */
export async function createIslands(app, { recipe = 'village', seed = 26, quality = 'high', hour, wind = 1, codes = {} } = {}) {
  const device = app.graphicsDevice, api = device.isWebGPU ? 'webgpu' : 'webgl', coder = await loadCodes(api, codes[api]), atmosphere = createAtmosphere(hour === undefined ? {} : { hour });
  const { width, height } = device, island = createIsland(app, { coder, atmosphere, quality, width, height }), resized = device.on('resizecanvas', (w, h) => island.resize(w, h));
  const settle = (game, here) => island.settle(() => { game.update(0, { everything: true }); app.render(); }, here);
  return createGame({ api, island, atmosphere, canvas: device.canvas, recipe, seed, wind, settle, device, leave: () => resized.off(), own: { sun: island.sun, camera: island.viewer } });
}
