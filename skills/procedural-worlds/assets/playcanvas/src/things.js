// The things of an island as mesh instances of PlayCanvas, each kept in step with its object in the engine. Every one has `o`, the object, `mesh`, and `sync(visible, least)`, which brings it
// to this moment and says in `seen` and `shades` whether it is drawn in the picture and in the shadows. `least` copies are drawn also where the engine wants none, so that there is a shader for them.
import * as THREE from 'three/webgpu';
import { BUFFER_DYNAMIC, GraphNode, Mat4, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR14, SEMANTIC_ATTR15, SEMANTIC_TEXCOORD5, Skin, SkinInstance, TYPE_FLOAT32, VertexBuffer, VertexFormat } from 'playcanvas';
import { createKeeper } from '@ports/keep.js';
import { idOfPuffs, kindOf, puffsOf, rangesOf, sameRange, waterOf } from '@ports/objects.js';
import { sharesShadow } from './materials.js';
import { formatOf, interleaved } from './shapes.js';

const ALL = [0, Infinity], WIDE = 20, LINES = [SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR14, SEMANTIC_ATTR15, SEMANTIC_TEXCOORD5].map((semantic) => ({ semantic, components: 4, type: TYPE_FLOAT32 }));

/** `first` is the place from which shadows begin: see daylight.js. */
export function createThings(device, { camera, shapes, materials, mirror, first }) {
  const shared = new Map(), { keep, dispose } = createKeeper((undo) => undo()), places = new VertexFormat(device, LINES), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  const meshOf = (...a) => { const mesh = shapes.mesh(...a); keep(() => shapes.free(mesh)); return mesh; };
  /** What throws a shadow, as PlayCanvas asks where it lies. */
  const darkOf = (...a) => Object.assign(meshOf(...a), { castShadows: true, _aabb: first, _updateAabb: false });
  const bufferOf = (format, count) => { const buffer = new VertexBuffer(device, format, count, { usage: BUFFER_DYNAMIC }); keep(() => buffer.destroy()); return { buffer, numbers: new Float32Array(buffer.lock()) }; };
  function nodeOf({ name, matrixWorld }) {
    const node = new GraphNode(name); matrixWorld.decompose(at, turn, size); node.setLocalPosition(at.x, at.y, at.z); node.setLocalRotation(turn.x, turn.y, turn.z, turn.w); node.setLocalScale(size.x, size.y, size.z); return node;
  }

  /** The places of copies, each with its colour and the height of its floor. */
  function fill({ instanceMatrix, instanceColor, geometry }, to) {
    const { array, count } = instanceMatrix, colors = instanceColor?.array, floor = geometry.attributes.floorY?.array;
    for (let i = 0; i < count; i++) { const n = i * WIDE; for (let c = 0; c < 16; c++) to[n + c] = array[i * 16 + c]; for (let c = 0; c < 3; c++) to[n + 16 + c] = colors ? colors[i * 3 + c] : 1; to[n + 19] = floor?.[i] ?? 0; }
  }
  /** Hands the copies of the engine to some meshes, and keeps both alike. */
  function copiesOf(o, meshes) {
    const { buffer, numbers } = bufferOf(places, o.instanceMatrix.count), now = () => o.instanceMatrix.version + (o.instanceColor?.version ?? 0); let version = now();
    fill(o, numbers); buffer.unlock(); for (const mesh of meshes) mesh.setInstancing(buffer);
    return (count) => { if (now() !== version) { version = now(); fill(o, numbers); buffer.unlock(); } for (const mesh of meshes) mesh.instancingCount = count; };
  }
  /** One thing or many copies of it: a mesh for the picture and, if it throws a shadow, another in a simpler shape for that. */
  function solid(o) {
    const copies = Boolean(o.isInstancedMesh), ball = copies ? o : o.geometry; if (!ball.boundingSphere) ball.computeBoundingSphere();
    const material = materials.of(o.material, o.geometry, { copies }), casts = o.castShadow || (copies && o.name.includes('|')), joins = casts && copies && sharesShadow(o), node = nodeOf(o);
    let shape = shapes.of(o.geometry), drawn = o.geometry, last = rangesOf(o, camera);
    const mesh = meshOf(o.name || 'thing', shape, material, last.picture, node), dark = casts && !joins ? darkOf(`${o.name} shadow`, shape, materials.casterOf(o.material, o.geometry, copies), last.shadow ?? last.picture, node) : null;
    const meshes = dark ? [mesh, dark] : [mesh], follow = copies ? copiesOf(o, meshes) : null; if (joins) join(o, shape, last.picture);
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
    if (!shared.has(key)) shared.set(key, sharedShadow(darkOf(`shadow ${key}`, shape, materials.casterOf(o.material, o.geometry, true), range, new GraphNode())));
    shared.get(key).members.push(o);
  }
  function sharedShadow(mesh) {
    const members = [], ball = new THREE.Sphere(), one = new THREE.Sphere(), moved = new THREE.Matrix4(), state = []; let copies = null;
    /** Whether a member has come, gone or moved since the last time. */
    function changed(visible) {
      let is = !state.length;
      members.forEach((o, i) => { const n = visible(o) && o.castShadow ? o.count : 0, version = n ? o.instanceMatrix.version : 0; if (state[i * 2] !== n || state[i * 2 + 1] !== version) { is = true; state[i * 2] = n; state[i * 2 + 1] = version; } });
      return is;
    }
    return { dark: mesh, members, ball, seen: false, sync(visible) {
      if (!changed(visible)) return;
      if (!copies) { copies = bufferOf(places, members.reduce((n, o) => n + o.instanceMatrix.count, 0)); mesh.setInstancing(copies.buffer); }
      let n = 0; ball.makeEmpty();
      for (const [m, o] of members.entries()) {
        if (!state[m * 2]) continue;
        const edge = materials.edgeOf(o.material, o.geometry); if (!o.boundingSphere) o.computeBoundingSphere(); ball.union(one.copy(o.boundingSphere).applyMatrix4(o.matrixWorld));
        for (let i = 0; i < o.count; i++, n++) { moved.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld).toArray(copies.numbers, n * WIDE); copies.numbers[n * WIDE + 16] = edge; }
      }
      this.seen = n > 0; if (!n) return; mesh.instancingCount = n; copies.buffer.unlock();
    } };
  }

  /** A mesh with a skin of PlayCanvas. Its bones are children of the mesh, and the engine places each. */
  function whale(o) {
    const { bones, boneInverses } = o.skeleton, node = nodeOf(o), own = bones.map((_, i) => { const bone = new GraphNode(`whale ${i}`); node.addChild(bone); return bone; });
    const skin = new SkinInstance(new Skin(device, boneInverses.map(({ elements }) => { const m = new Mat4(); m.data.set(elements); return m; }), own.map(({ name }) => name))); keep(() => skin.destroy()); skin.bones = own; skin.rootBone = node;
    const shape = shapes.of(o.geometry), mesh = meshOf('whale', shape, materials.of(o.material, o.geometry), ALL, node), dark = darkOf('whale shadow', shape, materials.casterOf(o.material, o.geometry), ALL, node); mesh.skinInstance = dark.skinInstance = skin;
    // Nothing asks where it lies, and PlayCanvas would reckon that from its bones.
    Object.assign(mesh, { _aabb: first, _updateAabb: false });
    return { o, mesh, dark, moves: true, sync(visible) {
      this.seen = this.shades = visible; if (!visible) return;
      bones.forEach(({ position: p, quaternion: q }, i) => { own[i].setLocalPosition(p.x, p.y, p.z); own[i].setLocalRotation(q.x, q.y, q.z, q.w); });
    } };
  }

  /** One shape many times, each with its own numbers, which the surface of the engine places in the world. */
  function many(o, source, { wet = false, id } = {}) {
    const { geometry } = o, each = Object.entries(geometry.attributes), live = each.filter(([, a]) => a.isInstancedBufferAttribute), count = live[0][1].count, corners = new THREE.BufferGeometry();
    corners.setIndex(geometry.index); for (const [name, a] of each) if (!a.isInstancedBufferAttribute) corners.setAttribute(name, a);
    if (!corners.attributes.normal) corners.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(0.577), 3));
    const mesh = meshOf(o.name, shapes.of(corners), materials.of(source, geometry, { id, placed: true }), ALL, new GraphNode()), { buffer, numbers } = bufferOf(formatOf(device, live), count), now = () => live.reduce((n, [, a]) => n + a.version, 0); let version = now();
    interleaved(live, count, numbers); buffer.unlock(); mesh.setInstancing(buffer);
    return { o, mesh, wet, sync(visible) {
      const n = visible ? geometry.instanceCount : 0; this.seen = n > 0; if (!n) return;
      if (now() !== version) { version = now(); interleaved(live, count, numbers); buffer.unlock(); } mesh.instancingCount = n;
    } };
  }
  /** Smoke, flames and spray. */
  function puffs(o, options) {
    const source = puffsOf(o); source.blend = o.material.blending === THREE.AdditiveBlending ? 'added' : 'over';
    return many(o, source, { ...options, id: idOfPuffs(source, o.geometry) });
  }
  /** Petals and leaves in the air have no shape before the wind first blows harder. `come` is told of their mesh. */
  function petals(o, come) {
    let made = null;
    return {
      o, get mesh() { return made?.mesh; }, get seen() { return Boolean(made?.seen); }, set seen(is) { if (made) made.seen = is; },
      sync(visible) { if (!made && visible && o.geometry.attributes.position && o.geometry.instanceCount) { made = many(o, o.material); come(made); } made?.sync(visible); },
    };
  }
  /** Sea or river: the code of the engine in a material of PlayCanvas, with its shadows. */
  function water(o, view) {
    const { geometry, source, known } = waterOf(o, view, mirror), shape = shapes.of(geometry), range = () => rangesOf(o, camera).picture, mesh = meshOf(o.name, shape, materials.of(source, geometry, { known }), range(), new GraphNode());
    return { o, mesh, wet: true, seen: true, sync() { this.seen = true; shapes.part(mesh, range(), shape); } };
  }

  const MAKE = { whale, petals, puffs: (o) => puffs(o), copies: solid, one: solid };
  return {
    /** Gives the thing for an object of the engine, or nothing if there is nothing to draw. */
    of(o, come) { return MAKE[kindOf(o)]?.(o, come); },
    /** The spray of a whale, which is there before the first drop flies. */
    spray: (o) => puffs(o, { wet: true }), water,
    /** The shadows that many things throw together. */
    shared,
    /** Takes back all that was made, as the things of a world go with it. */
    clear() { shared.clear(); dispose(); },
  };
}
