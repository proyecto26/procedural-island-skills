import { cos, hypot, sin } from '../core/math.js';
import { clamp, createNoise, lerp, smoothstep, stream } from '../core/random.js';

export const SEABED = -9;
/** Metres between two points of the grid. A larger world has more of them, not coarser ground. */
export const STEP = 0.5;
/**
 * Who may still move the ground at a point. A plot is levelled, but paths may cut into it. The banks of a river may only rise, and its bed
 * stays (see Heightfield.move). What is built never moves again, and shapes the land beside it.
 */
export const FIXED = { free: 0, plot: 1, river: 2, built: 3 };

/** The surface of a river has this many points to each cell of the grid, so its falls bend instead of folding. */
export const FLOW = 3;
/** How much the four grid points around a place count, one row for each of those points (a cubic B-spline). */
const BEND = [0, 1 / 3, 2 / 3].map((t) => { const s = 1 - t; return [(s * s * s) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * s * s * s - 6 * s * s + 4) / 6, (t * t * t) / 6]; });

/** A square grid of heights in metres, read as the triangles that are drawn. Everything stands on this one surface. */
export class Heightfield {
  constructor(size, cells = Math.round(size / STEP)) {
    this.size = size; this.cells = cells; this.resolution = cells + 1; this.step = size / cells;
    this.heights = new Float32Array(this.resolution * this.resolution);
    this.path = new Float32Array(this.resolution * this.resolution); // 1 on paths, 0 away from them
    this.river = new Float32Array(this.resolution * this.resolution); // 1 in the river, 0 past its banks
    this.water = new Float32Array(this.resolution * this.resolution); // height of the river's surface, near the river
    this.fixed = new Uint8Array(this.resolution * this.resolution); // see FIXED
  }
  /** Gives a field its methods back after structuredClone or postMessage, which keep only the data. */
  static from(data) { return Object.assign(Object.create(Heightfield.prototype), data); }
  world(i) { return (i / this.cells - 0.5) * this.size; }
  read(data, x, z) {
    const u = clamp((x / this.size + 0.5) * this.cells, 0, this.cells - 1e-4), v = clamp((z / this.size + 0.5) * this.cells, 0, this.cells - 1e-4);
    const i = Math.floor(u), j = Math.floor(v), k = j * this.resolution + i;
    return lerp(lerp(data[k], data[k + 1], u - i), lerp(data[k + this.resolution], data[k + this.resolution + 1], u - i), v - j);
  }
  /** The height of the ground as it is drawn: each cell is two triangles, split the way PlaneGeometry splits them. */
  heightAt(x, z) { return this.surface(this.heights, x, z); }
  /** The height of the water over a place, river or sea, or null where it is dry. */
  waterAt(x, z) {
    const ground = this.heightAt(x, z), level = this.riverAt(x, z) > 0 ? this.flowAt(x, z) : 0;
    return level > ground ? level : ground < 0 ? 0 : null;
  }
  /** The height of the river's surface, as it is drawn. It only means something where `riverAt` is over 0. */
  flowAt(x, z) {
    const n = this.cells * FLOW, u = clamp((x / this.size + 0.5) * n, 0, n - 1e-3), v = clamp((z / this.size + 0.5) * n, 0, n - 1e-3);
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, right = this.flowPoint(i + 1, j), below = this.flowPoint(i, j + 1);
    if (fx + fz <= 1) { const here = this.flowPoint(i, j); return here + (right - here) * fx + (below - here) * fz; }
    const far = this.flowPoint(i + 1, j + 1);
    return far + (below - far) * (1 - fx) + (right - far) * (1 - fz);
  }
  /** One point of that surface, counted in thirds of a cell: a smooth curve through the grid in the river, and the grid's own height at the banks, which hold the water. */
  flowPoint(i, j) {
    const x = this.world(i / FLOW), z = this.world(j / FLOW), flat = this.surface(this.water, x, z), smooth = smoothstep(0.35, 0.98, this.riverAt(x, z));
    if (smooth === 0) return flat;
    const n = this.cells, col = Math.floor(i / FLOW), row = Math.floor(j / FLOW), across = BEND[i % FLOW], down = BEND[j % FLOW]; let sum = 0;
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) sum += this.water[clamp(row + b - 1, 0, n) * this.resolution + clamp(col + a - 1, 0, n)] * across[a] * down[b];
    return lerp(flat, sum, smooth);
  }
  surface(h, x, z) {
    const u = clamp((x / this.size + 0.5) * this.cells, 0, this.cells - 1e-4), v = clamp((z / this.size + 0.5) * this.cells, 0, this.cells - 1e-4);
    const i = Math.floor(u), j = Math.floor(v), k = j * this.resolution + i, fx = u - i, fz = v - j;
    const right = h[k + 1], below = h[k + this.resolution];
    if (fx + fz <= 1) return h[k] + (right - h[k]) * fx + (below - h[k]) * fz;
    const far = h[k + this.resolution + 1];
    return far + (below - far) * (1 - fx) + (right - far) * (1 - fz);
  }
  /** The three grid points of the drawn triangle over a place. */
  cornersAt(x, z) {
    const u = clamp((x / this.size + 0.5) * this.cells, 0, this.cells - 1e-4), v = clamp((z / this.size + 0.5) * this.cells, 0, this.cells - 1e-4);
    const i = Math.floor(u), j = Math.floor(v), k = j * this.resolution + i;
    return [k + 1, k + this.resolution, u - i + v - j <= 1 ? k : k + this.resolution + 1];
  }
  pathAt(x, z) { return this.read(this.path, x, z); }
  riverAt(x, z) { return this.read(this.river, x, z); }
  slopeAt(x, z, reach = 0.6) {
    return hypot(this.heightAt(x + reach, z) - this.heightAt(x - reach, z), this.heightAt(x, z + reach) - this.heightAt(x, z - reach)) / (2 * reach);
  }
  /** Calls edit(x, z, index) for every grid point within `radius` of a place. */
  around(x, z, radius, edit) {
    const lo = (v) => clamp(Math.floor(((v - radius) / this.size + 0.5) * this.cells), 0, this.cells), hi = (v) => clamp(Math.ceil(((v + radius) / this.size + 0.5) * this.cells), 0, this.cells);
    for (let j = lo(z); j <= hi(z); j++) for (let i = lo(x); i <= hi(x); i++) edit(this.world(i), this.world(j), j * this.resolution + i);
  }
  /** Moves a point that is not built. The banks of a river rise to meet a path, less and less towards the water, but never sink: they hold it. */
  move(k, y) { const h = this.heights; h[k] = this.fixed[k] === FIXED.river ? lerp(Math.max(h[k], y), h[k], this.river[k]) : y; }
  /** Keeps the ground within `radius` metres as it is now, wherever test(x, z) agrees. */
  build(x, z, radius, test) { this.around(x, z, radius, (gx, gz, k) => { if (test(gx, gz)) this.fixed[k] = FIXED.built; }); }
  /** Levels a round plot and blends it into the land around it, leaving earlier plots as they are. */
  level(x, z, y, radius, blend) {
    this.around(x, z, radius + blend, (gx, gz, k) => {
      if (this.fixed[k]) return;
      const d = hypot(gx - x, gz - z);
      this.heights[k] = lerp(y, this.heights[k], smoothstep(radius, radius + blend, d));
      if (d <= radius) this.fixed[k] = FIXED.plot;
    });
  }
}

