// What a game gets from every port: an island to grow, to look at and to walk on. A port adds what belongs to its engine. Nothing of three.js has to be known for it.
import { parseSeed } from '@engine/core/random.js';
import { generateWorld } from '@engine/world/generate.js';
import { RECIPES } from '@engine/world/recipes.js';
import { blockedAt, walkAt } from '@engine/world/walk.js';
import { buildWorld } from '@engine/world/build.js';
import { whaleAt } from '@engine/world/whale.js';
import { createWalker } from '@engine/walk.js';
import { undo } from './keep.js';

export const recipes = Object.keys(RECIPES);

/** The `quality` that suits this device: phones get low quality and tablets medium. */
export function suitedQuality() {
  if (!matchMedia('(pointer: coarse)').matches) return 'high';
  return Math.min(screen.width, screen.height) < 600 ? 'low' : 'medium';
}

/** A wind in which petals and leaves fly, which need shaders of their own. */
const STORM = 3;

const turns = new WeakMap();
/** Does `work` when all that was asked for before on this device is done, well or not. Two islands must not prepare their shaders at once: ports change how the engine draws meanwhile. */
function inTurn(device, work) {
  const mine = Promise.resolve(turns.get(device)).then(work); turns.set(device, mine.then(() => {}, () => {})); return mine;
}

/**
 * The game's side of an island. `island` is what `createIsland` of the port made, and `canvas` takes the keys and fingers of who walks.
 * `settle(game, here, calm)` of the port waits until all shaders are ready; `here` throws if the island was disposed of meanwhile, and `calm` brings back the wind of the game, before a
 * picture that somebody sees.
 * `device` is what several islands of a page share: the renderer. `own` are the things of the engine that the game may use, and `leave` is called when the island goes.
 */
export async function createGame({ api, island, atmosphere, canvas, recipe, seed, wind, settle, own, device, leave = () => {} }) {
  const { camera } = island, target = camera.position.clone();
  let world = null, view = null, walker = null, seconds = 0, blowing = wind, latest = null, gone = false;
  const here = () => { if (gone) throw new Error('This island was disposed of.'); };
  /** Takes everything back. `failed` holds the error for which this is done, if there is one. */
  const end = (...failed) => { gone = true; undo([leave, () => walker?.dispose(), () => island.dispose(), () => view?.dispose()], ...failed); };

  async function grow(name, number) {
    here(); walker?.leave();
    let grown = null;
    try {
      const next = generateWorld(name, parseSeed(number, 26)); grown = buildWorld(next, { atmosphere }); grown.wind = Math.max(blowing, STORM);
      island.show(next, grown); view?.dispose(); world = next; view = grown; island.sweep();
      const { center: c } = world; game.look({ x: c.x + 60, y: c.y + 24, z: c.z + 45 }, { x: c.x, y: c.y + 5, z: c.z });
      // So nothing has to be made when the wind rises.
      const calm = () => { grown.wind = blowing; }; await settle(game, here, calm); calm(); return world;
    } catch (error) {
      // Nothing is better than half an island. Who was disposed of has done all this.
      if (gone) throw error; const halves = new Set([view, grown]); world = null; view = null;
      return undo([() => island.clear(), ...[...halves].map((made) => () => made?.dispose())], error);
    }
  }

  const game = {
    api, recipes, ...own,
    /** The place and data of the island: `center`, `radius`, `buildings`, `whale` and more. Plain numbers. Null after `show` failed. */
    get world() { return world; },
    get seconds() { return seconds; },
    get walker() { return walker; },
    get hour() { return atmosphere.hour; }, set hour(h) { atmosphere.setHour(h); },
    get wind() { return blowing; }, set wind(w) { blowing = w; if (view) view.wind = w; },
    /** Where the whale is now, or null: `x`, `y`, `z` of its middle and its `heading`. */
    get whale() { return world?.whale ? whaleAt(world.whale, seconds) : null; },
    /**
     * Grows another island in the place of this one, and is done when all its shaders are ready. If it fails there is no island, `update` does nothing, the things of the game stay, and it
     * can be called again. The same recipe and seed always give the same.
     * Asked for again meanwhile, it finishes the one it is at, leaves out those in between and grows the last: all who wait get that one.
     */
    async show(name, number) {
      if (!RECIPES[name]) throw new Error(`No recipe is called ${name}: ${recipes.join(', ')}`);
      const mine = latest = {};
      mine.done = inTurn(device, () => (latest === mine ? grow(name, number) : null)).then((got) => got ?? latest.done);
      return mine.done;
    },
    /** Puts the eye at one place and turns it to another. */
    look(eye, to) { target.set(to.x, to.y, to.z); camera.position.set(eye.x, eye.y, eye.z); camera.lookAt(target); },
    /** The height of what one stands on at a place: ground, stairs or a floor. `from` is the height one comes from. */
    heightAt: (x, z, from) => walkAt(world, x, z, from),
    /** Whether something as wide as `radius` hits a wall, a trunk or a rock there. */
    blockedAt: (x, z, radius = 0.3, from = undefined) => blockedAt(world, x, z, radius, from),
    /** Goes for a walk with W A S D, dragging or two fingers, from the free place nearest to `at`, looking to `to`. */
    walk(at, to) { walker ??= createWalker(camera, canvas); walker.enter(world, at, to); return walker; },
    /** Goes on by `passed` seconds. Call it once for each picture, before the engine draws; without an island it does nothing. Doors open for `visitors`: whoever walks here is one already. */
    update(passed, { visitors = [], everything = false } = {}) {
      if (gone || !view) return; seconds += passed; const walking = Boolean(walker?.on);
      if (walking) { walker.update(passed); camera.updateMatrixWorld(); camera.getWorldDirection(target).multiplyScalar(9).add(camera.position); }
      view.visitors = walking ? [walker.position, ...visitors] : visitors;
      const reach = walking ? 24 : Math.min(Math.max(camera.position.distanceTo(target) * 0.9, 16), world.radius * 1.25);
      island.update(seconds, { target, reach, indoors: walking && walker.indoors, passed, walking, everything });
    },
    dispose() { if (!gone) end(); },
  };
  try { await game.show(recipe, seed); } catch (error) { return end(error); }
  return game;
}
