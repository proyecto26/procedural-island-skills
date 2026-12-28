import { describe, expect, test } from 'vitest';
import { doorOf, footprint, toLocal, toWorld } from '../src/build/plans.js';
import { roomOf } from '../src/build/rooms.js';
import { generateWorld } from '../src/world/generate.js';
import { blockedAt, walkAt } from '../src/world/walk.js';
import { drawnWater } from './helpers.js';
import { MAX_GRADE, validateWorld } from '../src/world/validate.js';

/** Steepest 2 m of any path, measured without the validator's code and twice as finely. */
function steepest(world) {
  let worst = 0;
  for (const line of world.paths) {
    const at = [0];
    for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
    const y = []; let i = 1;
    for (let d = 0; d < at.at(-1); d += 0.025) { while (at[i] < d) i++; const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1), p = line[i - 1], q = line[i]; y.push(walkAt(world, p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)); }
    for (let k = 80; k < y.length; k++) worst = Math.max(worst, Math.abs(y[k] - y[k - 80]) / 2);
  }
  return worst;
}

/** Largest rise of the drawn river on its way down, how far its edge hangs over the ground, and how far `waterAt` is from what is drawn. */
function riverFaults(world) {
  const { field, river } = world, { height, triangles, geometry: g } = drawnWater(world), at = g.attributes.position, sides = new Map(); let rise = 0, low = Infinity, gap = 0, off = 0;
  for (let i = 1; i < river.points.length; i++) { const p = river.points[i - 1], q = river.points[i], steps = 31; for (let s = 0; s < steps; s++) { const x = p.x + ((q.x - p.x) * s) / steps, z = p.z + ((q.z - p.z) * s) / steps, y = height(x, z); if (y === null) continue; rise = Math.max(rise, y - low); low = Math.min(low, y); } }
  for (const [a, b, c] of triangles) for (const [u, v] of [[1 / 3, 1 / 3], [0.15, 0.7]]) { const [x, y, z] = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v); if (y > field.heightAt(x, z) + 0.005) off = Math.max(off, Math.abs((field.waterAt(x, z) ?? -9) - y)); }
  for (let i = 0; i < g.index.count; i += 3) for (let k = 0; k < 3; k++) { const e = [g.index.getX(i + k), g.index.getX(i + ((k + 1) % 3))].sort((a, b) => a - b).join(); sides.set(e, (sides.get(e) ?? 0) + 1); }
  for (const [e, count] of sides) if (count === 1) for (const i of e.split(',').map(Number)) if (at.getY(i) > 0.1) gap = Math.max(gap, at.getY(i) - field.heightAt(at.getX(i), at.getZ(i)));
  return { rise, gap, off };
}

/** The steepest ground that is marked as path, the largest step within 25 cm along the middle of a path, and the largest difference half a metre beside it. */
function pathFaults(world) {
  const { field } = world, { path, resolution: n, step: s } = field; let steep = 0, step = 0, across = 0;
  // Asks what a game would ask, at nine places in every cell that has some path in it.
  for (let k = 0; k < n * n - n; k++) if (k % n < n - 1 && Math.max(path[k], path[k + 1], path[k + n], path[k + n + 1]) > 0.5) for (const u of [0.05, 0.45, 0.9]) for (const v of [0.06, 0.47, 0.88]) {
    const x = field.world(k % n) + u * s, z = field.world(Math.floor(k / n)) + v * s, d = 0.01 * (u + v < 1 ? 1 : -1) * s; if (field.pathAt(x, z) <= 0.5) continue;
    const y = field.heightAt(x, z); steep = Math.max(steep, Math.hypot(field.heightAt(x + d, z) - y, field.heightAt(x, z + d) - y) / Math.abs(d));
  }
  for (const line of world.paths) for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i], l = Math.hypot(q.x - p.x, q.z - p.z); if (!l) continue;
    const ux = (q.x - p.x) / l, uz = (q.z - p.z) / l;
    for (let d = 0; d < l; d += 0.1) { const x = p.x + ux * d, z = p.z + uz * d, y = walkAt(world, x, z); step = Math.max(step, Math.abs(walkAt(world, x + ux * 0.25, z + uz * 0.25) - y)); for (const o of [-0.5, 0.5]) across = Math.max(across, Math.abs(walkAt(world, x - uz * o, z + ux * o) - y)); }
  }
  return { steep, step, across };
}

/** The step where the pier begins, and what a walker 0.35 m wide to each side would bump into on it. */
function pierFaults({ dock: d, ...world }) {
  let step = 0; for (let x = -1; x <= 1; x += 0.1) { const [on, off] = [-1.59, -1.61].map((z) => toWorld(d, { x, z })); step = Math.max(step, Math.abs(walkAt({ dock: d, ...world }, on.x, on.z) - walkAt({ dock: d, ...world }, off.x, off.z))); }
  const hit = [...world.rocks, ...world.bushes, ...Object.values(world.trees).flat(), ...world.props].filter((o) => { for (let z = -3; z < d.length - 0.4; z += 0.1) { const p = toWorld(d, { x: 0, z }), q = o.width ? toLocal(o, p) : null; if (q ? Math.abs(q.x) < o.width / 2 + 0.35 && Math.abs(q.z) < o.depth / 2 + 0.35 : Math.hypot(o.x - p.x, o.z - p.z) < o.radius + 0.35) return true; } return false; });
  return { step, hit };
}

