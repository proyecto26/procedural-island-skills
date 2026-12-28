import * as THREE from 'three';
import { createNoise, stream } from '../core/random.js';
import { insideBuilding } from '../build/plans.js';
import { DETAIL_GLSL, details, SHARED, underClouds } from './detail.js';
import { TURF_GLSL } from './ground.js';
import { leafMaterial, THROUGH, windy } from './leaves.js';
import { byDistance, withSimple } from './simple.js';
import { surface } from './surfaces.js';
import { instanced } from './trees.js';

const CHUNK = 16, TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);

/** A block of stone cut by random planes, which gives flat faces and sharp ridges like broken rock. */
function boulder(r, { detail = 4, cuts = 15, deep = [0.46, 0.7], squash = 0.85 } = {}) {
  const g = new THREE.IcosahedronGeometry(0.8, detail), p = g.attributes.position, v = new THREE.Vector3();
  const planes = Array.from({ length: cuts }, () => ({ n: new THREE.Vector3(r.around(1), r.around(1), r.around(1)).normalize(), d: r.range(...deep) }));
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const c of planes) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over * 0.94); } p.setXYZ(i, v.x * 1.15, v.y * squash, v.z); }
  g.computeVertexNormals();
  return g.setAttribute('bevel', new THREE.BufferAttribute(new Float32Array(p.count * 4), 4));
}

/** Lays a rock on the slope under it, and lowers it until its sides touch the ground all around, but never out of sight: `top` is the highest corner of its shape. */
function bed(field, s, top) {
  const reach = 0.8 * s.scale, sides = Array.from({ length: 8 }, (_, i) => { const x = Math.cos((i / 8) * TAU) * reach, z = Math.sin((i / 8) * TAU) * reach; return { x, z, y: field.heightAt(s.x + x, s.z + z) }; });
  const [gx, gz] = ['x', 'z'].map((axis) => sides.reduce((sum, p) => sum + p.y * p[axis], 0) / (4 * reach * reach)), up = new THREE.Vector3(-gx, 1, -gz).normalize();
  const low = Math.min(...sides.map((p) => p.y - gx * p.x - gz * p.z)), y = Math.max(s.y - 0.48 * s.scale, Math.min(s.y, low + 0.42 * s.scale));
  const tip = top.clone().multiplyScalar(s.scale).applyAxisAngle(UP, s.angle).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, up)), least = field.heightAt(s.x + tip.x, s.z + tip.z) + 0.25 * s.scale - tip.y;
  return { ...s, up, y: Math.max(least, y - 0.2 * s.scale * Math.min(2, 1 / up.y)) };
}

export function createRocks(world) {
  const group = new THREE.Group(), parts = [], { field } = world;
  for (let variant = 0; variant < 3; variant++) {
    const own = world.rocks.filter((s) => s.variant === variant);
    // The river keeps the rocks in it dark.
    if (!own.length) continue;
    const shape = boulder(stream(variant, 'rock')), at = shape.attributes.position, top = new THREE.Vector3(0, -1, 0), v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) if (v.fromBufferAttribute(at, i).y > top.y) top.copy(v);
    const mesh = instanced(withSimple(shape, boulder(stream(variant, 'rock'), { detail: 2 })), surface('stone'), own.map((s) => bed(field, s, top)), (s, c) => c.set(world.ground.rock).multiplyScalar(s.tint * 1.05 * (1 - 0.34 * field.riverAt(s.x, s.z)))), part = byDistance(mesh, shape.userData.ranges, 12);
    mesh.name = part.group.children[1].name = 'rocks'; parts.push(part); group.add(part.group);
  }
  return { group, parts };
}

