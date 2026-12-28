import { vary } from './kit.js';
import { HINGE, WALL } from './plans.js';

// The pieces that buildings share. Each one draws in the current frame of the kit: x along the wall, y up, z out of it.

export { WALL };
const IRON = '#26282a';

/** What is left of the span [a, b] beside a hole [c, d], on the side where most of it lies. */
export const beside = ([a, b], [c, d]) => (a + b < c + d ? [a, Math.min(b, c)] : [Math.max(a, d), b]);

/** Stones in staggered courses along x, on the plane z = 0 and `depth` thick. They are cut to fit around `holes`, { x, y, w, h }. */
export function masonry(kit, random, { length, height, depth = 0.34, course = 0.24, stone = 0.55, color, z = 0, rough = 0.03, holes = [] }) {
  const rows = Math.max(1, Math.round(height / course));
  for (let row = 0; row < rows; row++) {
    const h = height / rows;
    for (let x = -length / 2; x < length / 2 - 0.01;) {
      let w = stone * random.range(0.55, 1.45);
      if (length / 2 - x - w < stone * 0.45) w = length / 2 - x;
      const y = (row + 0.5) * h; let span = [x, x + w];
      for (const o of holes) if (y > o.y && y < o.y + o.h) span = beside(span, [o.x - o.w / 2, o.x + o.w / 2]);
      const l = span[1] - span[0]; if (l > 0.07) kit.add('box', 'stone', [span[0] + l / 2, y, z + random.around(rough)], [l - 0.014, h - 0.014, depth], vary(random, color, 0.2), [random.around(0.014), random.around(0.014), random.around(0.012)]);
      x += w;
    }
  }
}

/** Cuts a wall into rectangles that leave its openings free, and calls panel(x0, x1, y0, y1) for each. Returns the bays between the openings, as [x0, x1]. */
export function around(length, height, openings, panel) {
  const bays = [], cut = (x0, x1, y0, y1) => { if (x1 - x0 > 0.01 && y1 - y0 > 0.01) panel(x0, x1, y0, Math.min(y1, height)); }; let left = -length / 2;
  for (const o of [...openings].sort((a, b) => a.x - b.x)) {
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2;
    cut(left, x0, 0, height); bays.push([left, x0]); cut(x0, x1, 0, o.y); cut(x0, x1, o.y + o.h, height);
    if (o.arch) for (let i = 0; i < 10; i++) { const u = ((i + 0.5) / 10 - 0.5) * o.w; cut(o.x + u - o.w / 20, o.x + u + o.w / 20, o.y + o.h - o.w / 2 + Math.sqrt(o.w * o.w / 4 - u * u) + 0.09, o.y + o.h); }
    left = x1;
  }
  cut(left, length / 2, 0, height); bays.push([left, length / 2]);
  return bays;
}

/** A beam between two points of the plane x = `x`, given as [y, z]. */
export function strut(kit, random, x, [y0, z0], [y1, z1], thick, color) {
  kit.add('box', 'wood', [x, (y0 + y1) / 2, (z0 + z1) / 2], [thick, thick, Math.hypot(y1 - y0, z1 - z0)], vary(random, color, 0.12), [-Math.atan2(y1 - y0, z1 - z0), 0, 0]);
}

/** Leaves around a point, pointing out: bushes and flower boxes. */
export function foliage(kit, random, [x, y, z], [w, h, d], count, leaf, color, flowers) {
  for (let i = 0; i < count; i++) {
    const a = random.range(0, Math.PI * 2), up = random.range(-0.25, 1), r = Math.sqrt(1 - Math.min(1, up * up)) * random.range(0.6, 1);
    const at = [x + Math.cos(a) * r * w / 2, y + up * h / 2, z + Math.sin(a) * r * d / 2];
    const s = leaf * random.range(0.7, 1.3);
    kit.add('leaf', 'leaf', at, [s, s, s], vary(random, color, 0.25), [random.range(0.3, 1.3), Math.PI / 2 - a, random.around(0.5)]);
    if (flowers && random.chance(0.2)) kit.add('bud', 'leaf', [at[0], at[1] + leaf * 0.5, at[2]], [leaf * 0.7, leaf * 0.5, leaf * 0.7], vary(random, flowers, 0.15));
  }
}

