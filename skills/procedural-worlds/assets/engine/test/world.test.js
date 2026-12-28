import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateWorld, pave, reviveWorld } from '../src/world/generate.js';
import { RECIPES } from '../src/world/recipes.js';
import { cheapest } from '../src/core/route.js';
import { parseSeed, stream } from '../src/core/random.js';
import { FIXED, Heightfield, slopeBanks } from '../src/world/terrain.js';
import { fingerprint } from '../src/world/fingerprint.js';
import * as portable from '../src/core/math.js';
import saved from './fingerprints.json' with { type: 'json' };
import { doorOf, footprint, insideBuilding, planBuilding, reachOf, toWorld } from '../src/build/plans.js';
import { FURNITURE, roomOf } from '../src/build/rooms.js';
import { broken, village } from './helpers.js';

describe('seeds', () => {
  test('the same seed gives exactly the same world', () => expect(generateWorld('village', 26)).toEqual(generateWorld('village', 26)));
  // These codes were written once and must hold in every browser. If a change to generation breaks them, raise VERSION
  // and run `node test/fingerprints.js --write`.
  for (const [key, code] of Object.entries(saved)) test(`${key} is still the saved world`, () => { const [recipe, seed] = key.split(' '); expect(fingerprint(generateWorld(recipe, Number(seed)))).toBe(code); });
  test('generation uses no maths that browsers round differently', () => {
    for (const file of ['core/math', 'core/random', 'core/route', 'world/river', 'world/bridges', 'world/terrain', 'world/generate', 'world/validate', 'world/recipes', 'world/props', 'world/walk', 'world/whale', 'build/plans', 'build/rooms', 'build/styles']) expect(readFileSync(resolve(import.meta.dirname, `../src/${file}.js`), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), file).not.toMatch(/\*\*|Math\.(?!abs|ceil|floor|imul|max|min|round|sign|sqrt|PI)\w+/);
  });
  test('portable maths agrees with the usual one', () => { for (let i = -200; i <= 200; i++) { const x = i * 0.137; for (const f of ['sin', 'cos']) expect(portable[f](x)).toBeCloseTo(Math[f](x), 8); expect(portable.atan2(x, 1.3 - i * 0.05)).toBeCloseTo(Math.atan2(x, 1.3 - i * 0.05), 8); } });
  test('the fingerprint sees every kind of value', () => { const w = generateWorld('town', 12), before = fingerprint(w), town = w.buildings.find((b) => 'shop' in b.plan); town.plan = { ...town.plan, shop: !town.plan.shop }; expect(fingerprint(w)).not.toBe(before); });
  test('the fingerprint sees the furniture, and a plan cannot change behind its room', () => {
    const copy = () => reviveWorld(structuredClone(village)), before = fingerprint(village), wide = FURNITURE.table[0]; expect(fingerprint(copy())).toBe(before);
    try { FURNITURE.table[0] = 1.98; expect(fingerprint(copy())).not.toBe(before); } finally { FURNITURE.table[0] = wide; }
    const { plan } = village.buildings.find((b) => roomOf(b.plan)); expect(() => { plan.seed = 7; }).toThrow(TypeError); expect(roomOf({ ...plan, seed: 7 })).not.toEqual(roomOf(plan));
  });
  test('another seed gives another world', () => expect(generateWorld('village', 1).field.heights).not.toEqual(generateWorld('village', 2).field.heights));
  test('streams are independent and repeatable', () => { expect(stream(5, 'a').next()).toBe(stream(5, 'a').next()); expect(stream(5, 'a').next()).not.toBe(stream(5, 'b').next()); });
  test('changing the trees moves no building or path', () => {
    const before = generateWorld('village', 9), saved = RECIPES.village;
    RECIPES.village = { ...saved, trees: { oak: 5, cherry: 0, pine: 3 } };
    try { const after = generateWorld('village', 9); expect(after.buildings).toEqual(before.buildings); expect(after.paths).toEqual(before.paths); } finally { RECIPES.village = saved; }
  });
  test('editing one world does not change the next', () => { const w = generateWorld('village', 26); w.ground.grass = '#ff0000'; w.wanted.house = 0; expect(generateWorld('town', 12).ground.grass).not.toBe('#ff0000'); expect(generateWorld('village', 26).ground.grass).not.toBe('#ff0000'); });
  test('bad input is reported', () => { expect(() => generateWorld('moon', 1)).toThrow(/Available/); expect(parseSeed('x', 3)).toBe(3); for (const style of ['nope', '']) expect(() => planBuilding(1, { style })).toThrow(/Available/); });
});

