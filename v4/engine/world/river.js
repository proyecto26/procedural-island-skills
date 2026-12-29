import { cos, hypot, sin } from '../core/math.js';
import { cheapest, rounded } from '../core/route.js';
import { clamp, createNoise, lerp, smoothstep, stream } from '../core/random.js';
import { FIXED, FLOW } from './terrain.js';

/** Dry bank beside the water, in metres, that nothing may move after the river is cut. */
export const BANK = 1.2;
/** The river ends a little above the sea, so its surface can fade into it. */
const MOUTH = 0.04, STEP = 0.5;

/**
 * Cuts a river from the mountain, past the village, to the sea. Returns { points, mouth }: one point every half
 * metre with the height of the water `y` and half its width `half`, and the index where it meets the sea. Also fills
 * `field.river` (1 in the water, 0 past the bank) and `field.water` (its height). Null when there is no way through.
 */
export function carveRiver(field, [narrow, wide], seed, center) {
  const course = findCourse(field, seed, center);
  if (!course) return null;
  const line = evenly(course), ground = line.map((p) => field.heightAt(p.x, p.z)), last = line.length - 1;
  const mouth = Math.max(1, ground.findIndex((y, i) => i > last / 3 && y < 0.3));
  // Water never climbs: where the land rises, the river cuts deeper.
  const level = []; ground.forEach((y, i) => level.push(Math.max(MOUTH, Math.min(level[i - 1] ?? Infinity, y - 0.75))));
  // Steep parts become pools joined by falls. Going upstream, each pool keeps the level of the one below until a fall is due.
  const y = [...level], r = stream(seed, 'falls');
  let due = 1;
  for (let i = last - 1; i >= 0; i--) {
    const steep = level[Math.max(0, i - 4)] - level[Math.min(last, i + 4)] > 8 * STEP * 0.26;
    y[i] = steep && level[i] - y[i + 1] < due ? y[i + 1] : level[i];
    if (y[i] > y[i + 1]) due = r.range(0.5, 2);
  }
  const points = line.map((p, i) => ({ x: p.x, y: y[i], z: p.z, half: (lerp(narrow, wide, i / last) / 2) * lerp(0.35, 1, smoothstep(0, 14, i)) * (1 + smoothstep(mouth - 12, mouth + 6, i) * 0.7) }));
  const { noise } = createNoise(stream(seed, 'lips').next() * 4294967296);
  fill(field, points, noise);
  settle(field, points);
  carve(field, points, mouth);
  // The course tells the height of the finished surface.
  points.forEach((p, i) => { p.y = Math.min(points[i - 1]?.y ?? Infinity, field.flowAt(p.x, p.z)); });
  return { points, mouth };
}

/** The way of the water: down from high ground to a place beside the village, and on to the sea. */
function findCourse(field, seed, center) {
  const { noise } = createNoise(stream(seed, 'river').next() * 4294967296), cell = 2, n = Math.floor(field.size / cell);
  const at = (k) => ({ x: ((k % n) - n / 2) * cell, z: (Math.floor(k / n) - n / 2) * cell }), id = (x, z) => Math.round(z / cell + n / 2) * n + Math.round(x / cell + n / 2);
  const height = new Float32Array(n * n), price = new Float32Array(n * n), far = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) { const { x, z } = at(k); height[k] = field.heightAt(x, z); far[k] = hypot(x - center.x, z - center.z); price[k] = 0.35 + clamp(noise(x * 0.06, z * 0.06) + 0.5, 0, 1) * 1.3 + (far[k] < 13 ? 30 : 0); }
  const flow = (start, down, isGoal, closed = () => 0) => cheapest(start, isGoal, (k, visit) => {
    const i = k % n, j = Math.floor(k / n);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || i + dx < 1 || j + dz < 1 || i + dx > n - 2 || j + dz > n - 2) continue;
      const next = k + dz * n + dx, climb = (height[next] - height[k]) * (down ? 1 : -1);
      visit(next, (dx && dz ? 2.828 : 2) * (price[next] + closed(next)) + Math.max(0, climb) * 14);
    }
  });
  const top = Math.max(center.y + 4, center.y + (height.reduce((a, b) => Math.max(a, b)) - center.y) * 0.42);
  let best = null;
  for (let a = 0; a < 10; a++) {
    const beside = id(center.x + cos(a * 0.6283) * 17, center.z + sin(a * 0.6283) * 17);
    if (!(height[beside] > 1) || height[beside] > center.y + 3) continue;
    const up = flow(beside, false, (k) => height[k] >= top && far[k] > 20);
    if (!up || best && up.cost > best.cost) continue;
    // Keep the lower half away from the upper half, or the river would run beside itself.
    const start = at(beside), taken = up.nodes.map(at).filter((p) => hypot(p.x - start.x, p.z - start.z) > 7);
    const near = new Set(taken.flatMap((p) => { const out = []; for (let x = -8; x <= 8; x += cell) for (let z = -8; z <= 8; z += cell) out.push(id(p.x + x, p.z + z)); return out; }));
    const down = flow(beside, true, (k) => height[k] < -1.2, (k) => (near.has(k) ? 25 : 0));
    if (down && (!best || up.cost + down.cost < best.cost)) best = { cost: up.cost + down.cost, nodes: [...up.nodes.reverse(), ...down.nodes.slice(1)] };
  }
  if (!best) return null;
  let line = best.nodes.map(at);
  for (let pass = 0; pass < 2; pass++) line = line.map((p, i) => { if (!i || i === line.length - 1) return p; const [a, b] = [line[i - 1], line[i + 1]]; return { x: (a.x + p.x * 2 + b.x) / 4, z: (a.z + p.z * 2 + b.z) / 4 }; });
  // Run on under the sea, where the surface fades out.
  const end = line.at(-1), from = line[Math.max(0, line.length - 4)], l = hypot(end.x - from.x, end.z - from.z) || 1;
  return rounded([...line, { x: end.x + ((end.x - from.x) / l) * 9, z: end.z + ((end.z - from.z) / l) * 9 }]);
}

