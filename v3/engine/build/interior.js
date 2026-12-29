import * as THREE from 'three/webgpu';
import { stream } from '../core/random.js';
import { SHARED } from '../render/detail.js';
import { createFlames } from '../render/smoke.js';
import { roomLight, SEEN, surface } from '../render/surfaces.js';
import { buildFurniture, candle, hand } from './furniture.js';
import { Kit, vary } from './kit.js';
import { around, foliage } from './parts.js';
import { HINGE, INNER, LEAN, sizeOf, STOREY, wingOf } from './plans.js';
import { FURNITURE, roomAt, roomOf, useOf } from './rooms.js';
import { cutOut, drawStairs, openingOver } from './stairs.js';
import { STYLES } from './styles.js';

// The storeys of a building seen from inside: a second skin within its walls, what stands in it, and its light.

/** From the outer face of a wall to the back of the frames of doors and windows, and to their glass. */
const FRAME = 0.155, GLASS = 0.13, IRON = '#2b2d2e';
const CLOTHS = ['#d8cfbb', '#a9543f', '#5b7566', '#6f7f93', '#c2a05c'], TURNS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** What is inside the hole of a window: lining, sill and the back of its bars, which stand dark against the light. On an upper floor its glass too: from outside that is dark. */
function windowInside(kit, r, o, look) {
  if (look.upper) kit.add('box', 'pane', [o.x, o.y + o.h / 2, -GLASS], [o.w, o.h, 0.02], '#1d272c');
  const { x, w, h } = o, y = o.y + h / 2, wood = look.frame ?? look.timber, deep = INNER + 0.037 - FRAME, z = 0.025 - FRAME - deep / 2, across = Math.max(2, Math.round(w / 0.45)), up = Math.max(2, Math.round(h / 0.45));
  const lining = (at, size) => kit.add('box', look.framed ? 'limewash' : 'lacquer', at, size, look.framed ? look.inside.wall : vary(r, look.trim, 0.05));
  for (const s of [-1, 1]) { lining([x + s * (w / 2 - 0.012), y, z], [0.026, h, deep]); kit.add('box', 'board', [x + s * (w / 2 - 0.045), y, -FRAME], [0.07, h, 0.03], vary(r, wood)); kit.add('box', 'board', [x, y + s * (h / 2 - 0.04), -FRAME], [w - 0.1, 0.07, 0.03], vary(r, wood)); }
  lining([x, o.y + h - 0.012, z], [w, 0.026, deep]);
  for (let i = 1; i < across; i++) kit.add('box', 'board', [x + w * (i / across - 0.5), y, -FRAME], [i * 2 === across ? 0.082 : 0.036, h - 0.12, 0.025], vary(r, wood)); for (let i = 1; i < up; i++) kit.add('box', 'board', [x, o.y + (h * i) / up, -FRAME], [w - 0.12, 0.036, 0.022], vary(r, wood));
  kit.add('box', 'board', [x, o.y - 0.004, z - 0.025], [w + 0.2, 0.042, deep + 0.05], vary(r, look.framed ? look.timber : look.trim, 0.1));
  if (look.framed) kit.add('box', 'board', [x, o.y + h + 0.075, -INNER], [w + 0.34, 0.15, 0.06], vary(r, look.timber, 0.12));
  else { for (const s of [-1, 1]) kit.add('box', 'lacquer', [x + s * (w / 2 + 0.045), y + 0.02, -INNER - 0.006], [0.1, h + 0.04, 0.03], vary(r, look.trim, 0.05)); kit.add('box', 'lacquer', [x, o.y + h + 0.07, -INNER - 0.01], [w + 0.26, 0.12, 0.045], vary(r, look.trim, 0.05)); }
}
function curtains(kit, r, o, color) {
  const top = o.y + o.h + 0.13, long = o.h + r.range(0.26, 0.4), z = -INNER - 0.105;
  kit.add('cylinder', 'metal', [o.x, top, z], [0.02, o.w + 0.72, 0.02], IRON, [0, 0, Math.PI / 2]); for (const s of [-1, 1]) kit.add('ball', 'metal', [o.x + s * (o.w / 2 + 0.38), top, z], [0.05, 0.05, 0.05], IRON);
  for (const s of [-1, 1]) { const w = r.range(0.32, 0.4); kit.add('sheet', 'cloth', [o.x + s * (o.w / 2 + 0.07), top, z], [w, long, 0.075], vary(r, color, 0.05), [0, Math.PI, 0]); for (let i = 0; i < 5; i++) kit.add('ring', 'metal', [o.x + s * (o.w / 2 + 0.07) + (i / 4 - 0.5) * w * 0.9, top, z], [0.045, 0.045, 0.12], IRON, [0, Math.PI / 2, 0]); }
}
function pottedPlant(kit, r, [x, y, z]) {
  kit.add('jar', 'tile', [x, y + 0.065, z], [0.15, 0.13, 0.15], vary(r, '#9c5d42', 0.12)); kit.add('cylinder', 'plain', [x, y + 0.115, z], [0.08, 0.02, 0.08], '#2c2018');
  foliage(kit, r, [x, y + 0.2, z], [0.24, 0.24, 0.16], 34, 0.075, r.pick(['#56772f', '#47682f', '#6d8543']), r.chance(0.5) && r.pick(['#c94f5a', '#e3a13a', '#e8d9e4']));
}

