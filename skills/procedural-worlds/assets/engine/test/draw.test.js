import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { stream } from '../src/core/random.js';
import { Kit } from '../src/build/kit.js';
import { STYLES } from '../src/build/styles.js';
import { insideBuilding, planBuilding } from '../src/build/plans.js';
import { createGroundMap, createRiverGeometry } from '../src/render/water.js';
import { createGround } from '../src/render/ground.js';
import { createHorizon } from '../src/render/horizon.js';
import { createAtmosphere, createSky } from '../src/render/sky.js';
import { createPaving } from '../src/render/paving.js';
import { createDrift, driftOf } from '../src/render/drift.js';
import { WIND } from '../src/render/leaves.js';
import { createRocks } from '../src/render/plants.js';
import { clock, heapChannels, HEAPS } from '../src/render/detail.js';
import { byDistance, drawLevels, drawSimply } from '../src/render/simple.js';
import { SPECIES } from '../src/render/trees.js';
import { buildFence, buildProp } from '../src/build/props.js';
import { FENCES, insideProp, PROPS } from '../src/world/props.js';
import { HEAD, TREES } from '../src/world/recipes.js';
import { generateWorld } from '../src/world/generate.js';
import { walkAt } from '../src/world/walk.js';
import { village, broken, partsOf } from './helpers.js';

