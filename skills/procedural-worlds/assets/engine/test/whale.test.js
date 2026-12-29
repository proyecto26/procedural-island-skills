import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { createAtmosphere } from '../src/render/sky.js';
import { createSpray } from '../src/render/spray.js';
import { STIRS } from '../src/render/water.js';
import { createWhale } from '../src/render/whale.js';
import { placeOn, routeAt, topOf, WHALE, whaleAt, whaleEvents } from '../src/world/whale.js';
import { broken, village } from './helpers.js';

const { whale } = village, far = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), ROUND = 64;

describe('how a whale moves', () => {
  test('the same moment always gives the same pose, in any order', () => {
    const early = structuredClone(whaleAt(whale, 12.3)); for (const t of [900, -5, 43.6, 1e6]) whaleAt(whale, t);
    expect(whaleAt(whale, 12.3)).toEqual(early); expect(whaleAt(structuredClone(whale), 12.3)).toEqual(early);
  });
  test('its body never jumps, stretches or folds', () => {
    let fast = 0, stretch = 0, bend = 0, before = whaleAt(whale, -1);
    for (let t = -1 + 1 / 60; t < ROUND * 2 + 1; t += 1 / 60) {
      const now = whaleAt(whale, t), j = now.joints; fast = Math.max(fast, ...j.map((p, i) => far(p, before.joints[i]) * 60)); before = now;
      for (let i = 1; i < j.length; i++) { stretch = Math.max(stretch, Math.abs(far(j[i], j[i - 1]) - 1)); bend = Math.max(bend, Math.abs(j[i].pitch - j[i - 1].pitch)); }
    }
    expect(fast).toBeLessThan(13.5); expect(stretch).toBeLessThan(0.03); expect(bend).toBeLessThan(0.3);
  });
  test('it swims on at its own speed, for days', () => { for (const t of [0, 77, 86400 * 3]) { const p = whaleAt(whale, t), q = whaleAt(whale, t + 1); expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeCloseTo(WHALE.speed, 1); expect(Math.sin(p.heading) * (q.x - p.x) + Math.cos(p.heading) * (q.z - p.z)).toBeGreaterThan(2); } });
  test('its events fit what one sees', () => {
    const top = (t, d) => placeOn(whaleAt(whale, t), d, 0, 0.7).y, list = whaleEvents(0, ROUND), of = (kind) => list.filter((e) => e.kind === kind).map((e) => e.time);
    expect(list.map((e) => e.kind)).toEqual(['blow', 'blow', 'blow', 'flukes', 'dive', 'leap', 'land', 'blow']);
    for (const t of of('blow')) { expect(top(t + 0.2, 2.5)).toBeGreaterThan(0); expect(top(t - 2, 2.5)).toBeLessThan(0); }
    const [flukes] = of('flukes'), [dive] = of('dive'), [leap] = of('leap'), [land] = of('land');
    expect(placeOn(whaleAt(whale, flukes - 0.5), 13).y).toBeLessThan(0); for (let t = flukes + 0.3; t < dive - 0.3; t += 0.1) expect(placeOn(whaleAt(whale, t), 13).y).toBeGreaterThan(0); expect(placeOn(whaleAt(whale, dive + 0.3), 13).y).toBeLessThan(0);
    // Two thirds of its body come out of the water.
    expect(whaleAt(whale, leap - 0.3).joints[0].y).toBeLessThan(0); expect(whaleAt(whale, leap + 0.3).joints[0].y).toBeGreaterThan(0); expect(Math.max(...[0.8, 1.2, 1.6].map((s) => whaleAt(whale, leap + s).joints.filter((j) => j.y > 0).length))).toBeGreaterThan(7); expect(whaleAt(whale, land + 0.6).back).toBeLessThan(0);
  });
  test('no event is lost or told twice between two frames', () => {
    const whole = whaleEvents(-70, 300), parts = []; for (let t = -70; t < 300; t += 0.37) parts.push(...whaleEvents(t, Math.min(300, t + 0.37)));
    expect(parts).toEqual(whole); expect(whaleEvents(4.5, 4.5)).toEqual([]);
  });
  test('its way leads round the island and closes', () => {
    const total = whale.route.length * whale.step, a = routeAt(whale, 3), b = routeAt(whale, 3 + total); expect(b.x).toBeCloseTo(a.x, 6); expect(b.z).toBeCloseTo(a.z, 6);
    let turned = 0; for (let s = 0, last = routeAt(whale, 0).heading; s <= total; s += 2) { const { heading } = routeAt(whale, s); turned += Math.atan2(Math.sin(heading - last), Math.cos(heading - last)); last = heading; } expect(Math.abs(turned)).toBeCloseTo(Math.PI * 2, 1);
  });
});