export function createLand(recipe, seed) {
  const { fbm, noise } = createNoise(stream(seed, 'noise').next() * 4294967296), r = stream(seed, 'land');
  const field = new Heightfield(recipe.radius * 2.75), start = r.range(0, Math.PI * 2);
  const peaks = Array.from({ length: recipe.mountains.count }, (_, i) => {
    const a = start + (i / recipe.mountains.count) * 2.4 + r.around(0.25), d = recipe.radius * r.range(0.38, 0.52);
    return { x: cos(a) * d, z: sin(a) * d, height: r.range(...recipe.mountains.height), width: r.range(...recipe.mountains.width) };
  });
  const ridged = (x, z) => { let sum = 0, amp = 0.55, keep = 1; for (let o = 0; o < 5; o++) { const v = (1 - Math.abs(noise(x, z))) * (1 - Math.abs(noise(x, z))) * keep; sum += v * amp; keep = clamp(v * 1.6, 0, 1); x = x * 2.07 + 11.3; z = z * 2.07 - 4.1; amp *= 0.5; } return sum; };
  for (let j = 0; j < field.resolution; j++) for (let i = 0; i < field.resolution; i++) {
    const x = field.world(i), z = field.world(j);
    const inland = 1 - hypot(x, z) / (recipe.radius * (1 + fbm(x * 0.018, z * 0.018, 4) * 0.62));
    let y;
    if (inland < 0) y = Math.max(SEABED, inland * 34 + noise(x * 0.09, z * 0.09) * 0.7 * smoothstep(0, -0.12, inland));
    else {
      y = inland * 4 + 1.6 * smoothstep(0.03, 0.14, inland) + (fbm(x * 0.03, z * 0.03) + 0.25) * recipe.hills * 2 * smoothstep(0.06, 0.3, inland);
      const wx = x + fbm(x * 0.05, z * 0.05 + 50) * 9, wz = z + fbm(x * 0.05 + 90, z * 0.05) * 9;
      let rise = 0;
      for (const p of peaks) { const near = clamp(1 - hypot(wx - p.x, wz - p.z) / p.width, 0, 1); rise = Math.max(rise, p.height * near * Math.sqrt(Math.sqrt(near))); }
      y += rise * (0.55 + ridged(x * 0.029, z * 0.029) * 0.62) * smoothstep(0, 0.12, inland);
    }
    // Towards the border of the map the floor drops to the depth of the open sea around it.
    field.heights[j * field.resolution + i] = lerp(SEABED, y, smoothstep(0, 0.09, Math.min(i, j, field.cells - i, field.cells - j) / field.cells));
  }
  erode(field, stream(seed, 'rain'), Math.round(field.cells * field.cells * 0.475));
  return { field, peaks };
}

