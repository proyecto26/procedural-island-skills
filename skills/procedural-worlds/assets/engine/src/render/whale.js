import * as THREE from 'three';
import { stream } from '../core/random.js';
import { placeOn, whaleAt, whaleEvents } from '../world/whale.js';
import { details, SHARED, underClouds } from './detail.js';
import { createSpray } from './spray.js';
import { SURFACE_GLSL } from './surfaces.js';
import { STIRS } from './water.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils, bell = (x, middle, wide) => Math.exp(-(((x - middle) / wide) ** 2)), step = (v, lo, hi) => smoothstep(v, lo, hi);

/** The body from the side and from above, in metres: behind the snout, its back, its belly, half its width, how high its widest place lies, and how flat it is on top and below (1: an ellipse, less: a box, more: a blade). */
const OUTLINE = [
  [0, 0.16, -0.44, 0.44, -0.16, 0.86], [0.5, 0.24, -0.62, 0.56, -0.24, 0.84], [1, 0.33, -0.84, 0.72, -0.33, 0.82], [1.6, 0.43, -1.05, 0.87, -0.40, 0.82], [2.2, 0.57, -1.21, 1.00, -0.43, 0.84], [2.6, 0.68, -1.30, 1.07, -0.43, 0.87],
  [3.2, 0.82, -1.40, 1.16, -0.40, 0.92], [4, 1.01, -1.47, 1.27, -0.30, 0.96], [5, 1.17, -1.46, 1.33, -0.20, 0.98], [5.6, 1.22, -1.41, 1.31, -0.15, 1], [6.4, 1.20, -1.30, 1.24, -0.10, 1], [7.2, 1.10, -1.13, 1.10, -0.06, 1.02],
  [8, 0.96, -0.93, 0.92, -0.02, 1.05], [9, 0.76, -0.69, 0.66, 0.02, 1.10], [10, 0.57, -0.49, 0.42, 0.03, 1.18], [11, 0.41, -0.34, 0.245, 0.02, 1.25], [11.8, 0.28, -0.24, 0.175, 0.01, 1.2], [12.5, 0.10, -0.09, 0.14, 0, 1],
];
/** How high the line of its mouth lies. It runs almost level and turns down in front of the eye. */
const MOUTH = [[0, -0.10], [0.6, -0.15], [1.2, -0.18], [1.8, -0.23], [2.3, -0.31], [2.7, -0.45], [3.05, -0.66], [3.5, -0.60], [5, -0.12], [12.5, 0.02]];
/** The flippers: metres from the shoulder, how wide they are there, and how far their middle has swept back. */
const FLIPPER = [[0, 0.80, 0], [0.4, 0.92, 0], [1, 1.02, -0.04], [1.7, 1.00, -0.12], [2.4, 0.88, -0.24], [3.1, 0.70, -0.42], [3.7, 0.48, -0.63], [4.05, 0.30, -0.79], [4.25, 0.10, -0.89]];
/** The flukes: metres from the middle, their front edge and their back edge, behind the last joint. */
const FLUKES = [[0, 0.42, -0.86], [0.1, 0.34, -1.04], [0.25, 0.22, -1.20], [0.6, -0.08, -1.33], [1, -0.45, -1.35], [1.4, -0.80, -1.32], [1.75, -1.08, -1.32], [2, -1.27, -1.39], [2.16, -1.42, -1.47]];
/** Where the flippers join the body: metres behind the snout, to the side and up. Their outer half starts `half` metres further out. */
const SHOULDER = { d: 4.25, x: 0.8, y: -0.84, half: 2 }, TIPS = 0.95;
/** Bones: thirteen along the spine, then the left flipper and its outer half, the same on the right, the flukes, and their left and right tip. */
const BONES = { flipper: [13, 15], flukes: 17, tip: [18, 19], all: 20 };

