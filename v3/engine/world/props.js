import { atan2, cos, hypot, sin } from '../core/math.js';
import { stream } from '../core/random.js';
import { offLine } from '../core/route.js';
import { insideBuilding, toLocal, toWorld } from '../build/plans.js';

const round = (radius, bare, lean = 0) => ({ radius, bare, lean }), box = (width, depth, bare, lean = 0) => ({ width, depth, radius: hypot(width, depth) / 2, bare, lean });

/**
 * Things that people leave around a village. To add one, give it a line here and a drawing in src/build/props.js that stays inside this shape
 * up to a height of 1.3 m. `bare` is the share of its circle where no grass grows. `lean`, the last number, is for things that are only put
 * down: they lean with the ground, by this much rise over run at most, and are never placed where it is steeper. The others stand upright.
 */
export const PROPS = {
  well: round(1.1, 1), stall: box(2.75, 1.45, 0.6), bench: box(1.66, 0.74, 0, 0.1), signpost: round(0.3, 0), barrels: round(0.78, 0.8, 0.1), crates: box(1.46, 0.76, 0.8, 0.1),
  woodpile: box(2.02, 0.96, 0.7), laundry: box(3.4, 0.5, 0), garden: box(2.32, 2.46, 0.8, 0.1), cart: box(1.5, 3, 0, 0.1), hay: round(0.84, 1, 0.1), campfire: round(1.5, 1, 0.26), boat: box(1.4, 3.76, 0),
};

/** The kinds of fences, and half the width of each in metres. */
export const FENCES = { picket: 0.1, rail: 0.1, stone: 0.24 };

/** Whether a place is inside a prop, or closer to it than `gap` metres. One with a `width` and a `depth` is a box turned by its angle. The others are round. */
export function insideProp(p, x, z, gap = 0) {
  if (!p.width) return hypot(x - p.x, z - p.z) < p.radius + gap;
  // Most questions are about places far away.
  if (Math.abs(x - p.x) + Math.abs(z - p.z) > (p.radius + gap) * 2) return false;
  const q = toLocal(p, { x, z });
  return Math.abs(q.x) < p.width / 2 + gap && Math.abs(q.z) < p.depth / 2 + gap;
}

