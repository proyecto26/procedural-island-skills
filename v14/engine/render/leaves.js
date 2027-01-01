import * as THREE from 'three/webgpu';
import { diffuseColor, Discard, float, Fn, fwidth, max, min, mix, normalViewGeometry, positionGeometry, referenceAttribute, sin, vec3, vec4 } from 'three/tsl';
import { stream } from '../core/random.js';
import { SHARED } from './detail.js';
import { WorldLight, WorldMaterial } from './material.js';

// Leaves are cards that carry a picture of a twig. The pictures are painted here, once, on a canvas.

const SIZE = 512, CUT = 0.42, HALF = Math.PI / 2;

/** Half the width of a leaf at t, from its stalk (0) to its tip (1), as a share of its length. */
const OUTLINE = {
  oak: (t) => 0.30 * Math.sin(Math.PI * t ** 0.72) * (1 + 0.26 * Math.sin(t * 21)),
  birch: (t) => 0.66 * t ** 0.4 * (1 - t) ** 0.95 * (1 + 0.07 * Math.sin(t * 70)),
  willow: (t) => 0.085 * Math.sin(Math.PI * t ** 0.8),
  shrub: (t) => 0.25 * Math.sin(Math.PI * t ** 0.85),
};
const outline = (half) => { const side = Array.from({ length: 27 }, (_, i) => [i / 26, half(i / 26)]); return [...side, ...side.map(([x, y]) => [x, -y]).reverse()]; };
/** Five pointed lobes around the stalk, with a tooth on each side. */
const MAPLE = [[-2.3, 0.44], [-1.15, 0.84], [0, 1], [1.15, 0.84], [2.3, 0.44]].flatMap(([a, l]) => [[-0.46, 0.40], [-0.26, 0.62], [-0.17, 0.60], [0, 1], [0.17, 0.60], [0.26, 0.62], [0.46, 0.40]].map(([turn, k]) => [0.2 + Math.cos(a + turn * (1.3 - l * 0.4)) * l * k * 0.8, Math.sin(a + turn * (1.3 - l * 0.4)) * l * k * 0.8]));

function paintLeaf(g, shape, x, y, angle, length, rgb) {
  const path = () => { g.beginPath(); for (const [u, v] of shape) g.lineTo(u, v); g.closePath(); }, tone = (k) => `rgb(${rgb.map((v) => Math.min(255, Math.round(v * k))).join()})`;
  const line = (a, b, c, d) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(length, length);
  // Shade on the leaves behind, and only on them.
  g.save(); g.globalCompositeOperation = 'source-atop'; g.translate(0.03, 0.08); path(); g.fillStyle = 'rgba(14,18,8,0.42)'; g.fill(); g.restore();
  path(); g.fillStyle = tone(0.82); g.fill(); g.clip();
  g.fillStyle = tone(1.0); g.fillRect(-1, -1, 3, 1);
  g.strokeStyle = tone(1.24); g.lineWidth = 0.022; line(0, 0, 1, 0); g.lineWidth = 0.012;
  for (let t = 0.12; t < 0.85; t += 0.13) for (const s of [-1, 1]) line(t, 0, t + 0.24, s * 0.3);
  g.restore();
}

/** A colour for one leaf: lighter in front, and no two of the same hue. */
const tinted = (r, light) => [light * r.range(0.86, 1.14), light, light * r.range(0.72, 1.05)];

function sprig(g, r, { shape, length, shoots, leaves, open, reach = 165 }) {
  const stem = [], list = []; let x = SIZE / 2, y = SIZE - 4, a = -HALF;
  for (let i = 0; i <= 20; i++) { stem.push([x, y, a]); a += r.around(0.09) + (-HALF - a) * 0.12; x += Math.cos(a) * 18; y += Math.sin(a) * 18; }
  g.lineCap = 'round'; g.strokeStyle = 'rgb(120,96,70)';
  const stroke = (points, width) => { g.lineWidth = width; g.beginPath(); for (const p of points) g.lineTo(p[0], p[1]); g.stroke(); };
  stroke(stem, 6);
  for (let s = 0; s < shoots; s++) {
    const t = (s + 0.7) / shoots, [bx, by, ba] = stem[Math.floor(t * 20)], side = s % 2 ? 1 : -1, turn = ba + side * open * r.range(0.75, 1.1) * (1 - t * 0.35), l = reach * (1 - t * 0.5), at = (k) => [bx + Math.cos(turn) * l * k, by + Math.sin(turn) * l * k];
    stroke([at(0), at(1)], 3);
    for (let k = 0; k < leaves; k++) { const [lx, ly] = at((k + 0.7) / leaves); list.push([lx, ly, turn + (k === leaves - 1 ? 0 : (k % 2 ? 1 : -1) * r.range(0.6, 1.1))]); }
  }
  for (const [px, py, pa] of stem.slice(4, 20).filter((_, i) => i % 3 === 0)) list.push([px, py, pa + r.around(1.2)]);
  list.push([...stem[19].slice(0, 2), stem[19][2]]);
  for (let i = list.length - 1; i > 0; i--) { const j = r.int(0, i); [list[i], list[j]] = [list[j], list[i]]; }
  list.forEach(([lx, ly, la], i) => paintLeaf(g, shape, lx, ly, la, r.range(...length), tinted(r, 135 + 95 * (i / list.length))));
}

