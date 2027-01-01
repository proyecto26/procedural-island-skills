// What a game with PixiJS 3D gets: `createIslands`. Nothing of three.js has to be known or installed for it.
import { isWebKit, RendererType } from 'pixi.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { loadCodes } from '@ports/codes.js';
import { createGame, recipes, suitedQuality } from '@ports/game.js';
import { createIsland } from './island.js';
import { prepare } from './prepare.js';

export { recipes };
/** What suits this device: `preference` for `Application.init` and `quality` for `createIslands`. Safari 27 loses the graphics card with an island in WebGPU in many of the openings, so WebGL 2 is first there. */
export const suited = () => ({ preference: isWebKit({ from: '27', before: '28' }) ? 'webgl' : 'webgpu', quality: suitedQuality() });

/**
 * Grows an island and puts it on the stage of an `Application` of PixiJS that is ready. `codes` tells where the two files with shaders are, `{ webgpu, webgl }`, if not beside this one: addresses, or what is in them.
 * `quality` is 'low', 'medium' or 'high'. What it gives is in ports/game.js, and two things more:
 * - `root` is where a game puts its own meshes and lights: they share light, shadows, haze and depth with the island. A metre is 1, and y points up.
 * - The canvas keeps its size: tell `resize(width, height)` when it changes.
 */
export async function createIslands(app, { recipe = 'village', seed = 26, quality = 'high', hour, wind = 1, codes = {} } = {}) {
  const { renderer } = app, api = renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl', coder = await loadCodes(api, codes[api]), atmosphere = createAtmosphere(hour === undefined ? {} : { hour });
  const { width, height } = app.screen, island = createIsland(app, { coder, atmosphere, quality, width, height }), resize = (w, h) => island.resize(w, h, renderer.resolution); resize(width, height);
  const settle = async (game, here) => { game.update(0, { everything: true }); await prepare(renderer, () => app.render()); here(); island.refresh(); };
  return createGame({ api, island, atmosphere, canvas: app.canvas, recipe, seed, wind, settle, device: renderer, own: { root: island.view3d.root, resize } });
}