/** Small stones that the water has rounded, along rivers and on beaches. Only to be seen. */
function pebbles(world) {
  const { field, river, ground, radius } = world, r = stream(world.seed, 'pebbles'), spots = [], add = (x, z, size) => { if (field.pathAt(x, z) < 0.1 && field.slopeAt(x, z) < 1.1) spots.push({ x, y: field.heightAt(x, z), z, angle: r.range(0, TAU), tilt: r.around(0.4), scale: size }); };
  if (river) for (let i = 0; i < river.mouth; i++) { const p = river.points[i]; for (let k = 0; k < 16; k++) { const a = r.range(0, TAU), d = p.half * r.range(0.62, 1.02) + r.range(0, 0.45); add(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.05 + 0.16 * r.next() ** 3); } }
  const { noise } = createNoise(r.next() * 4294967296);
  for (let i = radius * radius * 1.46; i > 0; i--) { const x = r.around(radius * 1.2), z = r.around(radius * 1.2), y = field.heightAt(x, z); if (y > -0.5 && y < 1.1 && noise(x * 0.12, z * 0.12) > 0.12) add(x, z, 0.03 + 0.11 * r.next() ** 3); }
  const shades = [ground.rock, ground.cliff, ground.sand, '#8d7f70', '#6f6a66'], round = (detail) => boulder(stream(1, 'pebble'), { detail, cuts: 5, deep: [0.6, 0.74], squash: 0.55 });
  return { spots, look: surface('stone'), color: (s, c) => c.set(shades[Math.floor(s.angle * 9) % 5]).multiplyScalar(0.75 + (s.angle % 0.5)), shapes: [[0, round(1)], [12, round(0)]], reach: 80 };
}

/** Ferns in the shade of trees, and what cherries and maples have dropped. Only to be seen. */
function createUndergrowth(world, uTime) {
  const { field, trees, buildings } = world, r = stream(world.seed, 'undergrowth'), group = new THREE.Group(), ferns = [], fallen = [];
  const free = (x, z, gap) => field.pathAt(x, z) < 0.05 && field.riverAt(x, z) <= 0 && field.slopeAt(x, z) < 0.7 && !buildings.some((b) => insideBuilding(b, x, z, gap));
  const around = (t, near, far) => { const a = r.range(0, TAU), d = near + (far - near) * Math.sqrt(r.next()), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; return { x, y: field.heightAt(x, z), z, angle: r.range(0, TAU) }; };
  for (const [name, spots] of Object.entries(trees)) for (const t of spots) {
    if (name !== 'cherry') for (let i = r.int(0, 3); i > 0; i--) { const s = around(t, 0.7, 2.4); if (s.y > 1.6 && free(s.x, s.z, 0.6)) ferns.push({ ...s, scale: r.range(0.55, 1.1) }); }
    if (name === 'cherry' || name === 'maple') for (let i = 0; i < 90; i++) { const s = around(t, 0.2, 3.1 * t.scale); if (s.y > 1.2 && field.riverAt(s.x, s.z) <= 0 && !buildings.some((b) => insideBuilding(b, s.x, s.z, 0.2))) fallen.push({ ...s, y: s.y + (field.pathAt(s.x, s.z) > 0.4 ? 0.09 : 0.045), scale: r.range(0.6, 1.2), tilt: r.around(0.5), maple: name === 'maple' }); }
  }
  if (ferns.length) {
    // Fronds arch out of one root.
    const position = [], normal = [], uv = [], color = [], index = [], q = stream(4, 'fern');
    for (let f = 0; f < 10; f++) {
      const a = (f / 10) * TAU + q.around(0.25), long = q.range(0.55, 0.85), rise = q.range(0.5, 0.95), wide = long * 0.19, n = position.length / 3;
      for (let k = 0; k <= 5; k++) for (const s of [-1, 1]) { const t = k / 5, out = long * t * (0.45 + 0.55 * t), y = rise * long * Math.sin(t * 2.3) * 0.85; position.push(Math.cos(a) * out - Math.sin(a) * wide * s, y, Math.sin(a) * out + Math.cos(a) * wide * s); normal.push(Math.cos(a) * 0.3, 0.9, Math.sin(a) * 0.3); uv.push((s + 1) / 2, t); const tone = 0.42 + 0.68 * t; color.push(tone, tone, tone * 0.9); if (k) { const c = n + k * 2; index.push(c - 2, c - 1, c, c - 1, c + 1, c); } }
    }
    const g = new THREE.BufferGeometry(), look = leafMaterial('fern', uTime, { sway: 0.05, flutter: 0.006 }); for (const [name, data, k] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, k)); g.setIndex(index);
    const mesh = instanced(g, look.material, ferns, (s, c) => c.set(['#5f8a35', '#6f9440', '#527c33'][Math.floor(s.angle * 7) % 3])); mesh.customDepthMaterial = look.depth; mesh.name = 'ferns'; group.add(mesh);
  }
  if (fallen.length) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.028, 0, 0, 0, 0.008, -0.04, 0.028, 0, 0, 0, 0.012, 0.045], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)).setIndex([0, 2, 1, 0, 3, 2]);
    const mesh = instanced(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), fallen, (s, c) => c.set(s.maple ? ['#c25a28', '#d88a35', '#a03a24'][Math.floor(s.angle * 7) % 3] : ['#f3c4cb', '#f7dadd', '#e9a9b6'][Math.floor(s.angle * 7) % 3])); mesh.castShadow = false; mesh.name = 'fallen'; group.add(mesh);
  }
  return group;
}