/** Ivy: shoots that wander up a wall from its foot near x = `from`, around its openings, with leaves that hang out of it. */
export function ivy(kit, random, { from, length, height, openings = [], shoots = 5 }) {
  for (let s = 0; s < shoots; s++) {
    let x = from + random.around(0.5), y = -0.3, a = Math.PI / 2 + random.around(0.6);
    for (let left = height * random.range(0.6, 1.5); left > 0; left -= 0.08) {
      const o = openings.find((h) => Math.abs(x - h.x) < h.w / 2 + 0.16 && y > h.y - 0.2 && y < h.y + h.h + 0.14);
      a = o ? (x < o.x ? 2.5 : 0.64) : a + random.around(0.5) + (Math.PI / 2 - a) * 0.10;
      x += Math.cos(a) * 0.08; y += Math.sin(a) * 0.08;
      if (y > height - 0.05 || Math.abs(x) > length / 2) break;
      const thin = 0.5 + 0.5 * Math.min(1, left);
      for (let k = 0; k < 2; k++) { const size = random.range(0.09, 0.17) * thin; kit.add('leaf', 'leaf', [x + random.around(0.11), y + random.around(0.08), random.range(0.05, 0.12)], [size, size, size], vary(random, random.pick(['#3d5f2a', '#4c6e2f', '#33522a']), 0.2), [random.range(-0.9, -0.2), random.around(0.7), Math.PI + random.around(0.8)]); }
    }
  }
}

/** Tiles, slates or straw on a slope: x along the eave, z from 0 at the ridge down to `run`, y out of the roof. */
export function tiles(kit, random, { span, run, style, size = style.tile ?? 0.27, lift = () => 0, skip }) {
  const row = size * 0.82, thick = size * (style.thick ?? 0.2), cover = style.cover ?? 'tile', straw = cover === 'thatch';
  // Straw is as thick as a hand is long. Its body fills the space between the boards and the bundles on top.
  if (straw) for (let i = 0; i < 7; i++) { const x = ((i + 0.5) / 7 - 0.5) * (span + 0.06); kit.add('box', cover, [x, 0.075 + lift(x, run / 2), run / 2 + 0.02], [(span + 0.06) / 7 + 0.01, 0.15, run + 0.05], vary(random, style.roof[1], 0.06)); }
  for (let i = 0; i * row < run - 0.06; i++) {
    const z = run + 0.05 - i * row, n = Math.max(1, Math.round(span / size)), off = (i % 2) * 0.5;
    for (let j = 0; j <= n - (off ? 1 : 0); j++) {
      const edge = span / 2 - size * (straw ? 0.86 : 0.3), x = Math.min(edge, Math.max(-edge, ((j + off) / n - 0.5) * span));
      if (skip?.(x, z)) continue;
      // Bundles of straw are wide and lie over each other; tiles lie side by side.
      kit.add('shingle', cover, [x, (straw ? 0.13 : 0.045) + thick / 2 + lift(x, z) + random.range(0, straw ? 0.03 : 0.012), z - size * 0.65 + (straw ? random.around(0.05) : 0)], [size * (straw ? 1.75 : 1), thick, size * 1.36], vary(random, random.pick(style.roof), straw ? 0.08 : 0.16), [-0.1 + random.around(0.025), random.around(0.05), random.around(0.03)]);
    }
  }
}

