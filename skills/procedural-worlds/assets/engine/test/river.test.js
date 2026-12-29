import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { generateWorld } from '../src/world/generate.js';
import { TREES } from '../src/world/recipes.js';
import { deckAt, endOf } from '../src/world/bridges.js';
import { walkAt } from '../src/world/walk.js';
import { buildBridge } from '../src/build/bridges.js';
import { stream } from '../src/core/random.js';
import { Kit } from '../src/build/kit.js';
import { toWorld } from '../src/build/plans.js';
import { createRocks } from '../src/render/plants.js';
import { SPECIES } from '../src/render/trees.js';
import { village, broken, drawnWater } from './helpers.js';

describe('rivers and bridges', () => {
  const world = village, { field, river, bridges } = world, b = bridges[0];
  test('the river runs down to the sea, with ground under it all the way', () => {
    river.points.forEach((p, i) => { if (i) expect(p.y).toBeLessThanOrEqual(river.points[i - 1].y); if (i < river.mouth) expect(field.waterAt(p.x, p.z), `point ${i}`).toBeGreaterThan(field.heightAt(p.x, p.z)); });
    expect(river.points[0].y).toBeGreaterThan(5); expect(river.points.at(-1).y).toBeLessThan(0.1);
  });
  test('waterAt tells river, sea and dry land apart', () => { expect(field.waterAt(0, field.size / 2 - 3)).toBe(0); expect(field.waterAt(world.center.x, world.center.z)).toBe(null); const p = river.points[40]; expect(field.waterAt(p.x, p.z)).toBeGreaterThan(1); });
  test('a walker steps on a bridge without a jump, above the water', () => {
    for (const side of [-1, 1]) { const on = endOf(b, side, -0.02), off = endOf(b, side, 0.02); expect(deckAt(b, off.x, off.z)).toBe(null); expect(Math.abs(walkAt(world, on.x, on.z) - walkAt(world, off.x, off.z))).toBeLessThan(0.12); }
    expect(walkAt(world, b.x, b.z)).toBeGreaterThan(field.waterAt(b.x, b.z) + 0.8);
  });
  test('every bridge is on a path', () => { for (const seed of [2, 5, 9]) { const w = generateWorld('town', seed); for (const o of w.bridges) expect(w.paths.some((line) => line.some((p) => deckAt(o, p.x, p.z) !== null))).toBe(true); } });
  test('a recipe without a river has none', () => { const w = generateWorld('volcanic', 4); expect(w.river).toBe(null); expect(w.bridges).toEqual([]); expect(w.field.river.some(Boolean)).toBe(false); });
  test('a river that cannot be cut is reported', () => expect(broken((w) => (w.river = null))).toMatch(/no way to the sea/));
  test('finds a river that climbs', () => expect(broken((w) => (w.river.points[50].y += 1))).toMatch(/climbs/));
  test('finds a river with no water', () => expect(broken((w) => w.field.river.fill(0))).toMatch(/runs dry/));
  test('finds a mouth far from the sea', () => expect(broken((w) => (w.river.mouth = 1))).toMatch(/mouth/));
  test('finds a surface that climbs between the points of the course', () => expect(broken((w) => { const p = w.river.points[60], q = w.river.points[61]; for (const k of w.field.cornersAt((p.x + q.x) / 2, (p.z + q.z) / 2)) w.field.water[k] += 0.4; })).toMatch(/follow its course/));
  test('a walker stays on the pier', () => { const d = world.dock, end = toWorld(d, { x: 0, z: d.length - 0.5 }), beside = toWorld(d, { x: 2, z: d.length - 0.5 }); expect(walkAt(world, end.x, end.z)).toBeGreaterThan(d.y); expect(walkAt(world, beside.x, beside.z)).toBeLessThan(0); });
  test('a walker comes to the pier without a step, and meets nothing on it', () => { const d = world.dock; for (const x of [-1, 0, 1]) { const [on, off] = [-1.59, -1.61].map((z) => toWorld(d, { x, z })); expect(Math.abs(walkAt(world, on.x, on.z) - walkAt(world, off.x, off.z))).toBeLessThan(0.12); } });
  test('finds a rock on the pier', () => expect(broken((w) => { const p = toWorld(w.dock, { x: 0.3, z: 2 }); Object.assign(w.rocks[0], p, { y: w.field.heightAt(p.x, p.z) }); })).toMatch(/on the pier/));
  test('finds a pier above its landing', () => expect(broken((w) => (w.dock.y += 0.3))).toMatch(/pier does not meet the ground/));
  test('finds a boat on land, and one across the pier', () => { const boat = (w) => w.props.find((p) => p.kind === 'boat'); expect(broken((w) => Object.assign(boat(w), { x: w.center.x + 6, z: w.center.z }))).toMatch(/does not float/); expect(broken((w) => Object.assign(boat(w), toWorld(w.dock, { x: 1, z: w.dock.length - 1 })))).toMatch(/on the pier/); });
  test('finds a species that cannot be drawn', () => { expect(broken((w) => (w.trees = { spruce: w.trees.oak }))).toMatch(/unknown species/); expect(Object.keys(SPECIES).sort()).toEqual(Object.keys(TREES).sort()); });
  test('finds a broken bank', () => expect(broken((w) => w.field.heights.forEach((_, k) => { if (w.field.water[k] > 1 && w.field.river[k] < 0.12) w.field.heights[k] -= 1; }))).toMatch(/spills/));
  test('finds a bridge that was moved', () => expect(broken((w) => (w.bridges[0].from += 0.5))).toMatch(/does not meet the ground/));
  test('finds a missing bridge', () => expect(broken((w) => (w.bridges = []))).toMatch(/under water/));
  test('finds a house in the river', () => expect(broken((w) => { const p = w.river.points[40]; Object.assign(w.buildings[0], { x: p.x, z: p.z }); })).toMatch(/stands in the river/));
  for (const [name, edit] of Object.entries({ river: (w) => (w.river.points[3].half = NaN), 'river mouth': (w) => delete w.river.mouth, 'empty river': (w) => (w.river.points = []), bridge: (w) => delete w.bridges[0].rise, 'water level': (w) => (w.field.water[5] = NaN) })) test(`finds bad data: ${name}`, () => expect(broken(edit)).toMatch(/invalid data/));
  test('the drawn river lies at the height the data says', () => {
    const { triangles, geometry } = drawnWater(world), r = stream(1, 'points'); let wet = 0; expect(triangles.length).toBeGreaterThan(1000);
    for (let i = 0; i < triangles.length; i += 7) {
      const [a, b, c] = triangles[i], u = r.next(), v = r.next() * (1 - u), [x, y, z] = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v);
      if (y > field.heightAt(x, z) + 0.005) { wet++; expect(field.waterAt(x, z), `${x}, ${z}`).toBeCloseTo(y, 3); }
    }
    expect(wet).toBeGreaterThan(300); expect(geometry.attributes.flow.array.every(Number.isFinite)).toBe(true);
  });
  for (const kind of ['stone', 'timber']) test(`a ${kind} bridge is detailed and has only finite parts`, () => { const kit = new Kit(); buildBridge(kit, stream(1, 'x'), { ...b, kind }); expect(kit.count).toBeGreaterThan(80); kit.build().traverse((o) => o.isInstancedMesh && expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true)); });
});

test('no rock that is drawn touches the middle of a path', () => {
  for (const [recipe, seed] of [['volcanic', 62], ['town', 40]]) {
    const world = generateWorld(recipe, seed), rocks = createRocks(world).group, ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    rocks.updateMatrixWorld(true);
    for (const line of world.paths) for (let i = 0; i < line.length; i += 12) { ray.set(new THREE.Vector3(line[i].x, 200, line[i].z), down); expect(ray.intersectObject(rocks).length).toBe(0); }
  }
}, 60000);
