import * as THREE from 'three/webgpu';
import { dFdx, dFdy, renderGroup, smoothstep, texture, uniform } from 'three/tsl';
import { createRandom } from '../core/random.js';

// Pictures made of numbers: computed once, shared by every material, no files. They repeat without a seam, and their
// mipmaps average whatever is smaller than a pixel, so surfaces are rich up close and calm far away.

const SIZE = 512, CELLS = 16, WAVES = 256;
/** The panorama of cumulus: all around, and this many radians up from the horizon. */
export const HEAPS = { width: 2048, height: 256, top: 0.4 };

/** Adds one octave of gradient noise, `period` cells wide, to a square picture that repeats at its edges. */
function addNoise(out, n, period, amount, random) {
  const gx = new Float32Array(period * period), gy = new Float32Array(period * period), fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let i = 0; i < gx.length; i++) { const a = random() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  for (let y = 0; y < n; y++) {
    const v = (y / n) * period, j = Math.floor(v), fy = v - j, sy = fade(fy), r0 = j * period, r1 = ((j + 1) % period) * period;
    for (let x = 0; x < n; x++) {
      const u = (x / n) * period, i = Math.floor(u), fx = u - i, sx = fade(fx), i1 = (i + 1) % period;
      const a = gx[r0 + i] * fx + gy[r0 + i] * fy, b = gx[r0 + i1] * (fx - 1) + gy[r0 + i1] * fy, near = a + (b - a) * sx;
      const c = gx[r1 + i] * fx + gy[r1 + i] * (fy - 1), d = gx[r1 + i1] * (fx - 1) + gy[r1 + i1] * (fy - 1), far = c + (d - c) * sx;
      out[y * n + x] += amount * (near + (far - near) * sy);
    }
  }
}

/** Layered noise with its average at 0.5 and most values between 0.2 and 0.8. */
function layered(random, period, octaves) {
  const out = new Float32Array(SIZE * SIZE);
  for (let o = 0; o < octaves; o++) addNoise(out, SIZE, period << o, 0.5 ** o, random);
  let sum = 0, square = 0;
  for (const v of out) { sum += v; square += v * v; }
  const mean = sum / out.length, k = 0.15 / Math.sqrt(square / out.length - mean * mean);
  return out.map((v) => Math.min(1, Math.max(0, 0.5 + (v - mean) * k)));
}

/** How far each point is from the border between the cells of a jittered grid, in cells. The picture `bend` warps it. */
function borders(random, period, bend, strength) {
  const px = new Float32Array(period * period), py = new Float32Array(period * period), out = new Float32Array(SIZE * SIZE), mask = SIZE - 1;
  for (let i = 0; i < px.length; i++) { px[i] = 0.12 + random() * 0.76; py[i] = 0.12 + random() * 0.76; }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = y * SIZE + x, u = (x / SIZE) * period + (bend[k] - 0.5) * strength + period, v = (y / SIZE) * period + (bend[((y + 171) & mask) * SIZE + ((x + 83) & mask)] - 0.5) * strength + period;
    const i = Math.floor(u), j = Math.floor(v); let first = 9, second = 9;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      const c = (b % period) * period + (a % period), dx = a + px[c] - u, dy = b + py[c] - v, d = dx * dx + dy * dy;
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    out[k] = Math.sqrt(second) - Math.sqrt(first);
  }
  return out;
}

/** Replaces each value by the share of the picture that lies below it, so "greater than 1 - s" always covers s. */
function byRank(values) {
  let lo = Infinity, hi = -Infinity; for (const v of values) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const bins = new Float64Array(4097), at = (v) => Math.floor(((v - lo) / (hi - lo)) * 4095);
  for (const v of values) bins[at(v) + 1]++;
  for (let i = 1; i < bins.length; i++) bins[i] += bins[i - 1];
  return values.map((v) => bins[at(v)] / values.length);
}

