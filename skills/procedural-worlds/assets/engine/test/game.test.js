import * as THREE from 'three/webgpu';
import { describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { reviveWorld } from '../src/world/generate.js';
import { validateWorld } from '../src/world/validate.js';
import { stream } from '../src/core/random.js';
import { createGround } from '../src/render/ground.js';
import { lampsInSight } from '../src/render/pipeline.js';
import { createAtmosphere, createSky } from '../src/render/sky.js';
import { SHARED } from '../src/render/detail.js';
import { buildWorld, disposeShared } from '../src/world/build.js';
import { pretendPage, village } from './helpers.js';

describe('use in a game', () => {
  const world = village;
  test('heightAt is the ground that is drawn', () => {
    const { mesh } = createGround(world), ray = new THREE.Raycaster(), r = stream(1, 'rays'), down = new THREE.Vector3(0, -1, 0);
    mesh.updateMatrixWorld();
    for (let i = 0; i < 25; i++) { const x = r.around(50), z = r.around(50); ray.set(new THREE.Vector3(x, 200, z), down); expect(world.field.heightAt(x, z)).toBeCloseTo(ray.intersectObject(mesh)[0].point.y, 2); }
  });
  test('a world survives a worker', () => {
    const copy = reviveWorld(structuredClone(world));
    expect(copy.field.heightAt(3, 4)).toBe(world.field.heightAt(3, 4)); expect(validateWorld(copy)).toEqual([]);
  });
  test('generation does not load three', () => {
    const seen = new Set(), visit = (file) => { if (seen.has(file)) return; seen.add(file); for (const [, path] of readFileSync(file, 'utf8').matchAll(/from '([^']+)'/g)) { expect(path, file).toMatch(/^\./); visit(resolve(dirname(file), path)); } };
    visit(resolve(import.meta.dirname, '../src/world/generate.js')); expect(seen.size).toBeGreaterThan(4);
  });
  test('the sky can be freed', () => { const sky = createSky(createAtmosphere()), freed = []; for (const part of [sky.mesh.geometry, sky.mesh.material]) part.addEventListener('dispose', () => freed.push(part)); const scene = new THREE.Scene().add(sky.mesh); sky.dispose(); expect(freed.length).toBe(2); expect(scene.children.length).toBe(0); });
  test('the lamps that light the picture are lit, and only those', () => {
    const camera = new THREE.PerspectiveCamera(50, 1.8, 0.1, 900), lit = (lights) => { camera.updateMatrixWorld(); return lampsInSight(lights, camera, 16).map(([x, , z, reach]) => [x, z, reach]); };
    // Behind the camera, too far to its side, just out of the picture but shining into it, and in the middle.
    expect(lit([{ x: 0, y: 0, z: 30, reach: 7 }, { x: 80, y: 0, z: -20, reach: 7 }, { x: 28, y: 0, z: -20, reach: 7 }, { x: 0, y: 0, z: -40, reach: 6 }])).toEqual([[28, -20, 7], [0, -40, 6]]);
    camera.rotation.y = Math.PI; expect(lit([{ x: 0, y: 0, z: 30, reach: 7 }, { x: 0, y: 0, z: -40, reach: 6 }])).toEqual([[0, 30, 7]]);
    const many = lit(Array.from({ length: 40 }, (_, i) => ({ x: 0, y: 0, z: 10 + i, reach: 7 }))); expect(many.length).toBe(16); expect(many[0][2]).toBe(7); expect(many[15][2]).toBeLessThan(1); expect(lit([])).toEqual([]);
  });
  test('a world that is moved takes everything along, and one that stands still is not worked out again', () => {
    pretendPage();
    try {
      const view = buildWorld(world, { atmosphere: createAtmosphere() }), scene = new THREE.Scene().add(view.root), all = []; view.root.traverse((o) => all.push(o)); expect(all.length).toBeGreaterThan(500);
      const right = () => all.every((o) => o.parent.matrixWorld.clone().multiply(o.matrix).elements.every((x, i) => Math.abs(x - o.matrixWorld.elements[i]) < 1e-6)), work = () => { const spy = vi.spyOn(THREE.Object3D.prototype, 'updateMatrix'); scene.updateMatrixWorld(); const { length } = spy.mock.calls; spy.mockRestore(); return length; };
      scene.updateMatrixWorld(); expect(right()).toBe(true); expect(work()).toBeLessThan(40);
      view.root.position.set(5, 2, -3); view.root.rotation.y = 1; expect(work()).toBeGreaterThan(500); expect(right()).toBe(true); expect(work()).toBeLessThan(40);
      scene.scale.setScalar(2); expect(work()).toBeGreaterThan(500); expect(right()).toBe(true); view.dispose();
    } finally { delete globalThis.document; }
  });
  test('what a game puts into a world stays its own when the world goes', () => {
    pretendPage();
    try {
      const view = buildWorld(world, { atmosphere: createAtmosphere() }), own = new THREE.Mesh(new THREE.BoxGeometry(), Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial())), freed = []; for (const part of [own, own.geometry, ...own.material]) part.addEventListener('dispose', () => freed.push(part.type));
      view.root.add(own); view.dispose(); expect(freed).toEqual([]); expect(own.parent).toBe(null);
    } finally { delete globalThis.document; }
  });
  test('a world without rooms is always seen from outside', () => {
    pretendPage();
    try { const view = buildWorld(world, { atmosphere: createAtmosphere(), rooms: false }); SHARED.uInside.value = 1; view.update(0, new THREE.PerspectiveCamera(), 1); expect(SHARED.uInside.value).toBe(0); view.dispose(); } finally { delete globalThis.document; }
  });
  test('dispose frees what a world owns and keeps what is shared', () => {
    pretendPage();
    try {
      const view = buildWorld(world, { atmosphere: createAtmosphere() }), freed = new Set(), all = new Set(); let twice = 0;
      view.root.traverse((o) => { for (const part of [o.geometry, o.material]) if (part) all.add(part); });
      for (const part of all) part.addEventListener('dispose', () => { if (freed.has(part)) twice++; freed.add(part); });
      view.dispose();
      for (const part of all) expect(freed.has(part), part.name || part.type).toBe(!part.userData.shared);
      expect(freed.size).toBeGreaterThan(20); expect(twice).toBe(0);
      disposeShared();
      for (const part of all) expect(freed.has(part), part.name || part.type).toBe(true);
    } finally { delete globalThis.document; }
  });
});