/** A gable roof with its ridge along x, sitting on walls whose top is y = 0. `sag` metres are missing in the middle of an old ridge. */
export function gableRoof(kit, random, { w, d, rise, eave = 0.42, style, size, sag = 0, finials = false, cut }) {
  const pitch = Math.atan2(rise, d / 2), run = Math.hypot(rise, d / 2) + eave, span = w + eave * 1.7, dip = (x) => -sag * Math.cos(pitch) * (1 - (x / (span / 2)) ** 2), bays = sag ? 7 : 1, dark = style.eaves ?? '#6b4a30';
  for (const side of [0, Math.PI]) kit.at([0, rise + 0.05, 0], [side, pitch], () => {
    // In front the eave may be missing from cut[0] to cut[1], where another roof covers it.
    const [from, to] = side || !cut ? [span, span] : cut, gone = (x) => x > from && x < to;
    for (let i = 0; i < bays; i++) {
      const wide = (span - 0.06) / bays, x = (i + 0.5) * wide - (span - 0.06) / 2, a = x - wide / 2 - 0.01, b = x + wide / 2 + 0.01, [c, e] = [from, to].map((v) => Math.min(b, Math.max(a, v)));
      for (const [l, r, long] of [[a, c, run], [c, e, run - eave - 0.04], [e, b, run]]) if (r - l > 0.02) kit.add('box', 'wood', [(l + r) / 2, dip(x), long / 2], [r - l, 0.07, long], dark);
    }
    tiles(kit, random, { span, run, style, size, lift: dip, skip: (x, z) => z > run - eave && gone(x) });
    // Two layers of boards along the gable, the upper one further out, and the ends of the rafters under the eave.
    for (const s of [-1, 1]) {
      kit.add('box', 'wood', [s * (span / 2 - 0.02), -0.08, run / 2 + 0.02], [0.08, 0.28, run + 0.08], vary(random, style.timber, 0.12));
      kit.add('box', 'wood', [s * (span / 2 + 0.035), 0.035, run / 2 + 0.04], [0.07, 0.13, run + 0.14], vary(random, style.trim ?? style.timber, 0.12));
    }
    for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.round(w / 0.55)) if (!gone(x)) kit.add('box', 'wood', [x, -0.09 + dip(x), run - eave / 2 - 0.05], [0.09, 0.12, eave + 0.12], vary(random, dark, 0.2));
  });
  const cap = style.cover === 'thatch' ? 0.5 : 0.34;
  for (let x = -span / 2; x < span / 2 - 0.1; x += cap - 0.04) kit.add('cap', style.cover ?? 'tile', [x + cap / 2 - 0.01, rise + 0.09 - sag * (1 - (x / (span / 2)) ** 2), 0], [cap, cap * 0.75, cap * 0.85], vary(random, style.roof[0], 0.18), [0, 0, 0.04]);
  if (finials) for (const s of [-1, 1]) { const x = s * (span / 2 - 0.01); kit.add('box', 'wood', [x, rise + 0.02, 0], [0.15, 0.9, 0.15], vary(random, style.trim ?? style.timber)); kit.add('cone', 'wood', [x, rise + 0.64, 0], [0.17, 0.36, 0.17], style.trim ?? style.timber); kit.add('cone', 'wood', [x, rise - 0.52, 0], [0.16, 0.2, 0.16], style.trim ?? style.timber, [Math.PI, 0, 0]); }
}

/** A cone of tiles around the y axis, from its eave at y = 0 to a tip with a spike. */
export function coneRoof(kit, random, { reach, rise, style, size = 0.25 }) {
  const slope = Math.atan2(rise, reach), run = Math.hypot(rise, reach), row = size * 0.8;
  kit.add('cone', 'wood', [0, rise / 2, 0], [reach * 2 - 0.12, rise - 0.06, reach * 2 - 0.12], '#5a4030');
  for (let s = run, i = 0; s > 0.15; s -= row, i++) {
    const r = Math.cos(slope) * s, n = Math.max(5, Math.round((2 * Math.PI * r) / size));
    for (let k = 0; k < n; k++) kit.at([0, rise, 0], [((k + (i % 2) * 0.5) / n) * Math.PI * 2, slope], () => kit.add('shingle', style.cover ?? 'tile', [0, 0.05, s - row / 2], [Math.min(size * 1.08, (2 * Math.PI * r) / n + 0.02), size * (style.thick ?? 0.2), size * 1.36], vary(random, random.pick(style.roof), 0.16), [-0.1, random.around(0.05), random.around(0.03)]));
  }
  kit.add('ball', 'metal', [0, rise + 0.08, 0], [0.24, 0.3, 0.24], '#8f7440'); kit.add('cone', 'metal', [0, rise + 0.5, 0], [0.08, 0.8, 0.08], '#8f7440');
}

/** A little roof on brackets, over a door or a shop. Its eave is `out` metres from the wall, at height y. */
export function pentice(kit, random, { x = 0, y, w, out = 0.8, style }) {
  const pitch = 0.6, run = out / Math.cos(pitch), top = y + out * Math.tan(pitch);
  kit.at([x, top, 0.02], [0, pitch], () => { kit.add('box', 'wood', [0, 0, run / 2], [w - 0.04, 0.05, run], style.eaves ?? '#6b4a30'); tiles(kit, random, { span: w, run, style, size: Math.min(0.25, style.tile ?? 0.25) }); });
  for (const s of [-1, 1]) {
    const at = x + s * (w / 2 - 0.16);
    strut(kit, random, at, [y - 0.03, 0.02], [y - 0.03, out * 0.88], 0.1, style.timber); strut(kit, random, at, [y - 0.62, 0.05], [y - 0.08, out * 0.68], 0.09, style.timber);
    kit.add('box', 'wood', [at, y - 0.2, 0.05], [0.12, 1.0, 0.1], vary(random, style.timber));
  }
}

