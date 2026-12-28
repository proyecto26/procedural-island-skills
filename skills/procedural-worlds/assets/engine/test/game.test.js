import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { reviveWorld } from '../src/world/generate.js';
import { validateWorld } from '../src/world/validate.js';
import { stream } from '../src/core/random.js';
import { createGround } from '../src/render/ground.js';
import { SHARED } from '../src/render/detail.js';
import { createPipeline } from '../src/render/pipeline.js';
import { createAtmosphere, createSky } from '../src/render/sky.js';
import { buildWorld, disposeShared } from '../src/world/build.js';
import { village } from './helpers.js';

/** A renderer that draws nothing. `step` is called with every scene and camera. */
function blank(step) {
  let target = null, alpha = 0.7; const color = new THREE.Color('#abcdef');
  return { autoClear: true, setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, clear() {}, setRenderTarget(t) { target = t; }, getRenderTarget: () => target, render: step, getClearColor: (c) => c.copy(color), getClearAlpha: () => alpha, setClearColor(c, a = 1) { color.set(c); alpha = a; }, state: { buffers: { stencil: { setTest() {} } } } };
}

describe('use in a game', () => {
  const world = village;
  test('heightAt is the ground that is drawn', () => {
    const { mesh } = createGround(world, { value: 0 }), ray = new THREE.Raycaster(), r = stream(1, 'rays'), down = new THREE.Vector3(0, -1, 0);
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
  test('a pass that fails leaves nothing behind', () => {
    globalThis.devicePixelRatio = 1;
    try {
      let left = Infinity; const renderer = blank(() => { if (!--left) throw new Error('lost'); });
      const pipeline = createPipeline(renderer, { atmosphere: createAtmosphere() }), solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), ghost = solid.clone(), root = new THREE.Group().add(solid, ghost), look = solid.material; solid.castShadow = true; ghost.castShadow = false;
      for (let fail = 1; fail < 40; fail++) {
        pipeline.setWorld({ root }); left = fail; let failed = false;
        try { pipeline.render(root, new THREE.PerspectiveCamera()); } catch (error) { failed = true; expect(error.message).toBe('lost'); }
        expect([renderer.autoClear, renderer.getRenderTarget(), solid.material === look, ghost.visible, SHARED.uThin.value, renderer.getClearColor(new THREE.Color()).getHexString(), renderer.getClearAlpha()], `pass ${fail}`).toEqual([true, null, true, true, 0, 'abcdef', 0.7]);
        if (!failed) { expect(fail).toBeGreaterThan(8); return; }
      }
      throw new Error('never got through a frame');
    } finally { delete globalThis.devicePixelRatio; }
  });
  test('the lamps that light the picture are lit, and only those', () => {
    globalThis.devicePixelRatio = 1;
    try {
      let light; const renderer = blank((mesh) => { if (mesh.material?.uniforms?.uLamps) light = mesh.material.uniforms; }), atmosphere = createAtmosphere({ hour: 22 }), pipeline = createPipeline(renderer, { atmosphere, quality: 'medium' }), camera = new THREE.PerspectiveCamera(50, 1.8, 0.1, 900), root = new THREE.Group();
      const lit = (lights) => { pipeline.setWorld({ root, lights }); camera.updateMatrixWorld(); pipeline.render(root, camera); return light.uLamps.value.slice(0, light.uLit.value).map((v) => [v.x, v.z, v.w]); };
      // Behind the camera, too far to its side, just out of the picture but shining into it, and in the middle.
      expect(lit([{ x: 0, y: 0, z: 30, reach: 7 }, { x: 80, y: 0, z: -20, reach: 7 }, { x: 28, y: 0, z: -20, reach: 7 }, { x: 0, y: 0, z: -40, reach: 6 }])).toEqual([[28, -20, 7], [0, -40, 6]]);
      camera.rotation.y = Math.PI; expect(lit([{ x: 0, y: 0, z: 30, reach: 7 }, { x: 0, y: 0, z: -40, reach: 6 }])).toEqual([[0, 30, 7]]);
      const many = lit(Array.from({ length: 40 }, (_, i) => ({ x: 0, y: 0, z: 10 + i, reach: 7 }))); expect(many.length).toBe(16); expect(many[0][2]).toBe(7); expect(many[15][2]).toBeLessThan(1); expect(lit([])).toEqual([]);
      pipeline.dispose();
    } finally { delete globalThis.devicePixelRatio; }
  });
  test('dispose frees what a world owns and keeps what is shared', () => {
    // Twig pictures need a canvas; a blank one is enough here.
    const paint = new Proxy({}, { get: (_, key) => (key === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
    globalThis.document = { createElement: () => ({ getContext: () => paint }) };
    try {
      const view = buildWorld(world, { atmosphere: createAtmosphere() }), freed = new Set(), all = new Set();
      view.root.traverse((o) => { for (const part of [o.geometry, o.material, o.customDepthMaterial]) if (part) all.add(part); });
      for (const part of all) part.addEventListener('dispose', () => freed.add(part));
      view.dispose();
      for (const part of all) expect(freed.has(part), part.name || part.type).toBe(!part.userData.shared);
      expect(freed.size).toBeGreaterThan(20);
      disposeShared();
      for (const part of all) expect(freed.has(part), part.name || part.type).toBe(true);
    } finally { delete globalThis.document; }
  });
});
