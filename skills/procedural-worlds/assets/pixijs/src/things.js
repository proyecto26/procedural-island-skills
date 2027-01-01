// The things of an island as objects of PixiJS 3D, each kept in step with its object in the engine. Every one has `o`, the object, and `sync(visible, everything)`, which brings it to this moment.
import * as THREE from 'three/webgpu';
import { BatchedMesh3D, Geometry3D, Matrix4, Mesh3D, RenderPassBit, Skeleton } from '@pixi/3d';
import { createKeeper } from '@ports/keep.js';
import { kindOf, mayCast, puffsOf, rangesOf, sameRange, waterOf } from '@ports/objects.js';
import { hasEdges } from './materials.js';
import { attributeOf, endless, everywhere, numbersOf } from './shapes.js';

/**
 * `sight` is what the eye sees, as a frustum, and `near` the ball around what it looks at that has sharp shadows. `taking` tells whether the shadows of the whole island are taken with this
 * picture. `cull` says who leaves out the copies that are out of sight, 'gpu' or 'cpu', and `mirror` how good the sea mirrors.
 */
export function createThings(view3d, { camera, shapes, materials, atmosphere, sight, near, taking, cull, mirror }) {
  const { root } = view3d, { keep, dispose: clear } = createKeeper((thing) => thing.destroy()), added = (thing) => root.addChild(keep(thing));

  function place(mesh, o) {
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); o.matrixWorld.decompose(p, q, s);
    mesh.position.set(p.x, p.y, p.z); mesh.quaternion.set(q.x, q.y, q.z, q.w); mesh.scale.set(s.x, s.y, s.z);
  }
  /** What is there once. Where its shadow takes a simpler shape, that is a mesh of its own. */
  function one(o) {
    const it = materials.of(o.material, o.geometry); let last = rangesOf(o, camera);
    const add = (range, castShadow) => {
      const mesh = new Mesh3D({ geometry: shapes.of(o.geometry, range), material: it.material, castShadow, receiveShadow: true }); place(mesh, o);
      // Said once more: a material with a shadow of its own throws it for each of its meshes, until the mesh itself is told not to.
      mesh.castShadow = castShadow; return added(mesh);
    };
    const mesh = add(last.picture, o.castShadow && !last.shadow), dark = o.castShadow && last.shadow ? add(last.shadow, true) : null; dark?.disablePass('opaque');
    return { o, mesh, sync(visible) {
      mesh.visible = visible; if (dark) dark.visible = visible && o.castShadow; else mesh.castShadow = o.castShadow; if (!visible) return;
      const now = rangesOf(o, camera); it.drawn = true;
      if (!sameRange(now.picture, last.picture)) mesh.geometry = shapes.of(o.geometry, now.picture);
      if (dark && !sameRange(now.shadow, last.shadow)) dark.geometry = shapes.of(o.geometry, now.shadow);
      last = now;
    } };
  }

  /** A mesh with a skeleton of PixiJS 3D. Its bones have no parents, and the engine places each. */
  function whale(o) {
    const { bones, boneInverses } = o.skeleton, n = bones.length; o.material.bends = true;
    const skeleton = keep(new Skeleton({ parent: new Int16Array(n).fill(-1), joints: Int16Array.from({ length: n }, (_, i) => i), inverseBindMatrices: Float32Array.from(boneInverses.flatMap((m) => m.elements)) }));
    const it = materials.of(o.material, o.geometry), mesh = added(new Mesh3D({ geometry: endless(shapes.of(o.geometry)), material: it.material, skeleton, castShadow: true, receiveShadow: true }));
    const ball = new THREE.Sphere(), from = new THREE.Vector3(); let seen = true;
    /** Whether its shadow falls where shadows are sharp. */
    const shadesNear = () => {
      const { x, y, z } = atmosphere.sunDirection, flat = Math.hypot(x, z) || 1, reach = near.radius + ball.radius; from.subVectors(ball.center, near.center);
      return Math.abs(from.x * z - from.z * x) / flat < reach && Math.abs(from.y * flat - (y * (from.x * x + from.z * z)) / flat) < reach;
    };
    return { o, mesh, sync(visible, everything) {
      // PixiJS cannot tell where the bones have taken it, so it is asked here whether the eye or the sun sees it. It has more corners than the ground.
      ball.copy(o.boundingSphere).applyMatrix4(o.matrixWorld); const inSight = everything || sight.intersectsSphere(ball), shades = everything || shadesNear();
      mesh.visible = visible && (inSight || shades); if (!mesh.visible) return;
      if (seen !== inSight) { seen = inSight; if (seen) mesh.enablePass('opaque'); else mesh.disablePass('opaque'); }
      // What swims about is left out of the shadows of the whole island: those are only taken now and then.
      it.drawn = true; mesh.castShadow = !taking() && shades; bones.forEach(({ position: p, quaternion: q }, i) => skeleton.setLocalTRS(i, p.x, p.y, p.z, q.x, q.y, q.z, q.w));
    } };
  }

  /** Smoke, flames and spray: every copy has its own four corners, and the surface of the engine places them in the world. The spray, which is `wet`, is drawn with the water. */
  function puffs(o, wet = false) {
    const { geometry: g } = o, n = g.instanceCount, corners = g.attributes.position.count, each = Object.entries(g.attributes), flat = new THREE.BufferGeometry(), index = [];
    const fill = ({ array, itemSize: k, isInstancedBufferAttribute: own }, data) => {
      for (let i = 0; i < n; i++) for (let c = 0; c < corners; c++) for (let d = 0; d < k; d++) data[(i * corners + c) * k + d] = array[(own ? i : c) * k + d];
      return data;
    };
    for (const [name, a] of each) flat.setAttribute(name, new THREE.BufferAttribute(fill(a, new Float32Array(n * corners * a.itemSize)), a.itemSize));
    for (let i = 0; i < n; i++) for (const c of g.index.array) index.push(i * corners + c);
    flat.setIndex(index); flat.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * corners * 3).fill(0.577), 3));
    const attributes = Object.fromEntries(Object.entries(flat.attributes).map(([name, a]) => [attributeOf(name), numbersOf(a.array, a.itemSize)]));
    // `sighted` is for bake/extract.js: its shape turns to the camera.
    const it = materials.of({ ...puffsOf(o), transparent: true, sighted: true }, flat, { overWater: wet }), geometry = new Geometry3D({ attributes, indices: new Uint32Array(index), bounds3D: everywhere(), dynamic: wet }); keep({ destroy: () => geometry.destroy(true) });
    Object.assign(it.material.state, { blendMode: o.material.blending === THREE.AdditiveBlending ? 'add' : 'normal', culling: false, ...(wet && { depthMask: false }) });
    const mesh = added(new Mesh3D({ geometry, material: it.material, castShadow: false, renderOrder: o.renderOrder })); if (wet) mesh.disablePass('transparent');
    const live = each.filter(([, a]) => a.isInstancedBufferAttribute), versions = live.map(([, a]) => a.version);
    return { o, mesh, sync(visible) {
      mesh.visible = visible; if (!visible) return; it.drawn = true;
      live.forEach(([name, a], i) => { if (a.version === versions[i]) return; versions[i] = a.version; const { buffer } = attributes[attributeOf(name)]; fill(a, buffer.data); buffer.update(); });
    } };
  }

  /** Petals and leaves in the air: as many slots of a batch as there may be, each with its own way. Made when the wind first blows harder, as they have no shape before. */
  function petals(o) {
    let batch = null, it = null, shown = 0;
    function make() {
      const g = o.geometry, own = Object.entries(g.attributes).filter(([, a]) => a.isInstancedBufferAttribute), size = own[0][1].count, shape = new THREE.BufferGeometry(), unit = new Matrix4();
      for (const n of ['position', 'normal']) shape.setAttribute(n, g.attributes[n]); shape.setIndex(g.index); const geometry = endless(shapes.of(shape));
      it = materials.of(o.material, g, { instance: Object.fromEntries(own.map(([n, a]) => [n, a.itemSize])) });
      batch = keep(new BatchedMesh3D({ size, cull: 'off', instanceData: Object.fromEntries(own.map(([n]) => [n, { value: [0, 0, 0, 0], type: 'vec4<f32>' }])) }));
      for (let i = 0; i < size; i++) {
        batch.setGeometryAt(i, geometry); batch.setMaterialAt(i, it.material); batch.setMatrixAt(i, unit); batch.setPassesAt(i, RenderPassBit.OPAQUE); batch.setVisibleAt(i, false);
        for (const [n, { array, itemSize: k }] of own) batch.setInstanceDataAt(i, n, array[i * k], array[i * k + 1], array[i * k + 2], k > 3 ? array[i * k + 3] : 0);
      }
      root.addChild(batch);
    }
    return { o, sync(visible) {
      const wanted = visible ? o.geometry.instanceCount : 0; if (wanted && !batch) make(); if (!batch) return;
      batch.visible = wanted > 0; if (wanted) it.drawn = true;
      for (; shown < wanted; shown++) batch.setVisibleAt(shown, true); while (shown > wanted) batch.setVisibleAt(--shown, false);
    } };
  }

  /** Sea or river: the code of the engine in a material of PixiJS 3D, with its shadows. */
  function water(o, view) {
    const { geometry, source, known } = waterOf(o, view, mirror), it = materials.of(Object.assign(source, { transparent: true }), geometry, { known, overWater: true }); it.material.state.depthMask = true;
    let last = rangesOf(o, camera).picture; const mesh = added(new Mesh3D({ geometry: shapes.of(geometry, last), material: it.material, castShadow: false, renderOrder: o.renderOrder })); mesh.disablePass('transparent');
    return { o, mesh, sync() { it.drawn = true; const now = rangesOf(o, camera).picture; if (!sameRange(now, last)) mesh.geometry = shapes.of(geometry, last = now); } };
  }

  /** Copies of one shape, from the slot `first` of a batch on. `shadow` says that the batch is for the shadows alone: it takes a simpler shape then. */
  function copies(o, batch, first, shadow) {
    const { material: source } = o, size = o.instanceMatrix.count, edges = shadow && hasEdges(source, o.geometry), it = edges ? materials.casterOf(source) : materials.of(source, o.geometry, { copies: true });
    const bit = shadow ? RenderPassBit.SHADOW : source.transparent ? RenderPassBit.TRANSPARENT : RenderPassBit.OPAQUE, { data, stride, offset } = batch.matrices, moved = new THREE.Matrix4(), still = o.matrixWorld.equals(moved);
    let version = -1, colors = -1, shown = 0, shape = null, drawn = null, last = null; for (let i = 0; i < size; i++) { batch.setMaterialAt(first + i, it.material); batch.setVisibleAt(first + i, false); }
    function reshape() {
      const { picture, shadow: dark } = rangesOf(o, camera), range = (shadow && dark) || picture; if (o.geometry === drawn && sameRange(range, last)) return;
      const next = shapes.of(o.geometry, range); drawn = o.geometry; last = range; if (next === shape) return;
      for (let i = 0; i < size; i++) { batch.setGeometryAt(first + i, next); if (!shape) batch.setPassesAt(first + i, bit); } shape = next;
    }
    function move() {
      if (o.instanceMatrix.version === version) return; version = o.instanceMatrix.version; const { array } = o.instanceMatrix;
      for (let i = 0; i < size; i++) { const to = offset + (first + i) * stride; if (still) for (let c = 0; c < 16; c++) data[to + c] = array[i * 16 + c]; else moved.fromArray(array, i * 16).premultiply(o.matrixWorld).toArray(data, to); }
      batch.matrices.update(first, size);
    }
    function paint() {
      const now = o.instanceColor?.version ?? 0; if (now === colors) return; colors = now; const c = o.instanceColor?.array, floor = o.geometry.attributes.floorY?.array, width = materials.widthOf(source);
      for (let i = 0; i < size; i++) if (edges) batch.setInstanceDataAt(first + i, 'tint', width, 0, 0, 0); else batch.setInstanceDataAt(first + i, 'tint', c ? c[i * 3] : 1, c ? c[i * 3 + 1] : 1, c ? c[i * 3 + 2] : 1, floor?.[i] ?? 0);
    }
    return { o, get shown() { return shown; }, sync(visible) {
      const count = visible && (!shadow || o.castShadow) ? o.count : 0; if (!count && !shown && shape) return; if (count) it.drawn = true;
      reshape(); move(); paint();
      for (; shown < count; shown++) batch.setVisibleAt(first + shown, true); while (shown > count) batch.setVisibleAt(first + --shown, false);
    } };
  }
  /** A batch for some of the copies. It rests while none of them is shown, as PixiJS looks at every copy of a batch in every pass, also at the hidden ones. */
  function batchOf(list, shadow) {
    const size = list.reduce((n, o) => n + o.instanceMatrix.count, 0); if (!size) return null;
    const batch = keep(new BatchedMesh3D({ size, cull, instanceData: { tint: { value: [1, 1, 1, 0], type: 'vec4<f32>' } } })); let first = 0;
    const parts = list.map((o) => { const part = copies(o, batch, first, shadow); first += o.instanceMatrix.count; return part; });
    root.addChild(batch); return { parts, rest() { batch.visible = parts.some((part) => part.shown); } };
  }

  const MAKE = { whale, petals, puffs: (o) => puffs(o), one };
  return {
    /** Takes back all that was made, as the things of a world go with it. */
    clear,
    /** Gives the thing for an object of the engine, or nothing if there is nothing to draw or if it belongs into a batch. */
    of(o) { return MAKE[kindOf(o)]?.(o); },
    /** The spray of a whale, which is there before the first drop flies. */
    spray: (o) => puffs(o, true), water,
    /**
     * The batches for all copies. Those that throw a shadow are there twice: once for the picture, and once for the shadow alone. What covers the ground is most of them and none of it shows
     * from afar, so it has a batch of its own, which then rests.
     */
    batchesOf(list) {
      const covers = (o) => String(o.material.key).startsWith('cover');
      return [batchOf(list.filter((o) => !covers(o)), false), batchOf(list.filter(covers), false), batchOf(list.filter(mayCast), true)].filter(Boolean);
    },
  };
}