describe('validator', () => {
  test('finds a drowned building', () => expect(broken((w) => (w.buildings[0].y = -2))).toMatch(/water/));
  test('finds overlapping buildings', () => expect(broken((w) => Object.assign(w.buildings[1], { x: w.buildings[0].x, z: w.buildings[0].z }))).toMatch(/overlaps/));
  test('finds a missing path', () => expect(broken((w) => (w.paths[0] = []))).toMatch(/no path/));
  test('finds a wall beside a path', () => expect(broken((w) => {
    const { field } = w, dry = (p) => { for (let a = 0; a < 6.3; a += 0.4) if (field.riverAt(p.x + Math.cos(a) * 6, p.z + Math.sin(a) * 6) > 0) return false; return true; };
    const line = w.paths.find((l) => l.some((p, i) => i > 8 && l[i + 1] && dry(p))), i = line.findIndex((p, i) => i > 8 && line[i + 1] && dry(p)), p = line[i], q = line[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z);
    field.around(p.x - ((q.z - p.z) / l) * 3, p.z + ((q.x - p.x) / l) * 3, 1.7, (x, z, k) => (field.heights[k] += 9));
  })).toMatch(/a wall stands beside the path/));
  /** A place in the middle of a path away from its ends and from water, and the direction across. */
  const midway = (w) => { for (const line of w.paths) for (let i = 12; i < line.length - 12; i++) { const p = line[i], q = line[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z) || 1; if (!w.bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 9)) return { ...p, nx: -(q.z - p.z) / l, nz: (q.x - p.x) / l }; } };
  test('finds a step half a metre beside the middle of a path', () => expect(broken((w) => { const p = midway(w); w.field.around(p.x + p.nx * 0.8, p.z + p.nz * 0.8, 0.5, (x, z, k) => (w.field.heights[k] += 0.9)); })).toMatch(/has a step in it/));
  test('finds a steep hillside that is marked as path', () => expect(broken((w) => { const f = w.field, n = f.resolution, k = f.heights.findIndex((y, i) => y > 8 && i % n < n - 2 && Math.abs(f.heights[i + 1] - y) > f.step * 1.2 && !f.river[i]); for (const o of [0, 1, n, n + 1]) f.path[k + o] = 1; })).toMatch(/too steep to walk on is marked/));
  test('finds a fence that crosses a path between two of its posts', () => expect(broken((w) => { const p = midway(w), post = (d) => { const x = p.x + p.nx * d, z = p.z + p.nz * d; return { x, y: w.field.heightAt(x, z), z }; }; w.fences.push({ kind: 'rail', points: [post(-1.6), post(9)] }); })).toMatch(/blocked by/));
  test('finds a tree on a path', () => expect(broken((w) => Object.assign(w.trees.pine[0], w.paths[0][5]))).toMatch(/block/));
});