/** Steps of worn slabs from a sill at height y down to the ground, `drop` metres below. */
export function steps(kit, random, { x, y, w, drop, style }) {
  const n = Math.max(1, Math.round(drop / 0.17)), h = Math.max(drop, 0.1) / n;
  for (let i = 0; i < n; i++) {
    const deep = 0.46 + i * 0.29, wide = w + 0.5 + i * 0.24, cut = random.around(wide * 0.2);
    for (const [a, b] of [[-wide / 2, cut], [cut, wide / 2]]) kit.add('box', 'stone', [x + (a + b) / 2, y - (i + 0.5) * h - 0.05, deep / 2 + 0.05], [b - a - 0.012, h + 0.1, deep + random.around(0.02)], vary(random, style.stone, 0.12), [random.around(0.008), random.around(0.01), 0]);
  }
}

function lantern(kit, [x, y, z]) {
  kit.light([x, y, z + 0.32], 6);
  kit.at([x, y, z], [], () => {
    kit.add('box', 'metal', [0, 0.18, 0.12], [0.03, 0.03, 0.26], IRON); kit.add('box', 'metal', [0, 0.05, 0.01], [0.09, 0.3, 0.02], IRON);
    kit.add('box', 'glow', [0, -0.02, 0.23], [0.1, 0.17, 0.1], '#ffd9a0'); kit.add('cone', 'metal', [0, 0.115, 0.23], [0.22, 0.13, 0.22], IRON); kit.add('box', 'metal', [0, -0.12, 0.23], [0.15, 0.025, 0.15], IRON);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add('box', 'metal', [sx * 0.06, -0.02, 0.23 + sz * 0.06], [0.015, 0.2, 0.015], IRON);
  });
}

function shutter(kit, random, w, h, style) {
  const color = () => vary(random, style.accent, 0.14);
  if (style.louvres) {
    for (const s of [-1, 1]) kit.add('box', 'paint', [s * (w / 2 - 0.035), 0, 0], [0.07, h, 0.045], color());
    for (const y of [-0.5, 0, 0.5]) kit.add('box', 'paint', [0, y * (h - 0.09), 0], [w - 0.13, 0.09, 0.04], color());
    for (let y = -h / 2 + 0.13; y < h / 2 - 0.1; y += 0.075) if (Math.abs(y) > 0.06) kit.add('box', 'paint', [0, y, 0], [w - 0.13, 0.085, 0.016], color(), [0.75, 0, 0]);
  } else {
    for (let i = 0; i < 4; i++) kit.add('box', 'paint', [w * ((i + 0.5) / 4 - 0.5), 0, 0], [w / 4 - 0.007, h + random.around(0.012), 0.035], color());
    for (const v of [-0.33, 0.33]) kit.add('box', 'paint', [0, h * v, 0.03], [w - 0.03, 0.09, 0.03], color());
  }
  for (const v of [-0.33, 0.33]) kit.add('box', 'metal', [0, h * v, 0.048], [w * 0.9, 0.03, 0.012], IRON);
}

function flowerBox(kit, random, { x, y, w, wood }) {
  kit.add('box', 'wood', [x, y - 0.13, 0.36], [w, 0.22, 0.035], vary(random, wood, 0.2)); kit.add('box', 'wood', [x, y - 0.22, 0.24], [w, 0.035, 0.24], vary(random, wood, 0.2));
  for (const s of [-1, 1]) { kit.add('box', 'wood', [x + s * w / 2, y - 0.13, 0.24], [0.035, 0.22, 0.27], vary(random, wood, 0.2)); strut(kit, random, x + s * (w / 2 - 0.14), [y - 0.46, 0.04], [y - 0.25, 0.3], 0.05, wood); }
  foliage(kit, random, [x, y - 0.02, 0.25], [w + 0.05, 0.36, 0.36], 80, 0.13, '#4f7a2c', random.pick(['#c8372f', '#e39ab0', '#f0e8d6', '#e0a032', '#b85a9a']));
  // Shoots that hang over the front.
  for (let k = 0; k < 7; k++) for (let i = 0, at = x + random.around(w * 0.46), long = random.int(3, 8); i < long; i++) kit.add('leaf', 'leaf', [at + random.around(0.035), y - 0.08 - i * 0.07, 0.40 + random.around(0.02)], [0.1, 0.1, 0.1], vary(random, '#55802f', 0.22), [random.range(-0.7, -0.1), random.around(0.8), Math.PI + random.around(0.7)]);
}