function picture(width, height, channels) {
  const data = new Uint16Array(width * height * 4), half = THREE.DataUtils.toHalfFloat;
  channels.forEach((c, k) => { for (let i = 0; i < c.length; i++) data[i * 4 + k] = half(c[i]); });
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  return Object.assign(texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}

/** r, g: two layered noises. b: distance to the nearest crack. a: sea foam, ranked by how long each part lasts. */
export function detailChannels() {
  const random = createRandom(20260101), a = layered(random, CELLS, 5), b = layered(random, CELLS, 5), soft = layered(random, 8, 2);
  const crack = borders(random, CELLS, soft, 1.6).map((v, i) => Math.min(1, v * 1.6 + (a[i] - 0.5) * 0.12));
  // Foam is a net of bubbles in three sizes. Where it is thin only the thickest threads of the largest net are left.
  const nets = [[8, 0.5, 1.5, 4.5], [19, 0.32, 3, 4], [47, 0.18, 6, 3.5]].map(([period, weight, bend, sharp]) => borders(random, period, soft, bend).map((v) => weight * Math.exp(-v * sharp)));
  const foam = a.map((v, i) => nets[0][i] + nets[1][i] + nets[2][i] + (soft[i] - 0.5) * 0.7 + (v - 0.5) * 0.12);
  return [a, b, crack, byRank(foam)];
}

/** Wind waves that repeat. r, g: slope along x and z. b: height. a: how the surface focuses light on a floor below. */
export function waveChannels() {
  const n = WAVES, random = createRandom(77), height = new Float32Array(n * n), sx = new Float32Array(n * n), sz = new Float32Array(n * n);
  for (let w = 0; w < 56; w++) {
    // Whole numbers of waves across the picture, mostly along the wind, long ones higher than short ones.
    const turn = (random() + random() + random() - 1.5) * 1.5 + 0.6, count = 3 + 30 * (w / 56) ** 1.7, kx = Math.round(Math.cos(turn) * count), kz = Math.round(Math.sin(turn) * count), k = Math.hypot(kx, kz) || 1, amp = k ** -1.55, phase = random() * 6.2832, step = (Math.PI * 2) / n;
    const table = (f, m, p) => Float32Array.from({ length: n }, (_, i) => f(i * m * step + p)), cx = table(Math.cos, kx, 0), hx = table(Math.sin, kx, 0), cz = table(Math.cos, kz, phase), hz = table(Math.sin, kz, phase);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const i = z * n + x, c = cx[x] * cz[z] - hx[x] * hz[z], s = hx[x] * cz[z] + cx[x] * hz[z]; height[i] += c * amp; sx[i] -= s * amp * kx; sz[i] -= s * amp * kz; }
  }
  const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length), k = 1 / Math.hypot(rms(sx), rms(sz)), tall = 1 / rms(height);
  for (let i = 0; i < height.length; i++) { height[i] *= tall; sx[i] *= k; sz[i] *= k; }
  // Rays of light bent by the surface land closer together under its crests. Counting them draws the bright webs.
  const light = new Float32Array(n * n), throwBy = 5.5, fine = 2;
  for (let z = 0; z < n * fine; z++) for (let x = 0; x < n * fine; x++) {
    const i = Math.floor(z / fine) * n + Math.floor(x / fine), u = x / fine - sx[i] * throwBy + n * 4, v = z / fine - sz[i] * throwBy + n * 4, a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b;
    for (const [dx, dz, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]]) light[((b + dz) % n) * n + ((a + dx) % n)] += w / (fine * fine);
  }
  const soft = light.map((_, i) => { const x = i % n, z = Math.floor(i / n); let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += light[((z + b + n) % n) * n + ((x + a + n) % n)]; return Math.min(6, s / 9); });
  return [sx, sz, height, soft];
}

/**
 * Cumulus along the horizon, as seen from the middle: each cloud is a few round puffs that carry smaller ones, on a flat base.
 * r, g: which way the surface leans, along the horizon and up, from -1 to 1. b: 0 at the base of a cloud, 1 at its top. a: how much it hides.
 */
export function heapChannels() {
  const { width: w, height: h, top } = HEAPS, random = createRandom(4177), across = w / (Math.PI * 2), up = h / top, out = [0, 1, 2, 3].map(() => new Float32Array(w * h));
  for (let i = 0; i < 64; i++) {
    // From far away to near: a cloud twice as near stands twice as high over the horizon and is twice as large.
    const near = (i / 63) ** 1.9, base = 0.03 + 0.085 * near + random() * 0.012, wide = base * (2 + random() * 2.8), high = wide * (0.3 + random() * 0.22), middle = random() * Math.PI * 2, puffs = [];
    const grow = (x, y, z, r, level) => {
      puffs.push([x, y, z, r]); if (level === 2) return;
      for (let k = 0; k < 5 - level; k++) { const a = Math.PI * (0.02 + 0.96 * random()), s = r * (0.36 + 0.2 * random()), d = r * 0.86; grow(x + Math.cos(a) * d, y + Math.sin(a) * d, z + r * (random() * 0.9 - 0.1), s, level + 1); }
    };
    for (let k = 0; k < 13; k++) { const x = (random() + random() * 0.6 - 0.8) * 0.56, r = wide * (0.06 + 0.10 * random()) * (1 - Math.abs(x)); grow(x * wide, high * (0.85 - Math.abs(x) * 1.4) * random(), random() * r, r, 0); }
    const reach = wide * 0.95, x0 = Math.floor((middle - reach) * across), nx = Math.ceil(reach * 2 * across), y0 = Math.max(0, Math.floor((base - wide * 0.08) * up)), ny = Math.min(h - 2, Math.ceil((base + high * 1.9) * up)) - y0;
    if (ny < 2) continue;
    const sum = [0, 1, 2, 3].map(() => new Float32Array(nx * ny));
    for (const [px, py, pz, r] of puffs) {
      const cx = (middle + px) * across - x0, cy = (base + py) * up - y0, rx = r * across, ry = r * up;
      for (let y = Math.max(0, Math.ceil(cy - ry)); y < Math.min(ny, cy + ry); y++) for (let x = Math.max(0, Math.ceil(cx - rx)); x < Math.min(nx, cx + rx); x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry, rest = 1 - dx * dx - dy * dy; if (rest <= 0) continue;
        const front = Math.exp(((pz + r * Math.sqrt(rest)) / wide) * 26), k = y * nx + x;
        sum[0][k] += front * dx; sum[1][k] += front * dy; sum[2][k] += front; sum[3][k] = Math.max(sum[3][k], Math.min(1, rest * 3.2));
      }
    }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x; if (!sum[2][k]) continue;
      const above = ((y + y0) / up - base) / high, t = THREE.MathUtils.smoothstep(sum[3][k], 0, 1) * THREE.MathUtils.smoothstep(above, -0.1, 0.06), o = (y + y0) * w + ((((x + x0) % w) + w) % w);
      [sum[0][k] / sum[2][k], sum[1][k] / sum[2][k], Math.min(1, Math.max(0, above))].forEach((v, c) => { out[c][o] += (v - out[c][o]) * (out[3][o] > 0 ? t : 1); });
      out[3][o] += (1 - out[3][o]) * t;
    }
  }
  return out;
}

