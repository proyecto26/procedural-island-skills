// What a game with Babylon.js gets: `createIslands`. Nothing of three.js has to be known or installed for it.
import { createAtmosphere } from '@engine/render/sky.js';
import { loadCodes } from '@ports/codes.js';
import { createGame, recipes, suitedQuality } from '@ports/game.js';
import { createIsland } from './island.js';

export { recipes, suitedQuality as suited };

/**
 * Grows an island in a new `Scene` of Babylon.js, for WebGPU or WebGL 2. `codes` tells where the two files with shaders are, `{ webgpu, webgl }`, if not beside this one: addresses, or what is in them.
 * `quality` is 'low', 'medium' or 'high'. The scene becomes right-handed and gets a frame graph, a camera and a sun. Whatever else is in it is drawn with the island.
 * What it gives is in ports/game.js, and the sun, a `DirectionalLight`, and the camera, which follows `look` and `walk`. Call `update` before `scene.render()`.
 */
export async function createIslands(scene, { recipe = 'village', seed = 26, quality = 'high', hour, wind = 1, codes = {} } = {}) {
  const engine = scene.getEngine(), api = engine.isWebGPU ? 'webgpu' : 'webgl', coder = await loadCodes(api, codes[api]), atmosphere = createAtmosphere(hour === undefined ? {} : { hour });
  const sizes = () => [engine.getRenderWidth(true), engine.getRenderHeight(true)], [width, height] = sizes(), island = await createIsland(scene, { coder, atmosphere, quality, width, height });
  const resized = engine.onResizeObservable.add(() => island.resize(...sizes())), leave = () => engine.onResizeObservable.remove(resized);
  const settle = (game, ...told) => island.settle(() => { game.update(0, { everything: true }); engine.beginFrame(); scene.render(); engine.endFrame(); }, ...told);
  return createGame({ api, island, atmosphere, canvas: engine.getRenderingCanvas(), recipe, seed, wind, settle, device: engine, leave, own: { sun: island.sun, camera: island.eye } });
}
