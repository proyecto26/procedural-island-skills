// Makes islands, in a worker if possible, so that the page does not stand still meanwhile. The first one is begun as soon as this file is there, long before three.js has arrived.
import { parseSeed } from './engine/core/random.js';
import { generateWorld, reviveWorld, VERSION } from './engine/world/generate.js';

/* global SHOWN -- index.html has it */
/** How generateWorld tells that a number gives no island. Anything else that it throws is a fault. */
const NONE = /no valid world/;

/** Which island the address asks for. What it leaves out or gets wrong is as usual. */
export function wanted() {
  const q = new URLSearchParams(location.search), world = q.get('world') ?? '', recipe = Object.hasOwn(SHOWN, world) ? world : 'village';
  return { recipe, seed: parseSeed(q.get('seed'), SHOWN[recipe]) };
}

let worker = null, asking = null, alone = false;
/** Has a worker make an island. Gives null if none grows from the number. Fails if the worker does not start, breaks or comes from another version of the page. */
function ask(recipe, seed) {
  return new Promise((resolve, reject) => {
    let late; if (!worker) { worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }); late = setTimeout(reject, 10000, new Error('The worker does not start')); }
    worker.onerror = worker.onmessageerror = () => { clearTimeout(late); reject(new Error('The worker broke')); };
    worker.onmessage = ({ data: { started, world } }) => {
      clearTimeout(late); if (started) return;
      if (world && world.version !== VERSION) reject(new Error('The worker has another version of the engine')); else try { resolve(world ? reviveWorld(world) : null); } catch (error) { reject(error); }
    };
    worker.postMessage({ recipe, seed });
  });
}
/** Asking for an island gives up on the one that is still being made. Once a worker has failed, the page makes its islands itself. */
export async function generate(recipe, seed) {
  const mine = {}, dismiss = () => { worker?.terminate(); worker = null; }; if (asking) dismiss(); asking = mine;
  try {
    if (!alone) try { return await ask(recipe, seed); } catch (error) { if (asking !== mine) return null; console.warn(error); dismiss(); alone = true; }
    // Not before there is fog, for the page stands still meanwhile.
    await new Promise((done) => setTimeout(done, 500)); return asking === mine ? generateWorld(recipe, seed) : null;
  } catch (error) { if (NONE.test(error)) return null; throw error; } finally { if (asking === mine) asking = null; }
}

const { recipe, seed } = wanted();
/** The island of the address, and when it was begun. */
export const began = performance.now(), first = generate(recipe, seed); first.catch(() => {});