const PICTURES = {
  oak: (g, r) => sprig(g, r, { shape: outline(OUTLINE.oak), length: [74, 104], shoots: 8, leaves: 5, open: 1.05 }),
  maple: (g, r) => sprig(g, r, { shape: MAPLE, length: [62, 88], shoots: 8, leaves: 5, open: 1.05 }),
  birch: (g, r) => sprig(g, r, { shape: outline(OUTLINE.birch), length: [42, 58], shoots: 11, leaves: 7, open: 1.0, reach: 185 }),
  willow: (g, r) => sprig(g, r, { shape: outline(OUTLINE.willow), length: [105, 150], shoots: 7, leaves: 5, open: 0.55, reach: 130 }),
  shrub: (g, r) => sprig(g, r, { shape: outline(OUTLINE.shrub), length: [52, 72], shoots: 10, leaves: 6, open: 1.05, reach: 180 }),
  blossom(g, r) {
    sprig(g, r, { shape: outline(OUTLINE.shrub), length: [34, 46], shoots: 6, leaves: 2, open: 1.0, reach: 170 });
    for (let i = 0; i < 92; i++) {
      const a = r.range(0, 6.283), d = Math.sqrt(r.next()) * 205, x = SIZE / 2 + Math.cos(a) * d, y = SIZE * 0.52 + Math.sin(a) * d * 1.05, l = r.range(17, 25), v = 188 + 62 * (i / 92), turn = r.range(0, 6.283);
      g.save(); g.translate(x, y); g.rotate(turn); g.scale(1, r.range(0.65, 1));
      for (let k = 0; k < 5; k++) { g.save(); g.rotate(k * 1.2566); g.fillStyle = `rgb(${v},${v * r.range(0.9, 0.98)},${v * r.range(0.92, 1)})`; g.beginPath(); g.ellipse(l * 0.58, 0, l * 0.52, l * 0.40, 0, 0, 6.283); g.fill(); g.strokeStyle = `rgba(200,120,140,0.35)`; g.lineWidth = 1; g.beginPath(); g.moveTo(l * 0.1, 0); g.lineTo(l * 0.8, 0); g.stroke(); g.restore(); }
      g.fillStyle = 'rgb(205,110,125)'; g.beginPath(); g.arc(0, 0, l * 0.2, 0, 6.283); g.fill(); g.fillStyle = 'rgb(250,220,120)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(Math.cos(k) * l * 0.28, Math.sin(k) * l * 0.28, 1.5, 0, 6.283); g.fill(); }
      g.restore();
    }
  },
  needles(g, r) {
    g.lineCap = 'round';
    const twig = (x, y, a, l, w) => {
      g.strokeStyle = 'rgb(105,84,60)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      for (let t = 0; t < 1; t += 3.1 / l) for (const s of [-1, 1]) { const px = x + Math.cos(a) * l * t, py = y + Math.sin(a) * l * t, b = a + s * r.range(0.5, 1.0), k = w * (1 - t * 0.45) * r.range(0.75, 1.1), v = 120 + 95 * t + r.around(28); g.strokeStyle = `rgb(${v * 0.96},${v},${v * 0.84})`; g.lineWidth = 2.7; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * k, py + Math.sin(b) * k); g.stroke(); }
    };
    for (let i = 0; i < 11; i++) { const t = 0.05 + i * 0.082; for (const s of [-1, 1]) twig(SIZE / 2, SIZE * (1 - t), -HALF + s * r.range(0.85, 1.05), 205 * (1 - t * 0.82), 27); }
    twig(SIZE / 2, SIZE - 6, -HALF, SIZE - 40, 27);
  },
  fern(g, r) {
    const shape = outline((t) => 0.17 * Math.sin(Math.PI * t ** 0.6) * (1 + 0.3 * Math.sin(t * 60)));
    g.strokeStyle = 'rgb(120,110,66)'; g.lineWidth = 6; g.beginPath(); g.moveTo(SIZE / 2, SIZE); g.lineTo(SIZE / 2, 14); g.stroke();
    for (let i = 0; i < 25; i++) { const t = (i + 0.5) / 25; for (const s of [-1, 1]) paintLeaf(g, shape, SIZE / 2, SIZE * (0.97 - t * 0.93), -HALF + s * (1.35 - t * 0.55), 235 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.8 + 10, tinted(r, 165 + 60 * t)); }
  },
};