test('a path that turns back beside itself has no step between its two sides', () => {
  // Up a hill along x, round a bend, and back up 1.6 m further on: the sides of the path overlap at different heights.
  const f = new Heightfield(60, 136), line = []; f.around(0, 0, 60, (x, z, k) => { f.heights[k] = 8 + z * 0.55; });
  for (let x = -8; x <= 8; x += 0.5) line.push({ x, z: -0.8 }); for (let a = -1.2; a <= 1.3; a += 0.4) line.push({ x: 8 + Math.cos(a) * 0.8, z: Math.sin(a) * 0.8 }); for (let x = 8; x >= -8; x -= 0.5) line.push({ x, z: 0.8 });
  pave(f, line, 1.05);
  const n = f.resolution, h = f.heights; let steepest = 0;
  for (let k = 0; k < n * n - n - 1; k++) if (f.path[k] > 0.5 && f.path[k + 1] > 0.5 && f.path[k + n] > 0.5) steepest = Math.max(steepest, Math.hypot(h[k + 1] - h[k], h[k + n] - h[k]) / f.step);
  expect(steepest).toBeGreaterThan(0.1); expect(steepest).toBeLessThan(1);
});

describe('banks beside a path', () => {
  /** A path along z = 0 at 5 m, with land of any shape beside it. */
  const cutting = (land) => { const f = new Heightfield(60, 120); f.around(0, 0, 60, (x, z, k) => { f.path[k] = Math.abs(z) < 1 ? 1 : 0; f.heights[k] = f.path[k] ? 5 : land(x, z); }); slopeBanks(f, 1); return f; };
  test('level land stays as it is', () => { const f = cutting(() => 5); for (const h of f.heights) if (h) expect(h).toBeCloseTo(5, 5); });
  test('a cliff becomes a slope that starts gently, on both sides', () => {
    const f = cutting((x, z) => (z > 0 ? 17 : -7));
    for (const side of [1, -1]) { let last = 5; for (let z = 1; z <= 20; z += 0.5) { const h = f.heightAt(2, z * side); expect((h - last) * side).toBeGreaterThan(-1e-6); if (z < 3) expect(Math.abs(h - last) / 0.5).toBeLessThan(1.6); last = h; } expect(last).toBeCloseTo(side > 0 ? 17 : -7, 3); }
    expect(f.heightAt(2, 0)).toBe(5);
  });
  test('two paths too close for gentle banks get one even slope between them', () => {
    const f = new Heightfield(60, 120); f.around(0, 0, 60, (x, z, k) => { f.path[k] = Math.abs(z) > 2 && Math.abs(z) < 4 ? 1 : 0; f.heights[k] = z > 2 ? 11 : z < -2 ? 5 : 20; }); slopeBanks(f, 1);
    for (let z = -2.5; z < 2.5; z += 0.5) { const step = f.heightAt(3, z + 0.5) - f.heightAt(3, z); expect(step).toBeGreaterThan(0.3); expect(step).toBeLessThan(1.05); }
  });
  test('the dry bank of a river rises to a path, and its bed stays', () => {
    const f = new Heightfield(60, 120), bed = (x, z) => z > 4; f.around(0, 0, 60, (x, z, k) => { f.path[k] = Math.abs(z) < 1 ? 1 : 0; f.heights[k] = f.path[k] ? 5 : z > 0 ? 2 : 5; if (z > 1) { f.fixed[k] = FIXED.river; f.river[k] = bed(x, z) ? 1 : Math.max(0, (z - 3) / 1); } });
    slopeBanks(f, 1); expect(f.heightAt(2, 1.5)).toBeGreaterThan(4.3); expect(f.heightAt(2, 2.5)).toBeGreaterThan(3); for (let z = 4; z < 9; z += 0.5) expect(f.heightAt(2, z)).toBe(2);
  });
  test('ground that is fixed stays, whatever is beside it', () => {
    const f = new Heightfield(60, 120); f.around(0, 0, 60, (x, z, k) => { f.path[k] = Math.abs(z) < 1 ? 1 : 0; f.heights[k] = f.path[k] ? 5 : 15; if (z > 1.2 && z < 3) f.fixed[k] = FIXED.river; });
    const before = Float32Array.from(f.heights); slopeBanks(f, 1); f.fixed.forEach((kind, k) => { if (kind) expect(f.heights[k]).toBe(before[k]); }); expect(f.heightAt(2, -2)).toBeLessThan(8);
  });
});