/** The lining of a doorway, `deep` metres thick. */
function doorInside(kit, r, o, look, floor) {
  const { x, w, h } = o, y = o.y, timber = look.framed || look.boards ? look.timber : look.trim, name = look.framed || look.boards ? 'wood' : 'lacquer', z = -(FRAME + INNER + 0.03) / 2, deep = INNER + 0.03 - FRAME;
  if (o.arch) {
    const R = w / 2, n = 11; for (let i = 0; i < n; i++) { const a = (Math.PI * (i + 0.5)) / n; kit.add('box', name, [x + Math.cos(a) * (R + 0.045), y + h - R + Math.sin(a) * (R + 0.045), z], [0.12, (Math.PI * (R + 0.1)) / n, deep], vary(r, timber, 0.12), [0, 0, a]); }
    for (const s of [-1, 1]) kit.add('box', name, [x + s * (R + 0.045), y + (h - R) / 2, z], [0.12, h - R, deep], vary(r, timber, 0.12));
  } else { for (const s of [-1, 1]) kit.add('box', name, [x + s * (w / 2 + 0.045), y + h / 2, z], [0.12, h, deep], vary(r, timber, 0.08)); kit.add('box', name, [x, y + h + 0.05, z], [w + 0.24, 0.14, deep], vary(r, timber, 0.08)); }
  kit.add('box', 'wood', [x, -0.012, -0.17], [w + 0.02, 0.04, 0.26], vary(r, floor, 0.1));
}

