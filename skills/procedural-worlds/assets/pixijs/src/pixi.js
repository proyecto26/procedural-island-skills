// What a game with PixiJS 3D gets: `createIslands`. Nothing of three.js has to be known or installed for it.
import { isWebKit, RendererType } from 'pixi.js';
import { parseSeed } from '@engine/core/random.js';
import { generateWorld } from '@engine/world/generate.js';
import { RECIPES } from '@engine/world/recipes.js';
import { blockedAt, walkAt } from '@engine/world/walk.js';
import { buildWorld } from '@engine/world/build.js';
import { whaleAt } from '@engine/world/whale.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { createWalker } from '@engine/walk.js';
import { codesFrom } from './code-baked.js';
import { createIsland } from './island.js';
import { inTurn, prepare } from './prepare.js';

/** What suits this device: `preference` for `Application.init` and `quality` for `createIslands`. Safari 27 loses the graphics card with an island in WebGPU in many of the openings, so WebGL 2 is first there. Phones get low quality and tablets medium. */
export function suited() {
  const touch = matchMedia('(pointer: coarse)').matches;
  return { preference: isWebKit({ from: '27', before: '28' }) ? 'webgl' : 'webgpu', quality: !touch ? 'high' : Math.min(screen.width, screen.height) < 600 ? 'low' : 'medium' };
}
export const recipes = Object.keys(RECIPES);
const USUAL = { webgpu: () => new URL('./code-webgpu.json', import.meta.url), webgl: () => new URL('./code-webgl.json', import.meta.url) };
/**
 * Grows an island and puts it on the stage of an `Application` of PixiJS that is ready. `codes` tells where the two files with shaders are, `{ webgpu, webgl }`, if not beside this one: addresses, or what is in them.
 * `quality` is 'low', 'medium' or 'high'. The canvas keeps its size: tell `resize` when it changes.
 */
export async function createIslands(app, { recipe = 'village', seed = 26, quality = 'high', hour, wind = 1, codes = {} } = {}) {
  const api = app.renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl', from = codes[api] ?? USUAL[api](); let code = from;
  if (typeof from === 'string' || from instanceof URL) { const got = await fetch(from); if (!got.ok) throw new Error(`No shaders for ${api} at ${from}: ${got.status}`); code = await got.json(); }
  const atmosphere = createAtmosphere(hour === undefined ? {} : { hour }), { width, height } = app.screen, island = createIsland(app, { coder: codesFrom(code), atmosphere, quality, width, height }), { camera } = island, target = camera.position.clone(); island.resize(width, height, app.renderer.resolution);
  let world = null, view = null, seconds = 0, walker = null, blowing = wind, latest = null, gone = false;
  async function grow(name, number) {
    const here = () => { if (gone) throw new Error('This island was disposed of.'); }; here(); walker?.leave(); const old = view; world = generateWorld(name, parseSeed(number, 26)); view = buildWorld(world, { atmosphere }); view.wind = blowing; island.show(world, view); island.sweep(); old?.dispose();
    const { center: c } = world; islands.look({ x: c.x + 60, y: c.y + 24, z: c.z + 45 }, { x: c.x, y: c.y + 5, z: c.z }); islands.update(0, { everything: true });
    await prepare(app.renderer, () => app.render()); here(); island.refresh(); return world;
  }
  const islands = {
    api, recipes,
    /** Where a game puts its own meshes and lights: they share light, shadows, haze and depth with the island. A metre is 1, and y points up. */
    root: island.view3d.root,
    /** The place and data of the island: `center`, `radius`, `buildings`, `whale` and more. Plain numbers. */
    get world() { return world; }, get seconds() { return seconds; }, get walker() { return walker; }, get hour() { return atmosphere.hour; }, set hour(h) { atmosphere.setHour(h); }, get wind() { return blowing; }, set wind(w) { blowing = w; view.wind = w; },
    /** Where the whale is now, or null: `x`, `y`, `z` of its middle and its `heading`. */
    get whale() { return world.whale ? whaleAt(world.whale, seconds) : null; },
    /** Grows another island in the place of this one, and is done when all its shaders are ready. If it fails, the old island is gone, the things of the game stay, and it can be called again. The same recipe and seed always give the same.
     * Asked for again meanwhile, it finishes the one it is at, leaves out those in between and grows the last: all who wait get that one. */
    async show(name, number) {
      if (!RECIPES[name]) throw new Error(`No recipe is called ${name}: ${recipes.join(', ')}`); const mine = Symbol(name); latest = { mine };
      const done = inTurn(app.renderer, () => (latest.mine === mine ? grow(name, number) : null)).then((got) => got ?? latest.done); latest.done = done; return done;
    },
    /** Puts the eye at one place and turns it to another. */
    look(eye, to) { target.set(to.x, to.y, to.z); camera.position.set(eye.x, eye.y, eye.z); camera.lookAt(target); },
    /** The height of what one stands on at a place: ground, stairs or a floor. `from` is the height one comes from. */
    heightAt: (x, z, from) => walkAt(world, x, z, from),
    /** Whether something as wide as `radius` hits a wall, a trunk or a rock there. */
    blockedAt: (x, z, radius = 0.3, from = undefined) => blockedAt(world, x, z, radius, from),
    /** Goes for a walk with W A S D, dragging or two fingers, from the free place nearest to `at`, looking to `to`. */
    walk(at, to) { walker ??= createWalker(camera, app.canvas); walker.enter(world, at, to); return walker; },
    /** Goes on by `passed` seconds. Call it once for each picture, before PixiJS draws. Doors open for `visitors`: whoever walks here is one already. */
    update(passed, { visitors = [], everything = false } = {}) {
      seconds += passed; const walking = Boolean(walker?.on); if (walking) { walker.update(passed); camera.updateMatrixWorld(); camera.getWorldDirection(target).multiplyScalar(9).add(camera.position); }
      view.visitors = walking ? [walker.position, ...visitors] : visitors; island.update(seconds, { target, reach: walking ? 24 : Math.min(Math.max(camera.position.distanceTo(target) * 0.9, 16), world.radius * 1.25), indoors: walking && walker.indoors, passed, walking, everything });
    },
    resize(w, h) { island.resize(w, h, app.renderer.resolution); },
    dispose() { if (gone) return; gone = true; walker?.dispose(); island.dispose(); view?.dispose(); },
  };
  try { await islands.show(recipe, seed); } catch (error) { islands.dispose(); throw error; } return islands;
}
