import * as THREE from 'three';
import { stream } from '../core/random.js';
import { HEAD, TREES } from '../world/recipes.js';
import { cards, leafMaterial } from './leaves.js';
import { byDistance } from './simple.js';
import { surface } from './surfaces.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;

/** Tapered tubes for a list of branches, each a list of { p, r } points. uv: once around, and metres along. */
function tubes(branches) {
  const position = [], normal = [], uv = [], index = []; let thick = 0;
  // Thick ones first: the simple version of a tree has only those.
  for (const line of branches.sort((a, b) => b[0].r - a[0].r)) {
    const sides = line[0].r > 0.09 ? 10 : line[0].r > 0.035 ? 6 : 4, wide = sides + 1, first = position.length / 3; let along = 0;
    line.forEach(({ p, r }, i) => {
      if (i) along += p.distanceTo(line[i - 1].p);
      const dir = (line[i + 1]?.p ?? p).clone().sub(line[i - 1]?.p ?? p).normalize(), a = V(0.31, 0.2, 0.93).cross(dir).normalize(), b = dir.clone().cross(a);
      for (let s = 0; s <= sides; s++) { const t = (s / sides) * TAU, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); position.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); normal.push(n.x, n.y, n.z); uv.push(s / sides, along); }
      if (i) for (let s = 0; s < sides; s++) { const c = first + (i - 1) * wide + s; index.push(c, c + 1, c + wide, c + 1, c + wide + 1, c + wide); }
    });
    if (line[0].r > 0.05) thick = index.length;
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, k] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, k));
  g.setAttribute('bevel', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 4), 4));
  g.userData.ranges = { full: [0, index.length], simple: [0, thick] };
  return g.setIndex(index);
}

/** Roots that spread from the foot of a trunk of radius `wide` and dive into the ground. */
const roots = (r, wide, count = 5) => Array.from({ length: count }, (_, i) => { const a = ((i + r.around(0.25)) / count) * TAU, at = (d, y) => V(Math.cos(a) * d * wide, y, Math.sin(a) * d * wide); return [{ p: at(0.3, wide * 2.2), r: wide * 0.55 }, { p: at(1.2, wide * 0.65), r: wide * 0.50 }, { p: at(2.3, 0.02), r: wide * 0.34 }, { p: at(3.6, -wide * 0.8), r: wide * 0.16 }]; });

/** The middle of the crown, a little low, from where its normals point. */
const middle = (twigs, drop) => { const c = twigs.reduce((s, t) => s.add(t.p), V(0, 0, 0)).divideScalar(twigs.length); c.y -= drop; return c; };