/** Smaller copies of a picture that keep as much leaf as the full one, so far crowns do not go bald. */
function shrink(data, n) {
  const levels = [{ data, width: n, height: n }], share = (d, k) => { let over = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > CUT * 255) over++; return over / (d.length / 4); }, goal = share(data, 1);
  for (let size = n / 2, from = data; size >= 1; size /= 2) {
    const to = new Uint8Array(size * size * 4), wide = size * 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const a = (2 * y * wide + 2 * x) * 4, b = a + 4, c = a + wide * 4, d = c + 4, t = (y * size + x) * 4, wa = from[a + 3] + 1, wb = from[b + 3] + 1, wc = from[c + 3] + 1, wd = from[d + 3] + 1, whole = wa + wb + wc + wd;
      for (let k = 0; k < 3; k++) to[t + k] = (from[a + k] * wa + from[b + k] * wb + from[c + k] * wc + from[d + k] * wd) / whole;
      to[t + 3] = (whole - 4) / 4;
    }
    let lo = 1, hi = 6; for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (share(to, mid) < goal) lo = mid; else hi = mid; }
    const kept = to.slice(); for (let i = 3; i < kept.length; i += 4) kept[i] = Math.min(255, kept[i] * lo);
    levels.push({ data: kept, width: size, height: size }); from = to;
  }
  return levels;
}

