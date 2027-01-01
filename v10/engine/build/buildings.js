import { STYLES } from './styles.js';
import { balconyOf, BASE, doorOf, faultOf, INNER, LEAN, openingsOf, sizeOf, STOREY, turretOf, wingOf } from './plans.js';
import { stream } from '../core/random.js';
import { vary } from './kit.js';
import { beside, chimney, coneRoof, foliage, gableEnd, gableRoof, ivy, masonry, pentice, stack, strut, tiles, wall, WALL } from './parts.js';

const resolve = (random, name) => { const s = STYLES[name]; return { ...s, wall: random.pick(s.wall), accent: random.pick(s.accent) }; };
const FLOOR = STOREY.house, IRON = '#26282a';

/** The four sides of a w x d block, as [length, position, turn]: front, right, back, left. */
const sides = (w, d) => [[w, [0, 0, d / 2], 0], [d - WALL * 2, [w / 2, 0, 0], Math.PI / 2], [w, [0, 0, -d / 2], Math.PI], [d - WALL * 2, [-w / 2, 0, 0], -Math.PI / 2]];
const rowOf = (length, gap, make) => { const n = Math.max(1, Math.floor(length / gap)); return Array.from({ length: n }, (_, i) => make(((i + 0.5) / n - 0.5) * length, i)); };

/** Posts or stones in the corners of a storey, front and back or only at the `ends` given. `wing` is the side on which a wing opens into the front. */
function corners(kit, random, w, d, y, h, style, { ends = [-1, 1], wing = 0 } = {}) {
  const n = Math.round(h / 0.36), one = h / n;
  for (const x of [-1, 1]) for (const z of ends) {
    // Stones laid long side out by turns. They are no deeper than the wall, so that none shows in the room behind it or in the way to the wing.
    if (style.stoneTrim || style.rubble) for (let i = 0; i < n; i++) { const a = i % 2 && !(z > 0 && x === wing) ? 0.62 : 0.32, b = i % 2 ? 0.32 : 0.62, out = 0.05 + random.around(0.012); kit.add('box', 'stone', [x * (w / 2 + out - a / 2), y + (i + 0.5) * one, z * (d / 2 + out - b / 2)], [a, one - 0.015, b], vary(random, style.stone, 0.12)); }
    else kit.add('box', 'wood', [x * (w / 2 - 0.07), y + h / 2, z * (d / 2 - 0.07)], [0.28, h, 0.28], vary(random, style.trim && !style.framed ? style.trim : style.timber));
  }
}

function base(kit, random, w, d, style) {
  for (const [length, pos, turn] of sides(w, d)) kit.at([pos[0], -0.7, pos[2]], [turn], () => masonry(kit, random, { length: length + 0.3, height: BASE + 0.7, depth: 0.44, z: -0.06, color: style.stone, rough: 0.045 }));
}

/** A window that looks out of a roof, `deep` metres long. */
function dormer(kit, random, { w = 1.5, h = 1.15, deep = 1.9, style }) {
  wall(kit, random, { length: w, height: h, style: { ...style, base: undefined, rubble: false }, frame: false, openings: [{ kind: 'window', x: 0, y: 0.22, w: w - 0.7, h: h - 0.35 }] });
  for (const s of [-1, 1]) { kit.add('box', style.boards ? 'wood' : style.wallSurface, [s * (w / 2 - 0.07), h / 2, -deep / 2], [0.14, h, deep], style.wall); kit.add('box', 'wood', [s * (w / 2 - 0.05), h / 2, 0], [0.16, h, 0.15], style.timber); }
  kit.at([0, h, -deep / 2 + 0.05], [Math.PI / 2], () => gableRoof(kit, random, { w: deep, d: w, rise: w / 2, eave: 0.24, size: Math.min(0.24, style.tile ?? 0.24), style }));
  kit.at([0, h, 0], [], () => gableEnd(kit, random, { d: w, rise: w / 2, style: { ...style, framed: false }, window: false }));
}