/** A trunk that forks into limbs, branches and twigs. Up to HEAD it stays inside the circle that a player bumps into; there the limbs leave it and climb. `lift` pulls growth up; `hang` lets strands of that many twigs fall from the ends. */
function broadleaf(r, { trunk, size: [smallest] }, { height, spread, lift = 0.05, limbs = 5, sprig, sprigs = 13, hang = 0 }) {
  const branches = [], twigs = [], thick = height * 0.036;
  const grow = (from, dir, length, radius, depth) => {
    const line = [{ p: from, r: radius * (depth ? 1 : 1.35) }], end = radius * 0.62, parts = depth ? 4 : 5; let q = from; const d = dir.clone();
    for (let i = 1; i <= parts; i++) {
      const wide = radius + (end - radius) * (i / parts); d.add(V(r.around(0.22), lift + r.around(0.08), r.around(0.22))).normalize(); if (depth === 1 && d.y < 0.3) d.setY(0.3).normalize();
      q = q.clone().addScaledVector(d, length / parts);
      if (!depth) { const inside = Math.min(1, (trunk - wide) / Math.hypot(q.x, q.z)); q.set(q.x * inside, from.y + (length * i) / parts, q.z * inside); }
      line.push({ p: q, r: wide });
    }
    branches.push(line);
    if (depth >= 2) for (let i = 0; i < (depth === 3 ? sprigs : sprigs / 2); i++) {
      const at = line[r.int(depth === 3 ? 1 : 2, 4)].p, out = d.clone().add(V(r.around(1), r.range(-0.35, 0.75), r.around(1))).normalize();
      if (!hang || i % 3 === 0) twigs.push({ p: at, dir: out, size: sprig * r.range(0.75, 1.2), roll: r.range(0, TAU) });
      if (hang && depth === 3 && i < 4) { let p = at.clone().add(V(r.around(0.25), 0, r.around(0.25))); const sway = V(out.x * 0.16, 0, out.z * 0.16); for (let k = 0, n = r.int(hang - 2, hang + 1); k < n && p.y > 0.7; k++) { const down = V(r.around(0.15), -1, r.around(0.15)).add(sway).normalize(); twigs.push({ p, dir: down, size: sprig * r.range(0.8, 1.05), roll: r.range(0, TAU) }); p = p.clone().addScaledVector(down, sprig * 0.62); } }
    }
    if (depth === 3) return;
    const count = depth ? 3 : limbs, turn = r.range(0, TAU);
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * TAU + r.around(0.35), tilt = spread * r.range(0.65, 1.25);
      grow(line[depth ? 4 - (i % 2) : r.int(4, 5)].p, d.clone().multiplyScalar(Math.cos(tilt)).add(V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.sin(tilt))).normalize(), (depth ? length : height * 0.36) * r.range(0.62, 0.84), end * 0.78, depth + 1);
    }
  };
  // The lowest limbs leave after four of its five parts, 0.1 m above HEAD: half their thickness hangs below their middle.
  grow(V(0, -0.2, 0), V(r.around(0.12), 1, r.around(0.12)).normalize(), (HEAD / smallest + 0.1 + 0.2) * 1.25, thick, 0);
  return { wood: tubes([...branches, ...roots(r, thick)]), leaves: cards(twigs, middle(twigs, height * 0.1), { bend: hang ? 0.03 : 0.2 }) };
}

/** One slender stem to the top, with thin branches that climb from it and droop at their ends. */
function slender(r, { height, sprig }) {
  const thick = height * 0.017, lean = V(r.around(0.5), 0, r.around(0.5)), stem = Array.from({ length: 11 }, (_, i) => { const t = i / 10; return { p: V(lean.x * t * t + r.around(0.05), t * height - 0.2, lean.z * t * t + r.around(0.05)), r: thick * (1.12 - t) + 0.008 }; }), branches = [stem], twigs = [];
  for (let i = 0; i < 34; i++) {
    const t = 0.26 + 0.72 * (i / 33), a = i * 2.4 + r.around(0.3), at = stem[Math.floor(t * 10)].p.clone().lerp(stem[Math.min(10, Math.floor(t * 10) + 1)].p, (t * 10) % 1), length = height * 0.25 * (1.05 - t) + 0.35, line = [{ p: at, r: thick * 0.34 * (1.2 - t) + 0.006 }], d = V(Math.cos(a), 1.0, Math.sin(a)).normalize(); let p = at;
    for (let k = 1; k <= 4; k++) { d.add(V(r.around(0.15), -0.34 * (k / 4), r.around(0.15))).normalize(); p = p.clone().addScaledVector(d, length / 4); line.push({ p, r: line[0].r * (1 - k * 0.2) }); for (let n = 0; n < (k > 1 ? 4 : 1); n++) twigs.push({ p, dir: d.clone().add(V(r.around(0.9), r.range(-0.9, 0.25), r.around(0.9))).normalize(), size: sprig * r.range(0.75, 1.2), roll: r.range(0, TAU) }); }
    branches.push(line);
  }
  return { wood: tubes([...branches, ...roots(r, thick, 4)]), leaves: cards(twigs, middle(twigs, height * 0.08)) };
}