/** Water lilies where a river is wide and slow: round leaves with a slit, and a few flowers. Only to be seen. */
function createLilies({ field, river, seed }) {
  const r = stream(seed, 'lilies'), group = new THREE.Group(), pads = [], flowers = [], points = river?.points ?? [];
  for (let i = 10; i < (river?.mouth ?? 0) - 10; i += 3) {
    const a = points[i], b = points[i + 1], side = r.pick([-1, 1]) / Math.hypot(b.x - a.x, b.z - a.z); if (a.half < 1 || points[i - 5].y - points[i + 5].y > 0.08 || r.chance(0.4)) continue;
    for (let k = r.int(3, 8); k > 0; k--) {
      const d = side * a.half * r.range(0.4, 0.86), x = a.x + (b.z - a.z) * d + r.around(0.7), z = a.z - (b.x - a.x) * d + r.around(0.7), y = field.waterAt(x, z), scale = r.range(0.13, 0.25), angle = r.range(0, TAU);
      if (y === null || y - field.heightAt(x, z) < 0.12 || pads.some((o) => Math.hypot(o.x - x, o.z - z) < (o.scale + scale) * 0.9)) continue;
      pads.push({ x, y: y + 0.025, z, angle, scale }); if (r.chance(0.25)) flowers.push({ x, y: y + 0.03, z, angle, scale: r.range(0.09, 0.13) });
    }
  }
  if (!pads.length) return group;
  const make = (polygons) => { const position = [], color = [], index = []; for (const { points: list, colors } of polygons) { const n = position.length / 3; list.forEach((q, i) => { position.push(...q); color.push(...colors[Math.min(i, colors.length - 1)]); }); for (let i = 1; i < list.length - 1; i++) index.push(n, n + i, n + i + 1); } const g = shape({ position, color }, index); g.computeVertexNormals(); return g; };
  const leaf = { points: [[0, 0, 0], ...Array.from({ length: 14 }, (_, i) => { const a = -(0.22 + (i / 13) * (TAU - 0.44)); return [Math.cos(a), 0.05, Math.sin(a)]; })], colors: [[0.24, 0.33, 0.09], [0.11, 0.20, 0.055]] };
  const petals = [[9, 0.95, 0.30], [7, 0.75, 0.65], [5, 0.42, 0.80]].flatMap(([count, long, up], ring) => Array.from({ length: count }, (_, i) => { const a = -((i + ring * 0.5) / count) * TAU, at = (turn, out, y) => [Math.cos(a + turn) * long * out, y * up, Math.sin(a + turn) * long * out]; return { points: [[0, 0.02, 0], at(0.34, 0.6, 0.5), at(0, 1, 1), at(-0.34, 0.6, 0.5)], colors: ring < 2 ? [[0.80, 0.62, 0.60], [0.78, 0.42, 0.50], [0.72, 0.28, 0.40], [0.78, 0.42, 0.50]] : [[0.85, 0.6, 0.1]] }; }));
  const look = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.45 }); look.onBeforeCompile = underClouds;
  for (const [spots, polygons, name] of [[pads, [leaf], 'lily pads'], [flowers, petals, 'lilies']]) if (spots.length) { const mesh = instanced(make(polygons), look, spots, (s, c) => c.setScalar(0.75 + (s.angle % 0.5))); mesh.name = name; group.add(mesh); }
  return group;
}