/** A floor of planks that hangs out of a wall, with turned posts and a rail. The wall has a tall window behind it. */
function balcony(kit, random, { x, w, out = 1.05, style }) {
  const rail = style.frame ?? style.trim, z = out - 0.07;
  for (let u = -w / 2 + 0.09; u < w / 2; u += 0.18) kit.add('box', 'wood', [x + u, -0.04, out / 2], [0.17, 0.06, out + random.around(0.02)], vary(random, style.eaves, 0.16));
  for (const s of [-1, 1]) { const at = x + s * (w / 2 - 0.12); kit.add('box', 'wood', [at, -0.15, out / 2], [0.13, 0.17, out - 0.05], vary(random, style.timber)); strut(kit, random, at, [-0.95, 0.05], [-0.2, out * 0.78], 0.12, style.timber); }
  const side = (length, place) => { kit.add('box', 'wood', ...place(0, 0.98), rail); for (let u = -length / 2; u <= length / 2 + 0.01; u += length / Math.round(length / 0.15)) kit.add('box', 'wood', ...place(u, 0.5, 0.045, 0.9), vary(random, rail, 0.08)); };
  side(w, (u, y, t, h) => (t ? [[x + u, y, z], [t, h, t]] : [[x, y, z], [w + 0.06, 0.07, 0.1]]));
  for (const s of [-1, 1]) side(out - 0.1, (u, y, t, h) => (t ? [[x + s * (w / 2 - 0.03), y, out / 2 + u], [t, h, t]] : [[x + s * (w / 2 - 0.03), y, out / 2], [0.1, 0.07, out]]));
  for (const s of [-1, 1]) { kit.add('box', 'wood', [x + s * (w / 2 - 0.03), 0.55, z], [0.11, 1.12, 0.11], vary(random, rail, 0.08)); kit.add('ball', 'wood', [x + s * (w / 2 - 0.03), 1.16, z], [0.13, 0.13, 0.13], rail); }
}

/** A round tower on the corner of a house: ten sides, a post between each two, and a cone of tiles. */
function turret(kit, random, { x, z, r }, plan, style) {
  const n = 10, side = 2 * r * Math.tan(Math.PI / n), top = BASE + plan.floors * FLOOR + 0.75, inside = (a) => Math.abs(x + Math.sin(a) * (r + 0.2)) < plan.width / 2 && Math.abs(z + Math.cos(a) * (r + 0.2)) < plan.depth / 2;
  kit.at([x, 0, z], [], () => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, corner = a + Math.PI / n, R = r / Math.cos(Math.PI / n);
      if (!inside(corner)) kit.add('box', 'wood', [Math.sin(corner) * R, (BASE + top) / 2, Math.cos(corner) * R], [0.17, top - BASE, 0.17], vary(random, style.trim && !style.framed ? style.trim : style.timber), [0, corner, 0]);
      if (inside(a)) continue;
      kit.at([Math.sin(a) * r, 0, Math.cos(a) * r], [a], () => {
        kit.at([0, -0.7, 0], [], () => masonry(kit, random, { length: side + 0.16, height: BASE + 0.7, depth: 0.4, z: -0.05, color: style.stone }));
        for (let f = 0, y = BASE; y < top - 0.5; f++) {
          const h = Math.min(FLOOR, top - y), look = f ? style : { ...style, ...style.base }, lit = f * 3 + i * 7, open = h > 2 && lit % 3 === 0;
          kit.at([0, y, 0], [], () => wall(kit, random, { length: side + 0.03, height: h, style: { ...look, rubble: false }, frame: false, openings: open ? [{ kind: 'window', x: 0, y: 0.95, w: side - 0.36, h: 1.15 }] : [] }));
          for (const v of [0.09, open && 0.82, h - 0.08]) if (v) kit.add('box', 'wood', [0, y + v, 0.02], [side, 0.16, 0.14], vary(random, style.trim && !style.framed ? style.trim : style.timber));
          y += h;
        }
        for (const s of [-0.25, 0.25]) kit.add('box', 'wood', [s * side, top - 0.05, 0.2], [0.09, 0.14, 0.5], vary(random, style.eaves, 0.15));
      });
    }
    kit.at([0, top - 0.02, 0], [], () => coneRoof(kit, random, { reach: r + 0.5, rise: r * 2.3, style, size: Math.min(0.27, style.tile ?? 0.27) }));
  });
}

