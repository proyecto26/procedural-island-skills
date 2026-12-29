// Makes islands beside the page, so that the page never stands still meanwhile.
import { generateWorld } from './engine/world/generate.js';

addEventListener('message', ({ data: { recipe, seed } }) => {
  let world = null; try { world = generateWorld(recipe, seed); } catch (error) { if (!/no valid world/.test(error)) throw error; }
  postMessage({ world });
});
postMessage({ started: true });
