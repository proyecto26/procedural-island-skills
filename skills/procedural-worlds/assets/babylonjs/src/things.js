// The things of an island as meshes of Babylon.js, each kept in step with its object in the engine. Every one has `o`, the object, `mesh`, and `sync(visible, least)`, which brings it to
// this moment and says in `seen` and `shades` whether it is drawn in the picture and in the shadows. `least` copies are drawn also where the engine wants none, so that there is a shader for them.
import * as THREE from 'three/webgpu';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Bone } from '@babylonjs/core/Bones/bone.js';
import { Skeleton } from '@babylonjs/core/Bones/skeleton.js';
import { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { createKeeper } from '@ports/keep.js';
import { idOfPuffs, kindOf, puffsOf, rangesOf, sameRange, waterOf } from '@ports/objects.js';
import { sharesShadow } from './materials.js';
import { attributeOf } from './shapes.js';

const { ALPHA_ADD: ADD, ALPHA_LAYER_ACCUMULATE: BLEND } = Constants, ALL = [0, Infinity];

export function createThings(scene, { camera, shapes, materials, samples, mirror }) {
  const engine = scene.getEngine(), shared = new Map(), { keep, dispose } = createKeeper((thing) => thing.dispose(true, false)), meshOf = (...a) => keep(shapes.mesh(...a));

  /** The colours of copies, with the height of their floor as the fourth number. */
  function paint(o, tint) {
    const colors = o.instanceColor?.array, floor = o.geometry.attributes.floorY?.array;
    for (let i = 0; i < tint.length / 4; i++) { for (let c = 0; c < 3; c++) tint[i * 4 + c] = colors ? colors[i * 3 + c] : 1; tint[i * 4 + 3] = floor?.[i] ?? 0; }
  }
  /** Hands the copies of the engine to some meshes, and keeps both alike. */
  function copiesOf(o, meshes) {
    const size = o.instanceMatrix.count, tint = new Float32Array(size * 4); let places = o.instanceMatrix.version, colors = o.instanceColor?.version ?? 0;
    paint(o, tint); for (const mesh of meshes) { mesh.thinInstanceSetBuffer('matrix', o.instanceMatrix.array, 16, false); mesh.thinInstanceSetBuffer('aTint', tint, 4, false); }
    return (count) => {
      if (o.instanceMatrix.version !== places) { places = o.instanceMatrix.version; for (const mesh of meshes) { mesh.thinInstanceCount = size; mesh.thinInstanceBufferUpdated('matrix'); } }
      if ((o.instanceColor?.version ?? 0) !== colors) { colors = o.instanceColor.version; paint(o, tint); for (const mesh of meshes) mesh.thinInstanceBufferUpdated('aTint'); }
      for (const mesh of meshes) if (mesh.thinInstanceCount !== count) mesh.thinInstanceCount = count;
    };
  }
  /** One thing or many copies of it: a mesh for the picture and, if it throws a shadow, another in a simpler shape for that. */
  function solid(o) {
    const copies = Boolean(o.isInstancedMesh), ball = copies ? o : o.geometry; if (!ball.boundingSphere) ball.computeBoundingSphere();
    const made = materials.of(o.material, o.geometry, { copies }), casts = o.castShadow || (copies && o.name.includes('|')), joins = casts && copies && sharesShadow(o);
    let shape = shapes.of(o.geometry), drawn = o.geometry, last = rangesOf(o, camera);
    const mesh = meshOf(o.name || 'thing', shape, made.material, last.picture), dark = casts && !joins ? meshOf(`${o.name} shadow`, shape, materials.casterOf(o.material, o.geometry, copies), last.shadow ?? last.picture) : null;
    const meshes = dark ? [mesh, dark] : [mesh], place = Matrix.FromArray(o.matrixWorld.elements), follow = copies ? copiesOf(o, meshes) : null;
    for (const m of meshes) m.freezeWorldMatrix(place); mesh.receiveShadows = o.receiveShadow; if (joins) join(o, shape, last.picture);
    if (made.leaf) { mesh.onBeforeRenderObservable.add(() => engine.setAlphaToCoverage(samples > 1)); mesh.onAfterRenderObservable.add(() => engine.setAlphaToCoverage(false)); }
    return { o, mesh, dark, sync(visible, least) {
      const count = copies ? Math.max(o.count, least) : 1; this.seen = visible && count > 0; this.shades = Boolean(dark) && this.seen && o.castShadow; if (!this.seen) return;
      follow?.(count);
      const now = rangesOf(o, camera), other = o.geometry !== drawn; if (other) { drawn = o.geometry; shape = shapes.of(drawn); for (const m of meshes) shapes.reshape(m, shape); }
      if (other || !sameRange(now.picture, last.picture)) shapes.part(mesh, now.picture, shape);
      if (dark && (other || !sameRange(now.shadow ?? now.picture, last.shadow ?? last.picture))) shapes.part(dark, now.shadow ?? now.picture, shape);
      last = now;
    } };
  }

  /**
   * Walls, beams, tiles and stones of one shape throw their shadows together, whatever they look like: that halves what the sun has to draw. Each copy brings the width of its round edges
   * in the place of its colour. Put together again whenever a door moves or a room comes into sight.
   */
  function join(o, shape, range) {
    const key = `${o.material.side !== THREE.FrontSide} ${Boolean(o.geometry.attributes.bevel)} ${shapes.numberOf(shape)} ${range}`;
    if (!shared.has(key)) shared.set(key, sharedShadow(meshOf(`shadow ${key}`, shape, materials.casterOf(o.material, o.geometry, true), range)));
    shared.get(key).members.push(o);
  }
  function sharedShadow(mesh) {
    const members = [], ball = new THREE.Sphere(), one = new THREE.Sphere(), moved = new THREE.Matrix4(), state = []; let places = null, edges = null;
    /** Whether a member has come, gone or moved since the last time. */
    function changed(visible) {
      let is = !state.length;
      members.forEach((o, i) => { const n = visible(o) && o.castShadow ? o.count : 0, version = n ? o.instanceMatrix.version : 0; if (state[i * 2] !== n || state[i * 2 + 1] !== version) { is = true; state[i * 2] = n; state[i * 2 + 1] = version; } });
      return is;
    }
    return { mesh, members, ball, seen: false, sync(visible) {
      if (!changed(visible)) return;
      if (!places) {
        const size = members.reduce((n, o) => n + o.instanceMatrix.count, 0); places = new Float32Array(size * 16); edges = new Float32Array(size * 4);
        mesh.thinInstanceSetBuffer('matrix', places, 16, false); mesh.thinInstanceSetBuffer('aTint', edges, 4, false);
      }
      let n = 0; ball.makeEmpty();
      for (const [m, o] of members.entries()) {
        if (!state[m * 2]) continue;
        const edge = materials.edgeOf(o.material, o.geometry); if (!o.boundingSphere) o.computeBoundingSphere(); ball.union(one.copy(o.boundingSphere).applyMatrix4(o.matrixWorld));
        for (let i = 0; i < o.count; i++, n++) { moved.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld).toArray(places, n * 16); edges[n * 4] = edge; }
      }
      this.seen = n > 0; if (!n) return; mesh.thinInstanceCount = n; mesh.thinInstanceBufferUpdated('matrix'); mesh.thinInstanceBufferUpdated('aTint');
    } };
  }

  /** A mesh with a skeleton of Babylon.js. Its bones have no parents, and the engine places each. */
  function whale(o) {
    const skeleton = keep(new Skeleton('whale', 'whale', scene)), { bones, boneInverses } = o.skeleton, own = bones.map((_, i) => new Bone(`whale ${i}`, skeleton, null, null, null, Matrix.FromArray(boneInverses[i].elements).invert()));
    const shape = shapes.of(o.geometry), mesh = meshOf('whale', shape, materials.of(o.material, o.geometry).material, ALL), dark = meshOf('whale shadow', shape, materials.casterOf(o.material, o.geometry), ALL), meshes = [mesh, dark];
    const size = new THREE.Vector3(1, 1, 1), at = new THREE.Matrix4(), to = new Matrix(); for (const m of meshes) { m.skeleton = skeleton; m.numBoneInfluencers = 4; } mesh.receiveShadows = true;
    return { o, mesh, dark, moves: true, sync(visible) {
      this.seen = this.shades = visible; if (!visible) return;
      bones.forEach(({ position, quaternion }, i) => { Matrix.FromArrayToRef(at.compose(position, quaternion, size).elements, 0, to); own[i].updateMatrix(to, false, true); });
    } };
  }

  /** One shape many times, each with its own numbers, which the surface of the engine places in the world. */
  function many(o, source, { wet = false, lit = false, id } = {}) {
    const { geometry } = o, each = Object.entries(geometry.attributes), live = each.filter(([, a]) => a.isInstancedBufferAttribute), size = live[0][1].count, corners = new THREE.BufferGeometry();
    corners.setIndex(geometry.index); for (const [name, a] of each) if (!a.isInstancedBufferAttribute) corners.setAttribute(name, a);
    if (!corners.attributes.normal) corners.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(0.577), 3));
    const mesh = meshOf(o.name, shapes.of(corners), materials.of(source, geometry, { id }).material, ALL), places = new Float32Array(size * 16), versions = live.map(([, a]) => a.version);
    const unit = new THREE.Matrix4(); for (let i = 0; i < size; i++) unit.toArray(places, i * 16);
    mesh.alphaIndex = o.renderOrder; mesh.receiveShadows = lit; mesh.thinInstanceSetBuffer('matrix', places, 16, true); for (const [name, a] of live) mesh.thinInstanceSetBuffer(attributeOf(name), a.array, a.itemSize, false);
    return { o, mesh, wet, sync(visible) {
      const n = visible ? geometry.instanceCount : 0; this.seen = n > 0; if (!n) return;
      live.forEach(([name, a], i) => { if (a.version !== versions[i]) { versions[i] = a.version; mesh.thinInstanceBufferUpdated(attributeOf(name)); } });
      if (mesh.thinInstanceCount !== n) mesh.thinInstanceCount = n;
    } };
  }
  /** Smoke, flames and spray. */
  function puffs(o, options) {
    const source = puffsOf(o);
    source.blend = o.material.blending === THREE.AdditiveBlending ? ADD : BLEND;
    return many(o, source, { ...options, id: idOfPuffs(source, o.geometry) });
  }
  /** Petals and leaves in the air have no shape before the wind first blows harder. */
  function petals(o) {
    let made = null;
    return {
      o, get mesh() { return made?.mesh; }, get seen() { return Boolean(made?.seen); }, set seen(is) { if (made) made.seen = is; },
      sync(visible) { if (!made && visible && o.geometry.attributes.position && o.geometry.instanceCount) made = many(o, o.material, { lit: true }); made?.sync(visible); },
    };
  }
  /** Sea or river: the code of the engine in a material of Babylon.js, with its shadows. */
  function water(o, view) {
    const { geometry, source, known } = waterOf(o, view, mirror), shape = shapes.of(geometry), range = () => rangesOf(o, camera).picture, mesh = meshOf(o.name, shape, materials.of(source, geometry, { known }).material, range());
    mesh.alphaIndex = o.renderOrder; return { o, mesh, wet: true, seen: true, sync() { this.seen = true; shapes.part(mesh, range(), shape); } };
  }

  const MAKE = { whale, petals, puffs, copies: solid, one: solid };
  return {
    /** Gives the thing for an object of the engine, or nothing if there is nothing to draw. */
    of(o) { return MAKE[kindOf(o)]?.(o); },
    /** The spray of a whale, which is there before the first drop flies. */
    spray: (o) => puffs(o, { wet: true }), water,
    /** The shadows that many things throw together. */
    shared,
    /** Takes back all that was made, as the things of a world go with it. */
    clear() { shared.clear(); dispose(); },
  };
}