/** The row of a table at a place between its rows, on a smooth curve. */
function between(rows, d) {
  let i = 1; while (i < rows.length - 1 && d > rows[i][0]) i++;
  const a = rows[Math.max(0, i - 2)], b = rows[i - 1], c = rows[i], e = rows[Math.min(rows.length - 1, i + 1)], long = c[0] - b[0], t = clamp((d - b[0]) / long, 0, 1), w = 1 - t;
  return b.map((_, k) => lerp(b[k], c[k], t * t * (3 - 2 * t)) + ((c[k] - a[k]) / (c[0] - a[0])) * long * t * w * w - ((e[k] - b[k]) / (e[0] - b[0])) * long * t * t * w);
}

/** The dorsal fin: low, hooked, with a long step before it. */
const finAt = (d) => 0.31 * step(d, 7.55, 8.5) ** 1.6 * (1 - step(d, 8.5, 8.76)) + 0.06 * step(d, 8.4, 8.7) * (1 - step(d, 8.85, 9.4));

/** The folds of its throat, half a circle of them, from the chin to the navel: 1 in the groove between two of them. The upper ones reach only as far as the flippers. */
const FOLDS = { count: 12, from: 1.06, wide: 0.94 / 12 }, ENDS = Array.from({ length: FOLDS.count + 1 }, (_, k) => 5.7 + 1.5 * (k / FOLDS.count) + 0.35 * Math.sin(k * 5.3));
function grooveAt(d, t) {
  const u = (t - FOLDS.from) / FOLDS.wide, k = Math.round(u), from = FOLDS.from + 0.36 * step(d, 3, 5.4); if (u < -0.2) return 0;
  return bell(u - k, 0, 0.11) * step(t, from - 0.02, from + 0.04) * step(d, 0.1, 0.45) * (1 - step(d, ENDS[k] - 0.8, ENDS[k]));
}

/** A place on the skin: d metres behind the snout, and t from 0 on its back over 1 at its mouth to 2 on its belly. Also the way out from there. Without `folds` its throat is smooth. */
function skinAt(d, t, folds = 1) {
  const [, top, bottom, wide, middle, flat] = between(OUTLINE, d), lips = between(MOUTH, d)[1], mouth = Math.acos(clamp(lips > middle ? (lips - middle) / (top - middle) : (lips - middle) / (middle - bottom), -1, 1));
  const a = t < 1 ? mouth * t : mouth + (Math.PI - mouth) * (t - 1), up = Math.cos(a), out = Math.sin(a), tip = Math.sqrt(1 - (1 - Math.min(d / 0.62, 1)) ** 2), jaw = step(d, 0, 0.5) * (1 - step(d, 2.5, 3.15));
  let x = wide * out ** flat, y = middle + Math.sign(up) * Math.abs(up) ** flat * (up > 0 ? top - middle : middle - bottom);
  const long = Math.hypot(x / wide, y - middle) || 1, nx = x / wide / long, ny = (y - middle) / long;
  // The lower lips stand out around the upper jaw. A ridge runs up to the blowholes, which lie behind a raised rim. Knuckles show along the tail.
  const lip = t > 1 ? (0.035 + 0.075 * jaw) * step(t, 1, 1.018) * (1 - step(t, 1.08, 1.75)) * jaw : -0.035 * jaw * step(t, 0.9, 1);
  const rise = 0.035 * bell(t, 0, 0.07) * step(d, 0.3, 0.8) * (1 - step(d, 1.9, 2.3)) + 0.10 * bell(d, 2.36, 0.2) * bell(t, 0, 0.17) - 0.035 * bell(d, 2.62, 0.14) * bell(t, 0, 0.1) + 0.06 * bell(d, 3.0, 0.2) * bell(t, 0.86, 0.075)
    + 0.09 * bell(d, 4.2, 0.5) * bell(t, 1.36, 0.16) + 0.05 * (1 - step(t, 0, 0.12)) * step(d, 9.3, 9.8) * (1 - step(d, 11.6, 12.1)) * Math.max(0, Math.sin(((d - 9.3) / 0.42) * Math.PI)) ** 2;
  const fin = finAt(d) * (1 - step(t, 0.008, 0.08)), fold = -0.045 * folds * grooveAt(d, t);
  x = x * tip + (lip + rise + fold) * nx; y = -0.13 + (y + 0.13) * tip + (rise + fold) * ny + lip * 0.1 + fin;
  return { x, y, z: -d - fin * fin * 1.1 + (t > 1 ? 0.07 * (1 - step(d, 0, 0.6)) * (1 - step(t, 1.2, 1.9)) : 0), nx, ny };
}