const pictures = new Map();
function picture(kind) {
  if (pictures.has(kind)) return pictures.get(kind);
  const g = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }).getContext('2d', { willReadFrequently: true });
  PICTURES[kind](g, stream(11, kind));
  // Clear texels take the mean colour of the leaves, so that edges have no dark fringe.
  const data = g.getImageData(0, 0, SIZE, SIZE).data, flipped = new Uint8Array(data.length), mean = [0, 0, 0]; let solid = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { solid++; for (let c = 0; c < 3; c++) mean[c] += data[i + c]; }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const s = ((SIZE - 1 - y) * SIZE + x) * 4, t = (y * SIZE + x) * 4; for (let c = 0; c < 3; c++) flipped[t + c] = data[s + 3] > 20 ? data[s + c] : mean[c] / solid; flipped[t + 3] = data[s + 3]; }
  const texture = Object.assign(new THREE.DataTexture(flipped, SIZE, SIZE), { colorSpace: THREE.SRGBColorSpace, mipmaps: shrink(flipped, SIZE), generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
  pictures.set(kind, texture);
  return texture;
}
export function disposePictures() { for (const t of pictures.values()) t.dispose(); pictures.clear(); }

/** Where the wind blows to. */
export const WIND = new THREE.Vector3(0.8, 0, 0.55).normalize();

const winds = new Map();
/** A `positionNode` for copies of what grows, moved by the wind: the whole plant sways from its foot, and its leaves flutter. Shadows follow it. */
export function windy(sway, flutter = 0) {
  const key = `${sway}:${flutter}`; if (winds.has(key)) return winds.get(key);
  const moved = Fn(() => {
    const copy = referenceAttribute('instanceMatrix', 'mat4'), root = copy[3].xyz, { uTime, uWind } = SHARED, p = positionGeometry, to = p.toVar();
    const gust = sin(uTime.mul(1.3).add(root.x.mul(0.12)).add(root.z.mul(0.17))).mul(0.6).add(sin(uTime.mul(3.1).add(root.x.mul(0.5)).add(p.y.mul(1.7)).add(p.x.mul(2))).mul(0.4));
    // Stronger than usual, it comes in waves that run over the land: plants lean, and rise again behind each wave.
    const storm = max(uWind.sub(1), 0).toVar(), along = root.x.mul(WIND.x).add(root.z.mul(WIND.z)), wave = sin(along.mul(0.42).sub(uTime.mul(2.6)).add(sin(root.x.mul(0.21).sub(root.z.mul(0.33))).mul(1.4))).mul(0.5).add(0.5);
    const push = gust.mul(uWind).add(storm.mul(wave.mul(1.3).add(0.25))).toVar(), high = max(p.y, 0), bent = push.mul(sway);
    to.addAssign(vec3(0.8, 0, 0.55).mul(bent).mul(high)); to.y.subAssign(bent.mul(bent).mul(high).mul(0.38).mul(min(storm, 1)));
    if (flutter) to.addAssign(sin(uTime.mul(vec3(4.1, 5.3, 3.7)).add(p.yzx.mul(vec3(5, 7, 6))).add(root.x)).mul(uWind).add(sin(uTime.mul(vec3(9.7, 11.3, 8.9)).add(p.zxy.mul(vec3(9, 8, 11))).add(root.z)).mul(storm).mul(wave.mul(0.8).add(0.3))).mul(flutter));
    return copy.mul(vec4(to, 1)).xyz;
  })();
  winds.set(key, moved); return moved;
}

/** One pixel of soft edge around the leaves of a picture, on both sides of the line where they are cut out. */
const EDGE = float(CUT).sub(fwidth(diffuseColor.a).mul(0.5));

/** The material of copies that carry a picture of leaves, and throw its shadow. */
export function leafMaterial(kind, { sway = 0.012, flutter = 0.012 } = {}) {
  const material = new WorldMaterial({
    key: 'leaves', map: picture(kind), alphaTest: CUT, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78, envMapIntensity: 0.85, light: () => new WorldLight(true),
    // The edge becomes coverage in the pipeline's picture. Drawn straight to a canvas it must be hard, or the page behind the canvas shines through it.
    look() { const a = diffuseColor.a, { uThin } = SHARED; Discard(a.lessThan(mix(0.5, 0.05, uThin))); a.assign(mix(1, a, uThin)); },
  });
  // Both faces share the crown's normal; three would flip it on the back.
  return Object.assign(material, { name: `leaves:${sway}:${flutter}`, alphaTestNode: EDGE, positionNode: windy(sway, flutter), normalNode: normalViewGeometry });
}

/**
 * Cards for a list of twigs { p, dir, size, roll }, each bent down along its length. Normals point out of the crown,
 * so it is lit as one soft volume, and cards that have others above them are darker.
 */
export function cards(list, center, { bend = 0.2, dark = 0.46 } = {}) {
  const position = [], normal = [], uv = [], color = [], index = [], flat = [], up = new THREE.Vector3(0, 1, 0), reach = Math.max(...list.map((t) => t.p.distanceTo(center))), r = stream(list.length, 'cards');
  const mid = list.map((t) => t.p.clone().addScaledVector(t.dir, t.size * 0.5));
  list.forEach(({ p, dir, size, roll }, i) => {
    const m = mid[i], sky = m.clone().sub(center).normalize().multiplyScalar(0.7).add(up).normalize(); let hidden = 0;
    for (let j = 0; j < list.length; j++) { const o = mid[j], x = o.x - m.x, y = o.y - m.y, z = o.z - m.z, d2 = x * x + y * y + z * z; if (d2 < 1e-4 || d2 > reach * reach * 0.8) continue; const facing = (x * sky.x + y * sky.y + z * sky.z) / Math.sqrt(d2); if (facing > 0.3) hidden += ((facing - 0.3) * list[j].size ** 2) / (d2 + 0.25); }
    const light = dark + (1.12 - dark) * Math.exp(-hidden * 0.42), warm = r.range(0.92, 1.12), cool = r.range(0.8, 1.05);
    const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : up).normalize(), face = new THREE.Vector3().crossVectors(side, dir), n = position.length / 3, shift = new THREE.Vector3(r.around(0.3), r.around(0.3), r.around(0.3));
    side.applyAxisAngle(dir, roll); face.applyAxisAngle(dir, roll);
    for (const v of [0, 0.5, 1]) for (const u of [0, 1]) {
      const q = p.clone().addScaledVector(side, (u - 0.5) * size).addScaledVector(dir, (v - 0.06) * size); q.y -= v * v * size * bend;
      const out = q.clone().sub(center).normalize().multiplyScalar(0.8).addScaledVector(up, 0.35).add(shift).normalize(), tone = light * (0.72 + v * 0.36);
      position.push(q.x, q.y, q.z); normal.push(out.x, out.y, out.z); uv.push(u, v); color.push(tone * warm, tone, tone * cool);
    }
    index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4, n + 3, n + 5, n + 4); flat.push(n, n + 1, n + 4, n + 1, n + 5, n + 4);
  });
  // In the simple version, for far away and for shadows, the cards do not bend.
  const g = new THREE.BufferGeometry(); g.userData.ranges = { full: [0, index.length], simple: [index.length, flat.length] };
  for (const [name, data, k] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, k));
  return g.setIndex([...index, ...flat]);
}