/** The stone sill of an opening and the five wedges over it. */
function stones(kit, random, { x, y, w, h }, style) {
  kit.add('box', 'stone', [x, y - 0.08, 0.05], [w + 0.32, 0.18, 0.34], vary(random, style.stone));
  const blocks = 5, wide = w + 0.42; for (let i = 0; i < blocks; i++) { const u = (i + 0.5) / blocks - 0.5; kit.add('box', 'stone', [x + u * wide, y + h + 0.14 + (i === 2 ? 0.05 : 0), i === 2 ? 0.06 : 0.02], [wide / blocks - 0.01, i === 2 ? 0.4 : 0.3, 0.2], vary(random, style.stone, 0.12), [0, 0, -u * 0.5]); }
}

/** A window that somebody has bricked up. */
function blindParts(kit, random, o, style) {
  kit.add('box', 'brick', [o.x, o.y + o.h / 2, -0.16], [o.w, o.h, 0.14], vary(random, style.wall, 0.12).multiplyScalar(0.82)); stones(kit, random, o, style);
}

function windowParts(kit, random, o, style) {
  const { x, w, h } = o, y = o.y + h / 2, wood = style.frame ?? style.timber, z = -0.1, across = Math.max(2, Math.round(w / 0.45)), up = Math.max(2, Math.round(h / 0.45));
  // One sees into the rooms of the ground floor, but into those above it only from inside. Then this glass makes way for that of the room.
  const glass = (name) => kit.add('box', name, [x, y, z - 0.03], [w, h, 0.02], vary(random, '#1d272c', 0.2)); if (!kit.open || !o.room) glass('glass'); else if (o.room === 'above') kit.into(kit.glass, () => glass('glass')); else glass('pane');
  for (const s of [-1, 1]) {
    kit.add('box', 'wood', [x + s * (w / 2 - 0.035), y, z], [0.07, h, 0.1], vary(random, wood));
    kit.add('box', 'wood', [x, y + s * (h / 2 - 0.035), z], [w - 0.14, 0.07, 0.1], vary(random, wood));
  }
  // The middle bar is a pair of casements that meet; the others are thin.
  for (let i = 1; i < across; i++) kit.add('box', 'wood', [x + w * (i / across - 0.5), y, z], [i * 2 === across ? 0.075 : 0.03, h - 0.14, i * 2 === across ? 0.075 : 0.05], vary(random, wood));
  for (let i = 1; i < up; i++) kit.add('box', 'wood', [x, o.y + (h * i) / up, z - 0.005], [w - 0.14, 0.03, 0.05], vary(random, wood));
  if (style.stoneTrim) stones(kit, random, o, style);
  else { kit.add('box', 'wood', [x, o.y - 0.035, 0.07], [w + 0.34, 0.09, 0.3], vary(random, wood)); kit.add('box', 'wood', [x, o.y + h + 0.06, 0.04], [w + 0.28, 0.13, 0.2], vary(random, wood)); }
  if (o.shutters) for (const s of [-1, 1]) { const sw = w * 0.5; kit.at([x + s * (w / 2 + 0.04), y, 0.09], [s * -random.range(0.08, 0.3)], () => kit.at([s * sw / 2, 0, 0], [], () => shutter(kit, random, sw, h + 0.04, style))); }
  if (o.flowers) flowerBox(kit, random, { x, y: o.y - 0.06, w: w + 0.14, wood: style.timber });
  if (o.railing) {
    for (const y1 of [0.12, 0.92]) { kit.add('box', 'metal', [x, o.y + y1, 0.36], [w + 0.5, 0.035, 0.035], IRON); for (const s of [-1, 1]) kit.add('box', 'metal', [x + s * (w / 2 + 0.25), o.y + y1, 0.18], [0.035, 0.035, 0.36], IRON); }
    for (let i = 0, n = Math.round((w + 0.5) / 0.12); i <= n; i++) { const u = (i / n - 0.5) * (w + 0.5); kit.add('box', 'metal', [x + u, o.y + 0.52, 0.36], [0.018, 0.8, 0.018], IRON); if (i % 2) kit.add('ring', 'metal', [x + u, o.y + 0.52, 0.36], [0.13, 0.2, 0.12], IRON); }
  }
}

