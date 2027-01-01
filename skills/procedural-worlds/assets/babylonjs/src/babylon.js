// What a game with Babylon.js gets: `createIslands`. Nothing of three.js has to be known or installed for it.
import { parseSeed } from '@engine/core/random.js';
import { generateWorld } from '@engine/world/generate.js';
import { RECIPES } from '@engine/world/recipes.js';
import { blockedAt, walkAt } from '@engine/world/walk.js';
import { buildWorld } from '@engine/world/build.js';
import { whaleAt } from '@engine/world/whale.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { createWalker } from '@engine/walk.js';
import { codesFrom } from '@pixijs/src/code-baked.js';
import { createIsland } from './island.js';

/** The `quality` that suits this device: phones get low quality and tablets medium. */
export function suited() { const touch = matchMedia('(pointer: coarse)').matches; return !touch ? 'high' : Math.min(screen.width, screen.height) < 600 ? 'low' : 'medium'; }
export const recipes = Object.keys(RECIPES);
const USUAL = { webgpu: () => new URL('./code-webgpu.json', import.meta.url), webgl: () => new URL('./code-webgl.json', import.meta.url) };
/**
 * Grows an island in a new `Scene` of Babylon.js, for WebGPU or WebGL 2. `codes` tells where the two files with shaders are, `{ webgpu, webgl }`, if not beside this one: addresses, or what is in them.
 * `quality` is 'low', 'medium' or 'high'. The scene becomes right-handed and gets a frame graph, a camera and a sun. Whatever else is in it is drawn with the island.
 */
export async function createIslands(scene, { recipe = 'village', seed = 26, quality = 'high', hour, wind = 1, codes = {} } = {}) {
  const engine = scene.getEngine(), api = engine.isWebGPU ? 'webgpu' : 'webgl', from = codes[api] ?? USUAL[api](); let code = from;
  if (typeof from === 'string' || from instanceof URL) { const got = await fetch(from); if (!got.ok) throw new Error(`No shaders for ${api} at ${from}: ${got.status}`); code = await got.json(); }
  const atmosphere = createAtmosphere(hour === undefined ? {} : { hour }), sizes = () => [engine.getRenderWidth(true), engine.getRenderHeight(true)], [width, height] = sizes(), island = await createIsland(scene, { coder: codesFrom(code), atmosphere, quality, width, height }), { camera } = island, target = camera.position.clone();
  let world = null, view = null, seconds = 0, walker = null, blowing = wind, latest = null, turn = Promise.resolve(), gone = false; const resized = engine.onResizeObservable.add(() => island.resize(...sizes()));
  const here = () => { if (gone) throw new Error('This island was disposed of.'); };
  /** Draws until all shaders are made, which Babylon.js does while the browser stays free. */
  async function settle() {
    const late = performance.now() + 120000;
    const draw = () => { islands.update(0, { everything: true }); engine.beginFrame(); scene.render(); engine.endFrame(); };
    do { draw(); await new Promise((r) => setTimeout(r, 16)); here(); if (performance.now() > late) throw new Error('The shaders were not ready within two minutes.'); } while (!island.isReady());
    // The first whole picture is when the graphics card puts its programs together, which takes seconds. The game would stand still meanwhile.
    draw(); await engine._device?.queue.onSubmittedWorkDone(); here();
  }
  async function grow(name, number) {
    here(); walker?.leave(); const old = view; world = generateWorld(name, parseSeed(number, 26)); view = buildWorld(world, { atmosphere }); view.wind = blowing; island.show(world, view); island.sweep(); old?.dispose();
    const { center: c } = world; islands.look({ x: c.x + 60, y: c.y + 24, z: c.z + 45 }, { x: c.x, y: c.y + 5, z: c.z }); await settle(); return world;
  }
  const islands = {
    api, recipes,
    /** The sun, a `DirectionalLight`, and the camera, which follows `look` and `walk`. */
    sun: island.sun, camera: island.eye,
    /** The place and data of the island: `center`, `radius`, `buildings`, `whale` and more. Plain numbers. */
    get world() { return world; }, get seconds() { return seconds; }, get walker() { return walker; }, get hour() { return atmosphere.hour; }, set hour(h) { atmosphere.setHour(h); }, get wind() { return blowing; }, set wind(w) { blowing = w; view.wind = w; },
    /** Where the whale is now, or null: `x`, `y`, `z` of its middle and its `heading`. */
    get whale() { return world.whale ? whaleAt(world.whale, seconds) : null; },
    /** Grows another island in the place of this one, and is done when all its shaders are ready. The things of the game stay. The same recipe and seed always give the same.
     * Asked for again meanwhile, it finishes the one it is at, leaves out those in between and grows the last: all who wait get that one. */
    async show(name, number) {
      if (!RECIPES[name]) throw new Error(`No recipe is called ${name}: ${recipes.join(', ')}`); const mine = Symbol(name); latest = { mine };
      const done = turn.then(() => (latest.mine === mine ? grow(name, number) : null)); turn = done.catch(() => {}); return latest.done = done.then((got) => got ?? latest.done);
    },
    /** Puts the eye at one place and turns it to another. */
    look(eye, to) { target.set(to.x, to.y, to.z); camera.position.set(eye.x, eye.y, eye.z); camera.lookAt(target); },
    /** The height of what one stands on at a place: ground, stairs or a floor. `from` is the height one comes from. */
    heightAt: (x, z, from) => walkAt(world, x, z, from),
    /** Whether something as wide as `radius` hits a wall, a trunk or a rock there. */
    blockedAt: (x, z, radius = 0.3, from = undefined) => blockedAt(world, x, z, radius, from),
    /** Goes for a walk with W A S D, dragging or two fingers, from the free place nearest to `at`, looking to `to`. */
    walk(at, to) { walker ??= createWalker(camera, engine.getRenderingCanvas()); walker.enter(world, at, to); return walker; },
    /** Goes on by `passed` seconds. Call it once for each picture, before `scene.render()`. Doors open for `visitors`: whoever walks here is one already. */
    update(passed, { visitors = [], everything = false } = {}) {
      seconds += passed; const walking = Boolean(walker?.on); if (walking) { walker.update(passed); camera.updateMatrixWorld(); camera.getWorldDirection(target).multiplyScalar(9).add(camera.position); }
      view.visitors = walking ? [walker.position, ...visitors] : visitors; island.update(seconds, { target, reach: walking ? 24 : Math.min(Math.max(camera.position.distanceTo(target) * 0.9, 16), world.radius * 1.25), indoors: walking && walker.indoors, passed, walking, everything });
    },
    dispose() { if (gone) return; gone = true; engine.onResizeObservable.remove(resized); walker?.dispose(); island.dispose(); view?.dispose(); },
  };
  try { await islands.show(recipe, seed); } catch (error) { islands.dispose(); throw error; } return islands;
}
