import * as THREE from 'three/webgpu';
import { drawSimply, withSimple } from '../render/simple.js';
import { readsUv, surface } from '../render/surfaces.js';

/**
 * A unit box whose edges are rounded in the shader by a fixed width, whatever its size. Starts from BoxGeometry,
 * whose faces keep their own corners, and fills the gaps that open when `bevel` pulls each face in from its edges:
 * a strip between two faces, and a triangle where three meet. Normals stay those of the faces, so gaps shade round.
 */
function bevelBox() {
  const g = new THREE.BoxGeometry(), at = g.attributes.position, facing = g.attributes.normal, bevel = new Float32Array(at.count * 4), corners = new Map();
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i); n.fromBufferAttribute(facing, i);
    bevel.set([n.x ? 0 : Math.sign(p.x), n.y ? 0 : Math.sign(p.y), n.z ? 0 : Math.sign(p.z), 1], i * 4);
    const key = p.toArray().map(Math.sign).join(), axis = n.x ? 0 : n.y ? 1 : 2;
    if (!corners.has(key)) corners.set(key, { sign: p.toArray().map(Math.sign), of: [] });
    corners.get(key).of[axis] = i;
  }
  const index = [...g.index.array];
  // Clockwise or not is settled by the face normals, which all point outwards.
  const pulled = (i) => new THREE.Vector3().fromBufferAttribute(at, i).sub(new THREE.Vector3().fromArray(bevel, i * 4).multiplyScalar(0.2));
  const fill = (...t) => {
    const [a, b, c] = t.map(pulled), out = t.reduce((sum, i) => sum.add(n.fromBufferAttribute(facing, i)), new THREE.Vector3());
    index.push(...(b.sub(a).cross(c.sub(a)).dot(out) > 0 ? t : t.reverse()));
  };
  for (const { sign, of } of corners.values()) {
    fill(...of);
    sign.forEach((s, axis) => {
      if (s > 0) return;
      const end = corners.get(sign.map((v, i) => (i === axis ? 1 : v)).join()).of, [u, v] = [0, 1, 2].filter((i) => i !== axis);
      fill(of[u], of[v], end[u]); fill(of[v], end[v], end[u]);
    });
  }
  g.deleteAttribute('uv'); g.clearGroups(); g.setIndex(index);
  return g.setAttribute('bevel', new THREE.BufferAttribute(bevel, 4));
}

/** A profile [radius, height] turned around the y axis. `soft`: how far cloth bulges away from the round. */
function turnedShape(profile, sides = 18, soft = 0) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), sides), p = g.attributes.position;
  if (soft) { for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + soft * (Math.sin(a * 3 + p.getY(i) * 5) + Math.sin(a * 5 - p.getY(i) * 3) * 0.6); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); }
  g.deleteAttribute('uv'); return g;
}
/** A box with sharp edges, for the same shader as bevelBox. */
function plainBox() {
  const g = new THREE.BoxGeometry(); g.deleteAttribute('uv'); g.clearGroups();
  return g.setAttribute('bevel', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), 4));
}
/** A roof tile lying flat: x across, z down the slope. Arched, with a round lower end and a lip. Only what can be seen. */
function tile(cols) {
  const position = [], index = [], lie = (u) => 0.5 * Math.cos(u * 2.7) - 0.02, end = (u) => 0.2 + 0.3 * Math.sqrt(Math.max(0, 1 - (u * 2) ** 2));
  const strip = (rows) => { const n = position.length / 3, wide = rows[0].length; for (const row of rows) for (const p of row) position.push(...p); for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < wide - 1; c++) { const k = n + r * wide + c; index.push(k, k + wide, k + 1, k + 1, k + wide, k + wide + 1); } };
  const us = Array.from({ length: cols + 1 }, (_, i) => i / cols - 0.5);
  strip([us.map((u) => [u, lie(u) - 0.25, -0.5]), us.map((u) => [u, lie(u), 0.1]), us.map((u) => [u, lie(u), end(u)])]);
  strip([us.map((u) => [u, lie(u), end(u)]), us.map((u) => [u, lie(u) - 0.45, end(u)])]);
  if (cols > 2) for (const s of [-0.5, 0.5]) { const side = [[s, lie(s), s < 0 ? -0.5 : 0.2], [s, lie(s), s < 0 ? 0.2 : -0.5]]; strip([side, side.map(([x, y, z]) => [x, y - 0.45, z])]); }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index);
}
const extruded = (points, curve = 1) => new THREE.ExtrudeGeometry(points, { depth: 1, bevelEnabled: false, curveSegments: curve });