/** The way straight out of its skin, as if its throat were smooth. */
function outAt(d, t) {
  const e = 0.01, a = skinAt(d + e, t, 0), b = skinAt(Math.max(d - e, 0.001), t, 0), c = skinAt(d, Math.min(t + e, 2), 0), f = skinAt(d, Math.max(t - e, 0), 0), along = new THREE.Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
  return new THREE.Vector3(c.x - f.x, c.y - f.y, c.z - f.z).cross(along).normalize();
}

/** Which spine bones move a place d metres behind the snout, and how much: smooth over four of them. The last ones hand over to the flukes. */
function spine(d) {
  const u = clamp(d, 0, 12), i = Math.min(Math.floor(u), 11), t = u - i, w = 1 - t, flukes = step(d, 11.5, 12.35);
  return [[i - 1, (w * w * w) / 6], [i, (3 * t * t * t - 6 * t * t + 4) / 6], [i + 1, (3 * w * w * w - 6 * w * w + 4) / 6], [i + 2, (t * t * t) / 6]].map(([bone, s]) => [clamp(bone, 0, 12), s * (1 - flukes)]).concat([[BONES.flukes, flukes]]);
}

/** Gathers all parts of the body in one shape. `about` tells the shader where on which part a place is. */
class Shape {
  position = []; about = []; bone = []; weight = []; index = []; given = [];
  /** `normal` is only for places whose light must match that of another part. */
  add([x, y, z], about, bones, normal) {
    const sum = new Map(); for (const [b, w] of bones) sum.set(b, (sum.get(b) ?? 0) + w);
    const best = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 4), all = best.reduce((s, [, w]) => s + w, 0); while (best.length < 4) best.push([0, 0]);
    this.position.push(x, y, z); this.about.push(...about); this.bone.push(...best.map(([b]) => b)); this.weight.push(...best.map(([, w]) => w / all));
    if (normal) this.given.push([this.position.length / 3 - 1, normal]);
  }
  /** A net of rows and columns. `at(row, column)` gives what `add` takes. `turned`: seen from outside, its columns run the other way round. */
  net(rows, columns, at, turned = false) {
    const first = this.position.length / 3;
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) this.add(...at(i, j));
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < columns - 1; j++) { const a = first + i * columns + j, b = a + columns; this.index.push(...(turned ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1])); }
    return first;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3)); g.setAttribute('about', new THREE.Float32BufferAttribute(this.about, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bone, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weight, 4)); g.setIndex(this.index); g.computeVertexNormals();
    // Where a net closes on itself two places are one. Their normals must be one too, or a seam would show.
    const p = g.attributes.position, n = g.attributes.normal, met = new Map();
    for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 2e4)).join(); met.has(key) ? met.get(key).push(i) : met.set(key, [i]); }
    for (const list of met.values()) if (list.length > 1) { const sum = new THREE.Vector3(), one = new THREE.Vector3(); for (const i of list) sum.add(one.fromBufferAttribute(n, i)); sum.normalize(); if (sum.lengthSq()) for (const i of list) n.setXYZ(i, sum.x, sum.y, sum.z); }
    for (const [i, normal] of this.given) n.setXYZ(i, ...normal);
    return g;
  }
}

const PART = { body: 0, flipper: 1, flukes: 2, knob: 3, eye: 4 };