/**
 * Earthworks. Beside a path, a square or a building the land may climb or fall gently at first, then ever more
 * steeply, so a path cut into a hill runs between slopes and not between walls. Land that already does so stays.
 */
export function slopeBanks(field, seed) {
  const { heights: h, path, fixed, resolution: n, step } = field, { noise } = createNoise(stream(seed, 'banks').next() * 4294967296), FAR = 14, ease = new Float32Array(n * n);
  const built = (k) => fixed[k] === FIXED.built || path[k] > 0.5;
  /** The most that point k may differ from built point s. No two banks are equally steep. */
  const climb = (k, s) => {
    const i = k % n, j = Math.floor(k / n), d = hypot(i - (s % n), j - Math.floor(s / n)) * step;
    if (d > FAR) return Infinity;
    return (0.5 * d + 0.1 * d * d) * (ease[k] ||= 1.05 + 0.3 * noise(i * step * 0.3, j * step * 0.3));
  };
  /** The height that the built points around allow each point: with sign 1 the highest, with sign -1 the lowest, negated. */
  const limit = (sign) => {
    const best = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1);
    for (let k = 0; k < n * n; k++) if (built(k)) { best[k] = sign * h[k]; from[k] = k; }
    const offer = (k, s) => { if (s < 0 || s === from[k]) return; const v = sign * h[s] + climb(k, s); if (v < best[k]) { best[k] = v; from[k] = s; } };
    // Every point asks its neighbours who limits them: once down the grid and once up, twice.
    for (let pass = 0; pass < 2; pass++) {
      for (let k = n + 1; k < n * n - n - 1; k++) if (from[k] !== k) { offer(k, from[k - 1]); offer(k, from[k - n - 1]); offer(k, from[k - n]); offer(k, from[k - n + 1]); }
      for (let k = n * n - n - 2; k > n; k--) if (from[k] !== k) { offer(k, from[k + 1]); offer(k, from[k + n + 1]); offer(k, from[k + n]); offer(k, from[k + n - 1]); }
    }
    return [best, from];
  };
  const [most, under] = limit(1), [least, over] = limit(-1);
  for (let k = 0; k < n * n; k++) {
    if (fixed[k] === FIXED.built || built(k) || most[k] === Infinity || least[k] === Infinity) continue;
    const top = most[k], low = -least[k];
    // Too little room for a gentle bank between two built places: one even slope then, from the lower to the higher.
    if (low >= top) { const a = h[under[k]], b = h[over[k]]; field.move(k, lerp(a, b, (top - a) / (top - a + b - low))); continue; }
    // Rounded where a bank meets the land. On level ground this changes nothing.
    const soft = Math.min(0.8, (top - low) / 2), a = clamp(0.5 + (top - h[k]) / soft / 2, 0, 1), cut = lerp(top, h[k], a) - soft * a * (1 - a), b = clamp(0.5 + (cut - low) / soft / 2, 0, 1);
    field.move(k, lerp(low, cut, b) + soft * b * (1 - b));
  }
}