function house(kit, plan) {
  const random = stream(plan.seed, 'house'), style = resolve(random, plan.style);
  const { width: w, depth: d, floors, rise, wing } = plan, doorX = doorOf(plan).x, corner = plan.turret && turretOf(plan), ground = openingsOf(plan);
  const hung = balconyOf(plan), { w: W, d: D } = sizeOf(plan, floors - 1), top = BASE + floors * FLOOR;
  base(kit, random, w, d, style);
  const green = random.chance(0.75) ? random.pick(wing ? [1, 3] : [0, 1, 3]) : -1; // the wall for ivy: behind a wing, the front has no room
  for (let f = 0; f < floors; f++) {
    // Upper floors lean out over the one below, on the ends of their beams and on knees at the corners.
    const { w: fw, d: fd } = sizeOf(plan, f), y = BASE + f * FLOOR, look = f ? style : { ...style, ...style.base }, holes = f ? openingsOf(plan, f) : ground;
    if (f) {
      for (let x = -w / 2; x <= w / 2; x += 0.55) for (const s of [-1, 1]) kit.add('box', 'wood', [x, y - 0.09, s * (d / 2 + 0.12)], [0.13, 0.17, 0.42], vary(random, style.timber));
      for (const [length, pos, turn] of sides(w, d)) kit.at([pos[0], y, pos[2]], [turn], () => { for (const x of [-length / 2 + 0.14, length / 2 - 0.14]) strut(kit, random, x, [-0.62, 0.05], [-0.14, LEAN / 2 + 0.06], 0.13, style.timber); });
      // What hangs out is closed from below as far as the rooms go.
      for (const [length, pos, turn] of sides(fw, fd)) kit.at([pos[0], y - 0.02, pos[2]], [turn], () => kit.add('box', 'wood', [0, 0, -(INNER + 0.025) / 2], [length - 0.05, 0.12, INNER - 0.025], style.timber));
    }
    sides(fw, fd).forEach(([length, pos, turn], side) => kit.at([pos[0], y, pos[2]], [turn], () => {
      // The window behind a balcony is as tall as a door and has no flowers before it.
      const openings = holes[side].map((o) => (o.kind === 'gap' ? o : o.kind === 'door' ? { ...o, room: true, arch: style.arch, drop: BASE, roof: !hung }
        : { ...o, room: f ? 'above' : true, shutters: (side > 0 || f > 0) && (look.framed ? random.chance(0.35) : random.chance(0.8) || o.y < 0.5), flowers: random.chance(side ? 0.2 : 0.6) && o.y > 0.5 }));
      wall(kit, random, { length, height: FLOOR, openings, style: look });
      if (side === green && f === 0) kit.at([0, -BASE, 0], [], () => ivy(kit, random, { from: (corner || side === 0 ? -Math.sign(doorX || wing || plan.turret || 1) : random.pick([-1, 1])) * length * 0.4, length, height: BASE + FLOOR - 0.2, openings: openings.map((o) => ({ ...o, y: o.y + BASE })), shoots: 7 }));
      if (side === 0 && f === 1 && hung) balcony(kit, random, { x: doorX, w: 3, style });
    }));
    corners(kit, random, fw, fd, y, FLOOR, look, { wing: f ? 0 : wing });
  }
  // Over a low house the eave would come down into the room of the wing.
  const bay = wing && floors === 1 && wingOf(plan), cut = bay ? [-1, 1].map((s) => bay.x + s * (bay.w / 2 - WALL)) : undefined;
  kit.at([0, top, 0], [], () => gableRoof(kit, random, { w: W, d: D, rise, eave: style.eave, sag: style.sag, style, finials: Boolean(style.framed), cut }));
  for (const s of [-1, 1]) kit.at([s * W / 2, top, 0], [s * Math.PI / 2], () => gableEnd(kit, random, { d: D, rise, style, window: plan.stack !== s }));
  if (wing) kit.at([wingOf(plan).x, 0, wingOf(plan).z], [], () => {
    const { w: wingW, d: wd, h } = wingOf(plan), wr = wingW * 0.56, look = { ...style, ...style.base };
    sides(wingW, wd).forEach(([length, pos, turn], side) => {
      if (side === 2) return;
      kit.at([pos[0], -0.7, pos[2]], [turn], () => masonry(kit, random, { length: length + 0.3, height: BASE + 0.7, depth: 0.44, z: -0.06, color: style.stone, rough: 0.045 }));
      kit.at([pos[0], BASE, pos[2]], [turn], () => wall(kit, random, { length, height: h, style: look, openings: side === 0 ? ground[4].map((o) => ({ ...o, room: true, flowers: true, shutters: wingW > 3.1 && !look.framed })) : [] }));
    });
    corners(kit, random, wingW, wd, BASE, h, look, { ends: [1] }); // its back is inside the wall of the house
    // The roof ends within the front wall of the house, which is further out upstairs. Over a low house it goes on, above the ceiling, until it meets the roof there.
    const eave = 0.4, front = wd / 2 + 0.49, back = -wd / 2 + 0.05 + (floors > 1 ? 0.21 : 0), long = front - back - eave * 1.7;
    kit.at([0, BASE + h, (front + back) / 2], [Math.PI / 2], () => gableRoof(kit, random, { w: long, d: wingW, rise: wr, eave, style, finials: Boolean(style.framed) }));
    if (floors === 1) { const up = FLOOR - h + 0.12, left = wr - up; kit.at([0, BASE + h + up, back - 0.5], [Math.PI / 2], () => gableRoof(kit, random, { w: 1.1, d: (wingW * left) / wr, rise: left, eave: 0, style })); }
    kit.at([0, BASE + h, wd / 2], [], () => gableEnd(kit, random, { d: wingW, rise: wr, style }));
  });
  if (corner) turret(kit, random, corner, plan, style);
  const free = W * 0.7, shift = corner ? -plan.turret * 0.5 : 0;
  for (let i = 0; i < plan.dormers; i++) kit.at([((i + 0.5) / plan.dormers - 0.5) * free + shift, top + rise * 0.34, D / 2 * 0.8], [], () => dormer(kit, random, { style }));
  if (plan.stack) kit.at([plan.stack * (w / 2 + 0.02), 0, 0], [plan.stack * Math.PI / 2], () => stack(kit, random, { height: top + rise + 0.5, hearth: 2.2, style }));
  else chimney(kit, random, { x: (plan.wing || 1) * W * 0.28, y: top + rise * 0.35, z: -D * 0.18, height: rise * 0.65 + 0.9, style });
  for (let i = 0; i < 7; i++) { const s = random.pick([-1, 1]); foliage(kit, random, [s * (w / 2 + 0.55), 0.25, random.around(d / 2)], [random.range(0.8, 1.3), random.range(0.7, 1.1), 1], 150, 0.16, '#3f6528', random.chance(0.5) && random.pick(['#e8d7e6', '#c94f5a', '#e6b84c'])); }
}