/** One wall of a room, in the frame of its outer face: x along it, z out of the building, y = 0 at the floor. */
function wallInside(kit, r, look, { length, height, openings, dressed = true }) {
  // It starts a little below the floor, so that no light comes in along its foot.
  const { inside, framed } = look, down = 0.06, bays = around(length, height + down + 0.02, openings.map((o) => ({ ...o, y: o.y + down })), (x0, x1, y0, y1) => y1 > down + 0.001 && kit.add('box', 'limewash', [(x0 + x1) / 2, (y0 + y1) / 2 - down, -INNER + 0.025], [x1 - x0, y1 - y0, 0.05], inside.wall));
  const face = (surfaceName, [x, y], [w, h, d], color, turn = 0, amount = 0.1) => kit.add('box', surfaceName, [x, y, -INNER], [w, h, d], vary(r, color, amount), [0, 0, turn]);
  const low = openings.filter((o) => o.y < inside.high + 0.08), ends = []; let from = -length / 2; for (const o of [...low].sort((a, b) => a.x - b.x)) { ends.push([from, o.x - o.w / 2]); from = o.x + o.w / 2; } ends.push([from, length / 2]);
  for (const [a, b] of ends) if (b - a > 0.05) { const x = (a + b) / 2, l = b - a; face(framed ? 'wood' : 'lacquer', [x, 0.075], [l, 0.15, 0.055], inside.boards); if (inside.high > 0.3) { face('lacquer', [x, inside.high], [l, 0.045, 0.085], inside.boards); face('lacquer', [x, inside.high - 0.06], [l, 0.09, 0.05], inside.boards); } }
  if (inside.high > 0.3) for (let n = Math.round(length / 0.135), i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * length, over = low.find((o) => Math.abs(x - o.x) < o.w / 2 + 0.06), top = over ? over.y - 0.06 : inside.high; if (top > 0.1) face('lacquer', [x, top / 2], [length / n - 0.004, top, 0.034], inside.boards, 0, 0.06);
  }
  if (framed) for (const [a, b] of bays) {
    // Posts beside the openings and about 1.3 m apart, with a rail between them, or a brace where the wall ends.
    const x0 = a + (a > -length / 2 ? 0.085 : 0.02), x1 = b - (b < length / 2 ? 0.085 : 0.02), parts = Math.max(1, Math.round((x1 - x0) / 1.25)); if (x1 - x0 < 0.12) continue;
    for (let i = 0; i <= parts; i++) face('wood', [x0 + ((x1 - x0) * i) / parts, height / 2], [0.15, height, 0.045], look.timber, 0, 0.14);
    if (x1 - x0 > 0.7) for (let i = 0; i < parts; i++) { const l = (x1 - x0) / parts, x = x0 + l * (i + 0.5); face('wood', [x, 1.02], [l - 0.15, 0.13, 0.042], look.timber, 0, 0.14); if ((i === 0 && a <= -length / 2) || (i === parts - 1 && b >= length / 2)) face('wood', [x, 1.75], [Math.hypot(l - 0.12, 1.25), 0.12, 0.034], look.timber, (i ? 1 : -1) * -Math.atan2(1.25, l - 0.12), 0.14); }
  }
  if (!dressed) return;
  const color = r.pick(CLOTHS), hung = r.chance(0.75);
  for (const o of openings) {
    if (o.kind === 'door') doorInside(kit, r, o, look, inside.floor);
    if (o.kind !== 'window') continue;
    windowInside(kit, r, o, look); if (hung && o.w < 1.5) curtains(kit, r, o, color); if (o.w < 1.5 && r.chance(0.45)) pottedPlant(kit, r, [o.x + r.around(o.w * 0.28), o.y + 0.017, -INNER + 0.03]);
  }
}

/** Boards from x0 to x1 along x, each a few metres long. */
function floorboards(kit, r, x0, x1, z0, z1, color, { y = -0.02, thick = 0.04, wide = 0.19, amount = 0.2 } = {}) {
  const n = Math.max(1, Math.round((z1 - z0) / wide)), w = (z1 - z0) / n;
  for (let i = 0; i < n; i++) for (let x = x0; x < x1 - 0.01;) { let l = r.range(1.5, 3.1); if (x1 - x - l < 0.8) l = x1 - x; kit.add('box', 'board', [x + l / 2, y + r.around(0.0012), z0 + (i + 0.5) * w], [l - 0.006, thick, w - 0.006], vary(r, color, amount)); x += l; }
}

/** Limewash of the rooms upstairs, besides the colour of the ground floor. */
const WASHES = ['#cdd3bf', '#e3ccb9', '#c9d2d6', '#e4d3a6'];
/**
 * Draws a storey in the frame of its building and returns what lights it, with places in the axes of the world:
 *   panes   { at, into, size, door }: the middle of each window and of the door, the way in, and the square metres of sky it shows
 *   lamp, fire   places, or undefined
 *   lid     a dark cover over the stairs, for whoever sees the ground floor from outside, or undefined
 */