describe('things around the houses', () => {
  const ground = { heightAt: (x, z) => x * 0.1 + z * 0.05 };
  const finite = (kit) => kit.build().traverse((o) => o.isInstancedMesh && expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true));
  for (const kind of Object.keys(PROPS)) test(`a ${kind} can be drawn`, () => { const kit = new Kit(); buildProp(kit, stream(2, kind), { kind, x: 3, y: 0.4, z: -2, angle: 1, radius: PROPS[kind].radius }, ground); expect(kit.count).toBeGreaterThan(8); finite(kit); });
  // Leaves and straw may: a player walks through them.
  test('no hard part of a prop reaches out of its shape where a player walks', () => {
    // On ground that is far too steep in every direction by turns: the drawing may lean no further than the shape allows for.
    const v = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const [kind, shape] of Object.entries(PROPS)) for (let seed = 0; seed < 13; seed++) {
      const ground = { heightAt: (x, z) => (seed ? x * Math.sin(seed) + z * Math.cos(seed) : 0) }, kit = new Kit(); buildProp(kit, stream(seed, kind), { kind, x: 0, y: 0, z: 0, angle: 0, ...shape }, ground);
      kit.build().traverse((o) => { if (!o.isInstancedMesh || o.material.name === 'leaf') return; const at = o.geometry.attributes.position; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); for (let k = 0; k < at.count; k++) { v.fromBufferAttribute(at, k).applyMatrix4(m); if (v.y > 0 && v.y < 1.3) expect(shape.width ? Math.max(Math.abs(v.x) - shape.width / 2, Math.abs(v.z) - shape.depth / 2) : Math.hypot(v.x, v.z) - shape.radius, `${kind} ${seed}`).toBeLessThan(0.06); } } });
    }
  });
  test('a trunk keeps inside the circle that a player bumps into, and its limbs leave above their head', () => {
    for (const [name, { grow }] of Object.entries(SPECIES)) for (let variant = 0; variant < 3; variant++) for (const scale of TREES[name].size) {
      const { index, attributes: { position: at }, userData: { ranges } } = grow(stream(variant, name)).wood; let most = 0;
      for (let i = 0; i < ranges.simple[1]; i++) { const k = index.getX(i), y = at.getY(k) * scale; if (y > 0.3 && y < 1.8) most = Math.max(most, Math.hypot(at.getX(k), at.getZ(k)) * scale); }
      expect(most, `${name} ${variant} at ${scale}`).toBeLessThan(TREES[name].trunk * scale + 0.02); expect(most, `${name} ${variant} at ${scale}`).toBeGreaterThan(TREES[name].trunk * scale * 0.4);
    }
  });
  test('a player can walk under every limb, also where the ground climbs beside the trunk or a bridge passes', () => {
    // The thick wood outside the circle of the trunk, in the shape that is drawn: the corners of its triangles and the middle of each side.
    const wood = Object.fromEntries(Object.keys(SPECIES).map((name) => [name, [0, 1, 2].map((variant) => { const { index, attributes: { position: at }, userData: { ranges } } = SPECIES[name].grow(stream(variant, name)).wood, corner = (i) => new THREE.Vector3().fromBufferAttribute(at, index.getX(i)); return Array.from({ length: ranges.simple[1] }, (_, i) => [corner(i), corner(i).add(corner(i % 3 === 2 ? i - 2 : i + 1)).multiplyScalar(0.5)]).flat().filter((p) => p.y > 1 && p.y < 4 && Math.hypot(p.x, p.z) > TREES[name].trunk + 0.05); })]));
    const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); let limbs = 0;
    for (const world of [village, generateWorld('town', 31), generateWorld('town', 33), generateWorld('town', 212), generateWorld('village', 202)]) for (const [name, list] of Object.entries(world.trees)) for (const t of list) {
      let least = Infinity; for (const p of wood[name][t.variant]) { v.copy(p).applyAxisAngle(up, t.angle).multiplyScalar(t.scale); least = Math.min(least, t.y + v.y - walkAt(world, t.x + v.x, t.z + v.z)); limbs++; }
      expect(least, `${world.recipe} ${world.seed} ${name} at ${t.x}, ${t.z}`).toBeGreaterThan(HEAD);
    }
    expect(limbs).toBeGreaterThan(1e4);
  });
  test('insideProp knows a box that is turned', () => { const cart = { x: 5, z: 5, angle: Math.PI / 2, ...PROPS.cart }; expect(insideProp(cart, 6.3, 5)).toBe(true); expect(insideProp(cart, 5, 6.3)).toBe(false); expect(insideProp(cart, 5, 6.3, 0.7)).toBe(true); expect(insideProp({ x: 0, z: 0, ...PROPS.well }, 1.05, 0)).toBe(true); });
  for (const [kind, half] of Object.entries(FENCES)) test(`a ${kind} fence is as thick as it is drawn`, () => {
    let most = 0; const m = new THREE.Matrix4(), v = new THREE.Vector3();
    for (let seed = 0; seed < 12; seed++) { const kit = new Kit(); buildFence(kit, stream(seed, kind), { kind, points: [0, 1.5, 3].map((x) => ({ x, y: x * 0.1, z: 0 })) }); kit.build().traverse((o) => { if (!o.isInstancedMesh) return; const at = o.geometry.attributes.position; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); for (let k = 0; k < at.count; k++) most = Math.max(most, Math.abs(v.fromBufferAttribute(at, k).applyMatrix4(m).z)); } }); }
    expect(most).toBeLessThan(half + 0.03); expect(most).toBeGreaterThan(half - 0.05);
  });
  for (const kind of Object.keys(FENCES)) test(`a ${kind} fence can be drawn`, () => { const kit = new Kit(); buildFence(kit, stream(2, kind), { kind, points: [{ x: 0, y: 0, z: 0 }, { x: 1.5, y: 0.2, z: 0 }, { x: 3, y: 0.1, z: 0.3 }] }); expect(kit.count).toBeGreaterThan(5); finite(kit); });
  test('a village has them, and they are data', () => { expect(village.props.length).toBeGreaterThan(8); expect(village.fences.length).toBeGreaterThan(0); expect(structuredClone(village.props)).toEqual(village.props); });
  test('finds a prop on a path', () => expect(broken((w) => Object.assign(w.props.find((p) => p.kind !== 'boat'), w.paths[0][12]))).toMatch(/block/));
  test('finds a fence across a path', () => expect(broken((w) => { const [a, b] = [w.paths[0][10], w.paths[0][14]], dx = b.z - a.z, dz = a.x - b.x, l = Math.hypot(dx, dz), side = (d) => { const x = a.x + (dx / l) * d, z = a.z + (dz / l) * d; return { x, y: w.field.heightAt(x, z), z }; }; w.fences.push({ kind: 'rail', points: [side(-4), side(4)] }); })).toMatch(/fence/));
  test('finds a floating prop', () => expect(broken((w) => (w.props.find((p) => p.kind !== 'boat').y += 1))).toMatch(/prop does not touch the ground/));
});