/** A steep roof on four sides with windows in it, and a flat top. */
function mansard(kit, random, w, d, style) {
  const h = 2.3, inset = 0.85, pitch = Math.atan2(h, inset), run = Math.hypot(h, inset);
  for (let i = 0; i < 6; i++) { const k = inset * (i + 0.6) / 6; kit.add('box', 'wood', [0, (i + 0.5) * h / 6, 0], [w - k * 2, h / 6, d - k * 2], '#3a3632'); }
  sides(w, d).forEach(([, pos, turn], side) => kit.at([pos[0], 0, pos[2]], [turn], () => {
    const length = side % 2 ? d : w;
    kit.at([0, h, -inset + 0.06], [0, pitch], () => tiles(kit, random, { span: length, run, style, skip: (x, z) => Math.abs(x) > length / 2 - inset + (z / run) * inset }));
    for (const s of [-1, 1]) for (let t = 0.06; t < 1; t += 0.11) kit.add('cap', 'tile', [s * (length / 2 - inset * t - 0.02), h * t, -inset * t + 0.02], [0.32, 0.2, 0.24], vary(random, style.roof[0], 0.15), [0, -s * Math.PI / 4, s * -1.0]);
    kit.add('box', 'stone', [0, h + 0.06, -inset], [length - inset * 2 + 0.3, 0.16, 0.3], vary(random, style.stone));
    if (!(side % 2)) for (const o of rowOf(length - 1.6, 2.1, (x) => x)) kit.at([o, 0.32, 0.02], [], () => dormer(kit, random, { w: 1.5, h: 1.45, deep: 0.8, style: { ...style, wallSurface: 'stone', wall: style.stone, stoneTrim: false } }));
  }));
}