function doorParts(kit, random, o, style) {
  const { x, w, h } = o, n = Math.round(w / 0.17), z = -HINGE.face, frame = style.timber;
  const top = (u) => (o.arch ? h - w / 2 + Math.sqrt(Math.max(0, w * w / 4 - u * u)) : h);
  const leaf = () => {
    // Planks, with boards behind them so no light comes through the joints, held by ledges and a brace on the side of the room.
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * w, t = top(Math.max(0, Math.abs(u) - w / n / 2)); kit.add('box', 'paint', [u, t / 2, 0], [w / n - 0.008, t, 0.05], vary(random, style.accent, 0.16)); kit.add('box', 'wood', [u, t / 2, -0.035], [w / n + 0.004, t - 0.01, 0.03], vary(random, '#5c432c', 0.12)); }
    for (const v of [0.14, 0.5, 0.78]) kit.add('box', 'wood', [0, h * v, -0.065], [w - 0.1, 0.13, 0.035], vary(random, '#4c3521', 0.12));
    kit.add('box', 'wood', [0, h * 0.32, -0.062], [Math.hypot(w - 0.2, h * 0.32), 0.1, 0.03], vary(random, '#4c3521', 0.12), [0, 0, Math.atan2(h * 0.32, w - 0.2)]);
    for (const v of [0.2, 0.7]) { kit.add('box', 'metal', [-w * 0.1, h * v, 0.035], [w * 0.74, 0.06, 0.02], IRON); for (let i = 0; i < 4; i++) kit.add('ball', 'metal', [-w * 0.42 + i * w * 0.21, h * v, 0.05], [0.03, 0.03, 0.02], IRON); }
    for (const s of [-1, 1]) { kit.add('ring', 'metal', [w * 0.32, h * 0.45, s * 0.06 - (s < 0 ? 0.03 : 0)], [0.15, 0.15, 0.2], '#8a7443'); kit.add('ball', 'metal', [w * 0.32, h * 0.49, s * 0.05 - (s < 0 ? 0.03 : 0)], [0.06, 0.06, 0.05], '#8a7443'); }
  };
  // A door into a room hangs on its left side and opens inwards.
  if (o.room && kit.open) kit.hinge([x - w / 2 + HINGE.side, o.y, z], () => kit.at([w / 2 - HINGE.side, 0, 0], [], leaf)); else kit.at([x, o.y, z], [], leaf);
  if (o.arch) {
    const count = 11, stone = o.arch === 'stone', name = stone ? 'stone' : 'wood', color = stone ? style.stone : frame, thick = stone ? 0.26 : 0.17;
    for (let i = 0; i < count; i++) { const a = Math.PI * (i + 0.5) / count, r = w / 2 + thick / 2 - 0.03; kit.add('box', name, [x + Math.cos(a) * r, o.y + h - w / 2 + Math.sin(a) * r, stone ? -0.03 : 0], [thick, (Math.PI * r) / count - 0.006, stone ? 0.46 : 0.34], vary(random, color, 0.15), [0, 0, a]); }
    for (const s of [-1, 1]) if (stone) kit.at([x + s * (w / 2 + 0.11), o.y, 0.02], [], () => masonry(kit, random, { length: 0.24, height: h - w / 2, depth: 0.34, course: 0.28, stone: 0.4, color, rough: 0.012 }));
    else kit.add('box', 'wood', [x + s * (w / 2 + 0.055), o.y + (h - w / 2) / 2, 0], [0.17, h - w / 2, 0.34], vary(random, color, 0.12));
  } else {
    for (const s of [-1, 1]) kit.add('box', 'wood', [x + s * (w / 2 + 0.06), o.y + h / 2, 0.02], [0.14, h, 0.3], vary(random, frame));
    kit.add('box', 'wood', [x, o.y + h + 0.08, 0.03], [w + 0.4, 0.17, 0.32], vary(random, frame));
  }
  steps(kit, random, { x, y: o.y, w, drop: o.drop ?? 0, style });
  lantern(kit, [x + w / 2 + 0.36, o.y + h * 0.8, 0.02]);
  if (o.roof) pentice(kit, random, { x, y: o.y + h + 0.16, w: w + 0.95, style });
}