let made;
/** The three pictures. They are made when the first shader asks for them. */
export function details() {
  made ??= { detail: picture(SIZE, SIZE, detailChannels()), waves: picture(WAVES, WAVES, waveChannels()), heaps: picture(HEAPS.width, HEAPS.height, heapChannels()) };
  return made;
}
export function disposeDetails() { if (made) for (const map of Object.values(made)) map.dispose(); made = undefined; }

let began = 0, last = NaN;
/**
 * Seconds for the shaders. They count in 32 bits, so with the time of a server, 1.8 billion seconds, wind and waves would stand still.
 * So they count from a multiple of 10 hours, the same for whoever plays together. While a game runs on the count runs on too, for 10
 * hours or more. It only starts over when the clock of the game jumps, as with another game, where the picture jumps anyway.
 */
export function clock(seconds) {
  if (!(Math.abs(seconds - last) < 60 && seconds - began < 72000)) began = Math.floor(seconds / 36000) * 36000;
  last = seconds; return seconds - began;
}

/**
 * A value that shaders read and that stays the same while one picture is drawn. Set its `value`.
 * A material has the values of its own in `userData.values`, by name, for a renderer that is not of three.js and has to hand them over itself.
 */
export const shared = (value) => uniform(value).setGroup(renderGroup);
/**
 * What every material of a world reads each frame. uTime: seconds, from `clock`. uClouds x, y: how far the clouds have moved; z: how dark their shadow is.
 * uThin: 1 while the pipeline draws the scene. Blades then leave a mark in the alpha channel, for lamps light both sides of them, and leaves get soft edges.
 */
export const SHARED = { uTime: shared(0), uNight: shared(0), uClouds: shared(new THREE.Vector3(0, 0, 0.42)), uThin: shared(0), uInside: shared(0), uWind: shared(1) };

/** Layered noise in 0..1. One unit of p is about one blob. `fbm2` gives two at once. */
export const fbm2 = (p) => texture(details().detail, p.mul(1 / CELLS)).rg;
export const fbm = (p) => texture(details().detail, p.mul(1 / CELLS)).r;
/**
 * The same, for inside an `If` that only some pixels enter. There a graphics card cannot tell how fine the noise should be.
 * `grain` is how much p changes from one pixel to the next: `grainOf(p)`, taken before the `If`, times whatever p is multiplied by.
 */
export const fbmWith = (p, [x, y], times = 1) => texture(details().detail, p.mul(1 / CELLS)).grad(x.mul(times / CELLS), y.mul(times / CELLS)).r;
export const grainOf = (p) => [dFdx(p).toVar(), dFdy(p).toVar()];
/** 1 along the cracks between cells one unit wide, 0 away from them. */
export const cracks = (p, width) => smoothstep(0, width, texture(details().detail, p.mul(1 / CELLS)).b).oneMinus();
/** 1 in the open, less under a cloud, for a place in the world. The shadows drift over the land with the wind. */
export function cloudShade(p) {
  const { uClouds } = SHARED, q = p.xz.add(p.y.mul(0.8)).mul(0.0021).add(uClouds.xy).toVar(), map = details().detail;
  return smoothstep(0.52, 0.66, texture(map, q).r.mul(0.7).add(texture(map, q.mul(2.7).add(0.31)).g.mul(0.3))).mul(uClouds.z).oneMinus();
}