function createBody() {
  const shape = new Shape(), r = stream(4, 'whale body'), rings = [], half = [0, 0.012, 0.03, 0.055, 0.09, 0.14, 0.21, 0.3, 0.4, 0.5, 0.6, 0.69, 0.77, 0.84, 0.9, 0.95, 0.985, 1, 1.015, 1.035];
  for (let k = 0; k < FOLDS.count; k++) for (const f of [0, 0.13, 0.5, 0.87]) half.push(FOLDS.from + (k + f) * FOLDS.wide); half.push(2);
  for (let d = 0; d < 12.5; d += d < 0.06 ? 0.012 : d < 0.3 ? 0.04 : d < 0.9 ? 0.075 : d < 3.5 ? 0.12 : d < 7.5 ? 0.18 : d < 9.4 ? 0.055 : 0.1) rings.push(d);
  const around = [...half.slice(1).reverse().map((t) => -t), ...half];
  shape.net(rings.length, around.length, (i, j) => { const d = rings[i], t = around[j], p = skinAt(d, Math.abs(t)); return [[t < 0 ? -p.x : p.x, p.y, p.z], [d, t, grooveAt(d, Math.abs(t)), PART.body], spine(d)]; });

  // Each flipper is a wing with a thick, knobbly front edge.
  const knobs = [[0.35, 0.05], [0.72, 0.05], [1.12, 0.10], [1.52, 0.06], [1.92, 0.05], [2.3, 0.055], [2.66, 0.085], [3.0, 0.05], [3.3, 0.045], [3.58, 0.05], [3.84, 0.035], [4.05, 0.03]], section = 18;
  [1, -1].forEach((side, k) => shape.net(96, section + 1, (i, j) => {
    const u = (i / 95) ** 0.9 * 4.25, [, chord, back] = between(FLIPPER, u), turn = (j / section) * Math.PI * 2, c = (1 - Math.cos(turn)) / 2, over = Math.sin(turn) >= 0 ? 1 : -1, bump = knobs.reduce((s, [at, high]) => s + high * bell(u, at, 0.085), 0);
    const thick = chord * lerp(0.19, 0.11, u / 4.25), front = back + chord * 0.45 + bump, z = lerp(front, back - chord * 0.55 + 0.012 * Math.sin(u * 17) * step(u, 0.6, 1.4), c), y = over * thick * 2.6 * Math.sqrt(c) * (1 - c) * 0.5 * (1 + bump * 2) + 0.05 * Math.sin(u * 0.7), outer = step(u, 1.3, 2.7);
    return [[side * (SHOULDER.x + u), SHOULDER.y + y, -SHOULDER.d + z], [u, c * side * -over, over * (0.5 + bump * 5), PART.flipper], [[BONES.flipper[k], 1 - outer], [BONES.flipper[k] + 1, outer]]];
  }, side > 0));
  // The flukes: one wing from tip to tip with a notch in the middle and a ragged back edge.
  const ragged = Array.from({ length: 200 }, () => r.range(-1, 1));
  shape.net(121, 25, (i, j) => {
    const s = (i / 120) * 2 - 1, u = Math.abs(s) * 2.16, [, front, back] = between(FLUKES, u), turn = (j / 24) * Math.PI * 2, c = (1 - Math.cos(turn)) / 2, over = Math.sin(turn) >= 0 ? 1 : -1, torn = (ragged[i] * 0.022 + Math.sin(u * 21 + (s > 0 ? 1 : 0)) * 0.022) * step(u, 0.12, 0.3) * (1 - step(u, 1.85, 2.1));
    const z = lerp(front, back + torn, c), thick = lerp(0.15, 0.02, Math.sqrt(u / 2.16)), y = over * thick * 2.6 * Math.sqrt(c) * (1 - c) - 0.045 * u * u * 0.5 - 0.05 * c * c * step(u, 0.2, 1), tip = step(u, 0.5, 1.7), root = spine(12 - z);
    return [[s * 2.16, y, -12 + z], [u, c * over, over, PART.flukes], [...root.map(([b, w]) => [b, w * (1 - tip)]), [BONES.tip[s > 0 ? 0 : 1], tip]]];
  }, true);

  // Knobs, each around one hair: three rows on the upper jaw and one along each lower lip, most of them on the chin.
  const MOUND = [1, 0.82, 0.64, 0.46, 0.28, 0.12, 0.001];
  const knob = (d, t, size, foot = 2.1) => {
    const side = t < 0 ? -1 : 1, at = Math.abs(t), p = skinAt(d, at, 0), q = skinAt(d, at + 0.02, 0), wide = Math.hypot(q.x - p.x, q.y - p.y) / 0.02, bones = spine(d), [lo, hi] = at > 1 ? [1.025, 2] : [-1, 0.98];
    shape.net(MOUND.length, 15, (i, j) => {
      // It swells out of the skin and keeps to its curve. Its foot lies just under it.
      const turn = (j / 14) * Math.PI * 2, far = MOUND[i] * foot * size, d1 = Math.max(d + Math.cos(turn) * far, 0.02), t1 = clamp(at - (side * Math.sin(turn) * far) / wide, lo, hi), s = t1 < 0 ? -side : side, o = skinAt(d1, Math.abs(t1), 0), n = outAt(d1, Math.abs(t1));
      const h = size * 0.72 * (0.5 + 0.5 * Math.cos(MOUND[i] * Math.PI)) - (i ? 0 : 0.003);
      return [[s * (o.x + n.x * h), o.y + n.y * h, o.z + n.z * h], [d1, s * Math.abs(t1), 0, PART.knob], bones, i < 2 && [s * n.x, n.y, n.z]];
    });
  };
  for (const d of [0.30, 0.55, 0.82, 1.1, 1.4, 1.7, 1.98]) knob(d, r.range(-0.012, 0.012), r.range(0.038, 0.052));
  for (const side of [-1, 1]) {
    for (let d = 0.18; d < 2.35; d += r.range(0.2, 0.3)) knob(d, side * r.range(0.66, 0.76), r.range(0.036, 0.056));
    for (let d = 0.45; d < 1.9; d += r.range(0.32, 0.5)) knob(d, side * r.range(0.36, 0.44), r.range(0.030, 0.044));
    for (let d = 0.14; d < 2.5; d += r.range(0.2, 0.32)) knob(d, side * r.range(1.10, 1.17), r.range(0.036, 0.058));
    for (let i = 0; i < 9; i++) knob(r.range(0.12, 0.75), side * r.range(1.22, 1.75), r.range(0.03, 0.05), 1.5);
    // An eye the size of an orange, low on the side, just over the corner of the mouth.
    const e = skinAt(3.0, 0.86), ball = 0.062; shape.net(9, 13, (i, j) => { const a = (i / 8) * Math.PI, b = (j / 12) * Math.PI * 2 * side; return [[side * (e.x - 0.030) + ball * Math.cos(a) * side, e.y + ball * Math.sin(a) * Math.sin(b), e.z + ball * Math.sin(a) * Math.cos(b)], [Math.cos(a), 0, 0, PART.eye], spine(3)]; });
  }
  return shape.build();
}