function town(kit, plan) {
  const random = stream(plan.seed, 'town'), style = resolve(random, plan.style), { width: w, depth: d, floors } = plan, story = STOREY.town, steep = random.chance(0.55);
  base(kit, random, w, d, style);
  for (let f = 0; f < floors; f++) {
    const y = BASE + f * story, holes = openingsOf(plan, f);
    sides(w, d).forEach(([length, pos, turn], side) => kit.at([pos[0], y, pos[2]], [turn], () => {
      const front = side === 0 && f === 1, openings = holes[side].map((o) => (f ? { ...o, room: 'above', railing: front, flowers: !front && random.chance(0.18) } : { ...o, room: true, drop: BASE }));
      wall(kit, random, { length, height: story, openings, style });
      kit.add('box', 'stone', [0, story - 0.07, 0.05], [length + 0.1, 0.2, 0.28], vary(random, style.stone)); kit.add('box', 'stone', [0, story - 0.2, 0.02], [length + 0.04, 0.08, 0.2], vary(random, style.stone));
    }));
    corners(kit, random, w, d, y, story, style);
  }
  const top = BASE + floors * story;
  for (const [length, pos, turn] of sides(w, d)) kit.at([pos[0], top, pos[2]], [turn], () => {
    [[0.12, 0.16, 0.1], [0.34, 0.2, 0.3], [0.52, 0.12, 0.44]].forEach(([y, h, out]) => kit.add('box', 'stone', [0, y, out / 2 - 0.1], [length + out * 2 + (length === w ? 0 : WALL * 2), h, 0.3 + out], vary(random, style.stone, 0.06)));
    for (let x = -length / 2 + 0.2; x < length / 2; x += 0.42) kit.add('box', 'stone', [x, 0.2, 0.16], [0.16, 0.22, 0.24], vary(random, style.stone));
    if (!steep) { kit.add('box', 'brick', [0, 0.95, -0.14], [length, 0.8, 0.24], style.wall); kit.add('box', 'stone', [0, 1.4, -0.14], [length + 0.1, 0.12, 0.38], vary(random, style.stone)); }
  });
  if (steep) kit.at([0, top + 0.56, 0], [], () => mansard(kit, random, w, d, style)); else kit.add('box', 'stone', [0, top + 0.45, 0], [w - 0.3, 0.2, d - 0.3], '#6d6a66');
  for (const s of [-1, 1]) chimney(kit, random, { x: s * w * 0.3, y: top + (steep ? 2.6 : 0.5), z: -d * 0.2, height: 1.7, style });
  // Rain pipes with their brackets.
  for (const s of [-1, 1]) { const x = s * (w / 2 - 0.55), z = d / 2 + 0.12; kit.add('cylinder', 'metal', [x, top / 2 + 0.2, z], [0.11, top - 0.3, 0.11], '#3b4042'); kit.add('box', 'metal', [x, top + 0.02, z], [0.26, 0.24, 0.2], '#3b4042'); for (let y = 1; y < top; y += 1.5) kit.add('box', 'metal', [x, y, z - 0.03], [0.18, 0.05, 0.14], '#2f3335'); }
  if (!plan.shop) return;
  // The shop: painted panels and pilasters around its window, a sign over it, and a striped blind with a scalloped hem.
  const sx = -w * 0.14, sw = w * 0.48, n = 14, aw = sw + 0.5;
  kit.at([sx, BASE, d / 2], [], () => {
    for (const s of [-1, 1]) { kit.add('box', 'paint', [s * (sw / 2 + 0.16), 1.25, 0.08], [0.24, 2.5, 0.2], style.accent); kit.add('box', 'paint', [s * (sw / 2 + 0.16), 2.42, 0.12], [0.32, 0.16, 0.3], style.accent); }
    for (let i = 0; i < 4; i++) kit.add('box', 'paint', [((i + 0.5) / 4 - 0.5) * sw, 0.24, 0.06], [sw / 4 - 0.05, 0.44, 0.08], vary(random, style.accent, 0.08));
    kit.add('box', 'paint', [0, 2.62, 0.1], [sw + 0.6, 0.38, 0.16], style.accent); for (let i = 0; i < 7; i++) kit.add('box', 'metal', [(i - 3) * 0.26, 2.62, 0.19], [random.range(0.09, 0.16), random.range(0.13, 0.2), 0.02], '#c9a85a');
    kit.at([0, 2.42, 0.12], [0, 0.42], () => { for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * aw, color = i % 2 ? '#e9dfcb' : style.accent; kit.add('box', 'cloth', [x, 0, 0.62], [aw / n, 0.02, 1.25], color); kit.at([x, 0, 1.25], [0, -0.42], () => { kit.add('box', 'cloth', [0, -0.06, 0], [aw / n, 0.13, 0.02], color); kit.add('cylinder', 'cloth', [0, -0.12, 0], [aw / n, 0.02, 0.14], color, [Math.PI / 2, 0, 0]); }); } });
  });
  kit.at([w / 2 - 0.62, BASE + 2.95, d / 2], [], () => { kit.add('box', 'metal', [0, 0, 0.5], [0.035, 0.035, 1], IRON); kit.add('box', 'metal', [0, -0.14, 0.24], [0.03, 0.03, 0.55], IRON, [0.6, 0, 0]); kit.add('box', 'paint', [0, -0.42, 0.62], [0.06, 0.55, 0.62], style.accent); kit.add('ball', 'metal', [0, -0.42, 0.62], [0.1, 0.3, 0.3], '#c9a85a'); });
}