test('a rock lies along the slope under it, and sinks in where the ground falls away around it', () => {
  const laid = (heightAt) => { const m = new THREE.Matrix4(), world = { ground: { rock: '#888888' }, field: { heightAt, riverAt: () => 0 }, rocks: [{ x: 0, y: heightAt(0, 0), z: 0, scale: 1.5, angle: 2, tint: 1, radius: 1.2, variant: 0 }] }; createRocks(world).parts[0].group.children[0].getMatrixAt(0, m); return { up: new THREE.Vector3().setFromMatrixColumn(m, 1).normalize(), y: m.elements[13] }; };
  const flat = laid(() => 0), slope = laid((x, z) => x * 0.6 - z * 0.3), crest = laid((x) => -Math.abs(x) * 0.8);
  expect(flat.up.y).toBeCloseTo(1, 5); expect(slope.up.dot(new THREE.Vector3(-0.6, 1, 0.3).normalize())).toBeGreaterThan(0.999); expect(crest.up.y).toBeCloseTo(1, 5);
  expect(slope.y).toBeLessThan(flat.y); expect(crest.y).toBeLessThan(flat.y - 0.2); expect(crest.y).toBeGreaterThan(flat.y - 1);
});

test('no rock with a collision circle is buried', () => {
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  for (const world of [village, generateWorld('town', 10), generateWorld('alpine', 5)]) createRocks(world).parts.forEach(({ group: { children: [mesh] } }, variant) => {
    const own = world.rocks.filter((s) => s.variant === variant), at = mesh.geometry.attributes.position, { full, simple } = mesh.geometry.userData.ranges; expect(own.length).toBe(mesh.count); expect(simple[1]).toBeLessThan(full[1] * 0.4);
    // In full, and in its simple shape.
    for (const [first, count] of [full, simple]) own.forEach((s, i) => { mesh.getMatrixAt(i, m); let shown = -9; for (let k = first; k < first + count; k++) { v.fromBufferAttribute(at, k).applyMatrix4(m); shown = Math.max(shown, v.y - world.field.heightAt(v.x, v.z)); } if (shown < s.scale * 0.2) expect(shown, `rock ${i}`).toBeGreaterThan(s.scale * 0.2); });
  });
});

describe('the map that the sea reads', () => {
  // A round island 10 m wide in a square of 40 m: the shore is a circle, so every distance is known.
  const n = 81, size = 40, at = (i) => (i / (n - 1) - 0.5) * size, heights = Float32Array.from({ length: n * n }, (_, k) => 10 - Math.hypot(at(k % n), at(Math.floor(k / n)))), map = createGroundMap(heights, n, size), read = (i, j, c) => THREE.DataUtils.fromHalfFloat(map.image.data[(j * n + i) * 4 + c]);
  test('it holds the heights', () => { expect(read(40, 40, 0)).toBeCloseTo(10, 1); expect(read(0, 40, 0)).toBeCloseTo(-10, 1); });
  test('it holds the distance to the shore, negative on land', () => { for (const [i, j] of [[40, 5], [70, 40], [62, 62], [50, 44]]) expect(read(i, j, 1), `${i}, ${j}`).toBeCloseTo(Math.hypot(at(i), at(j)) - 10, 0); });
});

test('the panorama of clouds closes around the horizon, and none is cut off above', () => {
  const channels = heapChannels(), cover = channels[3], { width: w, height: h } = HEAPS, column = (x) => Array.from({ length: h }, (_, y) => cover[y * w + ((x + w) % w)]);
  const steps = Array.from({ length: w }, (_, x) => { const a = column(x - 1), b = column(x); return a.reduce((sum, v, y) => sum + Math.abs(v - b[y]), 0); });
  expect(column(0).some((v) => v > 0.9)).toBe(true); // a cloud does stand on the seam
  expect(steps[0]).toBeLessThan([...steps].sort((a, b) => a - b)[Math.floor(w * 0.99)]);
  expect(cover.slice((h - 2) * w).every((v) => v === 0)).toBe(true);
  const share = cover.reduce((sum, v) => sum + v, 0) / cover.length; expect(share).toBeGreaterThan(0.1); expect(share).toBeLessThan(0.4);
  expect(channels.every((c) => c.every((v) => v >= -1 && v <= 1))).toBe(true);
});