const SKIN_GLSL = /* glsl */ `
  varying vec4 vAbout; varying vec3 vRest, vWorld, vUp, vSide; uniform float uTime; uniform sampler2D uWaves; float relief = 0.0, slick = 0.3, dry = 1.0;
  ${SURFACE_GLSL}
  /** Layered noise that is fixed to the skin: read from the side, and on its back and belly from above. */
  float grown(float size, float other) { return mix(fbm(vRest.zy * size + other + step(0.0, vRest.x) * 5.0), fbm(vRest.xz * size + other + 3.0), smoothstep(0.35, 0.65, abs(vSide.y))); }
  /** Barnacles: small craters with ribs down their sides. How high it is there, and how far it is from the middle of the nearest one. */
  vec2 barnacles(vec2 p) {
    vec2 cell = floor(p), to = vec2(0.0); float near = 9.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 id = cell + vec2(i, j); float luck = islandHash(id + 7.0), turn = luck * 6.283; vec2 d = p - id - 0.5 - vec2(cos(turn), sin(turn)) * 0.24; float far = length(d) / (0.46 + 0.26 * fract(luck * 31.0)); if (far < near) { near = far; to = d; }
    }
    return vec2(ebb(1.05, 0.42, near) * smoothstep(0.12, 0.36, near) * (0.86 + 0.14 * sin(atan(to.y, to.x) * 8.0) * smoothstep(0.35, 0.6, near)), near);
  }
  /** Rakes of teeth and long scratches: a few parallel lines in some cells of a grid. */
  float scratched(vec2 p, float some) {
    vec2 id = floor(p), f = fract(p) - 0.5; float luck = islandHash(id), a = luck * 41.0; f = mat2(cos(a), sin(a), -sin(a), cos(a)) * f; f.y += f.x * f.x * (luck - 0.5) * 0.8;
    float lines = floor(1.0 + fract(luck * 17.0) * 4.0) * 0.045, y = f.y + lines * 0.5;
    return step(1.0 - some, luck) * step(0.0, y) * step(y, lines) * ebb(0.011, 0.004, abs(fract(y / 0.045) - 0.5) * 0.045) * ebb(0.36, 0.12, abs(f.x) + fract(luck * 7.0) * 0.12);
  }`;