/**
 * A wall along x, standing on y = 0 and facing +z, with real holes for its openings and what goes in them:
 *   { kind: 'window', x, y, w, h, shutters, flowers, railing }
 *   { kind: 'door', x, y, w, h, arch: true | 'stone', roof, drop: metres from its sill down to the ground }
 *   { kind: 'blind', x, y, w, h }  a window that is bricked up
 *   { kind: 'gap', x, y, w, h }    nothing: one walks through
 * `room` on a door or a window says that there is a room behind it, so that the door can open and the glass be clear. 'above': on an upper floor.
 */
export function wall(kit, random, { length, height, openings = [], style, frame = true }) {
  const panel = (x0, x1, y0, y1) => {
    if (!style.boards) return kit.add('box', style.wallSurface, [(x0 + x1) / 2, (y0 + y1) / 2, -WALL / 2], [x1 - x0, y1 - y0, WALL], style.wall);
    for (let y = Math.floor(y0 / 0.2) * 0.2; y < y1; y += 0.2) { const a = Math.max(y, y0), b = Math.min(y + 0.2, y1); if (b - a > 0.02) kit.add('box', 'wood', [(x0 + x1) / 2, (a + b) / 2, -WALL / 2 + random.around(0.012)], [x1 - x0, b - a - 0.008, WALL], vary(random, style.wall, 0.16)); }
  };
  const beam = (x, y, w, h, turn = 0, out = 0) => kit.add('box', 'wood', [x, y, out + random.around(0.006)], [w, h, 0.13], vary(random, style.timber, 0.16), [0, 0, turn]);
  /** Fills a bay of the frame: a cross, a slanted brace either way, or nothing. */
  const brace = (x0, x1, y0, y1, kind) => { const a = Math.atan2(y1 - y0, x1 - x0), l = Math.hypot(x1 - x0, y1 - y0), at = [(x0 + x1) / 2, (y0 + y1) / 2]; if (kind !== '/') beam(...at, l, 0.11, -a, -0.012); if (kind !== '\\') beam(...at, l, 0.11, a, -0.02); };
  if (style.rubble) masonry(kit, random, { length, height, depth: 0.3, course: 0.26, stone: 0.5, color: style.stone, z: -0.1, rough: 0.025, holes: openings.map((o) => ({ x: o.x, y: o.y - 0.1, w: o.w, h: o.h + 0.2 })) });
  const bays = around(length, height, openings, panel);
  for (const o of openings) {
    const [x0, x1] = [o.x - o.w / 2, o.x + o.w / 2];
    if (o.kind !== 'gap') (o.kind === 'door' ? doorParts : o.kind === 'blind' ? blindParts : windowParts)(kit, random, o, style);
    if (frame && style.framed && o.kind === 'window') {
      // The posts stand 2 cm into the opening, so they and not the plaster line it.
      for (const s of [-1, 1]) beam(o.x + s * (o.w / 2 + 0.06), height / 2, 0.16, height);
      if (o.y > 0.55 && !o.flowers) brace(x0 + 0.03, x1 - 0.03, 0.2, o.y - 0.12, 'x');
    }
  }
  if (!frame || !style.framed) return;
  beam(0, height - 0.09, length, 0.18, 0, 0.015);
  // The sill lies along the foot of the wall, but not across the ways through it.
  let foot = -length / 2; for (const o of [...openings.filter((o) => o.y <= 0).sort((a, b) => a.x - b.x), { x: length / 2, w: 0 }]) { const end = o.x - o.w / 2; if (end - foot > 0.05) beam((foot + end) / 2, 0.1, end - foot, 0.2, 0, 0.02); foot = o.x + o.w / 2; }
  for (const [a, b] of bays) {
    const x0 = a + (a > -length / 2 ? 0.16 : 0.12), x1 = b - (b < length / 2 ? 0.16 : 0.12), w = x1 - x0;
    if (w < 0.45) continue;
    // Posts about a metre apart; in the outer bay a long brace stiffens the corner, elsewhere a rail and a cross.
    const parts = Math.max(1, Math.round(w / 1.05)), outer = a <= -length / 2 ? 0 : b >= length / 2 ? parts - 1 : -1;
    for (let i = 0; i < parts; i++) {
      const l = x0 + (w * i) / parts, r = x0 + (w * (i + 1)) / parts;
      if (i) beam(l, height / 2, 0.14, height);
      if (i === outer && r - l > 0.5) brace(l + 0.05, r - 0.05, 0.2, height - 0.2, i ? '/' : '\\');
      else if (r - l > 0.5) { beam((l + r) / 2, height * 0.36, r - l, 0.12); if (random.chance(0.7)) brace(l + 0.06, r - 0.06, 0.2, height * 0.36 - 0.05, random.pick(['x', '/', '\\'])); }
    }
  }
}

