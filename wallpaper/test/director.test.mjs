// The camera for a whole way around the island, in all worlds: never under water, on land or in a jolt. Run: node --test wallpaper/test
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateWorld } from '../../skills/procedural-worlds/assets/engine/src/world/generate.js';
import { RECIPES } from '../../skills/procedural-worlds/assets/engine/src/world/recipes.js';
import { routeAt } from '../../skills/procedural-worlds/assets/engine/src/world/whale.js';
import { hiddenShare } from '../app/covered.js';
import { shotAt } from '../app/director.js';

const SEEDS = [26, 7, 1234];
for (const recipe of Object.keys(RECIPES)) for (const seed of SEEDS) test(`the camera of ${recipe} ${seed}`, () => {
  const world = generateWorld(recipe, seed), step = 0.25, round = (world.whale.route.length * world.whale.step) / 2.2; let was, before = 0;
  // Once around, and once more after a day.
  for (const start of [0, 86400]) { was = null; for (let t = start; t < start + round; t += step) {
    const { position: p, target } = shotAt(world, t), { field } = world, over = field.heightAt(p.x, p.z);
    assert.ok(p.y >= 2.3, `${p.y} m over the sea at ${t}`); assert.ok(over < -4, `over ground at ${over} m, at ${t}`);
    const w = routeAt(world.whale, world.whale.start + 2.2 * t), far = Math.hypot(w.x - p.x, w.z - p.z); assert.ok(far > 14 && far < 36, `${far} m from the whale at ${t}`);
    // Neither land nor the dock comes between the camera and the whale.
    for (let k = 0.1; k < 1; k += 0.1) assert.ok(field.heightAt(p.x + (w.x - p.x) * k, p.z + (w.z - p.z) * k) < -2, `land before the whale at ${t}`);
    if (was) { const v = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) / step; assert.ok(v < 6, `${v} m/s at ${t}`); if (before) assert.ok(Math.abs(v - before) / step < 2, `a jolt at ${t}`); before = v; } else before = 0;
    was = p; assert.ok(target.y < 6);
  } }
});

test('what windows hide', () => {
  const rect = { x: 0, y: 30, width: 1000, height: 600 };
  assert.equal(hiddenShare(rect, []), 0);
  assert.equal(hiddenShare(rect, [{ layer: 0, x: 0, y: 30, width: 1000, height: 600 }]), 1);
  assert.equal(hiddenShare(rect, [{ layer: 25, x: 0, y: 0, width: 1000, height: 700 }]), 0);
  assert.equal(hiddenShare(rect, [{ layer: 0, x: 0, y: 0, width: 500, height: 700 }]), 0.5);
});