const SKIN = /* glsl */ `#include <color_fragment>
  {
    float d = vAbout.x, t = abs(vAbout.y), part = floor(vAbout.w + 0.5), broad = grown(0.9, 3.0), mid = grown(2.9, 17.0), fine = grown(9.0, 11.0), grain = grown(34.0, 5.0), pale = 0.0, groove = 0.0;
    vec3 c = mix(vec3(0.030, 0.036, 0.043), vec3(0.060, 0.064, 0.066), smoothstep(0.35, 0.7, broad * 0.6 + mid * 0.4)); vec2 q = part < 0.5 ? vec2(vRest.z, abs(vSide.y) > 0.6 ? vRest.x : vRest.y) : vRest.xz;
    if (part < 0.5 || part == 3.0) {
      groove = part < 0.5 ? vAbout.z : 0.0;
      pale = smoothstep(0.47, 0.56, broad * 0.55 + mid * 0.25 + fine * 0.14 + (t - 1.40) * 0.55 - 0.20 * smoothstep(7.2, 9.0, d) + 0.03);
      relief = -0.012 * ebb(0.015, 0.0, abs(t - 1.004)) * ebb(3.1, 2.9, d);
      c *= 1.0 - 0.75 * ebb(0.02, 0.004, abs(t - 1.004)) * ebb(3.12, 2.95, d);
      // The two slits of its blowholes, spread towards the back.
      float slit = ebb(0.032, 0.012, abs(abs(vRest.x) - 0.055 - (d - 2.42) * 0.32)) * smoothstep(2.40, 2.47, d) * ebb(2.74, 2.64, d) * step(t, 0.4); c *= 1.0 - 0.85 * slit; relief -= slit * 0.02;
    } else if (part == 1.0) {
      pale = smoothstep(0.44, 0.54, broad * 0.4 + mid * 0.3 + fine * 0.22 + (vAbout.z > 0.0 ? 0.10 * smoothstep(1.0, 3.6, d) + 0.10 * ebb(0.22, 0.05, t) - 0.02 : 0.20));
    } else if (part == 2.0) {
      float inner = smoothstep(0.14, 0.34, d) * ebb(1.85, 1.5, d) * smoothstep(0.10, 0.28, t) * ebb(0.93, 0.80, t);
      pale = vAbout.z > 0.0 ? 0.0 : smoothstep(0.42, 0.50, broad * 0.35 + mid * 0.3 + fine * 0.2 + (inner - 0.5) * 0.30 + 0.10);
    }
    c = mix(c, vec3(0.46, 0.48, 0.47) * (0.75 + fine * 0.3 + mid * 0.2), pale); c *= 1.0 - groove * vec3(0.52, 0.58, 0.60);
    // Old scars heal white on dark skin and grey on pale skin.
    float scar = max(scratched(q * 0.75, 0.42), scratched(q * 1.7 + 9.0, 0.25)) * (0.4 + 0.6 * fine); vec2 cell = floor(q * 2.6), at = fract(q * 2.6) - 0.5; float luck = islandHash(cell + 40.0), far = length(at - (vec2(fract(luck * 13.0), fract(luck * 29.0)) - 0.5) * 0.6);
    scar = max(scar, step(0.86, luck) * ebb(0.030, 0.012, abs(far - 0.05 - 0.06 * fract(luck * 5.0))) * 0.7); c = mix(c, mix(vec3(0.27, 0.28, 0.28), vec3(0.16), pale), scar * 0.8); relief += scar * 0.002;
    // Barnacles sit where the water rushes past: on the chin, on the knobs and on the front edges.
    float edge = part == 1.0 ? ebb(0.15, 0.03, t) * (0.30 + 1.4 * (abs(vAbout.z) - 0.5)) : part == 2.0 ? ebb(0.10, 0.02, t) * smoothstep(1.0, 1.9, d) : part == 3.0 ? 0.62 : part < 0.5 ? ebb(1.0, 0.25, d) * smoothstep(1.02, 1.2, t) : 0.0;
    vec2 b = part == 3.0 ? vec2(d, t) * 40.0 : (part == 1.0 || part == 2.0 ? vRest.xz + vRest.y : vec2(vRest.z + vRest.y * 0.7, vRest.x)) * 27.0; float crust = mix(barnacles(b).x, 0.55, smoothstep(0.35, 1.1, length(fwidth(b)))), grown2 = smoothstep(0.60, 0.68, edge * 0.55 + mid * 0.32 + fine * 0.18);
    c = mix(c, vec3(0.44, 0.43, 0.38) * (0.22 + 0.95 * crust), grown2 * 0.88); relief += grown2 * 0.013 * crust;
    slick = mix(0.24 + fine * 0.16 + pale * 0.10, 0.8, grown2); relief += (mid - 0.5) * 0.010 + (fine - 0.5) * 0.004 + (grain - 0.5) * 0.0012;
    if (part == 4.0) { c = mix(vec3(0.030, 0.020, 0.013), vec3(0.004), smoothstep(0.70, 0.76, d)); c = mix(c, vec3(0.10, 0.10, 0.105), ebb(0.42, 0.34, d)); slick = 0.05; relief = 0.0; }

    // In the air a film of water runs down over it. Below, light fades with the depth, webs of it move over its back, and nothing shines.
    dry = smoothstep(-0.35, 0.12, vWorld.y); relief += (fbm(vec2(vWorld.x + vWorld.z, vWorld.y * 0.6 + uTime * 1.1) * vec2(7.0, 2.6)) - 0.5) * 0.007 * dry * step(part, 3.5);
    float web = min(texture2D(uWaves, vWorld.xz * 0.097 + uTime * vec2(0.013, 0.005)).a, texture2D(uWaves, vWorld.zx * 0.079 - uTime * vec2(0.007, 0.012)).a);
    c *= 1.0 + (web - 0.55) * 1.3 * smoothstep(-7.0, -0.8, vWorld.y) * ebb(0.05, -0.4, vWorld.y) * smoothstep(0.0, 0.6, vUp.y); c *= exp(min(vWorld.y, 0.0) * vec3(0.42, 0.13, 0.10));
    diffuseColor.rgb = c;
  }`;