/** The steepest ground that still counts as path. */
const FOOTING = 0.85;

/** Every triangle of the ground with a place in it where `pathAt` is over a half, and how steep it is: calls visit(corners, slope). */
export function eachPaved(field, visit) {
  const { heights: h, path, resolution: n, step } = field;
  for (let k = 0; k < n * n - n; k++) {
    if (k % n === n - 1) continue;
    // Between its corners the mark is highest at one of them or along the diagonal, which both triangles share.
    const middle = (path[k] + path[k + 1] + path[k + n] + path[k + n + 1]) / 4;
    for (const [a, b, c] of [[k, k + 1, k + n], [k + n + 1, k + n, k + 1]]) if (Math.max(path[a], path[b], path[c], middle) > 0.5) visit([a, b, c], hypot(h[b] - h[a], h[c] - h[a]) / step);
  }
}

/** A path beside a plot or another path at a different height ends where the ground gets steep: what is marked as path can be walked on. */
export function keepWalkable(field) {
  const steep = new Set(); eachPaved(field, (corners, slope) => { if (slope > FOOTING) for (const k of corners) steep.add(k); });
  for (const k of steep) field.path[k] = 0;
}

/** Rain: each drop runs downhill, takes soil where it is fast and drops it where it slows. Carves gullies and fans. */
export function erode(field, r, drops) {
  const { heights: h, resolution: n } = field, step = field.step;
  for (let d = 0; d < drops; d++) {
    let x = r.range(2, n - 3), z = r.range(2, n - 3), dx = 0, dz = 0, speed = 1, water = 1, load = 0;
    if (h[Math.floor(z) * n + Math.floor(x)] < 1.5) continue;
    for (let life = 0; life < 40; life++) {
      const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * n + i, [a, b, c, e] = [h[k], h[k + 1], h[k + n], h[k + n + 1]];
      dx = dx * 0.08 - ((b - a) * (1 - v) + (e - c) * v) * 0.92; dz = dz * 0.08 - ((c - a) * (1 - u) + (e - b) * u) * 0.92;
      const len = hypot(dx, dz); if (len < 1e-5) break;
      dx /= len; dz /= len; x += dx; z += dz;
      if (x < 2 || z < 2 || x > n - 3 || z > n - 3) break;
      const here = lerp(lerp(a, b, u), lerp(c, e, u), v), i2 = Math.floor(x), j2 = Math.floor(z), k2 = j2 * n + i2, u2 = x - i2, v2 = z - j2;
      const next = lerp(lerp(h[k2], h[k2 + 1], u2), lerp(h[k2 + n], h[k2 + n + 1], u2), v2), fall = next - here;
      const room = Math.max(-fall / step, 0.02) * speed * water * 1.6;
      const spread = (amount) => { h[k] += amount * (1 - u) * (1 - v); h[k + 1] += amount * u * (1 - v); h[k + n] += amount * (1 - u) * v; h[k + n + 1] += amount * u * v; };
      if (load > room || fall > 0) { const drop = fall > 0 ? Math.min(fall, load) : (load - room) * 0.3; load -= drop; spread(drop); }
      else { const take = Math.min((room - load) * 0.28, -fall) * smoothstep(1, 3, here); load += take; spread(-take); }
      speed = Math.sqrt(Math.max(0.05, speed * speed - fall * 1.2)); water *= 0.975;
      if (next < 0.5) break;
    }
  }
}
