import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { blockedAt, walkAt } from '../src/world/walk.js';
import { doorOf, faultOf, planBuilding, BASE, STAIRS, STOREY, toLocal, toWorld } from '../src/build/plans.js';
import { FURNITURE, floorAt, insideWall, onStairs, roomAt, roomOf, stairBox, storeyAt } from '../src/build/rooms.js';
import { buildBuilding } from '../src/build/buildings.js';
import { Kit } from '../src/build/kit.js';
import { generateWorld } from '../src/world/generate.js';
import { createWalker } from '../src/walk.js';
import { kinds, plans, standing, storeys, village } from './helpers.js';

/** The floor a piece covers, in the axes of its building. */
const covers = (f) => (Math.abs(Math.sin(f.angle)) > 0.5 ? { x: f.x, z: f.z, w: f.d, d: f.w } : f);
/** What part of the free floor a walker of radius `body` gets to from the doorstep, and how near to the fire. On a grid of 6 cm along the walls: some ways round a table are narrow. */
function explore(b, body) {
  const step = 0.06, n = 110, { main, wing, furniture } = roomOf(b.plan), key = (i, j) => (i + n) * (2 * n + 1) + j + n, seen = new Uint8Array((2 * n + 1) ** 2), door = doorOf(b.plan, 1), queue = [[Math.round(door.x / step), Math.round(door.z / step)]];
  const free = (i, j) => { const p = toWorld(b, { x: i * step, z: j * step }); return !insideWall(b, p.x, p.z, body); }, hearth = furniture.find((f) => f.kind === 'hearth'); let all = 0, some = 0, fire = 9;
  while (queue.length) { const [i, j] = queue.pop(); for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + c; if (Math.abs(u) > n || Math.abs(v) > n || v * step > door.z + 0.3 || seen[key(u, v)] || !free(u, v)) continue; seen[key(u, v)] = 1; queue.push([u, v]); } }
  for (const f of [main, wing]) if (f) for (let i = Math.ceil((f.x - f.w / 2) / step); i * step <= f.x + f.w / 2; i++) for (let j = Math.ceil((f.z - f.d / 2) / step); j * step <= f.z + f.d / 2; j++) if (free(i, j)) { all++; if (seen[key(i, j)]) { some++; fire = Math.min(fire, Math.hypot(i * step - hearth.x, j * step - hearth.z)); } }
  return { share: some / all, fire };
}

const onFlatGround = (b) => ({ bridges: [], buildings: [b], dock: null, field: { heightAt: () => b.y, waterAt: () => null, slopeAt: () => 0 }, trees: {}, rocks: [], bushes: [], props: [], fences: [], lamps: [] });
/**
 * Where somebody of radius `body` gets who starts at { x, z, y } in a building's own axes and only asks blockedAt and walkAt, in steps of 9 cm. As a map of places
 * { x, z, y, before }, from the first one on. `deep` is the largest height that they would drop at once.
 */
function roam(world, b, start, body) {
  const step = 0.09, n = 110, key = (i, j, y) => `${i},${j},${Math.round((y - b.y) / 0.6)}`, first = { i: Math.round(start.x / step), j: Math.round(start.z / step), y: start.y, before: null }, seen = new Map([[key(first.i, first.j, first.y), first]]), queue = [first], asked = new Map(); let deep = 0;
  /** The height that one gets to from the height `from`, or null where one cannot go. The four neighbours of a place ask the same. */
  const next = (i, j, from) => { const id = `${i},${j},${from}`; if (!asked.has(id)) { const p = toWorld(b, { x: i * step, z: j * step }); asked.set(id, blockedAt(world, p.x, p.z, body, from) ? null : walkAt(world, p.x, p.z, from)); } return asked.get(id); };
  for (let k = 0; k < queue.length; k++) { const from = queue[k]; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const i = from.i + di, j = from.j + dj; if (Math.abs(i) > n || Math.abs(j) > n) continue;
    const y = next(i, j, from.y); if (y === null) continue; const id = key(i, j, y); if (y - from.y > 0.4 || seen.has(id)) continue; deep = Math.max(deep, from.y - y); const to = { i, j, y, before: from }; seen.set(id, to); queue.push(to);
  } }
  for (const o of queue) { o.x = o.i * step; o.z = o.j * step; }
  return { places: queue, deep };
}