describe('shapes with a simple version', () => {
  const build = (shape, places = [[0, 0, 0]]) => { const kit = new Kit(); for (const p of places) kit.add(shape, 'wood', p, [1, 1, 1], '#fff'); return kit.build().children; };
  /** The corners of the triangles that are drawn at the moment, three by three. */
  const drawn = ({ geometry: g }) => { const { start, count } = g.drawRange; return Array.from({ length: count }, (_, i) => { const v = g.index.getX(start + i); return new THREE.Vector3().fromBufferAttribute(g.attributes.position, v).sub(new THREE.Vector3().fromBufferAttribute(g.attributes.bevel, v).multiplyScalar(0.1)); }); };
  /** The scene as a mesh gets it for the picture, and for the shadows, which three draws with a material of its own. */
  const LOOK = { overrideMaterial: null }, SHADE = { overrideMaterial: { isShadowPassMaterial: true } }, shade = (mesh, sun = new THREE.PerspectiveCamera()) => mesh.onBeforeRender(null, SHADE, sun);
  test('the box is closed and faces outwards, with bevels and without', () => {
    const [mesh] = build('box'), check = (triangles) => {
      const at = drawn(mesh), edges = new Map(), key = (p) => p.toArray().map((x) => x.toFixed(3)).join(); expect(at.length / 3).toBe(triangles);
      for (let i = 0; i < at.length; i += 3) { const [a, b, c] = at.slice(i, i + 3); expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(a.clone().add(b).add(c))).toBeGreaterThan(0); [[a, b], [b, c], [c, a]].forEach((e) => { const k = e.map(key).sort().join('|'); edges.set(k, (edges.get(k) ?? 0) + 1); }); }
      expect([...edges.values()].every((v) => v === 2)).toBe(true);
    };
    check(44); shade(mesh); check(12); mesh.onAfterRender(); check(44);
  });
  for (const shape of ['shingle', 'ball', 'ring']) test(`the simple ${shape} fills the same space with half the triangles or less`, () => {
    const [mesh] = build(shape), full = drawn(mesh); shade(mesh); const simple = drawn(mesh), size = (list) => new THREE.Box3().setFromPoints(list).getSize(new THREE.Vector3()).toArray();
    expect(simple.length).toBeLessThanOrEqual(full.length / 2); const [a, b] = [size(full), size(simple)]; a.forEach((x, i) => expect(Math.abs(b[i] - x)).toBeLessThan(0.13));
  });
  const see = (mesh, camera, x) => { camera.position.set(x, 0, 0); camera.updateMatrixWorld(); mesh.onBeforeRender(null, LOOK, camera); return mesh.geometry.drawRange.count; };
  test('it is drawn far away, and farther away through a long lens', () => {
    const [mesh] = build('box'), wide = new THREE.PerspectiveCamera(62), long = new THREE.PerspectiveCamera(20); wide.updateProjectionMatrix(); long.updateProjectionMatrix();
    expect([see(mesh, wide, 10), see(mesh, wide, 40), see(mesh, long, 40), see(mesh, long, 120), see(mesh, wide, 10)]).toEqual([132, 36, 132, 36, 132]);
    mesh.position.x = 100; mesh.updateMatrixWorld(); expect([see(mesh, wide, 10), see(mesh, wide, 95)]).toEqual([36, 132]);
    // In a world three times as large the distance is, too.
    mesh.position.x = 0; mesh.scale.setScalar(3); mesh.updateMatrixWorld(); expect([see(mesh, wide, 40), see(mesh, wide, 120)]).toEqual([132, 36]);
  });
  test('its shadow is as fine as it looks from the camera, wherever the sun stands', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), camera = new THREE.PerspectiveCamera(90), sun = new THREE.PerspectiveCamera(90), range = () => [mesh.geometry.drawRange.start, mesh.geometry.drawRange.count];
    drawLevels(mesh, [{ far: 0, picture: [0, 30], shadow: [0, 24] }, { far: 20, picture: [30, 6], shadow: [30, 3] }]);
    for (const [from, light, picture, shadow] of [[5, 90, [0, 30], [0, 24]], [60, 2, [30, 6], [30, 3]]]) { sun.position.x = light; sun.updateMatrixWorld(); see(mesh, camera, from); expect(range()).toEqual(picture); mesh.onAfterRender(); shade(mesh, sun); expect(range()).toEqual(shadow); mesh.onAfterRender(); expect(range()).toEqual([0, 30]); }
  });
  test('the clock of the shaders runs on without a skip, whatever the time of the game', () => {
    // One game after the other in the same page. The second begins a moment before its clock reaches 20 hours, the third half an hour before a multiple of 10.
    for (const start of [0, 71999.99, 1.8e9 - 1800, 1.8e9 + 35000]) for (let s = 0, last = clock(start) - 30; s < 36000; s += 30) { const now = clock(start + s); expect(now - last).toBeCloseTo(30, 5); expect(Math.abs(now)).toBeLessThan(72000); last = now; }
    // Whoever joins a game sees the same waves, whatever ran in that page before.
    clock(5); const joined = clock(1.8e9 + 120); for (let s = -600; s <= 120; s += 30) clock(1.8e9 + 36000 + s); clock(7); expect(clock(1.8e9 + 120)).toBe(joined); expect(clock(5)).toBe(5);
  });
  test('it is whole again between two pictures, so a ray hits what heightAt and waterAt tell', () => {
    const { mesh, map } = createGround(village), river = createRiverGeometry(village), stream = new THREE.Mesh(river, new THREE.MeshBasicMaterial()), camera = new THREE.PerspectiveCamera(60), ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0)); map.dispose(); drawSimply(stream, river.userData.ranges, 30);
    camera.position.set(0, 300, 0); camera.updateMatrixWorld(); const meshes = [...mesh.children, stream], hit = (on, x, z) => { ray.ray.origin.set(x, 90, z); return ray.intersectObjects(on)[0].point.y; }, spots = [[-27.13621, -40.4546], [31, 12.3], [-8.7, 22.1]], wet = village.river.points[20];
    for (const o of meshes) { o.updateMatrixWorld(); o.onBeforeRender(null, LOOK, camera); } const far = spots.map(([x, z]) => hit(mesh.children, x, z)); for (const o of meshes) o.onAfterRender();
    spots.forEach(([x, z]) => expect(hit(mesh.children, x, z)).toBeCloseTo(village.field.heightAt(x, z), 4)); expect(hit([stream], wet.x, wet.z)).toBeCloseTo(village.field.waterAt(wet.x, wet.z), 1); expect(far.some((y, i) => Math.abs(y - village.field.heightAt(...spots[i])) > 0.01)).toBe(true);
    // A mesh that gets another shape, as the river of the next world, has nothing left of the first.
    const next = new THREE.BoxGeometry(); stream.geometry = next; river.setDrawRange(0, 7); stream.onBeforeRender(null, LOOK, camera); stream.onAfterRender(); expect(river.drawRange).toEqual({ start: 0, count: 7 }); expect(next.drawRange.count).toBeGreaterThan(7);
  });
  test('every tree is drawn once, in full or simply by its own distance', () => {
    const m = new THREE.Matrix4(), color = new THREE.Color();
    for (const [name, { grow }] of Object.entries(SPECIES)) for (const [part, g] of Object.entries(grow(stream(1, name)))) {
      const { full, simple } = g.userData.ranges, trees = new THREE.InstancedMesh(g, undefined, 3), what = `${name} ${part}`; expect(simple[1], what).toBeGreaterThan(100); expect(simple[1], what).toBeLessThan(full[1] * 0.55); expect(Math.max(full[0] + full[1], simple[0] + simple[1]), what).toBe(g.index.count);
      [0, 40, 300].forEach((x, i) => { trees.setMatrixAt(i, m.identity().setPosition(x, 0, 0)); trees.setColorAt(i, color.setRGB(x, 0, 0)); });
      const { group, update } = byDistance(trees, g.userData.ranges, 20), range = () => [g.drawRange.start, g.drawRange.count];
      const seen = () => group.children.map((mesh) => { mesh.onBeforeRender(null, LOOK); const now = range(); mesh.onAfterRender(); expect(range()).toEqual(full); mesh.onBeforeRender(null, SHADE); expect(range()).toEqual(simple); mesh.onAfterRender(); expect(range()).toEqual(full); return [now, Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, m); mesh.getColorAt(i, color); expect(color.r).toBe(m.elements[12]); return m.elements[12]; })]; });
      expect(seen()).toEqual([[full, [0, 40, 300]], [simple, []]]); update({ x: 5, y: 0, z: 0 }, 1); expect(seen()).toEqual([[full, [0]], [simple, [40, 300]]]);
      update({ x: 5, y: 0, z: 0 }, 2); expect(seen()).toEqual([[full, [0, 40]], [simple, [300]]]); update({ x: 310, y: 0, z: 0 }, 1); expect(seen()).toEqual([[full, [300]], [simple, [0, 40]]]);
      // Just inside the border it stays as it was, or it would flicker.
      update({ x: 280.5, y: 0, z: 0 }, 1); expect(seen()[0][1]).toEqual([300]); update({ x: 279, y: 0, z: 0 }, 1); expect(seen()[0][1]).toEqual([]); update({ x: 280.5, y: 0, z: 0 }, 1); expect(seen()[0][1]).toEqual([]); update({ x: 282, y: 0, z: 0 }, 1); expect(seen()[0][1]).toEqual([300]);
    }
  });
  test('the crown of a tree is the same size in its simple version', () => {
    for (const [name, { grow }] of Object.entries(SPECIES)) {
      const { leaves: g } = grow(stream(1, name)), { full, simple } = g.userData.ranges, look = ([first, count]) => { const at = Array.from({ length: count }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, g.index.getX(first + i))), box = new THREE.Box3().setFromPoints(at); let area = 0; for (let i = 0; i < count; i += 3) area += at[i + 1].clone().sub(at[i]).cross(at[i + 2].clone().sub(at[i])).length() / 2; return [...box.min.toArray(), ...box.max.toArray(), area]; };
      const [a, b] = [look(full), look(simple)]; for (let i = 0; i < 6; i++) expect(Math.abs(a[i] - b[i]), name).toBeLessThan(0.12); expect(b[6] / a[6], name).toBeGreaterThan(0.95); expect(b[6] / a[6], name).toBeLessThan(1.001);
    }
  });
  test('a paved path is split into squares of the map, and a stone far away is only its face', () => {
    const { children } = createPaving(village); expect(children.length).toBeGreaterThan(4);
    for (const mesh of children) { const { index, attributes: { position: p, normal } } = mesh.geometry, { count } = mesh.geometry.drawRange; expect(index.count - count).toBeGreaterThan(0); expect(index.count - count).toBeLessThan(count * 0.25); expect(mesh.geometry.boundingSphere.radius).toBeLessThan(32); for (let i = count; i < index.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, index.getX(i + k))); expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0); } expect(normal.array.every(Number.isFinite)).toBe(true); }
  });
  test('many parts are split into squares of the map, and each is drawn once', () => {
    const places = Array.from({ length: 2400 }, (_, i) => [(i % 60) * 2 - 60, 0, Math.floor(i / 60) * 2 - 40]), meshes = build('box', places), m = new THREE.Matrix4(), seen = new Set();
    expect(meshes.length).toBeGreaterThan(8); expect(meshes.length).toBeLessThan(20); expect(build('box', places.slice(0, 200))).toHaveLength(1);
    for (const mesh of meshes) { expect(mesh.geometry.attributes.floorY.count).toBe(mesh.count); expect(mesh.boundingSphere.radius).toBeLessThan(30); for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); seen.add(`${m.elements[12]},${m.elements[14]}`); } }
    expect(seen.size).toBe(2400); expect(meshes.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(2400);
  });
  test('every part of a door turns with it, in a town of any size', () => {
    const kit = new Kit(), m = new THREE.Matrix4(); for (let i = 0; i < 200; i++) kit.hinge([(i % 20) * 9, 0, Math.floor(i / 20) * 9], () => { for (let k = 0; k < 8; k++) kit.add('ball', 'metal', [0.4 + k * 0.05, k * 0.3, 0], [0.1, 0.1, 0.1], '#777777'); });
    const { children } = kit.build(), read = () => children.flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, m); return [m.elements[12], m.elements[14]]; })), before = read(), door = 137, x = (door % 20) * 9, z = Math.floor(door / 20) * 9;
    expect(before).toHaveLength(1600); expect(1600 * children[0].geometry.index.count, 'enough to be split if it were no door').toBeGreaterThan(75000);
    kit.swing(kit.hinges[door], Math.PI / 2); const after = read(), turned = before.flatMap(([x0, z0], i) => (Math.hypot(after[i][0] - x0, after[i][1] - z0) > 0.01 ? [i] : [])); expect(turned).toHaveLength(8);
    for (const i of turned) { expect(before[i][1]).toBe(z); expect(after[i][0]).toBeCloseTo(x, 4); expect(after[i][1]).toBeCloseTo(z - (before[i][0] - x), 4); }
  });
  test('the ground is drawn in squares that cover it once, at every level of detail and without cracks between them', () => {
    const world = generateWorld('town', 12), { mesh, map } = createGround(world), { cells, resolution: n, heights, path } = world.field, camera = new THREE.PerspectiveCamera(), counts = []; map.dispose(); expect(mesh.children).toHaveLength(16);
    const border = (p, q) => [(k) => k % n === 0, (k) => k % n === n - 1, (k) => k < n, (k) => k >= n * (n - 1)].some((on) => on(p) && on(q));
    // Through a long lens, from two distances, and from beside the island, where each square has a level of its own.
    for (const [from, lens, off] of [[[0, 0, 0], 10, 0], [[0, 100, 0], 70, 0.08], [[0, 500, 0], 90, 0.2], [[150, 5, 0], 90, 0.2]]) {
      camera.position.set(...from); camera.fov = lens; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); const sides = new Map(); let area = 0, count = 0, turned = 0, shaded = 0, unshaded = -9, most = 0, lost = 0;
      for (const square of mesh.children) {
        const { geometry: g } = square, index = g.index.array; square.onBeforeRender(null, LOOK, camera); shade(square); const dry = { ...g.drawRange }; square.onBeforeRender(null, LOOK, camera); const { start, count: length } = g.drawRange; expect(dry.start).toBe(start); shaded += dry.count / 3; count += length / 3;
        for (let i = start; i < start + length; i += 3) {
          const t = [...index.subarray(i, i + 3)], x = t.map((k) => k % n), z = t.map((k) => Math.floor(k / n)), twice = (z[1] - z[0]) * (x[2] - x[0]) - (x[1] - x[0]) * (z[2] - z[0]); area += twice / 2; if (twice <= 0) turned++;
          for (const [p, q] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const key = p < q ? p * n * n + q : q * n * n + p; sides.set(key, (sides.get(key) ?? 0) + 1); }
          if (i >= start + dry.count) unshaded = Math.max(unshaded, ...t.map((k) => heights[k])); if (i % 999 === 0) expect(g.boundingSphere.distanceToPoint(new THREE.Vector3().fromBufferAttribute(g.attributes.position, t[0]))).toBeLessThan(0.01);
          // How far the grid points under a large piece lie from it, and what it loses of a path.
          for (let gz = Math.min(...z); gz <= Math.max(...z); gz++) for (let gx = Math.min(...x); gx <= Math.max(...x); gx++) {
            const u = ((gx - x[0]) * (z[2] - z[0]) - (x[2] - x[0]) * (gz - z[0])) / -twice, v = ((x[1] - x[0]) * (gz - z[0]) - (gx - x[0]) * (z[1] - z[0])) / -twice; if (u < 0 || v < 0 || u + v > 1) continue;
            const read = (list) => list[t[0]] + (list[t[1]] - list[t[0]]) * u + (list[t[2]] - list[t[0]]) * v - list[gz * n + gx]; if (heights[gz * n + gx] > -3) most = Math.max(most, Math.abs(read(heights))); lost = Math.max(lost, Math.abs(read(path)));
          }
        }
        square.geometry.setDrawRange(0, 0);
      }
      // Every side has a triangle on both sides of it, except along the edge of the map.
      expect(turned).toBe(0); expect(area).toBe(cells * cells); expect([...sides.values()].filter((k) => k > 2)).toEqual([]); const open = [...sides].filter(([, k]) => k === 1).map(([key]) => [Math.floor(key / (n * n)), key % (n * n)]); expect(open.every(([p, q]) => border(p, q))).toBe(true);
      // Large pieces lie no farther from the ground than they may, but for a little where a fan replaces two triangles. Only the floor of the sea is left out of the shadows.
      expect(most, `from ${from}`).toBeLessThanOrEqual(off * 1.6 + 1e-6); expect(lost).toBeLessThanOrEqual(off ? 0.35 : 1e-6); expect(unshaded).toBeLessThanOrEqual(-1); expect(shaded).toBeLessThan(count); counts.push(count);
    }
    expect(counts[0]).toBeLessThan(cells * cells * 1.3); expect(counts[1]).toBeLessThan(counts[0] * 0.7); expect(counts[2]).toBeLessThan(counts[0] * 0.4);
  });
});