function conifer(r, { height }) {
  const thick = height * 0.022, branches = [[0, 0.25, 0.5, 0.75, 1].map((t) => ({ p: V(r.around(0.05), t * height - 0.2, r.around(0.05)), r: thick * (1.05 - t) + 0.01 }))], twigs = [], whorls = 25;
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1), y = height * (0.12 + t * 0.86), reach = height * 0.24 * (1 - t) ** 0.8 * r.range(0.86, 1.1) + 0.24, count = Math.round(9 - t * 4);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + w * 1.3 + r.around(0.25), dir = V(Math.cos(a), 0.16 - (1 - t) * 0.40 + r.around(0.1) + t * 0.55, Math.sin(a)).normalize(), l = reach * r.range(0.8, 1.15), p = V(0, y + r.around(0.1), 0);
      if (l > 0.7) branches.push([{ p, r: 0.03 }, { p: p.clone().addScaledVector(dir, l * 0.8), r: 0.008 }]);
      // A long branch carries a flat spray on each side of a middle one.
      for (const [turn, from, size] of l > 1.1 ? [[0, 0.22, 0.86], [0.42, 0.30, 0.62], [-0.42, 0.30, 0.62]] : [[0, 0.1, 1]]) twigs.push({ p: p.clone().addScaledVector(dir, l * from), dir: dir.clone().applyAxisAngle(V(0, 1, 0), turn), size: l * size, roll: r.around(0.35) });
    }
  }
  return { wood: tubes([...branches, ...roots(r, thick, 4)]), leaves: cards(twigs, V(0, height * 0.32, 0), { bend: 0.16, dark: 0.42 }) };
}

/** A round bush: twigs that start inside a dome and end on it. */
function shrub(r) {
  const twigs = [], a0 = r.range(0, TAU);
  for (let i = 0; i < 120; i++) {
    const a = i * 2.39996, up = 1 - ((i + 0.5) / 120) * 1.06, flat = Math.sqrt(Math.max(0, 1 - up * up)), lump = 1 + 0.16 * Math.sin(a * 2 + a0) + 0.12 * Math.sin(up * 5 + a0 * 2), dir = V(Math.cos(a) * flat, up * 0.85 + 0.1, Math.sin(a) * flat);
    twigs.push({ p: dir.clone().multiply(V(0.86, 0.72, 0.86)).multiplyScalar(lump * r.range(0.35, 0.72)).add(V(0, 0.22, 0)), dir: dir.clone().add(V(r.around(0.5), r.around(0.4), r.around(0.5))).normalize(), size: r.range(0.36, 0.56), roll: r.range(0, TAU) });
  }
  return { leaves: cards(twigs, V(0, 0.1, 0)), blooms: cards(twigs.filter((_, i) => i % 4 === 1).map((t) => ({ ...t, p: t.p.clone().addScaledVector(t.dir, 0.24), size: 0.34 })), V(0, 0.1, 0), { dark: 0.7 }) };
}

/** How each species grows and looks. Where it grows, how large, and how thick its trunk is for a player is in TREES, in recipes.js. */
export const SPECIES = {
  oak: { grow: (r) => broadleaf(r, TREES.oak, { height: 6.6, spread: 0.74, sprig: 0.98 }), leaves: 'oak', leaf: ['#6f8f38', '#5d8133', '#7f973f'], wood: 'bark', bark: '#75604e' },
  maple: { grow: (r) => broadleaf(r, TREES.maple, { height: 6, spread: 0.62, lift: 0.08, sprig: 0.92 }), leaves: 'maple', leaf: ['#d0682f', '#dc8f33', '#b8432b'], wood: 'bark', bark: '#6d5b4d' },
  birch: { grow: (r) => slender(r, { height: 7.8, sprig: 0.72 }), leaves: 'birch', leaf: ['#93a845', '#a8b04a', '#83a044'], wood: 'birch', bark: '#d9d4c8' },
  willow: { grow: (r) => broadleaf(r, TREES.willow, { height: 6.2, spread: 0.8, lift: 0.07, sprig: 0.74, sprigs: 8, hang: 6 }), leaves: 'willow', leaf: ['#8fa552', '#9cad5a', '#7f9a4c'], wood: 'bark', bark: '#6f604f' },
  cherry: { grow: (r) => broadleaf(r, TREES.cherry, { height: 4.9, spread: 0.9, lift: 0.03, sprig: 0.78, sprigs: 14 }), leaves: 'blossom', leaf: ['#f4b6bd', '#f8cdd0', '#eba3b0'], wood: 'bark', bark: '#5c4740' },
  pine: { grow: (r) => conifer(r, { height: 8.4 }), leaves: 'needles', leaf: ['#5b8049', '#4e7443', '#68894c'], wood: 'bark', bark: '#6b5442' },
};