/** The wall under a gable end, facing +z, with its framing and a round window. */
export function gableEnd(kit, random, { d, rise, style, window = true }) {
  if (style.boards) for (let y = 0; y < rise - 0.1; y += 0.2) { const w = d * (1 - (y + 0.1) / rise); kit.add('box', 'wood', [0, y + 0.1, -WALL / 2 + random.around(0.012)], [w, 0.192, WALL], vary(random, style.wall, 0.16)); }
  else kit.add('gable', style.wallSurface, [0, 0, -WALL / 2], [d, rise, WALL], style.wall);
  const beam = (x, y, w, h, t = 0, out = 0) => kit.add('box', 'wood', [x, y, out], [w, h, 0.13], vary(random, style.timber, 0.16), [0, 0, t]), y = rise * 0.34, r = Math.min(0.62, rise * 0.34);
  if (style.framed) {
    beam(0, 0.1, d, 0.2, 0, 0.02); beam(0, rise * 0.62, d * 0.32, 0.15, 0, 0.012); beam(0, rise * 0.78, 0.15, rise * 0.32);
    // The braces lean out from the posts and end just below the roof.
    const out = d * 0.13, up = rise * 0.28 - 0.32;
    for (const s of [-1, 1]) { beam(s * d * 0.2, rise * 0.27, 0.15, rise * 0.54); if (up > 0.05) beam(s * (d * 0.225 + out / 2), 0.2 + up / 2, Math.hypot(out, up), 0.11, s * Math.atan2(up, out), -0.012); }
  }
  if (!window) return;
  kit.add('cylinder', 'glass', [0, y, 0.035], [r, 0.1, r], '#1d272c', [Math.PI / 2, 0, 0]); kit.add('ring', 'wood', [0, y, 0.08], [r * 1.3, r * 1.3, 1.1], style.timber);
  kit.add('box', 'wood', [0, y, 0.09], [r, 0.045, 0.05], style.timber); kit.add('box', 'wood', [0, y, 0.09], [0.045, r, 0.05], style.timber);
}

/** Two clay pots on a coping. Smoke leaves from the first. */
function pots(kit, random, y, w, style) {
  kit.add('box', 'stone', [0, y - 0.14, 0], [w + 0.1, 0.1, w * 0.9 + 0.1], vary(random, style.stone)); kit.add('box', 'stone', [0, y + 0.03, 0], [w + 0.2, 0.12, w * 0.9 + 0.2], vary(random, style.stone));
  for (const s of [-1, 1]) { kit.add('cylinder', 'tile', [s * w * 0.25, y + 0.28, 0], [0.24, 0.40, 0.24], vary(random, '#94553f', 0.2)); kit.add('ring', 'tile', [s * w * 0.25, y + 0.47, 0], [0.29, 0.29, 0.55], '#7f4632', [Math.PI / 2, 0, 0]); }
  kit.smoke.push(kit.place([-w * 0.25, y + 0.54, 0]));
}

export function chimney(kit, random, { x, y, z, height, style }) {
  kit.at([x, y, z], [], () => { kit.add('box', 'brick', [0, height / 2, 0], [0.62, height, 0.58], '#94857c'); pots(kit, random, height, 0.62, style); });
}

/** A chimney of rough stone that stands on the ground against a gable, wide at the hearth and narrow above it. Faces +z. */
export function stack(kit, random, { height, hearth = 2.1, style }) {
  const rows = Math.round(height / 0.25);
  for (let i = -3; i < rows; i++) {
    const y = i * 0.25, t = Math.min(1, Math.max(0, (y - hearth) / 0.6)), w = 1.5 - 0.72 * t, d = 0.62 - 0.05 * t;
    for (let x = -w / 2; x < w / 2 - 0.01;) { let s = random.range(0.3, 0.62); if (w / 2 - x - s < 0.24) s = w / 2 - x; kit.add('box', 'stone', [x + s / 2, y + 0.125, d / 2 - 0.04 + random.around(0.025)], [s - 0.012, 0.238, d], vary(random, style.stone, 0.22), [random.around(0.015), random.around(0.015), random.around(0.015)]); x += s; }
  }
  kit.at([0, rows * 0.25, 0.26], [], () => pots(kit, random, 0.12, 0.74, style));
}