function drawRoom(kit, r, plan, storey) {
  const room = roomOf(plan, storey), { main, wing, height: H, floor: F, furniture, stairs, pillar } = room, style = STYLES[plan.style], inside = storey ? { ...style.inside, wall: r.pick([style.inside.wall, ...WASHES]) } : style.inside, look = { ...style, ...(storey ? {} : style.base), framed: style.framed, boards: style.boards, wall: r.pick(style.wall), inside, upper: storey > 0 }, panes = [];
  const town = plan.kind === 'town', timbered = style.framed || style.boards, { w, d } = sizeOf(plan, storey), ends = [[w, 0, d / 2], [main.d, w / 2, 0], [w, 0, -d / 2], [main.d, -w / 2, 0]];
  // Around the stairs the ceiling and the floor are open. In a house the wall upstairs stands further out than the one they lean on.
  const next = town ? 0 : LEAN / 2, gap = storey * next, above = stairs?.up && openingOver(stairs, gap, 0), below = stairs?.down && openingOver(stairs, gap, 0.1), whole = (more) => [-main.w / 2 - more, main.w / 2 + more, -main.d / 2 - more, main.d / 2 + more];
  const lay = (y, thick, more, hole, color, surfaceName = 'plain') => { for (const [x0, x1, z0, z1] of cutOut(whole(more), hole, stairs?.room.x)) kit.add('box', surfaceName, [(x0 + x1) / 2, y, (z0 + z1) / 2], [x1 - x0, thick, z1 - z0], color); };
  const boards = (more, hole, color, options) => { for (const [x0, x1, z0, z1] of cutOut(whole(more), hole)) floorboards(kit, r, x0, x1, z0, z1, color, options); };
  const raised = (list) => list.map((o) => ({ ...o, y: Math.max(0, o.y - 0.02), arch: o.kind === 'door' && style.arch }));
  const lightFrom = (openings) => { for (const o of openings) if (o.kind !== 'gap') { const at = kit.place([o.x, o.y + o.h / 2, -0.12]), into = kit.place([o.x, o.y + o.h / 2, -1.12]).sub(at); panes.push({ at, into, size: o.w * o.h * (o.kind === 'door' ? 1 : 0.78), door: o.kind === 'door' }); } };
  let lid; kit.at([0, F, 0], [], () => {
    ends.forEach(([, x, z], side) => kit.at([x, 0, z], [TURNS[side]], () => { const openings = raised(room.openings[side]); wallInside(kit, r, look, { length: side % 2 ? main.d + 0.02 : main.w + 0.02, height: H, openings }); lightFrom(openings); }));
    // Posts in the corners, and one where the wall of the round tower comes through.
    const post = (x, z, w, d, h = H) => (timbered ? kit.add('box', 'wood', [x, h / 2, z], [w, h, d], vary(r, style.timber, 0.12)) : kit.add('box', 'limewash', [x, h / 2, z], [w, h, d], inside.wall));
    for (const x of [-1, 1]) for (const z of [-1, 1]) post(x * (main.w / 2 - 0.065), z * (main.d / 2 - 0.065), 0.2, 0.2);
    if (pillar) post(pillar.x + plan.turret * 0.035, pillar.z, pillar.w + 0.07, pillar.d);
    if (plan.shop && !storey) { const n = Math.round(main.w / 0.42), m = Math.round(main.d / 0.42); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) kit.add('box', 'flag', [((i + 0.5) / n - 0.5) * main.w, -0.03, ((j + 0.5) / m - 0.5) * main.d], [main.w / n - 0.004, 0.06, main.d / m - 0.004], vary(r, (i + j) % 2 ? '#5b5650' : '#b4aa98', 0.08)); }
    else boards(0.01, below, inside.floor);
    lay(-0.07, 0.06, 0.05, below, '#1d1611');
    if (town) {
      lay(H + 0.03, 0.06, 0.025, above, '#e6dfd0', 'limewash');
      // The mouldings along the walls make way for the stairs.
      for (const [out, y, h] of [[0.09, H - 0.03, 0.07], [0.05, H - 0.1, 0.08]]) for (const [x0, x1, z0, z1] of [...[-1, 1].map((s) => [-main.w / 2, main.w / 2, s * (main.d / 2 - out / 2) - out / 2, s * (main.d / 2 - out / 2) + out / 2]), ...[-1, 1].map((s) => [s * (main.w / 2 - out / 2) - out / 2, s * (main.w / 2 - out / 2) + out / 2, -main.d / 2, main.d / 2])].flatMap((strip) => cutOut(strip, above))) kit.add('box', 'lacquer', [(x0 + x1) / 2, y, (z0 + z1) / 2], [x1 - x0, h, z1 - z0], '#ddd5c4');
    } else {
      boards(0.02, above, style.framed && style.cover !== 'thatch' ? style.eaves : '#a98a64', { y: H + 0.02, wide: 0.24, amount: 0.14 }); lay(H + 0.07, 0.05, 0.05, above, '#1d1611');
      // Joists from the front to the back, on a beam in the middle. At the opening for the stairs they end on the beams around it.
      const around = stairs?.up && openingOver(stairs, gap, 0.1), n = Math.round(main.w / 0.82), beam = (x0, x1, z0, z1, y, h, amount) => { for (const [a, b, c, e] of cutOut([x0, x1, z0, z1], around)) if (Math.max(b - a, e - c) > 0.24 && Math.min(b - a, e - c) > 0.05) kit.add('box', 'wood', [(a + b) / 2, y, (c + e) / 2], [b - a, h, e - c], vary(r, style.timber, amount)); };
      for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * main.w; beam(x - 0.065, x + 0.065, -main.d / 2, main.d / 2, H - 0.07, 0.17, 0.16); } beam(-main.w / 2, main.w / 2, -0.115, 0.115, H - 0.14, 0.25, 0.1);
    }
    if (stairs) drawStairs(kit, r, stairs, look, { height: H, gap, next: gap + next, joists: !town, main });
    if (above && !storey) lid = kit.into(kit.leaf(), () => kit.add('box', 'plain', [above.x, STOREY[plan.kind] - 0.07, above.z], [above.w + 0.1, 0.03, above.d + 0.1], '#15110d'));
    if (wing) {
      const out = wingOf(plan), h = out.h - 0.12, front = [out.w, 0, out.z + out.d / 2], reach = wing.d + 0.02, middle = wing.z;
      kit.at([out.x, 0, front[2]], [], () => { const openings = raised(room.openings[4]); wallInside(kit, r, look, { length: wing.w + 0.02, height: h, openings }); lightFrom(openings); });
      for (const s of [-1, 1]) { kit.at([out.x + (s * out.w) / 2, 0, middle], [TURNS[s > 0 ? 1 : 3]], () => wallInside(kit, r, look, { length: reach, height: h, openings: [], dressed: false })); post(out.x + s * (wing.w / 2 - 0.05), wing.z + wing.d / 2 - 0.065, 0.17, 0.2, h); }
      // The passage through the front wall of the house: two posts and a beam.
      const gap = room.openings[0].find((o) => o.kind === 'gap'), z = plan.depth / 2 - 0.09; for (const s of [-1, 1]) kit.add('box', timbered ? 'wood' : 'lacquer', [gap.x + s * (gap.w / 2 - 0.04), 0.98, z], [0.16, 1.96, 0.42], vary(r, timbered ? style.timber : style.trim, 0.1)); kit.add('box', timbered ? 'wood' : 'lacquer', [gap.x, 2.08, z], [gap.w + 0.1, 0.26, 0.42], vary(r, timbered ? style.timber : style.trim, 0.1));
      floorboards(kit, r, wing.x - wing.w / 2 - 0.01, wing.x + wing.w / 2 + 0.01, main.d / 2 + 0.01, wing.z + wing.d / 2 + 0.01, inside.floor); kit.add('box', 'plain', [wing.x, -0.07, wing.z], [wing.w, 0.06, wing.d + 0.1], '#1d1611');
      floorboards(kit, r, wing.x - wing.w / 2 - 0.02, wing.x + wing.w / 2 + 0.02, main.d / 2 + 0.2, wing.z + wing.d / 2 + 0.02, style.framed && style.cover !== 'thatch' ? style.eaves : '#a98a64', { y: h + 0.02, wide: 0.24, amount: 0.14 }); for (const t of [0.3, 0.75]) kit.add('box', 'wood', [wing.x, h - 0.06, main.d / 2 + 0.2 + (wing.d - 0.2) * t], [wing.w, 0.15, 0.12], vary(r, style.timber, 0.14));
    }
  });
  const given = { style: look, height: H }; for (const piece of furniture) buildFurniture(kit, r, piece, F, given);
  kit.at([0, F, 0], [], () => details(kit, r, plan, storey, room, given));
  const table = furniture.find((f) => f.kind === 'table' || f.kind === 'till'), at = table ?? { x: 0, z: 0 }, hearth = furniture.find(isFire);
  kit.at([at.x, F + H, at.z], [], () => hangingLamp(kit, r));
  return { panes, lid, lamp: kit.place([at.x, F + H - 0.72, at.z]), fire: hearth && (() => { let p; kit.at([hearth.x, F, hearth.z], [hearth.angle], () => { p = kit.place([0, 0.42, 0.2]); }); return p; })() };
}
const isFire = (f) => f.kind === 'hearth' || f.kind === 'fireplace';