const PROTOS = {
  box: bevelBox,
  shingle: () => tile(4),
  /** A gable: base 1 on y = 0, apex at y = 1. */
  gable: () => extruded(new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)])).translate(0, 0, -0.5),
  cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  cone: () => new THREE.ConeGeometry(0.5, 1, 14),
  ball: () => new THREE.SphereGeometry(0.5, 12, 8),
  /** Hanging cloth, 1 wide and 1 long down from y = 0, with folds that deepen towards its hem. */
  sheet() {
    const g = new THREE.PlaneGeometry(1, 1, 14, 6).translate(0, -0.5, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = -p.getY(i); p.setZ(i, (Math.sin(x * 15 + y) * 0.32 + Math.sin(x * 6.3 + 1) * 0.4) * (0.15 + y) + y * y * 0.7); }
    g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
  },
  /** A flower or a berry: a ball seen from afar. */
  bud: () => new THREE.IcosahedronGeometry(0.5, 0),
  /** Vessels, 1 wide and 1 high, with their middle at y = 0. */
  jar: () => turnedShape([[0, -0.5], [0.27, -0.5], [0.4, -0.34], [0.485, -0.12], [0.47, 0.06], [0.36, 0.24], [0.25, 0.33], [0.235, 0.4], [0.3, 0.5], [0.25, 0.49], [0.19, 0.38], [0, 0.34]]),
  bowl: () => turnedShape([[0, -0.5], [0.2, -0.5], [0.22, -0.42], [0.37, -0.2], [0.47, 0.18], [0.5, 0.5], [0.46, 0.48], [0.42, 0.2], [0.3, -0.12], [0, -0.26]]),
  sack: () => turnedShape([[0, -0.5], [0.38, -0.49], [0.49, -0.36], [0.5, -0.14], [0.42, 0.1], [0.24, 0.29], [0.13, 0.37], [0.15, 0.42], [0.25, 0.5], [0.12, 0.46], [0, 0.43]], 14, 0.06),
  barrel: () => new THREE.LatheGeometry([[0, -0.5], [0.4, -0.5], [0.455, -0.3], [0.485, -0.1], [0.485, 0.1], [0.455, 0.3], [0.4, 0.5], [0.4, 0.47], [0, 0.47]].map(([x, y]) => new THREE.Vector2(x, y)), 16),
  ring: () => new THREE.TorusGeometry(0.44, 0.06, 6, 20),
  /** Half a pipe along x, with its back up: for ridges, and the lids of chests. */
  cap: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
  leaf() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.28, 0.45, 0.06, 0, 0.5, -0.04, 0.28, 0.45, 0.06, 0, 1, 0.1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]).computeVertexNormals();
    return g;
  },
};
/** What stands for the shapes with the most corners in shadows and far away. */
const SIMPLE = { box: plainBox, shingle: () => tile(2), ball: () => new THREE.SphereGeometry(0.5, 7, 5), ring: () => new THREE.TorusGeometry(0.44, 0.06, 4, 10) };
const protos = new Map();
function proto(name) {
  if (!protos.has(name)) {
    const [g, simple] = [PROTOS[name], SIMPLE[name]].map((make) => {
      const g = make?.(); if (g && !g.attributes.normal) g.computeVertexNormals();
      return g?.attributes.bevel ? g : g?.setAttribute('bevel', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
    });
    if (simple) withSimple(g, simple);
    g.userData.shared = true;
    protos.set(name, g);
  }
  return protos.get(name);
}

/** A set with many corners is split into squares of the map, `SQUARE` metres wide, so that those out of sight need not be drawn. */
const MANY = 75000, SQUARE = 32;
function squares(matrices, corners, whole) {
  const all = matrices.map((_, i) => i), found = new Map(); if (whole || matrices.length * corners < MANY) return [all];
  for (const i of all) { const { 12: x, 14: z } = matrices[i].elements, key = `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`; (found.get(key) ?? found.set(key, []).get(key)).push(i); }
  return found.values();
}

export function disposeShapes() { for (const g of protos.values()) g.dispose(); protos.clear(); }

const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler(), turned = new THREE.Matrix4(), moved = new THREE.Matrix4();

/** Up to 6 mm, in steps of the golden ratio: parts added one after another always get sizes far apart. */
export const odd = (count) => ((count * 0.618034) % 1) * 0.006;

/** Collects thousands of small parts and draws them with one instanced mesh per shape and surface. */
export class Kit {
  frame = new THREE.Matrix4();
  /** Height of the ground under what is being built. Walls and stones are dirtier near it. */
  floor = 0;
  /** Places that give light after dark: { x, y, z, reach }. The pipeline lights the nearest ones. */
  lights = [];
  /** Tops of chimneys, where smoke leaves, and the hearts of open fires. */
  smoke = []; fires = [];
  /** The leaves of doors, each with the { x, y, z } of its axis. `swing` moves them. */
  hinges = [];
  /** Where the glass of the windows on upper floors is collected. See `leaf`. */
  glass = null;
  /** Whether there are rooms behind the doors and windows. If not, windows stay dark and doors shut. */
  open = false;
  #sets = new Map(); #leaf = null;
  count = 0;

  /** A place of the current frame in the axes of the world. */
  place([x, y, z]) { return new THREE.Vector3(x, y, z).applyMatrix4(this.frame); }
  light(at, reach = 7) { const { x, y, z } = this.place(at); this.lights.push({ x, y, z, reach }); }

  /** Runs `draw` with its origin moved to (x, y, z), then turned by ry and rx. Calls nest. */
  at([x, y, z], [ry = 0, rx = 0, rz = 0], draw) {
    const outer = this.frame;
    this.frame = outer.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(euler.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
    draw();
    this.frame = outer;
  }

  /** Parts that `swing` can turn together around the upright axis through a place, or hide. `into` adds to them. */
  leaf(at = [0, 0, 0]) { const { x, y, z } = this.place(at); return { x, y, z, parts: [] }; }
  into(leaf, draw) { const outer = this.#leaf; this.#leaf = leaf; draw(); this.#leaf = outer; return leaf; }
  /** The leaf of a door that hangs at a place. */
  hinge(at, draw) { const leaf = this.leaf(at); this.hinges.push(leaf); this.into(leaf, () => this.at(at, [], draw)); }
  /** Draws a leaf of another kit in this one too. */
  copy({ x, y, z, parts }) {
    const leaf = { x, y, z, parts: parts.map(({ key, set, index }) => { const own = this.#set(key); own.matrices.push(set.matrices[index]); own.colors.push(set.colors[index]); own.floors.push(set.floors[index]); this.count++; return { key, set: own, index: own.matrices.length - 1 }; }) };
    this.hinges.push(leaf); return leaf;
  }
  /** Turns a leaf to `angle`, counted from how it was drawn, or hides it. Works once the kit is built. */
  swing({ x, y, z, parts }, angle, shown = true) {
    if (shown) turned.makeRotationY(angle).setPosition(x, y, z).multiply(moved.makeTranslation(-x, -y, -z)); else turned.makeScale(0, 0, 0);
    for (const { set, index } of parts) { set.mesh.setMatrixAt(index, moved.multiplyMatrices(turned, set.matrices[index])); set.mesh.instanceMatrix.needsUpdate = true; }
  }
  #set(key) { if (!this.#sets.has(key)) this.#sets.set(key, { matrices: [], colors: [], floors: [] }); return this.#sets.get(key); }

  /** Adds a part: centre, size in metres, colour and rotation [x, y, z]. */
  add(shape, surfaceName, [x, y, z], [w, h, d], color, rotation = [0, 0, 0]) {
    const key = `${shape}|${surfaceName}${this.#leaf ? '|leaf' : ''}`;
    // Boxes come out a few millimetres larger. Two faces in one plane would flicker, and hundreds meet at corners and joints.
    const set = this.#set(key), more = shape === 'box' ? odd(this.count) : 0;
    this.#leaf?.parts.push({ key, set, index: set.matrices.length });
    quaternion.setFromEuler(euler.set(...rotation, 'YXZ'));
    set.matrices.push(new THREE.Matrix4().compose(position.set(x, y, z), quaternion, size.set(w + more, h + more, d + more)).premultiply(this.frame));
    set.colors.push(new THREE.Color(color)); set.floors.push(this.floor);
    this.count++;
  }

  /** Turns the parts into meshes. `look` gives the material of a surface: the one that all worlds share, unless a room brings its own. */
  build(look = surface) {
    const group = new THREE.Group();
    for (const [key, set] of this.#sets) {
      const { matrices, colors, floors } = set, [shape, name, leaf] = key.split('|'), shared = proto(shape), { ranges } = shared.userData;
      // The leaves of doors stay together: `swing` finds a part by its number in the whole set.
      for (const own of squares(matrices, ranges?.full[1] ?? shared.index?.count ?? shared.attributes.position.count, Boolean(leaf))) {
        // The corners belong to every world; the list of ground heights is this mesh's own.
        // Numbers that the surface does not read would only have three.js make its shaders again.
        const geometry = new THREE.BufferGeometry(); for (const [part, attribute] of Object.entries(shared.attributes)) if (part !== 'uv' || readsUv(name)) geometry.setAttribute(part, attribute);
        geometry.setIndex(shared.index); geometry.setAttribute('floorY', new THREE.InstancedBufferAttribute(Float32Array.from(own, (i) => floors[i]), 1));
        const mesh = new THREE.InstancedMesh(geometry, look(name), own.length);
        own.forEach((i, k) => (mesh.setMatrixAt(k, matrices[i]), mesh.setColorAt(k, colors[i])));
        mesh.name = key;
        // Tiles lie on boards that throw the same shadow.
        mesh.castShadow = mesh.userData.casts = !['glass', 'pane', 'glow', 'fire', 'wick'].includes(name) && shape !== 'shingle';
        mesh.receiveShadow = true;
        if (ranges) drawSimply(mesh, ranges);
        // Doors move after this, but never further than they are wide.
        if (leaf) { set.mesh = mesh; mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 1.3; }
        group.add(mesh);
      }
    }
    // Only the hinges still need their parts.
    this.#sets.clear();
    return group;
  }
}

const tinted = new THREE.Color();
/** A colour moved a little at random, so no two parts match. */
export function vary(random, color, amount = 0.1) {
  tinted.set(color);
  const k = 1 + random.around(amount);
  return new THREE.Color(tinted.r * k * (1 + random.around(amount * 0.3)), tinted.g * k, tinted.b * k * (1 + random.around(amount * 0.3)));
}