function tower(kit, plan) {
  const random = stream(plan.seed, 'tower'), style = resolve(random, plan.style), { radius: R, height: H } = plan, course = 0.34, green = random.range(1.2, 5);
  kit.add('cylinder', 'stone', [0, H / 2 - 0.4, 0], [R * 2 - 0.5, H + 0.7, R * 2 - 0.5], '#4d4943');
  // The slits start on a course and are four courses tall, the door seven, so that no gap is left above or below them.
  const slits = Array.from({ length: Math.floor(H / 1.9) }, (_, i) => ({ a: i * 2.1 + 0.6, y: Math.round((2.4 + i * 1.8) / course) * course })).filter((s) => s.y < H - 1.6);
  const holes = [{ a: 0, y: 0, w: 1.44, h: course * 7 }, ...slits.map((s) => ({ a: s.a, y: s.y, w: 0.84, h: course * 4 }))];
  for (let row = -2; row * course < H; row++) {
    const y = (row + 0.5) * course, r = R + 0.28 * Math.max(0, 1 - y / 2.2) ** 2, n = Math.round((2 * Math.PI * r) / 0.62);
    for (let i = 0; i < n; i++) {
      const own = ((i + (row % 2) * 0.5) / n) * Math.PI * 2; let span = [(-Math.PI * r) / n, (Math.PI * r) / n];
      // Stones are cut to fit around the door and the slits.
      for (const o of holes) if (y > o.y && y < o.y + o.h) { const x = Math.atan2(Math.sin(o.a - own), Math.cos(o.a - own)) * r; span = beside(span, [x - o.w / 2, x + o.w / 2]); }
      const l = span[1] - span[0], a = own + (span[0] + span[1]) / 2 / r; if (l < 0.07) continue;
      kit.add('box', 'stone', [Math.sin(a) * (r - 0.18), y, Math.cos(a) * (r - 0.18)], [l - 0.012, course - 0.014, 0.4 + random.around(0.05)], vary(random, style.stone, 0.2), [0, a, random.around(0.012)]);
    }
  }
  const rough = { ...style, wallSurface: 'stone', wall: style.stone, boards: false };
  kit.at([0, 0, R], [], () => { wall(kit, random, { length: 1.46, height: 2.4, frame: false, style: rough, openings: [{ kind: 'door', x: 0, y: 0, w: 1, h: 2.1, arch: 'stone' }] }); pentice(kit, random, { y: 2.42, w: 1.9, out: 0.95, style }); });
  for (const s of slits) kit.at([Math.sin(s.a) * R, s.y, Math.cos(s.a) * R], [s.a], () => wall(kit, random, { length: 0.9, height: course * 4, style: { ...rough, stoneTrim: true }, frame: false, openings: [{ kind: 'window', x: 0, y: 0.1, w: 0.6, h: 0.95 }] }));
  for (let i = 0; i < 5; i++) kit.at([Math.sin(green + i * 0.24) * (R + 0.08), 0, Math.cos(green + i * 0.24) * (R + 0.08)], [green + i * 0.24], () => ivy(kit, random, { from: 0, length: 1.6, height: H * random.range(0.3, 0.7), shoots: 2 }));
  const ring = (y, r, h, depth, n, skip) => { for (let i = 0; i < n; i++) if (!skip || i % 2) { const a = (i / n) * Math.PI * 2; kit.add('box', 'stone', [Math.sin(a) * r, y, Math.cos(a) * r], [(2 * Math.PI * r) / n - 0.015, h, depth], vary(random, style.stone, 0.14), [0, a, 0]); } };
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; kit.add('box', 'stone', [Math.sin(a) * (R + 0.08), H - 0.1, Math.cos(a) * (R + 0.08)], [0.24, 0.4, 0.42], vary(random, style.stone), [0, a, 0]); }
  ring(H + 0.24, R + 0.16, 0.3, 0.6, 22);
  if (plan.top === 'battlements') {
    ring(H + 0.62, R + 0.22, 0.5, 0.34, 24); ring(H + 1.12, R + 0.22, 0.5, 0.34, 24, true); kit.add('cylinder', 'stone', [0, H + 0.3, 0], [R * 2, 0.2, R * 2], '#7b756b');
    // A pole with a flag.
    kit.add('cylinder', 'wood', [0, H + 2.2, 0], [0.09, 4, 0.09], '#5d4a38'); kit.add('ball', 'metal', [0, H + 4.25, 0], [0.16, 0.16, 0.16], '#a5884a');
    kit.at([0.05, H + 3.6, 0], [], () => kit.add('sheet', 'cloth', [0, 0, 0], [0.95, 1.6, 0.22], style.accent, [0, 0, Math.PI / 2]));
    return;
  }
  kit.at([0, H + 0.36, 0], [], () => coneRoof(kit, random, { reach: R + 0.75, rise: R * 2.3, style }));
}

const BUILDERS = { house, town, tower };
/** Draws a building in the current frame of the kit. Returns what createRooms moves, or hides for somebody inside: the leaf of its door and the glass of its upper windows. */
export function buildBuilding(kit, plan) {
  const fault = faultOf(plan); if (fault) throw new Error(`This plan cannot be built: ${fault}. NEEDS in plans.js lists what each kind takes.`);
  const hung = kit.hinges.length; kit.glass = kit.leaf(); BUILDERS[plan.kind](kit, plan); return { door: kit.hinges[hung], glass: kit.glass };
}