/** A ring of iron with candles, on a chain from the ceiling. */
function hangingLamp(kit, r) {
  const { rod, iron } = hand(kit, r); rod([0, -0.24, 0], [0.014, 0.5, 0.014], IRON); for (let i = 0; i < 4; i++) kit.at([0, -0.6, 0], [(i * Math.PI) / 2], () => { iron([0, 0, 0.13], [0.022, 0.02, 0.28], IRON); rod([0, 0.075, 0.125], [0.01, 0.29, 0.01], IRON, [-1.05, 0, 0]); candle(kit, r, [0, -0.005, 0.26], 0.09); });
  kit.add('ring', 'metal', [0, -0.6, 0], [0.6, 0.6, 0.35], IRON, [Math.PI / 2, 0, 0]); kit.add('ball', 'metal', [0, -0.62, 0], [0.06, 0.08, 0.06], IRON);
}

/** Rugs, pictures, coats and herbs: what lies flat or hangs, so that nobody walks into it. */
function details(kit, r, plan, storey, { main, openings, furniture, stairs }, { height: H }) {
  const table = furniture.find((f) => f.kind === 'table'), hearth = furniture.find(isFire), shop = useOf(plan, storey) === 'shop', wool = r.pick(['#8a3b2e', '#3f5b66', '#7a6a35', '#6b4a52']);
  if (table) kit.at([table.x, 0.006, table.z], [table.angle], () => kit.add('box', 'rug', [0, 0, 0], [2.35, 0.012, 1.75], wool));
  else if (hearth && !shop) kit.at([hearth.x, 0.006, hearth.z], [hearth.angle], () => kit.add('box', 'rug', [0, 0, storey ? 1.0 : 1.15], [1.7, 0.012, 1.05], wool));
  // Places on the walls with neither openings nor tall furniture.
  const half = [main.d / 2, main.w / 2, main.d / 2, main.w / 2], free = (side, u, w, low) => side !== stairs?.side && Math.abs(u) + w / 2 < (side % 2 ? main.d : main.w) / 2 - 0.2 && !openings[side].some((o) => Math.abs(o.x - u) < (o.w + w) / 2 + 0.24)
    && !furniture.some((f) => { const s = Math.sin(TURNS[side]), c = Math.cos(TURNS[side]), out = f.x * s + f.z * c, along = f.x * c - f.z * s, turned = Math.abs(Math.sin(f.angle - TURNS[side])) > 0.5; return half[side] - out < 0.9 && FURNITURE[f.kind][2] > low && Math.abs(along - u) < ((turned ? f.d : f.w) + w) / 2 + 0.06; });
  const hang = (side, u, y, draw) => kit.at([Math.sin(TURNS[side]) * half[side] + Math.cos(TURNS[side]) * u, y, Math.cos(TURNS[side]) * half[side] - Math.sin(TURNS[side]) * u], [TURNS[side] + Math.PI], draw), { wood, cloth, iron } = hand(kit, r), taken = [];
  const place = (w, low, y, draw, sides = [1, 2, 3, 0], tries = 14) => { for (let i = 0; i < tries; i++) { const side = r.pick(sides), u = r.around((side % 2 ? main.d : main.w) / 2 - 0.4); if (!free(side, u, w, low) || taken.some((t) => t.side === side && Math.abs(t.u - u) < (t.w + w) / 2 + 0.12)) continue; taken.push({ side, u, w }); hang(side, u, y, draw); return; } };
  for (let k = 0; k < 3; k++) { const w = r.range(0.4, 0.62), h = w * r.range(0.68, 1.1), sky = r.pick(['#a9bcc4', '#d3b58a', '#8fa3b8']), land = r.pick(['#5f6f43', '#6d6238', '#4f6350']); place(w, 1.25, 1.62, () => {
    for (const s of [-1, 1]) { wood([s * (w / 2 - 0.02), 0, 0.03], [0.045, h, 0.03], '#6b4a2c'); wood([0, s * (h / 2 - 0.02), 0.03], [w, 0.045, 0.03], '#6b4a2c'); }
    kit.add('box', 'cloth', [0, 0, 0.022], [w - 0.06, h - 0.06, 0.012], sky); kit.add('box', 'cloth', [0, -h * 0.24, 0.026], [w - 0.07, h * 0.4, 0.012], land); for (let i = 0; i < 4; i++) kit.add('cone', 'cloth', [r.around(w * 0.34), -h * 0.02, 0.028], [r.range(0.1, 0.2), h * r.range(0.16, 0.34), 0.012], vary(r, '#6f7a80', 0.2)); kit.add('ball', 'cloth', [r.around(w * 0.3), h * 0.26, 0.026], [0.06, 0.06, 0.01], '#ecd9a6'); }); }
  if (!shop) place(0.9, 1.0, 1.62, () => { wood([0, 0, 0.03], [0.86, 0.09, 0.025], '#5b4029'); for (let i = 0; i < 4; i++) kit.add('cylinder', 'board', [(i - 1.5) * 0.22, 0.0, 0.075], [0.022, 0.09, 0.022], '#5b4029', [Math.PI / 2 - 0.25, 0, 0]); kit.add('sheet', 'cloth', [-0.33, 0.02, 0.1], [0.34, 0.98, 0.09], vary(r, r.pick(['#4b5a45', '#6b3b32', '#3d4b5d']), 0.08)); kit.add('cylinder', 'thatch', [0.12, 0.02, 0.1], [0.4, 0.015, 0.4], '#c8ab68', [Math.PI / 2 - 0.12, 0, 0]); kit.add('ball', 'thatch', [0.12, 0.02, 0.12], [0.2, 0.2, 0.18], '#c8ab68'); cloth([0.35, -0.24, 0.085], [0.24, 0.34, 0.07], '#8a7350'); iron([0.35, -0.02, 0.085], [0.012, 0.14, 0.012], '#5b4029'); }, [0, 1, 3], 30);
  if (hearth && !storey && plan.kind === 'house') for (let i = 0, n = Math.round(main.w / 0.82), nearest = (k) => ((Math.max(0, Math.min(n - 1, k)) + 0.5) / n - 0.5) * main.w; i < 7; i++) {
    // Bunches of herbs that dry on the joists.
    const x = nearest(Math.floor((hearth.x / main.w + 0.5) * n) + (i % 2 ? (hearth.x > 0 ? -1 : 1) : 0)), z = Math.max(-main.d / 2 + 0.3, Math.min(main.d / 2 - 0.3, hearth.z + r.around(1.9))), y = H - 0.155, color = r.pick(['#6f7f4a', '#8a8a55', '#5c7244', '#8d7a9a']); if (Math.abs(z) < 0.3) continue;
    kit.add('cylinder', 'cloth', [x, y - 0.05, z], [0.012, 0.12, 0.012], '#a08a62'); for (let k = 0; k < 20; k++) { const a = k * 2.4, s = r.range(0.1, 0.17); kit.add('leaf', 'leaf', [x + Math.cos(a) * 0.018, y - 0.1 - r.next() * 0.12, z + Math.sin(a) * 0.018], [s * 0.55, s * 1.5, s * 0.55], vary(r, color, 0.2), [Math.PI - r.range(0.1, 0.45), a, 0]); }
  }
}