/** Fences around front gardens and things on the square, beside the houses, on the beach and at the dock. */
export function placeProps(field, seed, { center, buildings, lamps, dock, bridges }) {
  const r = stream(seed, 'things'), props = [], fences = [];
  /** Whether a circle lies on dry, even ground away from paths. */
  const even = (x, z, radius, most) => { const y = field.heightAt(x, z); for (let k = 0; k < 12; k++) for (const d of [0, 0.5, 1]) { const px = x + cos(k * 0.5236) * radius * d, pz = z + sin(k * 0.5236) * radius * d; if (field.pathAt(px, pz) > 0.02 || field.riverAt(px, pz) > 0 || Math.abs(field.heightAt(px, pz) - y) > most) return false; } return y > 0.6; };
  const free = (x, z, radius, gap) => !buildings.some((b) => insideBuilding(b, x, z, radius + gap)) && !props.some((p) => hypot(p.x - x, p.z - z) < p.radius + radius + 0.3) && !lamps.some((l) => hypot(l.x - x, l.z - z) < radius + 0.4)
    && !fences.some((f) => f.points.some((p) => hypot(p.x - x, p.z - z) < radius + 0.9)) && !bridges.some((b) => hypot(b.x - x, b.z - z) < b.length / 2 + radius + 1) && !(dock && hypot(dock.x - x, dock.z - z) < radius + 2.5);
  const add = (kind, x, z, angle, most = 0.25, gap = 0.05) => { const { bare, lean, ...shape } = PROPS[kind], { radius } = shape; if (!even(x, z, radius, lean ? lean * radius : most) || !free(x, z, radius, gap)) return false; props.push({ kind, x, y: field.heightAt(x, z), z, angle, ...shape }); return true; };

  // Around the square, facing its middle.
  for (const kind of ['well', 'stall', 'bench', 'signpost', 'bench', 'stall', 'cart']) {
    // First beside the paving, then a little further out.
    const start = r.range(0, Math.PI * 2);
    for (let k = 0; k < 144; k++) { const a = start + k * 0.2618, away = 4.35 + PROPS[kind].radius + Math.floor(k / 24) * 1.1, x = center.x + cos(a) * away, z = center.z + sin(a) * away; if (add(kind, x, z, atan2(center.x - x, center.z - z), 0.38, 0.9)) break; }
  }
  for (const b of buildings) {
    if (b.plan.kind === 'tower') continue;
    const { width: w, depth: d } = b.plan;
    // A fence around the front garden, wherever the ground allows it. The path to the door opens a gap in it.
    if (b.plan.kind === 'house' && r.chance(0.75)) {
      const side = w / 2 + r.range(1.7, 2.3), front = d / 2 + r.range(3, 3.8), kind = r.pick(['picket', 'picket', 'rail', 'stone']), corners = [{ x: -side, z: 0 }, { x: -side, z: front }, { x: side, z: front }, { x: side, z: 0 }]; let run = [];
      const close = () => { if (run.length > 4) fences.push({ kind, points: run }); run = []; }; // a lone corner of a fence looks lost
      for (let c = 0; c < 3; c++) {
        const p = corners[c], q = corners[c + 1], count = Math.round(hypot(q.x - p.x, q.z - p.z) / 1.5);
        for (let i = c ? 1 : 0; i <= count; i++) {
          const t = i / count, at = toWorld(b, { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }), y = field.heightAt(at.x, at.z), last = run.at(-1);
          const good = even(at.x, at.z, 0.65, 0.45) && !buildings.some((o) => insideBuilding(o, at.x, at.z, 0.5)) && !lamps.some((l) => offLine(l, at, last ?? at) < 0.7) && !props.some((o) => hypot(o.x - at.x, o.z - at.z) < o.radius + 0.7) && !bridges.some((o) => hypot(o.x - at.x, o.z - at.z) < o.length / 2 + 1.5) && !fences.some((f) => f.points.some((o) => hypot(o.x - at.x, o.z - at.z) < 1.2));
          if (!good || (last && Math.abs(y - last.y) > 0.7)) close();
          if (good) run.push({ x: at.x, y, z: at.z });
        }
      }
      close();
    }
    // Against its walls: at both sides and behind.
    const kinds = b.plan.kind === 'town' ? ['barrels', 'crates', 'cart'] : ['woodpile', 'barrels', 'garden', 'crates', 'laundry', 'hay', 'cart'];
    for (let n = r.int(2, 4); n > 0 && kinds.length; n--) {
      const kind = kinds.splice(r.int(0, kinds.length - 1), 1)[0]; if (kind === 'cart' && props.filter((p) => p.kind === kind).length > 2) continue;
      for (let i = 0; i < 10; i++) {
        const side = r.pick([-1, 0, 1]), gap = PROPS[kind].radius + (kind === 'garden' || kind === 'laundry' ? 0.9 : 0.42), at = toWorld(b, side ? { x: side * (w / 2 + gap), z: r.range(-d / 2, d / 2 - 0.5) } : { x: r.around(w / 2 - 0.5), z: -d / 2 - gap });
        if (add(kind, at.x, at.z, b.angle + (side ? (side * Math.PI) / 2 : Math.PI))) break;
      }
    }
  }
  // A fire on the beach, not far from the dock.
  const near = dock ?? center;
  for (let i = 0; i < 300; i++) { const a = r.range(0, Math.PI * 2), away = r.range(6, 45), x = near.x + cos(a) * away, z = near.z + sin(a) * away, y = field.heightAt(x, z); if (y > 0.75 && y < 1.7 && add('campfire', x, z, a, 0.4)) break; }
  if (dock) {
    // A boat beside the pier, on whichever side and as near to the land as the water is deep enough.
    const { bare, lean, ...shape } = PROPS.boat, first = r.pick([-1, 1]), turn = r.around(0.12), s = sin(dock.angle), c = cos(dock.angle);
    const berth = [0.5, 0.6, 0.7, 0.79, 0.86].flatMap((t) => [first, -first].map((side) => ({ x: dock.x + s * dock.length * t + c * side * 2.4, z: dock.z + c * dock.length * t - s * side * 2.4 }))).find((p) => [-1.9, 0, 1.9].every((d) => [-0.8, 0, 0.8].every((o) => field.heightAt(p.x + s * d + c * o, p.z + c * d - s * o) < -0.6)));
    if (berth) props.push({ kind: 'boat', ...berth, y: 0, angle: dock.angle + turn, ...shape });
  }
  return { props, fences };
}