describe('rooms', () => {
  test('everything stands inside, clear of the door, of windows, of the stairs and of each other', () => {
    for (const plan of plans(24)) for (const [k, { main, wing, openings, furniture, stairs }, name] of storeys(plan)) {
      const door = k ? null : doorOf(plan, 0), out = [main.d / 2, main.w / 2, main.d / 2, main.w / 2]; expect(furniture[0].kind, name).toBe(k ? 'fireplace' : 'hearth'); expect([Boolean(stairs?.up), Boolean(stairs?.down)], name).toEqual([k < plan.floors - 1, k > 0]);
      expect(furniture.length, name).toBeGreaterThan(k ? 3 : 4);
      const steps = stairs && [stairs.floor, ...(stairs.up ? [stairBox(stairs, -STAIRS.free, 0, -0.55, 0.55)] : []), ...(stairs.down ? [stairBox(stairs, stairs.long, stairs.long + STAIRS.free, -0.55, 0.55)] : [])]; for (const s of steps ?? []) { expect(Math.abs(s.x) + s.w / 2, name).toBeLessThan(main.w / 2 + 0.001); expect(Math.abs(s.z) + s.d / 2, name).toBeLessThan(main.d / 2 + 0.001); }
      furniture.forEach((f, i) => {
        const a = covers(f), within = (r) => r && Math.abs(a.x - r.x) + a.w / 2 < r.w / 2 + 0.03 && Math.abs(a.z - r.z) + a.d / 2 < r.d / 2 + 0.03, what = `${name}: ${f.kind}`, apart = (c) => Math.abs(a.x - c.x) > (a.w + c.w) / 2 - 0.01 || Math.abs(a.z - c.z) > (a.d + c.d) / 2 - 0.01; expect(within(main) || within(wing), what).toBeTruthy();
        expect([f.w, f.d], what).toEqual(FURNITURE[f.kind].slice(0, 2)); if (door) expect(Math.abs(a.x - door.x) < a.w / 2 + 0.5 && a.z + a.d / 2 > main.d / 2 - 1.2, `${what} behind the door`).toBe(false);
        for (const g of furniture.slice(i + 1)) expect(apart(covers(g)), `${what} and ${g.kind}`).toBe(true); for (const s of steps ?? []) expect(apart(s), `${what} on the stairs`).toBe(true);
        // What is higher than a window sill and stands with its back to a wall, stands beside the windows in it.
        if (FURNITURE[f.kind][2] > 0.9 && !within(wing)) out.forEach((half, side) => { const s = Math.sin((side * Math.PI) / 2), c = Math.cos((side * Math.PI) / 2), along = a.x * c - a.z * s, wide = side % 2 ? a.d : a.w, deep = side % 2 ? a.w : a.d; if (half - a.x * s - a.z * c - deep / 2 > 0.1 || Math.cos(f.angle - (side * Math.PI) / 2) > -0.9) return; for (const o of openings[side]) expect(Math.abs(o.x - along), `${what} before a ${o.kind}`).toBeGreaterThan((o.w + wide) / 2); });
      });
      if (stairs?.up) { const { side, long } = stairs, mid = onStairs(stairs, long / 2), along = [mid.x, -mid.z, -mid.x, mid.z][side]; for (const o of openings[side]) expect(Math.abs(o.x - along), `${name}: a ${o.kind} behind the stairs`).toBeGreaterThan((o.w + long) / 2); }
      expect(openings[0].filter((o) => o.kind === 'door'), name).toHaveLength(k ? 0 : 1); expect(openings.flat().every((o) => o.kind !== 'blind'), name).toBe(true);
    }
  });
  test('one gets from the door to the fire of every storey, and from there back out, and falls no deeper than two steps', () => {
    // The widest that a room lets through is 64 cm. The walls of a house upstairs are further out, and its stairs are not. In the last three a table once stood too close to the stairs.
    const tight = [planBuilding(2039, { kind: 'house', style: 'cottage' }), ...[25, 1004].map((seed) => planBuilding(seed, { kind: 'town', style: 'town' }))];
    for (const plan of [...plans(3), ...tight]) for (const body of [0.27, 0.32]) {
      const b = standing(plan, { x: 5, y: 2, z: -3, angle: 1.1 }), world = onFlatGround(b), name = `${plan.style} ${plan.seed}, ${body}`, door = { ...doorOf(plan, 1.6), y: b.y }, { places, deep } = roam(world, b, door, body); expect(deep, name).toBeLessThan(0.45);
      for (const [k, { floor, furniture: [fire] }] of storeys(plan)) { const here = places.filter((p) => Math.abs(p.y - b.y - floor) < 0.02 && storeyAt(b, p.y) === k); expect(here.length, `${name}, storey ${k}`).toBeGreaterThan(400); expect(Math.min(...here.map((p) => Math.hypot(p.x - fire.x, p.z - fire.z))), `${name}, storey ${k}`).toBeLessThan(1.5); }
      const top = places.findLast((p) => storeyAt(b, p.y) === plan.floors - 1), down = roam(world, b, top, body); expect(down.places.some((p) => Math.hypot(p.x - door.x, p.z - door.z) < 0.1 && p.y === b.y), `${name}: back out`).toBe(true); expect(down.places.length, name).toBe(places.length); expect(down.deep, name).toBeLessThan(0.45);
    }
  });
  test('whoever has room to stand anywhere on a storey, also before its fire, gets out of there', () => {
    // In town 8 a bed, a bench and the chimney once shut off the place before a fire upstairs. High up in a house there is a strip between the stairs and the wall. How wide somebody is makes no difference.
    const step = 0.05, n = 150, row = 2 * n + 1, town = planBuilding(8, { kind: 'town', style: 'town' }), high = { ...planBuilding(5, { kind: 'house', style: 'chalet' }), floors: 4, depth: 4.5 };
    for (const plan of [...plans(4), town, { ...town, width: 6, depth: 4.5 }, high]) for (const [k, { floor, main, door, stairs, furniture: [fire] }, name] of storeys(plan)) for (const body of [0.2, 0.26, 0.32]) {
      const b = standing(plan), y = b.y + floor, state = new Uint8Array(row * row), at = (i, j) => (j + n) * row + i + n, way = door ? { x: door.x, z: main.d / 2 - 0.4 } : onStairs(stairs, stairs.long + STAIRS.free / 2), queue = [[Math.round(way.x / step), Math.round(way.z / step)]];
      const open = (p) => { const { x, z } = toWorld(b, p); return !insideWall(b, x, z, body, y); }; expect(open({ x: fire.x + Math.sin(fire.angle) * 0.9, z: fire.z + Math.cos(fire.angle) * 0.9 }), `${name}, ${body}: before the fire`).toBe(true);
      let free = 0, seen = 0; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.abs(i * step) < main.w / 2 && j * step > -main.d / 2 && open({ x: i * step, z: j * step }) && j * step < (k ? main.d / 2 : door.z + 3)) { state[at(i, j)] = 1; free++; }
      while (queue.length) { const [i, j] = queue.pop(); if (state[at(i, j)] !== 1) continue; state[at(i, j)] = 2; seen++; queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
      expect(free, name).toBeGreaterThan(1000); expect(free - seen, `${name}, ${body}: squares that nobody gets out of`).toBeLessThan(4);
    }
  });
  test('a storey is told by the height of a head, and a floor by that of the feet', () => {
    for (const plan of plans(2)) {
      const b = standing(plan, { x: 5, y: 2, z: -3, angle: 1.1 }), world = onFlatGround(b), out = toWorld(b, { x: 0, z: -plan.depth / 2 - 2 });
      for (const [k, { floor, stairs, furniture: [fire], main }, name] of storeys(plan)) {
        // Before the fire is a free place on every storey. Whoever comes down from a jump under the ceiling lands on its floor, and it is theirs until their feet are far below it.
        const p = toWorld(b, { x: fire.x + Math.sin(fire.angle) * 0.9, z: fire.z + Math.cos(fire.angle) * 0.9 }), y = b.y + floor; expect(roomAt(b, { ...p, y: y + 1.6 }), name).toBe(k); expect(roomAt(b, { ...out, y: y + 1.6 }), name).toBeNull(); expect(walkAt(world, p.x, p.z, y), name).toBe(y); expect(walkAt(world, p.x, p.z, y + 1.7), name).toBe(y); expect(walkAt(world, p.x, p.z, y - 0.99), name).toBe(y); if (k) expect(walkAt(world, p.x, p.z, y - 1.01), name).toBeCloseTo(y - STOREY[plan.kind], 9);
        if (stairs?.up) { let last = y; for (let s = 0; s <= stairs.long; s += 0.02) { const q = toWorld(b, onStairs(stairs, s, 0.2)), h = walkAt(world, q.x, q.z, last); expect(h - last, name).toBeGreaterThanOrEqual(0); expect(h - last, name).toBeLessThan(0.04); last = h; } expect(last, name).toBeCloseTo(y + stairs.rise, 1); }
        if (k) { const wall = toWorld(b, { x: main.w / 2 + 0.05, z: 0 }), edge = toWorld(b, { x: 0, z: -main.d / 2 + 0.1 }); expect(blockedAt(world, wall.x, wall.z, 0.05, y), name).toBe(true); expect(insideWall(b, edge.x, edge.z, 0.2, y), name).toBe(true); }
      }
      expect(roomAt(b, { x: b.x, y: b.y - 0.1, z: b.z })).toBeNull(); expect(roomAt(b, { x: b.x, y: b.y + BASE + plan.floors * STOREY[plan.kind] + 0.1, z: b.z })).toBeNull(); expect(roomOf(plan, plan.floors)).toBeNull(); expect(roomOf(plan, -1)).toBeNull();
    }
  });
  test('steps of 20 cm lead up the steepest stairs, and longer ones may be too high but never lead to the storey below', () => {
    const steep = plans(1).map((plan) => ({ ...plan, width: plan.kind === 'town' ? 6 : 6.5, depth: 4.5, floors: 4 }));
    for (const plan of [...steep, ...plans(3)]) for (const [k, { floor, stairs }, name] of storeys(plan)) {
      if (!stairs?.up) continue; const b = standing(plan, { x: 5, y: 2, z: -3, angle: 1.1 }), world = onFlatGround(b), low = b.y + floor, up = (s, y) => { const p = toWorld(b, onStairs(stairs, s, 0.1)); return walkAt(world, p.x, p.z, y); };
      for (let first = -0.2; first < 0; first += 0.05) { let y = low; for (let s = first; s < stairs.long + 0.2; s += 0.2) { const next = up(s, y); expect(next - y, name).toBeGreaterThanOrEqual(-1e-9); expect(next - y, name).toBeLessThan(0.38); y = next; } expect(y, `${name}, storey ${k}`).toBeCloseTo(low + stairs.rise, 9); }
      for (let s = -0.4; s < stairs.long; s += 0.05) { const y = up(s, low + Math.max(0, s / stairs.long) * stairs.rise); for (const step of [0.32, 0.5, 0.6]) if (s + step < stairs.long + 0.8) expect(up(s + step, y) - y, `${name}: a step of ${step} from ${s.toFixed(2)}`).toBeGreaterThanOrEqual(-1e-9); }
    }
  });
  test('without a height one is on the ground floor, and its stairs are closed', () => {
    const plan = planBuilding(7, { kind: 'town' }), b = standing(plan, { x: 5, y: 2, z: -3, angle: 1.1 }), world = onFlatGround(b), { stairs, floor } = roomOf(plan); expect(plan.floors).toBeGreaterThan(2);
    for (let s = 0; s <= stairs.long; s += 0.1) { const p = toWorld(b, onStairs(stairs, s)); expect(walkAt(world, p.x, p.z)).toBeCloseTo(b.y + floor, 9); expect(blockedAt(world, p.x, p.z, 0.27)).toBe(true); expect(blockedAt(world, p.x, p.z, 0.27, walkAt(world, p.x, p.z, b.y + floor + (s / stairs.long) * stairs.rise))).toBe(false); }
  });
  test('under the first flight is a cupboard, and nowhere is what one stands on more than a metre above the feet', () => {
    for (const plan of plans(3)) { const b = standing(plan, { x: 5, y: 2, z: -3, angle: 1.1 }), world = onFlatGround(b); for (const [k, { floor, stairs }, name] of storeys(plan)) if (stairs) { let closed = 0; for (let s = 0.02; s < stairs.long; s += 0.04) for (const a of [-0.1, 0, 0.1]) { const p = toWorld(b, onStairs(stairs, s, a)), y = b.y + floor; if (blockedAt(world, p.x, p.z, 0.2, y)) closed++; else expect(walkAt(world, p.x, p.z, y) - y, `${name}, ${s.toFixed(2)} m up`).toBeLessThanOrEqual(1); } if (!k) expect(closed, name).toBeGreaterThan(100); } }
  });
  test('the smallest and the largest building that may be still has its fire and stairs', () => {
    for (const plan of plans(12)) for (const [width, depth] of [[plan.kind === 'town' ? 6 : 6.5, 4.5], [14, 4.5], [plan.kind === 'town' ? 6 : 6.5, 12], [14, 12]]) {
      const odd = { ...plan, width, depth }, name = `${plan.style} ${plan.seed}, ${width} x ${depth}`; expect(faultOf(odd), name).toBeNull(); expect(() => buildBuilding(new Kit(), { ...odd, depth: 4.4 })).toThrow(/cannot be built: the depth of a (house|town) must be a number from 4.5 to 12, not 4.4/);
      for (const [k, { furniture, stairs }] of storeys(odd)) { expect(furniture[0].kind, `${name}, storey ${k}`).toBe(k ? 'fireplace' : 'hearth'); expect(Boolean(stairs), name).toBe(plan.floors > 1); }
    }
    for (const plan of plans(1)) for (const [width, depth] of [[plan.kind === 'town' ? 6 : 6.5, 4.5], [14, 4.5], [plan.kind === 'town' ? 6 : 6.5, 12], [14, 12]]) {
      const odd = { ...plan, width, depth, floors: Math.max(2, plan.floors) }, b = standing(odd), { places } = roam(onFlatGround(b), b, { ...doorOf(odd, 1), y: 0 }, 0.3); for (const [k, , name] of storeys(odd)) expect(places.filter((p) => storeyAt(b, p.y) === k).length, `${name}, ${width} x ${depth}`).toBeGreaterThan(150);
    }
  });
  test('a plan that cannot be built is refused with the reason, and what planBuilding makes never is', () => {
    const [house, town, tower] = ['house', 'town', 'tower'].map((kind) => planBuilding(7, { kind }));
    const cases = [[undefined, /no building kind "undefined"/], [{ ...house, kind: 'castle' }, /no building kind "castle"/], [{ ...house, style: 'gothic' }, /no style "gothic"/], [{ ...house, seed: '7' }, /seed is not a number/], [{ ...house, floors: 1.5 }, /floors of a house must be a whole number from 1 to 5, not 1.5/],
      // Another kind has these. Collisions would follow them and the drawing would not.
      [{ ...house, radius: 2.5 }, /a house has no "radius"/], [{ ...town, wing: -1 }, /a town has no "wing"/], [{ ...tower, floors: 3 }, /a tower has no "floors"/], [{ ...town, shop: 1 }, /shop of a town must be true or false, not 1/], [{ ...tower, top: 'dome' }, /top of a tower must be cone or battlements, not dome/],
      [{ ...house, wing: 1, turret: 1, stack: -1 }, /round tower/], [{ ...house, wing: 0, turret: -1, stack: -1 }, /round tower/]];
    for (const [plan, reason] of cases) { expect(faultOf(plan)).toMatch(reason); expect(() => buildBuilding(new Kit(), plan)).toThrow(reason); }
    for (const kind of [...kinds, { kind: 'house' }, { kind: 'tower' }]) for (let seed = 0; seed < 400; seed++) expect(faultOf(planBuilding(seed, kind)), `${kind.kind} ${kind.style} ${seed}`).toBeNull();
  });
  test('a walker gets from the door to the fire and nearly everywhere', () => {
    for (const plan of plans(12)) { const { share, fire } = explore(standing(plan, { x: 5, y: 2, z: -3, angle: 1.1 }), 0.3); expect(share, `${plan.style} ${plan.seed}`).toBeGreaterThan(0.85); expect(fire, `${plan.style} ${plan.seed}`).toBeLessThan(1.6); }
  });
  test('the way from the path into every house of a world is free, with no jump on the steps', () => {
    for (const world of [village, generateWorld('town', 12), generateWorld('alpine', 17), generateWorld('volcanic', 4)]) for (const b of world.buildings) if (roomOf(b.plan)) for (let out = 2.1, last = null; out > -0.8; out -= 0.05) {
      const p = toWorld(b, doorOf(b.plan, out)), y = walkAt(world, p.x, p.z), where = `${world.recipe} ${b.plan.seed} at ${out.toFixed(2)}`; expect(blockedAt(world, p.x, p.z, 0.27), where).toBe(false); if (last !== null) expect(Math.abs(y - last), where).toBeLessThan(0.12); last = y; if (out < -0.3) expect(y).toBeCloseTo(b.y + roomOf(b.plan).floor, 5);
    }
  });
  test('the doorstep begins at the ground, whatever its height', () => {
    const b = standing(planBuilding(7, kinds[0]), { x: 0, y: 3, z: 0, angle: 0.4 });
    for (const land of [2.8, 3, 3.3]) { const field = { heightAt: () => land }, y = (out) => { const p = toWorld(b, doorOf(b.plan, out)); return floorAt(b, p.x, p.z, field); }; expect(y(1.13)).toBeNull(); expect(y(1.119)).toBeCloseTo(land, 2); let last = land; for (let out = 1.119; out > 0; out -= 0.02) { expect(y(out)).toBeGreaterThanOrEqual(last); last = y(out); } expect(last).toBeCloseTo(3 + roomOf(b.plan).floor, 5); }
  });
  test('a tower is solid, and so are houses in a game without rooms', () => {
    const tower = village.buildings.find((b) => b.plan.kind === 'tower'), home = village.buildings.find((b) => roomOf(b.plan)), door = toWorld(home, doorOf(home.plan, -0.6));
    expect(roomOf(tower.plan)).toBeNull(); expect(insideWall(tower, tower.x, tower.z)).toBe(true); expect(blockedAt(village, door.x, door.z, 0.27)).toBe(false); expect(blockedAt(village, door.x, door.z, 0.27, undefined, false)).toBe(true);
  });
});