function skinMaterial(uTime) {
  const material = new THREE.MeshStandardMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, details(), SHARED, { uTime });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 about; varying vec4 vAbout; varying vec3 vRest, vWorld, vUp, vSide;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvUp = inverseTransformDirection(transformedNormal, viewMatrix); vSide = normal; vAbout = about; vRest = position;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${SKIN_GLSL}`).replace('#include <color_fragment>', SKIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = slick;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bump(normal, relief);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= dry; reflectedLight.indirectSpecular *= dry;\n// What light comes from below comes from the sea, not from land.\nreflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.42, 0.86, 1.30), ebb(0.15, -0.6, vUp.y));');
    underClouds(shader);
  };
  return material;
}

/** What it leaves on the water, for each event: how wide, in metres, how far behind its snout it lies, and how many seconds later. */
const STIR = { blow: [2.6, 5, 0.9], flukes: [2.2, 13, 0.6], dive: [3.4, 13, 0], leap: [3.6, null, 0.6], land: [7.5, 5, 0.35] };

/**
 * A whale for the data in `world.whale`. Add `group` to the scene and call `update` with the time in seconds. `spray` lies over the water and `stirs` and `near`
 * change its surface: pass the whole object to `water.setGround({ …, whale })`. `uTime` is a uniform with the same time.
 */
export function createWhale(whale, uTime, atmosphere) {
  const group = new THREE.Group(), bones = Array.from({ length: BONES.all }, () => new THREE.Bone()), { d, x, y, half } = SHOULDER;
  const rest = [...Array.from({ length: 13 }, (_, i) => [0, 0, -i]), [x, y, -d], [x + half, y, -d], [-x, y, -d], [-x - half, y, -d], [0, 0, -12], [TIPS, 0, -12.6], [-TIPS, 0, -12.6]];
  const mesh = new THREE.SkinnedMesh(createBody(), skinMaterial(uTime)), skeleton = new THREE.Skeleton(bones, rest.map(([a, b, c]) => new THREE.Matrix4().makeTranslation(-a, -b, -c)));
  group.name = 'whale'; group.add(mesh, ...bones); mesh.bind(skeleton, new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.moves = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
  const spray = createSpray(whale, atmosphere), stirs = Array.from({ length: STIRS }, () => new THREE.Vector4()), near = new THREE.Vector3(); let known = NaN;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), turn = new THREE.Quaternion(), arm = new THREE.Vector3();
  const set = (i, p, pitch, heading, roll) => { bones[i].position.copy(p); bones[i].quaternion.setFromEuler(euler.set(-pitch, heading, roll, 'YXZ')); };
  /** Hangs bone i on another one: `at` from it, in its axes, and turned against it. */
  const hang = (i, on, at, pitch, heading, roll) => { bones[i].position.copy(arm.set(...at).applyQuaternion(bones[on].quaternion)).add(bones[on].position); bones[i].quaternion.copy(bones[on].quaternion).multiply(turn.setFromEuler(euler.set(-pitch, heading, roll, 'YXZ'))); };
  return {
    group, mesh, pose: null, spray: spray.mesh, stirs, near,
    update(time) {
      this.show(whaleAt(whale, time)); spray.update(time);
      // The last few places where it stirred the water, the newest last. They only change with an event, but grow older all the time.
      const list = whaleEvents(time - 18, time).filter((e) => STIR[e.kind]).slice(-STIRS), last = list.length ? list[0].time + list.at(-1).time : -1;
      if (last !== known) stirs.forEach((s, i) => { if (!list[i]) return s.set(0, 0, 0, 0); const [size, d, later] = STIR[list[i].kind], p = whaleAt(whale, list[i].time + later), q = d === null ? p : placeOn(p, d); s.set(q.x, q.z, 0, size); });
      list.forEach((e, i) => { stirs[i].z = time - e.time - STIR[e.kind][2]; });
      known = last; near.set(this.pose.x, this.pose.z, stirs.reduce((most, s) => (s.w ? Math.max(most, Math.hypot(s.x - this.pose.x, s.y - this.pose.z) + 34) : most), 12));
    },
    /** Takes a pose like those from whaleAt. */
    show(p) {
      this.pose = p; mesh.boundingSphere.center.set(p.x, p.y, p.z);
      p.joints.forEach((j, i) => set(i, j, j.pitch, j.heading, j.roll)); hang(BONES.flukes, 12, [0, 0, 0], p.flukes, 0, 0);
      [1, -1].forEach((side, k) => {
        const { sweep, lift } = p.flippers[k], i = BONES.flipper[k]; hang(i, 4, [0, 0, 0], 0, side * sweep, 0); bones[i].quaternion.multiply(turn.setFromEuler(euler.set(0, 0, side * lift, 'YXZ'))); bones[i].position.copy(placeOn(p, d, side * x, y));
        hang(i + 1, i, [side * half, 0, 0], 0, side * 0.10, side * lift * 0.45); hang(BONES.tip[k], BONES.flukes, [side * TIPS, 0, -0.6], 0, 0, side * p.tips);
      });
    },
    dispose() { group.removeFromParent(); skeleton.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); spray.dispose(); },
  };
}
