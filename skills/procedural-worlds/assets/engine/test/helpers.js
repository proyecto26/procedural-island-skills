import { buildBuilding } from '../src/build/buildings.js';
import { Kit } from '../src/build/kit.js';
import { footprint, planBuilding } from '../src/build/plans.js';
import { roomOf } from '../src/build/rooms.js';
import { STYLES } from '../src/build/styles.js';
import { createRiverGeometry } from '../src/render/water.js';
import { generateWorld, reviveWorld } from '../src/world/generate.js';
import { validateWorld } from '../src/world/validate.js';

export const village = generateWorld('village', 26);
/** What the validator says about village 26 with one thing changed. Copies one world instead of making it each time. */
export const broken = (edit) => { const w = reviveWorld(structuredClone(village)); edit(w); return validateWorld(w).join(); };
/** A function that gives the height of the drawn water over a place, read from the triangles of the mesh, or null beside it. */
export function drawnWater(world) {
  const g = createRiverGeometry(world), at = g.attributes.position, size = world.field.step / 2, cells = new Map(), key = (x, z) => `${Math.floor(x / size)},${Math.floor(z / size)}`, points = [];
  for (let i = 0; i < g.drawRange.count; i += 3) {
    const t = [0, 1, 2].map((k) => { const v = g.index.getX(i + k); return [at.getX(v), at.getY(v), at.getZ(v)]; }), lo = [0, 2].map((a) => Math.min(...t.map((p) => p[a]))), hi = [0, 2].map((a) => Math.max(...t.map((p) => p[a]))), seen = new Set();
    for (const x of [lo[0], hi[0]]) for (const z of [lo[1], hi[1]]) seen.add(key(x, z));
    for (const k of seen) (cells.get(k) ?? cells.set(k, []).get(k)).push(t);
    points.push(t);
  }
  const height = (x, z) => {
    for (const [a, b, c] of cells.get(key(x, z)) ?? []) {
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]), u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
      if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) return a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
    }
    return null;
  };
  return { height, triangles: points, geometry: g };
}
export const partsOf = (plan) => { const kit = new Kit(); buildBuilding(kit, plan); return kit; };
/** Every kind and style of building that can be entered. */
export const kinds = [...Object.keys(STYLES).filter((s) => s !== 'town').map((style) => ({ kind: 'house', style })), { kind: 'town', style: 'town' }];
/** The first `count` plans of each of them. */
export const plans = (count) => kinds.flatMap((k) => Array.from({ length: count }, (_, seed) => planBuilding(seed * 31 + 7, k)));
/** A building at a place, as a world has it. */
export const standing = (plan, at = { x: 0, y: 0, z: 0, angle: 0 }) => ({ ...at, plan, reach: Math.max(...footprint(plan).map((f) => Math.hypot(f.x, f.z) + (f.r ?? Math.hypot(f.w, f.d) / 2))) });
/** Every storey of a plan, as [its number, its room, a name for messages]. */
export const storeys = (plan) => Array.from({ length: plan.floors }, (_, k) => [k, roomOf(plan, k), `${plan.style} ${plan.seed}, storey ${k}`]);
