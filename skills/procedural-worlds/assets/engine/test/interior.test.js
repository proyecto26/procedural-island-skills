import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { buildBuilding } from '../src/build/buildings.js';
import { buildFurniture } from '../src/build/furniture.js';
import { createRooms } from '../src/build/interior.js';
import { Kit } from '../src/build/kit.js';
import { BASE, doorOf, planBuilding, sizeOf, STOREY, toLocal, toWorld } from '../src/build/plans.js';
import { FURNITURE, insideWall, onStairs, roomOf } from '../src/build/rooms.js';
import { STYLES } from '../src/build/styles.js';
import { stream } from '../src/core/random.js';
import { SHARED } from '../src/render/detail.js';
import { roomLight, SEEN } from '../src/render/surfaces.js';
import { walkAt } from '../src/world/walk.js';
import { kinds, plans, standing, storeys } from './helpers.js';

describe('rooms as they are drawn', () => {
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), box = new THREE.Box3(), corners = [0, 1, 2].map(() => new THREE.Vector3());
  const draw = (plan, at) => { const kit = new Kit(), b = standing(plan, at); let leaves; kit.open = true; kit.at([b.x, b.y, b.z], [b.angle], () => { leaves = buildBuilding(kit, plan); }); const rooms = createRooms([{ ...b, ...leaves }], kit), outside = kit.build(); return { b, rooms, outside }; };
  /** Calls visit(mesh, matrix, box) for every part, and finds the deepest of its points, no more than 8 cm apart, by `depth`. */
  const each = (root, visit) => { root.updateMatrixWorld(true); root.traverse((o) => { if (!o.isInstancedMesh) return; o.geometry.computeBoundingBox(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); visit(o, m, box.copy(o.geometry.boundingBox).applyMatrix4(m)); } }); };
  function deepest({ attributes: { position }, index }, matrix, depth) {
    let most = -9; const [a, b, c] = corners;
    for (let t = 0; t < (index ?? position).count; t += 3) { corners.forEach((q, k) => q.fromBufferAttribute(position, index ? index.getX(t + k) : t + k).applyMatrix4(matrix)); const n = Math.min(40, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / 0.08)); if (n) for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) most = Math.max(most, depth(v.copy(a).multiplyScalar(1 - (i + j) / n).addScaledVector(b, i / n).addScaledVector(c, j / n))); }
    return most;
  }
  /** How deep the deepest place of a box around a part can be in the box { x, z, w, d, low, top }. Less than nothing if they do not touch. */
  const within = (f, { min, max }) => { const side = (from, to, lo, hi) => (to - from) / 2 - Math.max(0, lo - (from + to) / 2, (from + to) / 2 - hi); return Math.min(side(f.x - f.w / 2, f.x + f.w / 2, min.x, max.x), side(f.z - f.d / 2, f.z + f.d / 2, min.z, max.z), side(f.low, f.top, min.y, max.y)); };
  const where = (b) => b.getCenter(new THREE.Vector3()).toArray().map((x) => x.toFixed(2)).join(' ');
  test('no part of the walls, the roof or the plants outside comes through into any storey, and nothing in the rooms sticks out', () => {
    for (const plan of plans(2).concat(kinds.map((k) => planBuilding(162, k)))) {
      const { rooms, outside } = draw(plan), { wing, openings: [front] } = roomOf(plan), name = `${plan.style} ${plan.seed}`, out0 = plan.depth / 2, bay = wing && wing.z + wing.d / 2, gap = front.find((o) => o.kind === 'gap');
      // Between the room and its wing the wall of the house is still there, with a passage in it that is narrower than both.
      const free = storeys(plan).flatMap(([k, { floor, height, main }]) => [{ ...main, low: floor + 0.012, top: floor + height - 0.03 }, ...(k || !wing ? [] : [{ x: wing.x, z: (out0 + bay) / 2 + 0.02, w: wing.w, d: bay - out0 - 0.04, low: floor + 0.012, top: floor + 2.14 }, { x: wing.x, z: (main.d / 2 + out0) / 2, w: gap.w, d: out0 - main.d / 2 + 0.1, low: floor + 0.012, top: floor + 1.95 }])]);
      // Behind the pillar is the end of the wall of the round tower, behind the posts in the corners are the stones of the floor below, and behind those of the passage its sides. A chimney outside is behind the breast of the fire.
      const covered = (p) => storeys(plan).some(([k, { floor, height, main, pillar, furniture: [fire] }]) => p.y > floor - 0.1 && p.y < floor + height && ((pillar && Math.abs(p.x - pillar.x) < pillar.w / 2 && Math.abs(p.z - pillar.z) < pillar.d / 2) || (Math.abs(p.x) > main.w / 2 - 0.16 && Math.abs(p.z) > main.d / 2 - 0.16) || (gap && !k && Math.abs(Math.abs(p.x - gap.x) - gap.w / 2 + 0.04) < 0.08 && Math.abs(p.z - out0 + 0.09) < 0.21) || (k && Math.abs((p.x - fire.x) * Math.cos(fire.angle) - (p.z - fire.z) * Math.sin(fire.angle)) < fire.w / 2 && Math.abs((p.x - fire.x) * Math.sin(fire.angle) + (p.z - fire.z) * Math.cos(fire.angle)) < fire.d / 2 - 0.1)));
      const inside = (p) => (covered(p) ? 0 : Math.max(...free.map((f) => Math.min(f.w / 2 - Math.abs(p.x - f.x), f.d / 2 - Math.abs(p.z - f.z), f.top - p.y, p.y - f.low))));
      each(outside, (o, matrix, b) => { if (o.material.name !== 'pane' && !o.name.split('|')[2] && free.some((f) => within(f, b) > 0.006)) expect(deepest(o.geometry, matrix, inside), `${name}: ${o.name} at ${where(b)}`).toBeLessThan(0.006); });
      // Everything in the rooms ends 9 cm before the outer face of the walls of its storey, but for the sill of the door.
      const shells = storeys(plan).map(([k]) => { const { w, d } = sizeOf(plan, k); return { x: 0, z: 0, w, d, low: k ? BASE + k * STOREY[plan.kind] - 0.1 : 0, top: BASE + (k + 1) * STOREY[plan.kind] + 0.05 }; }).concat(wing ? [{ x: wing.x, z: bay / 2, w: wing.w + 0.6, d: bay + 0.6, low: 0, top: BASE + 2.45 }] : [], [{ x: doorOf(plan).x, z: out0 - 0.2, w: 1.4, d: 0.52, low: 0, top: BASE + 0.1 }]);
      const out = (p) => Math.min(...shells.map((f) => Math.max(Math.abs(p.x - f.x) - f.w / 2 + 0.09, Math.abs(p.z - f.z) - f.d / 2 + 0.09, f.low - p.y, p.y - f.top)));
      each(rooms.group, (o, matrix, b) => { if (!o.name.split('|')[2]) expect(deepest(o.geometry, matrix, out), `${name}: ${o.name} at ${where(b)}`).toBeLessThan(0.001); });
    }
  }, 60000);
  test('every kind of building with a storey can be entered and drawn, and one without a door that opens says so', () => {
    for (const kind of Object.keys(STOREY)) for (const seed of [3, 4, 5]) { const plan = planBuilding(seed, { kind }), { rooms, outside } = draw(plan); expect(rooms.rooms).toHaveLength(1); expect(rooms.rooms[0].upper).toHaveLength(plan.floors - 1); for (const root of [rooms.group, outside]) root.traverse((o) => o.isInstancedMesh && expect(o.instanceMatrix.array.every(Number.isFinite), `${kind} ${o.name}`).toBe(true)); }
    const plan = planBuilding(3, kinds[0]); expect(() => createRooms([{ ...standing(plan), door: undefined }], new Kit())).toThrow(/no door that opens/);
  });
  /** Those parts of an object that are near a box and do not move, each with the way from the world into its own axes and the box around its shape. */
  const near = (root, zone) => { const list = []; each(root, (o, matrix, b) => { if (!o.name.split('|')[2] && b.intersectsBox(zone)) list.push({ name: o.name, into: matrix.clone().invert(), shape: o.geometry.boundingBox, at: where(b) }); }); return list; };
  test('whoever climbs the stairs treads on their steps and has room for shoulders and head', () => {
    const q = new THREE.Vector3();
    for (const plan of plans(3)) if (plan.floors > 1) {
      const { b, rooms, outside } = draw(plan), world = { bridges: [], buildings: [b], dock: null, field: { heightAt: () => 0 } }; for (const [k, { floor, stairs }, name] of storeys(plan)) {
        if (!stairs.up) continue; const ends = [onStairs(stairs, -0.7, -0.6), onStairs(stairs, stairs.long + 0.7, 0.6)], zone = new THREE.Box3().setFromPoints(ends.flatMap(({ x, z }) => [new THREE.Vector3(x, floor - 0.2, z), new THREE.Vector3(x, floor + stairs.rise + 2, z)])), parts = [...near(rooms.group, zone), ...near(outside, zone)];
        // Nobody bends down who is 1.9 m tall. Whoever goes as far to a side of the flight as insideWall lets them has room for that shoulder too, to 4 cm: neither handrail is in it. A curtain gives way.
        const closed = (s, a, y) => { const { x, z } = onStairs(stairs, s, a); return insideWall(b, x, z, 0.27, y); }, shoulders = (s, y) => [-1, 1].flatMap((way) => { let a = 0; while (a < 0.5 && !closed(s, way * (a + 0.02), y)) a += 0.02; return [0.11, 0.15, 0.19, 0.23].map((out) => way * (a + out)); });
        for (let s = -0.6, y = floor, i = 0; s < stairs.long + 0.6; s += 0.06, i++) { const at = onStairs(stairs, s), under = y; y = walkAt(world, at.x, at.z, y); expect(y - under, name).toBeLessThan(0.12);
          for (const [a, up] of [[-0.24, 0.15], [0, 0.15], [0.24, 0.15], ...(i % 5 || s < 0 || s > stairs.long || closed(s, 0, y) ? [] : shoulders(s, y).map((a) => [a, 0.04]))]) { const { x, z } = onStairs(stairs, s, a); for (let h = 0.25; h < 1.9; h += up) for (const { into, shape, ...part } of parts) if (!(up < 0.1 && part.name.includes('cloth')) && shape.containsPoint(q.set(x, y + h, z).applyMatrix4(into))) throw new Error(`${name}: ${part.name} at ${part.at} is in the way ${s.toFixed(2)} m up the stairs, ${h.toFixed(2)} m above them`); }
          const { x, z } = onStairs(stairs, s, 0); let step = false; for (let h = -0.19; h < 0.13 && !step; h += 0.02) step = parts.some(({ into, shape }) => shape.containsPoint(q.set(x, y + h, z).applyMatrix4(into))); expect(step, `${name}: nothing to stand on ${s.toFixed(2)} m up the stairs`).toBe(true); }
      }
    }
  }, 30000);
  test('a piece of furniture stays on the floor and under the height that its line says', () => {
    const p = new THREE.Vector3();
    for (const { style, kind: of } of kinds) for (const [kind, [w, d, h]] of Object.entries(FURNITURE)) for (const seed of [1, 2, 3]) {
      const kit = new Kit(), height = STOREY[of] - 0.18; buildFurniture(kit, stream(seed, 'test'), { kind, x: 0, z: 0, angle: 0, w, d }, 0, { style: { ...STYLES[style], framed: STYLES[style].framed, boards: STYLES[style].boards, wall: '#ffffff' }, height });
      const all = new THREE.Box3(); each(kit.build(), (o, matrix) => { const { position } = o.geometry.attributes; for (let i = 0; i < position.count; i++) all.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(matrix)); });
      const name = `${style} ${kind}: ${all.min.toArray().map((x) => x.toFixed(2))} to ${all.max.toArray().map((x) => x.toFixed(2))}`; expect(Math.max(all.max.x, -all.min.x), name).toBeLessThan(w / 2 + 0.09); expect(Math.max(all.max.z - (kind === 'hearth' ? 0.12 : 0), -all.min.z), name).toBeLessThan(d / 2 + 0.09); expect(all.min.y, name).toBeGreaterThan(-0.05); expect(all.max.y, name).toBeLessThan((h > 2.4 ? height : h) + 0.45); // flowers and jugs stand on top
    }
  });
  /** How near the leaf of a door is to somebody at a place, whatever their height. Its slanted brace lies on the planks and does not count. */
  const toLeaf = (room, p) => {
    let least = 9; const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), to = new THREE.Vector3();
    room.drawn.traverse((o) => { if (!o.name.split('|')[2]) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.extractBasis(x, y, z); to.set(p.x - m.elements[12], 0, p.z - m.elements[14]); const axes = [x, y, z].map((axis) => [axis, axis.length()]); if (axes.some(([, l]) => l === 0)) continue; const upright = ([axis, l]) => Math.abs(axis.y) > l * 0.95; if (axes.some((a) => !upright(a) && Math.abs(a[0].y) > a[1] * 0.05)) continue; least = Math.min(least, Math.hypot(...axes.map(([axis, l]) => (upright([axis, l]) ? 0 : Math.max(0, Math.abs(to.dot(axis)) / l - l / 2))))); } });
    return least;
  };
  test('an open door stands where the collisions say', () => {
    for (const plan of plans(2)) {
      const { b, rooms } = draw(plan, { x: 4, y: 1, z: -7, angle: 2.2 }), [room] = rooms.rooms, { leaf } = roomOf(plan), camera = new THREE.PerspectiveCamera(); rooms.update(0, camera, [toWorld(b, doorOf(plan, 0))]); expect(room.open).toBe(1);
      const near = (at, side) => { const l = Math.hypot(leaf.to.x - leaf.from.x, leaf.to.z - leaf.from.z), nx = -(leaf.to.z - leaf.from.z) / l, nz = (leaf.to.x - leaf.from.x) / l, q = { x: leaf.from.x + (leaf.to.x - leaf.from.x) * at + nx * side, z: leaf.from.z + (leaf.to.z - leaf.from.z) * at + nz * side }; return { drawn: toLeaf(room, toWorld(b, q)), solid: insideWall(b, toWorld(b, q).x, toWorld(b, q).z) }; };
      for (const at of [0.3, 0.6, 0.95]) { expect(near(at, 0).drawn).toBeLessThan(0.03); expect(near(at, 0).solid).toBe(true); for (const s of [-1, 1]) { expect(near(at, s * (leaf.half + 0.035)).drawn, `${plan.style} ${at} ${s}`).toBeGreaterThan(0); expect(near(at, s * (leaf.half + 0.2)).solid).toBe(false); } }
    }
  });
  test('nobody runs into a door, however fast they come', () => {
    for (const plan of plans(2)) for (const speed of [3, 6.5, 12]) for (const inwards of [true, false]) for (const fps of [30, 60]) {
      const { b, rooms } = draw(plan, { x: 1, y: 0, z: 2, angle: 0.3 }), [room] = rooms.rooms, camera = new THREE.PerspectiveCamera(), back = -Math.min(3.4, plan.depth - 1.4); let time = 0; camera.position.set(1, 2, 2); rooms.update(0, camera, []);
      for (let out = inwards ? 5 : back; inwards ? out > back : out < 5; out += ((inwards ? -1 : 1) * speed) / fps) { const p = toWorld(b, doorOf(plan, out)); rooms.update((time += 1 / fps), camera, [p]); expect(toLeaf(room, p), `${plan.style} ${plan.seed}, ${speed} m/s, ${fps} fps, ${out.toFixed(2)} m from the door`).toBeGreaterThan(0.3); }
    }
  });
  test('a camera that hangs on a player sees the room around it', () => {
    const { b, rooms } = draw(planBuilding(38, { kind: 'house', style: 'cottage' }), { x: 60, y: 1, z: -40, angle: 0.7 }), camera = new THREE.PerspectiveCamera(), player = new THREE.Group(), [room] = rooms.rooms; player.position.set(b.x, b.y + 0.5, b.z); player.add(camera); camera.position.set(0, 1.6, 0);
    rooms.update(0, camera, []); for (let t = 0; t < 3; t += 0.05) rooms.update(t, camera, []); expect(room.drawn.visible).toBe(true); expect(SHARED.uInside.value).toBe(1); rooms.dispose();
  });
  test('the eyes of each camera get used to the dark by themselves', () => {
    const { b, rooms } = draw(planBuilding(38, { kind: 'house', style: 'cottage' }), { x: 10, y: 1, z: 4, angle: 0.7 }), [player, map] = [0, 1].map(() => new THREE.PerspectiveCamera()), mid = toWorld(b, { x: 0, z: 0 }), look = (camera, t) => { rooms.update(t, camera, []); return SHARED.uInside.value; };
    // As a game does that also draws a map from above: both at the same time, one after the other. Then the player goes in.
    map.position.set(b.x, 200, b.z); player.position.set(b.x + 30, b.y + 2, b.z); expect([look(player, 0), look(map, 0)]).toEqual([0, 0]); player.position.set(mid.x, b.y + 2.1, mid.z); let last = 0;
    for (let t = 0.05; t < 3; t += 0.05) { const now = look(player, t); expect(now).toBeGreaterThanOrEqual(last); if (t < 0.5) expect(now).toBeLessThan(0.9); last = now; expect(look(map, t)).toBe(0); } expect(last).toBe(1);
    // One that is there for the first time is used to it, and somebody else may go in at the same time.
    const other = player.clone(); expect(look(other, 3)).toBe(1); map.position.copy(player.position); for (let t = 3; t < 6; t += 0.05) { look(player, t); last = look(map, t); } expect(last).toBe(1); rooms.dispose();
  });
  test('from far away one sees a door open for whoever passes, and shut again', () => {
    const { b, rooms, outside } = draw(planBuilding(38, { kind: 'house', style: 'cottage' }), { x: 10, y: 1, z: 4, angle: 0.7 }), [room] = rooms.rooms, camera = new THREE.PerspectiveCamera(), door = toWorld(b, doorOf(b.plan, 0)), size = (root) => { let sum = 0; root.traverse((o) => { if (o.name.split('|')[2]) for (const n of o.instanceMatrix.array) sum += Math.abs(n); }); return sum; };
    camera.position.set(b.x + 300, 40, b.z); rooms.update(0, camera, []); rooms.update(0.1, camera, []); expect(room.drawn.visible).toBe(false); expect(size(outside), 'shut').toBeGreaterThan(1); const shut = size(outside);
    // The leaf that opens is the one of the room. The one outside makes way for it.
    rooms.update(0.2, camera, [door]); expect(room.open).toBe(1); expect(room.drawn.visible).toBe(true); expect(size(outside)).toBeLessThan(shut * 0.2);
    let t = 0.2; for (; room.drawn.visible && t < 5; t += 0.05) rooms.update(t, camera, []); expect(t).toBeGreaterThan(1); expect(room.open).toBe(0); expect(room.drawn.visible).toBe(false); expect(size(outside)).toBeCloseTo(shut, 3); rooms.dispose();
  });
  test('a room is drawn only near by, and its door opens for whoever comes', () => {
    const { b, rooms } = draw(planBuilding(38, { kind: 'house', style: 'cottage' }), { x: 10, y: 1, z: 4, angle: 0.7 }), [room] = rooms.rooms, camera = new THREE.PerspectiveCamera(), door = toWorld(b, doorOf(b.plan, 0)), leaf = () => { const o = []; room.drawn.traverse((x) => x.name.split('|')[2] && o.push(...x.instanceMatrix.array)); return o; };
    expect(Math.hypot(room.door.at.x - door.x, room.door.at.z - door.z)).toBeLessThan(0.15);
    camera.position.set(b.x + 500, 2, b.z); rooms.update(0, camera, []); expect(room.drawn.visible, 'all are drawn once').toBe(true); rooms.update(0.1, camera, []); expect(room.drawn.visible).toBe(false);
    camera.position.set(b.x + SEEN.clear, 2, b.z); rooms.update(0.2, camera, []); expect(room.drawn.visible).toBe(true); const before = leaf(); expect(before.length).toBeGreaterThan(16); expect(room.opening.w).toBe(0);
    for (let t = 0.2; t < 4; t += 0.05) rooms.update(t, camera, [{ x: door.x + 0.5, z: door.z }]); expect(room.open).toBe(1); expect(room.opening.w).toBeGreaterThan(1.5); expect(leaf().some((x, i) => Math.abs(x - before[i]) > 0.3)).toBe(true);
    for (let t = 4; t < 8; t += 0.05) rooms.update(t, camera, []); expect(room.open).toBe(0); expect(room.opening.w).toBe(0); leaf().forEach((x, i) => expect(x).toBeCloseTo(before[i], 4));
    const mid = toWorld(b, { x: 0, z: 0 }); camera.position.set(mid.x, b.y + 2.1, mid.z); for (let t = 8; t < 10; t += 0.05) rooms.update(t, camera, []); expect(SHARED.uInside.value).toBe(1); expect(toLocal(b, mid).x).toBeCloseTo(0); rooms.dispose(); expect(SHARED.uInside.value).toBe(0);
  });
  test('what stands in a room throws shadows only near by, but its door does from everywhere', () => {
    for (const kind of kinds) {
      const { b, rooms } = draw(planBuilding(38, kind), { x: 10, y: 1, z: 4, angle: 0.7 }), [room] = rooms.rooms, camera = new THREE.PerspectiveCamera(); let time = 0; if (!room) continue;
      const casts = (off) => { camera.position.set(b.x + off, b.y + 2, b.z); rooms.update((time += 0.1), camera, []); return room.drawn.children.filter((o) => o.castShadow).map((o) => o.name); };
      expect(casts(200).length, 'all are drawn once').toBeGreaterThan(12); const far = casts(b.reach + 14); expect(room.drawn.visible).toBe(true); expect(far.sort()).toEqual(['box|paint|leaf', 'box|wood|leaf']);
      expect(casts(b.reach + 6).length).toBeGreaterThan(12); expect(casts(0).length).toBeGreaterThan(12); expect(casts(b.reach + 14).sort()).toEqual(far); rooms.dispose();
    }
  });
  test('the storeys above are drawn only for a camera in the building, and for it their windows are clear', () => {
    const plan = [...Array(40).keys()].map((seed) => planBuilding(seed, { kind: 'town' })).find((p) => p.floors === 4), { b, rooms, outside } = draw(plan, { x: 10, y: 1, z: 4, angle: 0.7 }), [room] = rooms.rooms, camera = new THREE.PerspectiveCamera(), mid = toWorld(b, { x: 0, z: 0 }), shown = () => room.upper.map((d) => (d.visible ? 1 : 0)).join('');
    /** How much of the dark glass upstairs, and of the lid over the stairs, there is to see. */
    const some = (root, name) => { const sizes = []; root.traverse((o) => { if (o.name === name) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); sizes.push(m.getMaxScaleOnAxis()); } }); expect(sizes.length, name).toBeGreaterThan(0); return sizes.some((l) => l > 0); }, glass = () => some(outside, 'box|glass|leaf'), lid = () => some(room.drawn, 'box|plain|leaf'); let time = 0;
    const to = (p, y, visitors = []) => { camera.position.set(p.x, y, p.z); rooms.update((time += 0.1), camera, visitors); };
    to({ x: 500, z: 0 }, 2); expect(shown(), 'all are drawn once').toBe('111'); to({ x: b.x + 14, z: b.z }, 2.5); expect([shown(), room.drawn.visible, glass(), lid()]).toEqual(['000', true, true, true]);
    for (const [k, seen] of [[0, '100'], [1, '110'], [2, '111'], [3, '011'], [2, '111'], [1, '110'], [0, '100']]) { to(mid, b.y + roomOf(plan, k).floor + 1.6); expect([shown(), room.drawn.visible, glass(), lid()], `storey ${k}`).toEqual([seen, true, false, false]); }
    to({ x: b.x + 14, z: b.z }, 2.5); expect([shown(), glass(), lid()]).toEqual(['000', true, true]); rooms.dispose();
  });
  test('a door does not open for somebody on the floor above it', () => {
    const plan = planBuilding(7, { kind: 'town' }), { b, rooms } = draw(plan, { x: 10, y: 1, z: 4, angle: 0.7 }), [room] = rooms.rooms, camera = new THREE.PerspectiveCamera(), at = toWorld(b, doorOf(plan, -0.8)); let time = 0; const wait = (visitor) => { for (let i = 0; i < 30; i++) rooms.update((time += 0.1), camera, [visitor]); return room.open; };
    expect(wait({ ...at, y: b.y + roomOf(plan, 1).floor })).toBe(0); expect(wait({ ...at, y: b.y + roomOf(plan).floor })).toBe(1); expect(wait({ ...at, y: b.y + roomOf(plan, 2).floor })).toBe(0); expect(wait(at)).toBe(1); rooms.dispose();
  });
  test('each room has its own light, dark until it is set, and shares its shapes', () => {
    const { uPanes, uFire, uLamp, uDoor } = roomLight(); for (const v of [...uPanes.value, uFire.value, uLamp.value, uDoor.value]) expect(v.toArray()).toEqual([0, 0, 0, 0]);
    const [a, b] = [planBuilding(7, kinds[0]), planBuilding(38, kinds[0])].map((plan) => draw(plan).rooms.rooms[0]), materials = (r) => { const all = new Set(); r.drawn.traverse((o) => o.isInstancedMesh && all.add(o.material)); return [...all]; };
    expect(materials(a).some((x) => materials(b).includes(x))).toBe(false); for (const x of materials(a)) expect(x.userData.shared, x.name).toBe(false); expect(a.opening).not.toBe(b.opening);
  });
});