const shape = (attributes, index) => { const g = new THREE.BufferGeometry(); for (const [name, data] of Object.entries(attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(attributes.position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); return g.setIndex(index); };

/** A tuft of grass: `count` blades of `parts` bends each. Fewer and wider blades stand for many when far away. */
function tuft(count, parts, wide, { tall = [0.10, 0.27], spread = 0.19, lean = [0.02, 0.12] } = {}) {
  const r = stream(3, 'blades'), position = [], index = [];
  for (let b = 0; b < count; b++) {
    const a = r.range(0, TAU), d = Math.sqrt((b + 0.5) / count) * spread, h = r.range(...tall) * (b % 5 === 0 ? 1.3 : 1), over = r.range(...lean), w = 0.0085 * wide, x = Math.cos(b * 2.4) * d, z = Math.sin(b * 2.4) * d, n = position.length / 3, c = Math.cos(a), s = Math.sin(a);
    for (let k = 0; k <= parts; k++) { const t = k / parts; for (const e of k < parts ? [-1, 1] : [0]) position.push(x + c * w * (1 - t * 0.45) * e - s * over * t * t, h * t, z + s * w * (1 - t * 0.45) * e + c * over * t * t); }
    for (let k = 0; k < parts; k++) { const c0 = n + k * 2; index.push(c0, c0 + 1, c0 + 2); if (k < parts - 1) index.push(c0 + 1, c0 + 3, c0 + 2); }
  }
  return shape({ position }, index);
}

/** Reeds and cattails: long blades and stalks with brown heads. `paint` -1 takes the colour of the grass. */
function reed() {
  const r = stream(6, 'reed'), position = [], paint = [], index = [], push = (pts, c, faces) => { const n = position.length / 3; for (const q of pts) { position.push(...q); paint.push(...c); } for (const f of faces) index.push(n + f); };
  for (let b = 0; b < 12; b++) { const a = r.range(0, TAU), c = Math.cos(a), s = Math.sin(a), d = r.range(0, 0.11), x = Math.cos(b * 2.4) * d, z = Math.sin(b * 2.4) * d, h = r.range(0.4, 0.68), o = r.range(0.05, 0.26), w = 0.0075; push([0, 0.45, 0.8].flatMap((t) => [-1, 1].map((e) => [x + c * w * e - s * o * t ** 2.4, h * t, z + s * w * e + c * o * t ** 2.4])).concat([[x - s * o, h * 0.98, z + c * o]]), [-1, -1, -1], [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]); }
  for (let k = 0; k < 2; k++) { const x = r.around(0.08), z = r.around(0.08), h = r.range(0.62, 0.78), ring = (y, w) => [0, 1, 2, 3].map((i) => [x + Math.cos(i * 1.571) * w, y, z + Math.sin(i * 1.571) * w]), sides = [0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return [i, i + 4, j, j, i + 4, j + 4]; }); push([...ring(0, 0.003), ...ring(h + 0.05, 0.002)], [0.16, 0.19, 0.06], sides); push([...ring(h - 0.10, 0.004), ...ring(h - 0.09, 0.0125)], [0.10, 0.045, 0.018], sides); push([...ring(h - 0.09, 0.0125), ...ring(h, 0.0115)], [0.13, 0.06, 0.024], sides); push([...ring(h, 0.0115), ...ring(h + 0.008, 0.002)], [0.10, 0.045, 0.018], sides); }
  return shape({ position, paint }, index);
}

/** Flowers with open faces, like daisies and poppies, or in spikes, like lavender. `paint` -1 takes the colour of the patch. */
function bloom(spike, far) {
  const position = [], paint = [], index = [], r = stream(5, 'bloom'), push = (pts, c) => { const n = position.length / 3; for (const q of pts) { position.push(...q); paint.push(...c); } for (let i = 1; i < pts.length - 1; i++) index.push(n, n + i, n + i + 1); };
  for (let f = 0; f < (spike ? 5 : 4); f++) {
    const x = r.around(0.17), z = r.around(0.17), h = spike ? r.range(0.24, 0.42) : r.range(0.15, 0.32), s = 0.038 * r.range(0.8, 1.25), tx = r.around(0.3), tz = r.around(0.3); push([[x - 0.004, 0, z], [x + 0.004, 0, z], [x, h, z]], [0.11, 0.17, 0.04]);
    if (far) { const w = spike ? 0.022 : s, y = spike ? h * 0.55 : h, up = spike ? h * 0.5 : 0; for (const [cx, cz] of spike ? [[1, 0], [0, 1]] : [[1, 1]]) push(spike ? [[x - cx * w, y, z - cz * w], [x + cx * w, y, z + cz * w], [x + cx * w * 0.4, y + up, z + cz * w * 0.4], [x - cx * w * 0.4, y + up, z - cz * w * 0.4]] : [[x - w, y, z], [x, y, z - w], [x + w, y, z], [x, y, z + w]], [-1, -1, -1]); continue; }
    for (let k = 0; k < 3; k++) { const a = r.range(0, TAU), y = h * r.range(0.1, 0.5), l = r.range(0.05, 0.09); push([[x, y, z], [x + Math.cos(a - 0.35) * l * 0.6, y + l * 0.35, z + Math.sin(a - 0.35) * l * 0.6], [x + Math.cos(a) * l, y + l * 0.4, z + Math.sin(a) * l], [x + Math.cos(a + 0.35) * l * 0.6, y + l * 0.35, z + Math.sin(a + 0.35) * l * 0.6]], [0.10, 0.18, 0.04]); }
    if (spike) for (let k = 0; k < 14; k++) { const t = k / 13, a = k * 2.4, y = h * (0.52 + t * 0.52), w = 0.021 * (1.1 - t * 0.7); push([[x, y - 0.008, z], [x + Math.cos(a - 0.7) * w, y, z + Math.sin(a - 0.7) * w], [x + Math.cos(a) * w * 1.3, y + 0.016, z + Math.sin(a) * w * 1.3], [x + Math.cos(a + 0.7) * w, y, z + Math.sin(a + 0.7) * w]], [-1, -1, -1]); }
    else {
      const at = (t, d, y) => { const px = Math.cos(t) * d, pz = Math.sin(t) * d; return [x + px, h + y + px * tx + pz * tz, z + pz]; };
      for (let k = 0; k < 9; k++) { const a = k * (TAU / 9); push([at(a, s * 0.2, 0), at(a + 0.27, s * 0.85, 0.006), at(a, s * 1.25, 0.004), at(a - 0.27, s * 0.85, 0.006)], [-1, -1, -1]); }
      push([0, 1, 2, 3, 4, 5].map((k) => at(k * 1.047, s * 0.3, 0.008)), [0.72, 0.42, 0.05]);
    }
  }
  return shape({ position, paint }, index);
}

/** Ground cover in square chunks. The farther a chunk, the simpler and fewer its plants. */
export function createCover(world, uTime) {
  const group = new THREE.Group(), chunks = [], eye = new THREE.Vector3(), { noise } = createNoise(stream(world.seed, 'patches').next() * 4294967296);
  const material = (kind) => {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.8 });
    m.customProgramCacheKey = () => `cover:${kind}`;
    m.onBeforeCompile = (shader) => {
      windy(shader, uTime, kind === 'reed' ? 0.1 : 0.22);
      Object.assign(shader.uniforms, details(), SHARED); shader.uniforms.u_grass = { value: new THREE.Color(world.ground.grass) }; shader.uniforms.u_meadow = { value: new THREE.Color(world.ground.meadow) };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vTurf; uniform vec3 u_grass, u_meadow; ${kind === 'grass' ? '' : 'attribute vec3 paint;'}\n${DETAIL_GLSL}\n${TURF_GLSL}`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vec2 root = instanceMatrix[3].xz; float luck = islandHash(root); vTurf = turf(root, u_grass, u_meadow) * (0.36 + ${kind === 'reed' ? '1.7' : '4.1'} * position.y) * (0.80 + luck * 0.45); vTurf = mix(vTurf, vTurf * vec3(1.35, 1.12, 0.62), smoothstep(0.75, 1.0, fract(luck * 7.1)) * 0.6);
          ${kind === 'grass' ? '' : /* glsl */ `if (paint.r >= 0.0) vTurf = paint;`}
          ${kind === 'daisy' ? /* glsl */ `else { float pick = islandNoise(root * 0.13 + 40.0); vTurf = pick < 0.36 ? vec3(0.80, 0.78, 0.72) : pick < 0.52 ? vec3(0.80, 0.55, 0.06) : pick < 0.68 ? vec3(0.62, 0.055, 0.03) : vec3(0.62, 0.30, 0.42); vTurf *= 0.8 + luck * 0.4; }` : ''}
          ${kind === 'spike' ? /* glsl */ `else { vTurf = mix(vec3(0.24, 0.13, 0.46), vec3(0.50, 0.24, 0.50), smoothstep(0.35, 0.65, islandNoise(root * 0.11 + 9.0))) * (0.75 + luck * 0.5); }` : ''}`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTurf; uniform float uThin;').replace('#include <color_fragment>', 'diffuseColor.rgb = vTurf;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 1.0 - 0.5 * uThin;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);').replace('#include <lights_fragment_end>', THROUGH);
      underClouds(shader);
    };
    return m;
  };
  // Each kind of plant with its shapes from near to far, and the distance where the last of them is gone.
  const kinds = {
    grass: { shapes: [[0, tuft(13, 2, 1)], [13, tuft(7, 1, 1.9)], [34, tuft(3, 1, 4.2, { tall: [0.15, 0.27] })]], reach: 88 },
    reed: { shapes: [[0, reed()]], reach: 120 }, daisy: { shapes: [[0, bloom(false)], [12, bloom(false, true)]], reach: 75 }, spike: { shapes: [[0, bloom(true)], [12, bloom(true, true)]], reach: 75 },
    pebble: pebbles(world),
  };
  const cells = new Map();
  for (const data of [world.grass, world.flowers]) for (let i = 0; i < data.length; i += 5) {
    const [x, y, z, angle, scale] = data.subarray(i, i + 5), kind = data === world.grass ? (scale > 1.4 ? 'reed' : 'grass') : noise(x * 0.06, z * 0.06) > 0.08 ? 'spike' : 'daisy', key = `${kind},${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    (cells.get(key) ?? cells.set(key, []).get(key)).push({ x, y, z, angle, scale });
  }
  for (const s of kinds.pebble.spots) { const key = `pebble,${Math.floor(s.x / CHUNK)},${Math.floor(s.z / CHUNK)}`; (cells.get(key) ?? cells.set(key, []).get(key)).push(s); }
  const looks = Object.fromEntries(Object.entries(kinds).map(([kind, k]) => [kind, k.look ?? material(kind)]));
  for (const [key, spots] of cells) {
    const kind = key.split(',')[0], { shapes, reach, color } = kinds[kind], r = stream(9, key); for (let i = spots.length - 1; i > 0; i--) { const j = r.int(0, i); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const mesh = instanced(shapes[0][1], looks[kind], spots, color, color ? 0.12 : 0.02);
    mesh.castShadow = kind === 'reed'; mesh.name = kind; mesh.computeBoundingSphere(); chunks.push({ mesh, total: spots.length, shapes, reach }); group.add(mesh);
  }
  group.add(createUndergrowth(world, uTime), createLilies(world));
  return {
    group,
    // Shapes that no chunk shows at the moment still have to be freed.
    owned: Object.values(kinds).flatMap((k) => k.shapes.map(([, g]) => g)),
    update(camera, density = 1) {
      group.worldToLocal(camera.getWorldPosition(eye));
      for (const { mesh, total, shapes, reach } of chunks) {
        const s = mesh.boundingSphere, d = Math.max(0, eye.distanceTo(s.center) - s.radius);
        mesh.count = Math.round(total * density * THREE.MathUtils.clamp((reach - d) / (reach * 0.55), 0, 1)); mesh.visible = mesh.count > 0;
        mesh.geometry = shapes.findLast(([from]) => from <= d)[1];
      }
    },
  };
}