describe('walking', () => {
  const start = () => { const camera = new THREE.PerspectiveCamera(36), page = new EventTarget(), canvas = new EventTarget(), walker = createWalker(camera, canvas, page), send = (to, type, data) => to.dispatchEvent(Object.assign(new Event(type), data)); return { camera, walker, key: (type, code) => send(page, type, { code }), point: (type, clientX, clientY, pointerId = 1) => send(canvas, type, { clientX, clientY, pointerId }) }; };
  const homes = village.buildings.filter((b) => roomOf(b.plan));
  test('somebody who keeps walking to a door ends up in the room and stays there', () => {
    for (const b of homes) {
      const { camera, walker, key } = start(); walker.enter(village, toWorld(b, doorOf(b.plan, 4)), toWorld(b, doorOf(b.plan, 0))); expect([walker.on, walker.indoors, camera.fov]).toEqual([true, false, 62]);
      key('keydown', 'KeyW'); let y = walker.position.y;
      for (let i = 0; i < 480 && toLocal(b, walker.position).z > b.plan.depth / 2 - 1.2; i++) { walker.update(1 / 60); const { x, z } = walker.position; expect(blockedAt(village, x, z, 0.26, walker.position.y), `${b.plan.seed} frame ${i}`).toBe(false); expect(Math.abs(walker.position.y - y)).toBeLessThan(0.13); y = walker.position.y; }
      expect(walker.indoors, `${b.plan.seed}`).toBe(true); expect(toLocal(b, walker.position).z).toBeLessThan(b.plan.depth / 2 - 0.4); expect(walker.position.y).toBeCloseTo(b.y + roomOf(b.plan).floor, 5); for (let i = 0; i < 60; i++) walker.update(1 / 60); expect(walker.indoors).toBe(true); expect(camera.position.y - walker.position.y).toBeLessThan(1.7);
      key('keyup', 'KeyW'); const rest = walker.position.clone(); walker.update(0.1); expect(walker.position.equals(rest)).toBe(true); walker.leave(); expect([walker.on, camera.fov, camera.near]).toEqual([false, 36, 0.1]); walker.dispose();
    }
  });
  test('somebody walks up to the last storey of every house and back out of its door', () => {
    const town = generateWorld('town', 12);
    for (const [world, b] of [...homes.map((b) => [village, b]), ...town.buildings.filter((b) => b.plan.floors > 2).slice(0, 2).map((b) => [town, b])]) {
      if (b.plan.floors < 2) continue; const { camera, walker, key, point } = start(), name = `${world.recipe} ${b.plan.seed}`, { places } = roam(onFlatGround(b), b, { ...doorOf(b.plan, 1.6), y: b.y }, 0.3), last = roomOf(b.plan, b.plan.floors - 1), [fire] = last.furniture;
      const goal = places.filter((p) => Math.abs(p.y - b.y - last.floor) < 0.02).reduce((a, p) => (Math.hypot(p.x - fire.x, p.z - fire.z) < Math.hypot(a.x - fire.x, a.z - fire.z) ? p : a)), way = []; for (let p = goal; p; p = p.before) way.unshift({ ...toWorld(b, p), y: p.y });
      walker.enter(world, way[0], way[8]); key('keydown', 'KeyW'); let drawn = 0;
      /** Walks along the way with one key held, and turns to what comes next by dragging. */
      const follow = (path, at = 0, i = 0) => { for (; at < path.length - 1; i++) {
        while (at < path.length - 1 && Math.hypot(path[at].x - walker.position.x, path[at].z - walker.position.z) < 0.3) at++;
        const before = walker.position.clone(), eyes = camera.position.y, turn = Math.atan2(before.x - path[at].x, before.z - path[at].z) - camera.rotation.y; point('pointerdown', drawn, 0); point('pointermove', (drawn += Math.atan2(Math.sin(turn), Math.cos(turn)) / 0.0042), 0); point('pointerup', 0, 0); walker.update(1 / 60);
        const { x, y, z } = walker.position; expect(blockedAt(world, x, z, 0.26, y), name).toBe(false); expect(Math.abs(y - before.y), name).toBeLessThan(0.45); if (i) expect(Math.abs(camera.position.y - eyes), name).toBeLessThan(0.1); expect(Math.hypot(x - before.x, z - before.z), name).toBeLessThan(0.06); if (i > path.length * 6) throw new Error(`${name}: stuck at ${JSON.stringify({ ...toLocal(b, walker.position), y: y - b.y })}`);
      } };
      follow(way); expect(walker.position.y, name).toBeCloseTo(b.y + last.floor, 5); expect(roomAt(b, camera.position), name).toBe(b.plan.floors - 1); expect(walker.indoors, name).toBe(true); follow(way.toReversed()); expect(walker.indoors, name).toBe(false); expect(Math.hypot(walker.position.x - way[0].x, walker.position.z - way[0].z), name).toBeLessThan(0.4); walker.dispose();
    }
  });
  test('one can start on any storey, and starts on the ground where there is none at that height', () => {
    const { walker } = start(), [b] = homes, last = roomOf(b.plan, b.plan.floors - 1), top = b.y + last.floor, middle = toWorld(b, { x: 0, z: 0 }), door = toWorld(b, doorOf(b.plan, 0));
    walker.enter(village, { ...middle, y: top }, door); expect(walker.position.y).toBeCloseTo(top, 5); expect(blockedAt(village, walker.position.x, walker.position.z, 0.26, top)).toBe(false); expect(walker.indoors).toBe(true);
    for (const y of [undefined, top + 1.2, -40, 90]) { walker.enter(village, { ...middle, y }, door); expect(walker.position.y, `${y}`).toBeCloseTo(b.y + roomOf(b.plan).floor, 5); expect(Math.hypot(walker.position.x - middle.x, walker.position.z - middle.z)).toBeLessThan(3); }
    walker.dispose();
  });
  test('dragging looks around, a second finger walks, and nothing is heard after dispose', () => {
    const { camera, walker, key, point } = start(), [b] = homes; walker.enter(village, toWorld(b, doorOf(b.plan, 4)), toWorld(b, doorOf(b.plan, 0))); walker.update(0.016); const before = camera.rotation.y, from = walker.position.clone();
    point('pointerdown', 100, 100); point('pointermove', 200, 100); walker.update(0.016); expect(camera.rotation.y - before).toBeCloseTo(0.42, 5); expect(walker.position.equals(from)).toBe(true);
    point('pointerdown', 300, 300, 2); walker.update(0.1); expect(walker.position.distanceTo(from)).toBeGreaterThan(0.2); point('pointerup', 0, 0, 2); point('pointerup', 0, 0, 1);
    walker.dispose(); const last = walker.position.clone(); key('keydown', 'KeyW'); walker.update(0.1); expect(walker.position.equals(last)).toBe(true);
  });
});