/** How near the paths come to the walls of a house, measured without the validator's code. */
function nearestHouse(world) {
  let least = 9; const shapes = world.buildings.map((b) => [b, footprint(b.plan)]);
  for (const line of world.paths) for (let i = 1; i < line.length; i++) for (let t = 0; t < 1; t += 0.1) {
    const p = { x: line[i - 1].x + (line[i].x - line[i - 1].x) * t, z: line[i - 1].z + (line[i].z - line[i - 1].z) * t };
    for (const [b, list] of shapes) { if (Math.hypot(b.x - p.x, b.z - p.z) > b.reach + 3) continue; const q = toLocal(b, p); for (const f of list) least = Math.min(least, f.r ? Math.hypot(q.x - f.x, q.z - f.z) - f.r : Math.hypot(Math.max(0, Math.abs(q.x - f.x) - f.w / 2), Math.max(0, Math.abs(q.z - f.z) - f.d / 2))); }
  }
  return least;
}

/** The largest step within 1 cm on the way over a doorstep, how far it dips under the ground, and whether a walker 0.4 m wide to each side gets through the door. */
function doorstepFaults(world) {
  let step = 0, under = 0, shut = 0;
  for (const b of world.buildings) if (roomOf(b.plan)) {
    for (const side of [-0.9, -0.4, 0, 0.4, 0.9]) { let last = null; for (let out = 1.3; out > 0.1; out -= 0.01) { const door = doorOf(b.plan, out), p = toWorld(b, { x: door.x + side, z: door.z }), y = walkAt(world, p.x, p.z); if (last !== null) step = Math.max(step, Math.abs(y - last)); last = y; under = Math.max(under, world.field.heightAt(p.x, p.z) - y); } }
    for (let out = 1.4; out > -0.7; out -= 0.02) { const p = toWorld(b, doorOf(b.plan, out)); if (blockedAt(world, p.x, p.z, 0.4)) shut++; }
  }
  return { step, under, shut };
}

/** How close a lamp comes to the middle line of a path. */
function nearestLamp(world) {
  let least = Infinity;
  for (const o of world.lamps) for (const line of world.paths) for (let i = 1; i < line.length; i++) { const p = line[i - 1], ex = line[i].x - p.x, ez = line[i].z - p.z, t = Math.max(0, Math.min(1, ((o.x - p.x) * ex + (o.z - p.z) * ez) / (ex * ex + ez * ez || 1))); least = Math.min(least, Math.hypot(o.x - p.x - ex * t, o.z - p.z - ez * t)); }
  return least;
}

/** Largest step between a deck and the ground beyond it, over the whole width. */
const landingStep = (world) => Math.max(0, ...world.bridges.flatMap((b) => [-1, 1].flatMap((side) => Array.from({ length: 23 }, (_, i) => { const x = (i / 11 - 1) * (b.width / 2 - 0.01), [on, off] = [-0.01, 0.01].map((past) => toWorld(b, { x, z: side * (b.length / 2 + past) })); return Math.abs(walkAt(world, on.x, on.z) - walkAt(world, off.x, off.z)); }))));

/** Everything that is wrong with one world. */
function faults(world, minBuildings) {
  const problems = validateWorld(world);
  if (world.buildings.length < minBuildings) problems.push(`only ${world.buildings.length} buildings`);
  if (steepest(world) > MAX_GRADE) problems.push(`a path climbs ${steepest(world).toFixed(3)}`);
  if (world.river) { const { rise, gap, off } = riverFaults(world); if (rise > 0.06) problems.push(`the river rises ${rise.toFixed(2)}`); if (off > 0.01) problems.push(`waterAt is ${off.toFixed(2)} off the drawn river`); if (gap > 0) problems.push(`the river hangs ${gap.toFixed(2)} over the ground`); }
  const { steep, step, across } = pathFaults(world); if (steep > 1) problems.push(`a path is marked on ground that climbs ${steep.toFixed(2)}`); if (step > 0.35 || across > 0.45) problems.push(`a path has a step of ${Math.max(step, across).toFixed(2)}`);
  if (world.dock) { const { step: edge, hit } = pierFaults(world); if (edge > 0.12) problems.push(`the pier has a step of ${edge.toFixed(2)}`); if (hit.length) problems.push(`${hit.length} things stand on the pier`); }
  const lamp = nearestLamp(world); if (lamp < 0.9) problems.push(`a lamp stands ${lamp.toFixed(2)} from the middle of a path`);
  const house = nearestHouse(world); if (house < 0.4) problems.push(`a path runs ${house.toFixed(2)} from a house`);
  const door = doorstepFaults(world); if (door.step > 0.03 || door.under > 1e-6 || door.shut) problems.push(`a doorstep has a step of ${door.step.toFixed(2)}, lies ${door.under.toFixed(2)} under the ground or is blocked ${door.shut} times`);
  const landing = landingStep(world); if (landing > 0.1) problems.push(`a bridge has a step of ${landing.toFixed(2)}`);
  return problems;
}

/** Validates 40 seeds of one recipe, or `count` of them. Vitest runs files at the same time, so the recipes that come with the engine have their seeds in two files each. */
export function checkSeeds(recipe, minBuildings, { from = 1, count = 40 } = {}) {
  describe(`${recipe} gives valid worlds`, () => { for (let seed = from; seed < from + count; seed++) test(`seed ${seed}`, { timeout: 60000 }, () => expect(faults(generateWorld(recipe, seed), minBuildings)).toEqual([])); });
}