describe('buildings', () => {
  for (const kind of ['house', 'town', 'tower']) test(`a ${kind} is detailed and has only finite parts`, () => {
    for (let seed = 0; seed < 12; seed++) {
      const kit = partsOf(planBuilding(seed, { kind }));
      expect(kit.count).toBeGreaterThan(700);
      kit.build().traverse((o) => o.isInstancedMesh && expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true));
    }
  });
  test('every style builds', () => { for (const style of Object.keys(STYLES)) expect(partsOf(planBuilding(3, { kind: 'house', style })).count).toBeGreaterThan(700); });
});

test('what lies behind the rest is drawn after it: ground, horizon, sky', () => {
  // Their shaders are the dearest, so they colour only what stays visible.
  const air = createAtmosphere(), { mesh, map } = createGround(village), far = createHorizon(air, 1), sky = createSky(air), order = (list) => new Set(list.map((o) => o.renderOrder)); map.dispose();
  expect([order(mesh.children), order(far.group.children), order([sky.mesh])]).toEqual([new Set([1]), new Set([2]), new Set([3])]); expect(sky.mesh.material.depthWrite).toBe(false); far.dispose(); sky.dispose();
});

describe('petals and leaves in the wind', () => {
  test('they fly over the ground and the sea, and never through a house', () => {
    for (const world of [village, generateWorld('town', 31), generateWorld('alpine', 7), generateWorld('volcanic', 3)]) {
      const ways = driftOf(world); expect(ways.length, world.recipe).toBeGreaterThan(1000); expect(driftOf(world)).toEqual(ways); let under = 0;
      for (const w of ways) {
        let low = Infinity;
        for (let k = 0; k <= 80; k++) { const t = k / 80, x = w.x + WIND.x * 20 * t, z = w.z + WIND.z * 20 * t; low = Math.min(low, w.y + w.fall * t + w.lift * 4 * t * (1 - t) - Math.max(0, world.field.heightAt(x, z))); if (world.buildings.some((b) => insideBuilding(b, x, z, 0.6))) throw new Error(`${world.recipe}: a leaf flies through a house at ${x}, ${z}`); }
        if (low < 0) under++;
      }
      // At the brink of a cliff a few dip into the ground for a moment, where nobody sees them.
      expect(under / ways.length, world.recipe).toBeLessThan(0.02);
    }
  });
  test('there are none in the usual wind, and more the stronger it blows', () => {
    const { mesh, update } = createDrift(village), count = (wind) => { update(wind); return mesh.visible ? mesh.geometry.instanceCount : 0; }, all = driftOf(village).length * 6;
    expect([0, 1, 2, 3, 9].map(count)).toEqual([0, 0, Math.round(all / 2), all, all]);
  });
});