test('the route finder takes the cheapest way, or none', () => {
  const roads = { 0: [[1, 1], [2, 5]], 1: [[2, 1]], 2: [], 3: [] }, visit = (k, go) => roads[k].forEach(([to, cost]) => go(to, cost));
  expect(cheapest(0, (k) => k === 2, visit)).toEqual({ nodes: [0, 1, 2], cost: 2 }); expect(cheapest(0, (k) => k === 3, visit)).toBe(null);
  // The trail tells how the search came to a place.
  const seen = []; cheapest(0, (k) => k === 2, (k, go, trail) => { seen.push([k, trail.get(k)]); visit(k, go); }); expect(seen).toEqual([[0, undefined], [1, 0]]);
});

describe('validator, malformed data', () => {
  for (const key of ['x', 'y', 'angle']) test(`finds a building with no ${key}`, () => expect(broken((w) => (w.buildings[0][key] = NaN))).toMatch(/invalid data/));
  const cases = { 'tree without y': (w) => delete w.trees.oak[0].y, 'tree scale': (w) => (w.trees.pine[0].scale = NaN), grass: (w) => (w.grass[0] = NaN), 'building width': (w) => (w.buildings[0].plan.width = NaN), 'house without space for a room': (w) => (w.buildings.find((b) => b.plan.kind === 'house').plan.width = 2), 'half a floor': (w) => (w.buildings.find((b) => b.plan.kind === 'house').plan.floors = 1.5), 'width that is a text': (w) => (w.buildings[0].plan.width = '7'), 'no door': (w) => delete w.buildings[0].door, 'dock angle': (w) => (w.dock.angle = NaN), 'house floors': (w) => delete w.buildings.find((b) => b.plan.kind === 'house').plan.floors, 'tower height': (w) => delete w.buildings.find((b) => b.plan.kind === 'tower').plan.height, 'short terrain': (w) => (w.field.heights = new Float32Array(1)), 'path mask': (w) => w.field.path.fill(NaN), style: (w) => (w.buildings[0].plan.style = ''), colour: (w) => delete w.ground.sand, 'grass that is a plain list': (w) => (w.grass = Array.from(w.grass)), 'heights of another type': (w) => (w.field.heights = Float64Array.from(w.field.heights)), 'prop without a size': (w) => delete w.props.find((p) => p.width).width };
  // With numbers like these, a check that walks along a thing would never come to its end.
  const huge = { pier: (w) => (w.dock.length = 1e16), bridge: (w) => (w.bridges[0].length = 1e16), path: (w) => (w.paths[0][3].x = 1e16), fence: (w) => (w.fences[0].points[1].z = -1e16), river: (w) => (w.river.points[3].x = 1e16), map: (w) => (w.field.size = 1e16), island: (w) => (w.radius = 1e16), mountain: (w) => (w.field.heights[9000] = 1e16), 'blade of grass': (w) => (w.grass[0] = 1e16), 'blade as tall as a mountain': (w) => (w.grass[4] = 1500) };
  for (const [name, edit] of Object.entries(huge)) test(`refuses at once: ${name} without end`, () => { const start = performance.now(); expect(broken(edit)).toMatch(/invalid data|no radius/); expect(performance.now() - start).toBeLessThan(3000); });
  test('finds grass that hangs in the air', () => expect(broken((w) => (w.grass[1] += 0.5))).toMatch(/grass does not touch the ground/));
  test('takes any height for the snow line, for islands where it never snows', () => { for (const snow of [999, 9999, 1e9]) expect(broken((w) => (w.snow = snow))).toBe(''); });
  for (const [name, edit] of Object.entries(cases)) test(`finds bad data: ${name}`, () => expect(broken(edit)).toMatch(/invalid data/));
  test('finds a world without a radius', () => expect(broken((w) => delete w.radius)).toMatch(/no radius/));
  for (const list of ['fences', 'rocks', 'props', 'paths', 'bridges']) test(`finds ${list} that are not a list`, () => expect(broken((w) => (w[list] = {}))).toMatch(/incomplete/));
  test('finds a turned building', () => expect(broken((w) => (w.buildings[0].angle += Math.PI))).toMatch(/door somewhere else/));
  test('finds a wing over a hole', () => expect(broken((w) => { const b = w.buildings.find((b) => b.plan.wing), f = footprint(b.plan)[1], p = toWorld(b, { x: f.x, z: f.z + f.d / 2 }); w.field.around(p.x, p.z, 1, (x, z, k) => (w.field.heights[k] = -5)); })).toMatch(/does not stand/));
  test('finds a shortcut through houses', () => expect(broken((w) => { const b = w.buildings[0], c = w.center, far = { x: b.x * 2 - c.x, z: b.z * 2 - c.z }; w.paths[1].splice(1, 0, far, { x: c.x, z: c.z }); })).toMatch(/runs into a building/));
  const damage = { 'a rock without a size': (w) => (w.rocks[0].scale = 0), 'a river without a width': (w) => w.river.points.forEach((p) => (p.half = -3)), 'a hole in a path': (w) => delete w.paths[0][5], 'a hole in a list of trees': (w) => delete w.trees.pine[1],
    'a hole in a list of buildings': (w) => delete w.buildings[1], 'a flat house': (w) => (w.buildings[0].plan.depth = 0), 'a house that is smaller than its circle says': (w) => (w.buildings[0].reach = 0.1), 'a prop of another size': (w) => (w.props.find((p) => p.width).width *= 0.5), 'a rock that is wider than it says': (w) => (w.rocks[0].radius *= 0.3), 'a wing on no side': (w) => (w.buildings.find((b) => b.plan.kind === 'house').plan.wing = 5), 'a colour that is none': (w) => (w.ground.grass = 'greenish') };
  for (const [name, edit] of Object.entries(damage)) test(`finds ${name}`, () => expect(broken(edit)).toMatch(/invalid data/));
  test('finds a boat in the air', () => expect(broken((w) => (w.props.find((p) => p.kind === 'boat').y = 8))).toMatch(/boat does not float/));
  test('finds a lamp on a path', () => expect(broken((w) => { const p = w.paths[0][8], q = w.paths[0][9]; w.lamps.push({ x: p.x + (q.z - p.z) * 0.3, y: w.field.heightAt(p.x, p.z), z: p.z - (q.x - p.x) * 0.3 }); })).toMatch(/path to .* is blocked/));
  test('finds a floating tree', () => expect(broken((w) => (w.trees.pine[0].y += 100))).toMatch(/touch the ground/));
  test('finds a dock without a route', () => expect(broken((w) => (w.paths[w.buildings.length] = [w.center]))).toMatch(/dock has no path/));
  test('finds a path through a building', () => expect(broken((w) => { const b = w.buildings[0]; w.paths[1].splice(3, 0, { x: b.x, z: b.z }); })).toMatch(/runs into a building/));
  test('finds a path that brushes a house', () => expect(broken((w) => { const i = w.buildings.findIndex((b) => b.plan.kind === 'house'), b = w.buildings[i], x = -Math.sign(doorOf(b.plan).x || 1) * (b.plan.width / 2 + 0.5); w.paths[i].splice(-1, 0, toWorld(b, { x, z: b.plan.depth / 2 + 0.5 }), toWorld(b, doorOf(b.plan, 1.6))); })).toMatch(/runs into a building/));
  for (const out of [0.25, 0.9]) test(`finds a lamp ${out} m in front of a door`, () => expect(broken((w) => { const b = w.buildings.find((b) => roomOf(b.plan)), p = toWorld(b, doorOf(b.plan, out)); w.lamps.push({ ...p, y: w.field.heightAt(p.x, p.z) }); })).toMatch(/path to .* is blocked/));
  test('finds a house that has grown into the things beside it', () => {
    // The middle of the thing is still outside.
    const grown = (w) => { for (const b of w.buildings) if (b.plan.kind === 'house') for (const p of w.props) for (const more of [0.4, 0.8, 1.2, 1.6]) { const plan = { ...b.plan, width: b.plan.width + more }, o = { ...b, plan, reach: reachOf(plan) }; if (insideBuilding(o, p.x, p.z, p.radius) && !insideBuilding(o, p.x, p.z)) return Object.assign(b, o); } throw new Error('no such house'); };
    expect(broken(grown)).toMatch(/a prop stands in a building or its wall/); expect(broken(() => {})).toBe('');
  });
  test('finds a fence in a house whose posts stand in one place', () => expect(broken((w) => { const p = toWorld(w.buildings[0], { x: 1, z: 0 }), post = { ...p, y: w.field.heightAt(p.x, p.z) }; w.fences.push({ kind: 'rail', points: [post, { ...post }] }); })).toMatch(/a fence stands in a building/));
  test('finds a tree whose limbs would grow into the upper storeys of a house', () => expect(broken((w) => {
    // Its trunk stands 1.4 m from the wall, on level ground.
    const { oak } = w.trees, t = oak[0]; oak.length = 1; let found = false;
    for (const b of w.buildings) if (b.plan.floors > 1) for (let a = 0; a < 6.2 && !found; a += 0.05) for (let r = 2; r < 9 && !found; r += 0.2) { const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r; found = !insideBuilding(b, x, z, 1.3) && insideBuilding(b, x, z, 1.5) && w.field.slopeAt(x, z) < 0.12; if (found) Object.assign(t, { x, z, y: w.field.heightAt(x, z) }); }
    expect(found).toBe(true);
  })).toMatch(/limbs of a tree \(oak\)/));
  test('finds a tree whose limbs would grow into a slope', () => expect(broken((w) => {
    const t = w.trees.oak[0]; let steep = 0; for (let x = -50; x <= 50; x++) for (let z = -50; z <= 50; z++) if (w.field.slopeAt(x, z) > steep && w.field.heightAt(x, z) > 3) { steep = w.field.slopeAt(x, z); Object.assign(t, { x, z, y: w.field.heightAt(x, z) }); }
  })).toMatch(/limbs of a tree \(oak\)/));
  test('finds a fence that runs through a house, a lamp in a wall and a tree that leans on one', () => {
    const beside = (w, x, z = 0) => { const b = w.buildings.find((b) => b.plan.kind === 'house' && !b.plan.stack), p = toWorld(b, { x: x * (b.plan.width / 2 + 0.2) + Math.sign(x) * z, z: 0 }); return { x: p.x, y: w.field.heightAt(p.x, p.z), z: p.z }; };
    expect(broken((w) => w.fences.push({ kind: 'rail', points: [beside(w, -1, 1), beside(w, 1, 1)] }))).toMatch(/a fence stands in a building/); expect(broken((w) => w.lamps.push(beside(w, 1, 0.15)))).toMatch(/a lamp stands in a building/);
    expect(broken((w) => { const t = w.trees.oak[0]; Object.assign(t, beside(w, 1, t.radius - 0.1)); })).toMatch(/a oak stands in a building/);
  });
  test('finds a house on a bridge or on the pier', () => {
    const onto = (place) => broken((w) => { const b = w.buildings[0], p = place(w); Object.assign(b, { x: p.x, z: p.z }); });
    expect(onto((w) => w.bridges[0])).toMatch(/a building stands on bridge 0/); expect(onto((w) => toWorld(w.dock, { x: 0, z: 3 }))).toMatch(/in the way on the pier/);
  });
  test('says what is wrong with a plan', () => expect(broken((w) => { const b = w.buildings.find((b) => b.plan.kind === 'house'); b.plan = { ...b.plan, radius: b.plan.depth / 2 }; b.reach = reachOf(b.plan); })).toMatch(/a building has invalid data: a house has no "radius"/));
  test('finds water without its river', () => { expect(broken((w) => { w.river.points.splice(0, 15); w.river.mouth -= 15; })).toMatch(/water where no river runs/); expect(broken((w) => { const f = w.field, k = f.river.findIndex((v) => v === 0); f.river[k] = 1; })).toMatch(/water where no river runs/); });
});