/** How near someone must be for a door to open, and how near they find it wide open however fast they come: from there on its leaf could touch them. In metres. */
const REACH = 2.5, CLEAR = 1.65;
/** What stands in a room throws shadows only for a camera inside or this close to the house. From farther nobody can tell through a window, and in a town it would be most of all that the sun's shadows draw. */
const SHADED = 9;
/**
 * The rooms of `buildings` ({ x, y, z, angle, reach, plan, door, glass }), where `door` and `glass` are what buildBuilding returned for the kit `outside`.
 * A ground floor is drawn only while one can see into it: while the camera is near, or its door is open. Only then has it a door that moves.
 * The storeys above are drawn only for a camera in the building. For it their windows are clear, and from outside they are dark.
 */
export function createRooms(buildings, outside) {
  const group = new THREE.Group(), rooms = [];
  /** Draws a storey with a kit, a light and materials of its own. */
  const make = (b, storey) => {
    const kit = new Kit(), light = roomLight(), looks = new Map(), look = (name) => { if (!looks.has(name)) looks.set(name, name === 'pane' ? surface(name) : surface(name, false, light)); return looks.get(name); }; // through a pane one sees the light outside
    kit.floor = b.y + roomOf(b.plan, storey).floor; let lit; kit.at([b.x, b.y, b.z], [b.angle], () => { lit = drawRoom(kit, stream(b.plan.seed, storey ? `room ${storey}` : 'room'), b.plan, storey); });
    lit.panes.slice(0, light.uPanes.value.length).forEach(({ at, into, size, door }, i) => { light.uPanes.value[i].set(at.x, at.y, at.z, door ? 0 : size); light.uInto.value[i].set(into.x, into.z); });
    light.uFire.value.set(...lit.fire, 0.55); light.uLamp.value.set(...lit.lamp, 1.25);
    return { kit, light, look, ...lit };
  };
  const finish = ({ kit, look }) => { const drawn = kit.build(look); drawn.add(createFlames(kit.fires)); group.add(drawn); return drawn; };
  for (const b of buildings) {
    if (!roomOf(b.plan)) continue;
    const ground = make(b, 0), { kit, light, panes, lid } = ground, leaf = b.door && kit.copy(b.door), entrance = panes.findIndex((p) => p.door);
    if (entrance < 0 || !leaf) throw new Error(`A ${b.plan.kind} has a room, but its front has no door that opens. See "A building kind" in references/buildings.md.`);
    const { at, into } = panes[entrance]; light.uDoor.value.set(at.x, at.z, into.x, into.z);
    const room = { b, drawn: finish(ground), kit, leaf, lid, door: panes[entrance], opening: light.uPanes.value[entrance], open: 0, near: undefined, shaded: undefined, storey: undefined, parts: kit.count, upper: [] };
    for (let k = 1; k < b.plan.floors; k++) { const above = make(b, k); room.upper.push(finish(above)); room.parts += above.kit.count; }
    // The boards of the door keep the sun out from any distance.
    const boards = new Set(leaf.parts.filter(({ key }) => !key.includes('metal')).map(({ set }) => set.mesh)); room.casting = [room.drawn, ...room.upper].flatMap(({ children }) => children.filter((m) => m.castShadow && !boards.has(m)));
    rooms.push(room);
  }
  let last = 0, shown = false; const eye = new THREE.Vector3(), used = new WeakMap();
  return {
    group, rooms,
    /** `visitors`: places { x, y, z } of the feet of whoever opens doors by coming near, as they are in this frame. Without `y` they are on the ground floor. */
    update(time, camera, visitors) {
      const since = (then) => Math.min(0.1, Math.max(0, time - then)), passed = since(last), { x, y, z } = group.worldToLocal(camera.getWorldPosition(eye)); last = time; let within = 0;
      for (const room of rooms) {
        const { b, drawn, kit, leaf, lid, door, opening, upper } = room, storey = roomAt(b, eye), high = b.y + STOREY[b.plan.kind] * 0.75; if (storey !== null) within = 1;
        if (storey !== room.storey || !shown) {
          // One sees into the next storeys through the opening for the stairs.
          upper.forEach((d, i) => { d.visible = !shown || (storey !== null && Math.abs(storey - i - 1) < 2); });
          if (!shown || (storey === null) !== (room.storey === null)) { if (lid) kit.swing(lid, 0, storey === null); if (b.glass) outside.swing(b.glass, 0, storey === null); }
          room.storey = shown ? storey : undefined;
        }
        const away = Math.min(...visitors.map((v) => (v.y > high ? Infinity : Math.hypot(v.x - door.at.x, v.z - door.at.z)))), wanted = away < REACH ? 1 : 0, off = shown && storey === null ? Math.hypot(x - b.x, y - b.y, z - b.z) - b.reach : 0, near = off < SEEN.dark || wanted > 0 || room.open > 0, shaded = off < SHADED;
        if (near !== room.near) { room.near = drawn.visible = near; outside.swing(b.door, 0, !near); }
        if (shaded !== room.shaded) { room.shaded = shaded; for (const mesh of room.casting) mesh.castShadow = shaded; }
        if (Math.abs(wanted - room.open) < 0.001) continue;
        room.open = Math.max(room.open + (wanted - room.open) * (1 - Math.exp(-passed * 4.5)), Math.min(1, (REACH - away) / (REACH - CLEAR))); if (Math.abs(wanted - room.open) < 0.004) room.open = wanted;
        kit.swing(leaf, room.open * HINGE.swing); opening.w = door.size * room.open;
      }
      // Eyes get used to the light indoors little by little, and each camera has its own.
      const eyes = used.get(camera) ?? { time, inside: within }, gap = within - eyes.inside; eyes.inside = Math.abs(gap) < 0.01 ? within : eyes.inside + gap * (1 - Math.exp(-since(eyes.time) * 3)); eyes.time = time; used.set(camera, eyes); SHARED.uInside.value = eyes.inside;
      // Every room is drawn once, in the first frame, so that no shader has to be made while someone plays.
      shown = true;
    },
    dispose() { SHARED.uInside.value = 0; },
  };
}
