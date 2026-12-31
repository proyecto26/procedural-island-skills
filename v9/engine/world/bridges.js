import { atan2, hypot } from '../core/math.js';
import { clamp, lerp, stream } from '../core/random.js';
import { toLocal, toWorld } from '../build/plans.js';
import { FIXED } from './terrain.js';

/** How far the bridge reaches past the water on each side, and how far past its end the ground is flat. */
const LANDING = 1.7, APRON = 1.4;

/** Height of a bridge's deck at a place, or null beside it. `from` and `to` are the heights of its two ends. */
export function deckAt(b, x, z) {
  if (Math.abs(x - b.x) + Math.abs(z - b.z) > b.length + b.width) return null; // far away, the usual case
  const p = toLocal(b, { x, z }), t = p.z / b.length + 0.5;
  return Math.abs(p.x) > b.width / 2 || t < 0 || t > 1 ? null : lerp(b.from, b.to, t) + b.rise * 4 * t * (1 - t);
}

/** The pier: metres it reaches back over the land, half its width, and how far the top of its planks lies over its height. */
export const PIER = { back: 1.6, half: 1.1, plank: 0.035 };

/** Height of the pier's deck at a place, or null beside it. */
export function pierAt(d, x, z) {
  if (!d) return null;
  const p = toLocal(d, { x, z });
  return Math.abs(p.x) > PIER.half || p.z < -PIER.back || p.z > d.length ? null : d.y + PIER.plank;
}

/** Whether a place is on the pier or the ground before it, or closer to them than `gap` metres. */
export function nearPier(d, x, z, gap = 0) {
  if (!d) return false;
  const p = toLocal(d, { x, z }), over = Math.max(0, Math.abs(p.x) - PIER.half), past = Math.max(0, -PIER.back - APRON - p.z, p.z - d.length);
  return hypot(over, past) <= gap;
}

/** A place on the bridge's axis, `past` metres beyond its first (side -1) or second (side 1) end. */
export const endOf = (b, side, past = 0) => toWorld(b, { x: 0, z: side * (b.length / 2 + past) });

/** Flat ground where a deck ends, as wide as the deck and `APRON` metres long. `end` is how far from the middle of `b` that is, on one side. */
function apron(field, b, side, end, width, y) {
  const e = toWorld(b, { x: 0, z: side * (end + APRON / 2) }); field.level(e.x, e.z, y, 1.5, 3);
  // Over the top of a bank too, which is lower. One cell more, because the ground is drawn between grid points.
  const more = field.step * 1.5;
  field.around(e.x, e.z, width + APRON, (x, z, k) => { const p = toLocal(b, { x, z }), past = p.z * side - end; if (Math.abs(p.x) < width / 2 + more && past > -more && past < APRON + more && field.river[k] < 0.9) { field.heights[k] = y; field.fixed[k] = FIXED.built; } });
}

/** Levels the ground before the pier and keeps the ground under it below its planks. Returns the places where a walker comes to it, steps on it and has arrived. */
export function landPier(field, d) {
  const width = PIER.half * 2, y = d.y + PIER.plank;
  apron(field, d, -1, PIER.back, width, y);
  field.around(d.x, d.z, d.length + 2, (x, z, k) => { const p = toLocal(d, { x, z }); if (Math.abs(p.x) < PIER.half + field.step && p.z > -PIER.back + 0.05 && p.z < d.length) field.heights[k] = Math.min(field.heights[k], p.z < -PIER.back + field.step * 1.5 ? y - 0.03 : d.y - 0.14); });
}
export const pierSteps = (d) => [-PIER.back - APRON, -PIER.back - 0.02, 0].map((z) => toWorld(d, { x: 0, z }));

/** Up to `count` crossings near the village, where the banks are low and level. Flattens the ground at their ends. */
export function placeBridges(field, river, seed, center, count = 2) {
  const r = stream(seed, 'bridges'), found = [], { points, mouth } = river;
  for (let i = 12; i < mouth - 6; i += 2) {
    const p = points[i], a = points[i - 4], b = points[i + 4], far = hypot(p.x - center.x, p.z - center.z);
    if (far > 46 || a.y - b.y > 0.5) continue;
    const bridge = { x: p.x, z: p.z, angle: atan2(-(b.z - a.z), b.x - a.x), length: 2 * (p.half + LANDING), width: 2.3, water: p.y };
    const [from, to] = [-1, 1].map((side) => { const e = endOf(bridge, side, 0.4), y = field.heightAt(e.x, e.z); return y < p.y + 0.1 || y > p.y + 3.2 || field.riverAt(e.x, e.z) > 0 ? NaN : clamp(y, p.y + 0.85, p.y + 1.7); });
    const beyond = [[-1, from], [1, to]].map(([side, y]) => { const e = endOf(bridge, side, 4), v = field.heightAt(e.x, e.z); return v < 1 || field.riverAt(e.x, e.z) > 0 ? NaN : Math.abs(v - y); });
    const uneven = Math.abs(from - to) * 6 + beyond[0] * 3 + beyond[1] * 3;
    // Any comparison with NaN is false, so an unsuitable place never gets in.
    if (Math.abs(from - to) < 0.7 && uneven < 16) found.push({ score: far * 0.6 + uneven, ...bridge, from, to, rise: bridge.length * 0.07 });
  }
  const bridges = [];
  for (const { score, ...b } of found.sort((a, b) => a.score - b.score)) {
    if (bridges.length === count || bridges.some((o) => hypot(o.x - b.x, o.z - b.z) < 16)) continue;
    bridges.push({ kind: r.chance(0.6) ? 'stone' : 'timber', ...b });
    for (const [side, y] of [[-1, b.from], [1, b.to]]) apron(field, b, side, b.length / 2, b.width, y);
  }
  return bridges;
}

/** Where walkers step on and off: `outer` on the flat ground, `inner` at the end of the deck. */
export const landings = (b) => [-1, 1].map((side) => ({ outer: endOf(b, side, APRON), inner: endOf(b, side) }));