const dummy = new THREE.Object3D(), tint = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), lean = new THREE.Quaternion();
/** One mesh for all copies of a plant or stone: spots { x, y, z, angle, scale }, and `up` for one that lies on a slope. `color` returns the tint of a spot. */
export function instanced(geometry, material, spots, color, sink = 0) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  spots.forEach((s, i) => { dummy.position.set(s.x, s.y - sink * s.scale, s.z); dummy.rotation.set(s.tilt ?? 0, s.angle, 0); if (s.up) dummy.quaternion.premultiply(lean.setFromUnitVectors(UP, s.up)); dummy.scale.setScalar(s.scale); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); if (color) mesh.setColorAt(i, color(s, tint)); });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Three shapes of each plant serve every world: a seed only decides where they stand.
const grown = new Map();
function shapes(name, variant, grow) {
  const key = `${name}:${variant}`;
  if (!grown.has(key)) { const parts = grow(stream(variant, name)); for (const g of Object.values(parts)) g.userData.shared = true; grown.set(key, parts); }
  return grown.get(key);
}
export function disposeTrees() { for (const parts of grown.values()) for (const g of Object.values(parts)) g.dispose(); grown.clear(); }

/** The pictures are greyish and crowns shade themselves, so the colours of a species are raised to come out as written. */
const LIGHT = 1.55;
const pick = (list, s) => list[Math.floor(s.angle * 7) % list.length];
const BUSHES = ['#5c7f36', '#6d8c3b', '#4f7434'], BLOOMS = ['#f3eef0', '#e2a3b8', '#eab95a', '#b9a0dc', '#e58a7c'];

export function createTrees(world, uTime) {
  const group = new THREE.Group(), parts = [], add = (kind, look, geometry, spots, color, far) => { const mesh = instanced(geometry, look.material ?? look, spots, color); mesh.customDepthMaterial = look.depth; mesh.name = kind; const part = byDistance(mesh, geometry.userData.ranges, far); parts.push(part); group.add(part.group); };
  for (const [name, spots] of Object.entries(world.trees)) {
    if (!spots.length) continue;
    const spec = SPECIES[name], look = leafMaterial(spec.leaves, uTime);
    for (let variant = 0; variant < 3; variant++) {
      const own = spots.filter((s) => s.variant === variant); if (!own.length) continue;
      const { wood, leaves } = shapes(name, variant, spec.grow);
      add(`${name} wood`, surface(spec.wood), wood, own, (s, c) => c.set(spec.bark).multiplyScalar(s.tint), 22); add(name, look, leaves, own, (s, c) => c.set(pick(spec.leaf, s)).multiplyScalar(s.tint * LIGHT), 28);
    }
  }
  const look = world.bushes.length && leafMaterial('shrub', uTime, { sway: 0.02 }), petals = world.bushes.length && leafMaterial('blossom', uTime, { sway: 0.02 });
  for (let variant = 0; variant < 3; variant++) {
    const own = world.bushes.filter((s) => s.variant === variant), flowering = own.filter((s) => Math.floor(s.angle * 100) % 5 < 2); if (!own.length) continue;
    const { leaves, blooms } = shapes('shrub', variant, shrub);
    add('bush', look, leaves, own, (s, c) => c.set(pick(BUSHES, s)).multiplyScalar(s.tint * LIGHT), 16);
    if (flowering.length) add('bush flowers', petals, blooms, flowering, (s, c) => c.set(pick(BLOOMS, s)), 16);
  }
  return { group, parts };
}