describe('validator, whale', () => {
  // Beyond the map the floor of the sea is flat, so shallows are only possible where its way lies on the map.
  const spot = (w) => { const { route } = w.whale, i = route.findIndex((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < w.field.size / 2 - 9), p = route[i], q = route[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z); return { x: p.x, z: p.z, side: (d) => ({ x: p.x + ((q.z - p.z) / l) * d, z: p.z - ((q.x - p.x) / l) * d }) }; };
  const cases = { 'a whale in the shallows': [(w) => { const { x, z } = spot(w); w.field.around(x, z, 6, (gx, gz, k) => (w.field.heights[k] = -4)); }, /shallow water/], 'a sandbank beside its way': [(w) => { const p = routeAt(w.whale, 40), x = p.x + Math.cos(p.heading) * WHALE.wide, z = p.z - Math.sin(p.heading) * WHALE.wide; w.field.around(x, z, 2, (gx, gz, k) => (w.field.heights[k] = -5)); }, /shallow water/],
    'a pier in its way': [(w) => (w.dock.length += 200), /through the pier/], 'a gap in its way': [(w) => w.whale.route.splice(5, 3), /evenly spaced/], 'a missing whale': [(w) => (w.whale = null), /nowhere to swim/],
    'a way with a hole': [(w) => delete w.whale.route[3], /whale has invalid data/], 'a way that is too short': [(w) => (w.whale.route.length = 3), /whale has invalid data/], 'a place that is no number': [(w) => (w.whale.route[2].z = NaN), /whale has invalid data/], 'a step of nothing': [(w) => (w.whale.step = 0), /whale has invalid data/], 'a step without end': [(w) => (w.whale.step = 1e16), /whale has invalid data/], 'a step that is too short': [(w) => (w.whale.step = 5), /whale has invalid data/],
    'a rock under its way that is one point of the ground wide': [(w) => { const p = spot(w); let done = false; w.field.around(p.x, p.z, 0.4, (x, z, k) => { if (!done) w.field.heights[k] = -6; done = true; }); }, /shallow water/], 'a rock beside its way': [(w) => { const p = spot(w).side(4.4); w.field.around(p.x, p.z, 0.2, (x, z, k) => (w.field.heights[k] = -6)); }, /shallow water/],
    'a way that goes back and forth': [(w) => w.whale.route.splice(2, 0, { ...w.whale.route[0] }, { ...w.whale.route[1] }), /turns too sharply/] };
  for (const [name, [edit, words]] of Object.entries(cases)) test(`finds ${name}`, () => expect(broken(edit)).toMatch(words));
  test('a world may do without one', () => expect(broken((w) => { w.whale = null; w.wanted.whale = false; })).toBe(''));
});

describe('drawing a whale', () => {
  const air = createAtmosphere(), drawn = createWhale(whale, air), g = drawn.mesh.geometry;
  test('all its parts are closed and seen from outside', () => {
    const p = g.attributes.position, part = g.attributes.about, volume = {}, corner = [0, 1, 2].map(() => new THREE.Vector3());
    for (let i = 0; i < g.index.count; i += 3) { corner.forEach((v, k) => v.fromBufferAttribute(p, g.index.getX(i + k))); const name = `${part.getW(g.index.getX(i))} ${part.getW(g.index.getX(i)) === 1 ? Math.sign(corner[0].x) : ''}`; volume[name] = (volume[name] ?? 0) + corner[0].dot(corner[1].clone().cross(corner[2])) / 6; }
    expect(Object.keys(volume)).toHaveLength(6); for (const v of Object.values(volume)) expect(v).toBeGreaterThan(0); expect(volume['0 ']).toBeGreaterThan(25);
  });
  test('every place on its skin hangs on bones that exist', () => {
    const { skinIndex: bone, skinWeight: weight, position, normal } = g.attributes; for (const a of [position, normal, weight]) expect(a.array.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < weight.count; i++) { expect(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i)).toBeCloseTo(1, 4); expect(Math.max(...[0, 1, 2, 3].map((k) => bone.getComponent(i, k)))).toBeLessThan(drawn.mesh.skeleton.bones.length); }
    expect(g.index.count / 3).toBeLessThan(60000);
  });
  test('it never leaves the sphere it is culled by', () => {
    const v = new THREE.Vector3(); for (const t of [6, 28, 43.2, 44.4]) { drawn.update(t); drawn.group.updateMatrixWorld(true); drawn.mesh.skeleton.update(); for (let i = 0; i < g.attributes.position.count; i += 23) { drawn.mesh.getVertexPosition(i, v); expect(v.distanceTo(drawn.mesh.boundingSphere.center)).toBeLessThan(drawn.mesh.boundingSphere.radius); } }
  });
  test('no part of it comes near the floor of the sea, and topOf knows when any of it is out of the water', () => {
    // Every part of it goes deepest as it leaps and lands. How far its tail beats then differs from round to round: in these two it goes deepest.
    const v = new THREE.Vector3(), { count } = g.attributes.position; let low = 0, off = 0;
    for (const round of [0, 44, 56]) for (let u = round ? 41 : 0; u < (round ? 49 : ROUND); u += round ? 0.25 : 0.5) {
      const pose = whaleAt(whale, round * ROUND + u); drawn.show(pose); drawn.group.updateMatrixWorld(true); drawn.mesh.skeleton.update(); let high = -9;
      for (let i = 0; i < count; i += 31) { drawn.mesh.getVertexPosition(i, v); low = Math.min(low, v.y); high = Math.max(high, v.y); }
      off = Math.max(off, Math.abs(topOf(pose) - high)); if (Math.abs(high) > 0.3) expect(topOf(pose) > 0, `after ${u} s`).toBe(high > 0);
    }
    // The floor may be drawn about 0.4 m higher than it is.
    expect(low).toBeGreaterThan(0.5 - WHALE.water); expect(low).toBeLessThan(-7.5); expect(off).toBeLessThan(0.4);
  });
  test('with the clock of a server its spray and its wake are as old as with a clock that has just begun', () => {
    // 1.8 billion seconds are a whole number of rounds. A shader could not tell one of these seconds from the next.
    const spray = createSpray(whale, air), ages = (t) => { drawn.update(t); spray.update(t); return [spray.now.value, ...drawn.stirs.map((s) => s.z)]; }, shown = ages(45.5), late = ages(1.8e9 + 45.5);
    late.forEach((age, i) => expect(age).toBeCloseTo(shown[i], 4)); expect(drawn.spray.visible).toBe(true); for (const age of late) expect(Math.abs(age)).toBeLessThan(ROUND * 2);
  });
  test('what it stirs lies on its way, and the circle around it holds all of it', () => {
    for (let t = 0; t < ROUND * 2; t += 0.9) { drawn.update(t); const some = drawn.stirs.filter((s) => s.w > 0); expect(drawn.stirs).toHaveLength(STIRS); for (const s of some) { expect(s.z).toBeLessThan(20); expect(s.z).toBeGreaterThan(-1); expect(Math.hypot(s.x - drawn.near.x, s.y - drawn.near.y) + 30).toBeLessThan(drawn.near.z); } if (!some.length) expect(drawn.near.z).toBe(12); }
  });
  test('its spray is the same after a jump in time as after every frame before', () => {
    const read = (s) => Object.entries(s.mesh.geometry.attributes).filter(([name]) => name !== 'position').map(([, a]) => Array.from(a.array)), slow = createSpray(whale, air), quick = createSpray(whale, air);
    for (let t = 40; t < 45.5; t += 1 / 30) slow.update(t); quick.update(45.5); expect(quick.mesh.visible).toBe(true); expect(read(slow).every((a) => a.every(Number.isFinite))).toBe(true);
    const [, , , sort] = read(quick), used = sort.flatMap((v, i) => (i % 3 === 1 && v > 0 ? [(i - 1) / 3] : [])); expect(used.length).toBeGreaterThan(500);
    read(quick).forEach((a, k) => { const b = read(slow)[k], size = a.length / (sort.length / 3); for (const i of used) for (let c = 0; c < size; c++) expect(b[i * size + c]).toBe(a[i * size + c]); });
    quick.update(39); expect(quick.mesh.visible).toBe(false);
  });
});