function evenly(line) {
  const out = [line[0]];
  let rest = STEP;
  for (let i = 1; i < line.length; i++) { const p = line[i - 1], q = line[i], length = hypot(q.x - p.x, q.z - p.z); for (; rest <= length; rest += STEP) out.push({ x: lerp(p.x, q.x, rest / length), z: lerp(p.z, q.z, rest / length) }); rest -= length; }
  return out;
}

/** The point of the river nearest to every grid point around it: metres past the water's edge, place along it, and which side. */
function* around(field, points) {
  const nearest = new Map(), reach = BANK + 7;
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i], q = points[i + 1], l2 = Math.max((q.x - p.x) * (q.x - p.x) + (q.z - p.z) * (q.z - p.z), 1e-6);
    field.around((p.x + q.x) / 2, (p.z + q.z) / 2, STEP / 2 + p.half + reach, (x, z, k) => {
      const t = clamp(((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / l2, 0, 1), half = lerp(p.half, q.half, t), away = hypot(x - lerp(p.x, q.x, t), z - lerp(p.z, q.z, t)), d = away - half;
      if (d < (nearest.get(k)?.d ?? reach)) nearest.set(k, { d, half, along: i + t, across: (x - p.x) * (q.z - p.z) - (z - p.z) * (q.x - p.x) < 0 ? -away : away });
    });
  }
  yield* nearest;
}

/** Sets the height of the water. Falls break along a ragged lip: beside the middle, water drops a little earlier or later. */
function fill(field, points, noise) {
  for (const [k, { d, along, across }] of around(field, points)) {
    const shift = (noise(across * 0.9, along * 0.04) - noise(0, along * 0.04)) * 3.2 * (1 - smoothstep(-0.6, 0.4, d));
    const at = clamp(along + shift, 0, points.length - 1.001), i = Math.floor(at);
    field.water[k] = lerp(points[i].y, points[i + 1].y, at - i);
  }
}

/** Every 2 cm of the course, in order. Water is drawn as triangles, so it must be checked between the points of the course too. */
function* downstream(points) {
  for (let i = 0; i < points.length - 1; i++) for (let t = 0; t < 1; t += 0.04) yield [lerp(points[i].x, points[i + 1].x, t), lerp(points[i].z, points[i + 1].z, t)];
}

/** Lowers the corners that would make the surface climb in a bend or at a ragged lip. Only ever lowers, so it ends. */
function settle(field, points) {
  for (let pass = 0, moved = true; moved && pass < 60; pass++) {
    let lowest = Infinity; moved = false;
    for (const [x, z] of downstream(points)) {
      const y = field.surface(field.water, x, z);
      if (y > lowest + 0.01) { for (const k of field.cornersAt(x, z)) field.water[k] = Math.min(field.water[k], lowest); moved = true; } else lowest = Math.min(lowest, y);
    }
  }
}

/** Whether the surface, as it is drawn, rises anywhere along the course. */
export function climbs(field, points, allowed) {
  let lowest = Infinity;
  for (const [x, z] of downstream(points)) { const y = field.flowAt(x, z); if (y > lowest + allowed) return true; lowest = Math.min(lowest, y); }
  return false;
}

/** Whether the grid has the river where its course runs, and nowhere else. */
export function inPlace(field, points) {
  const due = new Map(); for (const [k, { d }] of around(field, points)) due.set(k, 1 - smoothstep(0, BANK, d));
  return field.river.every((v, k) => Math.abs(v - (due.get(k) ?? 0)) < 1e-4);
}

function carve(field, points, mouth) {
  const n = field.resolution, land = Float32Array.from(field.heights), found = [...around(field, points)];
  for (const [k, { d }] of found) field.river[k] = 1 - smoothstep(0, BANK, d);
  for (const [k, { d, half, along }] of found) {
    const y = field.water[k], across = d / half + 1, sea = smoothstep(mouth - 4, mouth + 2, along);
    // The bank stands half a metre over the water. In the sea there is none.
    const bank = lerp(y + 0.5, Math.min(land[k], y + 0.5), sea);
    // The drawn water ends in cells that touch the river, so every corner of those belongs to the bank and never moves again.
    let edge = false; for (const o of [-n - 1, -n, -n + 1, -1, 0, 1, n - 1, n, n + 1]) edge ||= field.river[k + o] > 0;
    // The surface curves over a lip and into a pool. The bed lies below both the curve and the grid, so there is water everywhere.
    if (d < 0) field.heights[k] = Math.min(land[k], Math.min(y, field.flowPoint((k % n) * FLOW, Math.floor(k / n) * FLOW)) - (0.35 + half * 0.22) * (1 - across * across));
    else if (d < BANK || edge) field.heights[k] = lerp(lerp(y, Math.min(y, land[k]), sea), bank, smoothstep(0, BANK, d));
    // Then the bank meets the land: gently where the cut is shallow, as a gorge where it is deep.
    else field.heights[k] = lerp(bank, land[k], smoothstep(BANK, BANK + clamp(1.6 + Math.abs(land[k] - bank) * 1.1, 2, 5.8), d));
    if (edge) field.fixed[k] = FIXED.river;
  }
}
