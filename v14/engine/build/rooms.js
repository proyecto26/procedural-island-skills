import { cos, hypot, sin } from '../core/math.js';
import { clamp, stream } from '../core/random.js';
import { offLine } from '../core/route.js';
import { BASE, doorOf, hearthOf, HINGE, INNER, insideBuilding, openingsOf, pillarOf, sizeOf, STAIRS, stairsOf, STOREY, toLocal, toWorld, WALL, wingOf } from './plans.js';

// What is inside a building, as plain data and without three.js: free floor, stairs and furniture, in the building's own axes.

/**
 * Pieces of furniture: width, depth and height in metres, with the back at -z. Those of more than 0.9 m never stand before a window.
 * To add one, give it a line here, say where it goes in `furnish`, and draw it in furniture.js.
 */
export const FURNITURE = {
  hearth: [1.9, 0.8, 2.6], fireplace: [1.3, 0.52, 2.6], bed: [1.25, 2.1, 0.85], nightstand: [0.46, 0.42, 0.62], wardrobe: [1.3, 0.6, 2.1], washstand: [0.9, 0.48, 1.62], dresser: [1.4, 0.5, 2.05], shelf: [1.1, 0.34, 2.05], counter: [1.75, 0.58, 0.88], chest: [0.95, 0.52, 0.6],
  barrels: [1.15, 0.62, 0.85], settle: [1.35, 0.56, 1.2], desk: [1.25, 1.05, 0.8], easel: [0.85, 0.85, 1.75], table: [1.9, 1.8, 0.8], sacks: [0.95, 0.6, 0.6], goods: [1.7, 0.38, 2.15], till: [2.3, 0.68, 1.02],
};

/** What a storey is used for, counted from the ground floor: 0. */
export const useOf = (plan, storey = 0) => (!storey ? (plan.shop ? 'shop' : 'living') : (plan.kind === 'town' ? ['parlour', 'bedroom', 'study', 'bedroom'] : ['bedroom', 'study'])[(storey - 1) % (plan.kind === 'town' ? 4 : 2)]);
/** What stands along the walls of each, apart from its fire, in the order in which it looks for a place. */
const FITTINGS = {
  living: ['dresser', 'counter', 'shelf', 'chest', 'barrels', 'desk', 'shelf', 'sacks'],
  parlour: ['dresser', 'shelf', 'desk', 'settle', 'chest', 'shelf'],
  bedroom: ['wardrobe', 'washstand', 'chest', 'desk', 'dresser', 'shelf'],
  study: ['desk', 'shelf', 'easel', 'shelf', 'chest', 'shelf', 'settle'],
};

/** How far the front, right, back and left side of a building are turned. A side's own x runs along it as seen from outside. */
const TURNS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
/** Half the thickness of a railing. */
const RAIL = 0.04;

/**
 * Nobody 40 cm wide gets through a gap of `shut` metres, and somebody 64 cm wide gets easily through one of `open`. Furniture leaves no gap in between,
 * neither to a wall nor to another piece: things stand together, or one walks between them. So whoever is from 40 to 64 cm wide gets to the same places.
 */
const GAP = { shut: 0.4, open: 0.74 }, narrow = (gap) => gap > GAP.shut && gap < GAP.open;
/** How far two boxes with sides along the same axes are from each other. */
const between = (a, b) => hypot(Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2), Math.max(0, Math.abs(a.z - b.z) - (a.d + b.d) / 2));
/** The box around a line { from, to, half }. */
const around = ({ from, to, half }) => ({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2, w: Math.abs(to.x - from.x) + half * 2, d: Math.abs(to.z - from.z) + half * 2 });

/** Whether two boxes with sides along the same axes are closer than `gap`. */
const meet = (a, b, gap = 0) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + gap;
/** The floor that a piece covers: its width and depth change places when it is turned by a quarter. */
const floorOf = (f) => (Math.abs(sin(f.angle)) > 0.5 ? { x: f.x, z: f.z, w: f.d, d: f.w } : { x: f.x, z: f.z, w: f.w, d: f.d });

/** The place `s` metres up a flight of stairs from the front of its first step, and `a` metres from its middle towards the room. */
export const onStairs = ({ from, to, room, long }, s, a = 0) => ({ x: from.x + ((to.x - from.x) / long) * s + room.x * a, z: from.z + ((to.z - from.z) / long) * s + room.z * a });
/** How many metres up its flight a place on the stairs is, or null beside them. */
function stepsTo({ from, to, room, long }, p) { const dx = p.x - from.x, dz = p.z - from.z, s = (dx * (to.x - from.x) + dz * (to.z - from.z)) / long; return s >= 0 && s <= long && Math.abs(dx * room.x + dz * room.z) <= STAIRS.wide / 2 ? s : null; }
/** The box between two such places. */
export function stairBox(stairs, s0, s1, a0, a1) { const p = onStairs(stairs, s0, a0), q = onStairs(stairs, s1, a1); return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, w: Math.abs(q.x - p.x), d: Math.abs(q.z - p.z) }; }

/** The stairs as one finds them on a storey: whether they go up and down from there, the floor that they or their well take, and the railings around it. */
function stairway(plan, storey) {
  const stairs = stairsOf(plan); if (!stairs) return { rails: [] };
  const { long, steps } = stairs, half = STAIRS.wide / 2, edge = half - RAIL, up = storey < plan.floors - 1, down = storey > 0, run = long / (steps - 1), rail = (s0, a0, s1, a1) => ({ from: onStairs(stairs, s0, a0), to: onStairs(stairs, s1, a1), half: RAIL });
  // The first two steps and the last one are open to the room too, so that nobody has to squeeze around the end of the railing. The second rail is on the wall.
  const rails = [rail(up ? run * 2 : -RAIL, edge, down ? long - run : long, edge), { from: onStairs(stairs, run, STAIRS.hand - half), to: onStairs(stairs, long, STAIRS.hand - half), half: STAIRS.grip }];
  // On the ground floor it is closed under the last steps. On the top floor nobody shall fall where the first steps are, a storey below,
  // and in a house whose upper storeys hang out, neither between the stairs and the wall.
  if (!down) rails.push(rail(long, -half, long, edge)); else rails.push(rail(-RAIL, -half - RAIL, long, -half - RAIL)); if (!up) rails.push(rail(-RAIL, -half - 1, -RAIL, edge));
  return { stairs: { ...stairs, up, down, floor: stairBox(stairs, 0, long, -half, half) }, rails };
}

function furnish(plan, storey, { main, wing, openings, stairs, rails, pillar, door, leaf }) {
  const use = useOf(plan, storey), r = stream(plan.seed, storey ? `furniture ${storey}` : 'furniture'), list = [], half = [main.d / 2, main.w / 2, main.d / 2, main.w / 2];
  // The way in: nothing stands in the swing of the door, nor in the passage to the wing, nor where one gets on the stairs and off them.
  const keep = [...(door ? [{ x: door.x, z: main.d / 2 - 0.75, w: 1.5, d: 1.7 }] : []), ...(wing ? [{ x: wing.x, z: main.d / 2 - 0.1, w: wing.w - 0.3, d: 1.5 }] : []), ...(pillar ? [pillar] : [])], side = STAIRS.wide / 2;
  if (stairs) { const { long, up, down } = stairs, free = STAIRS.free + 0.2; keep.push(stairBox(stairs, 0, long, -side - 1, side)); if (up) keep.push(stairBox(stairs, -free, 0.45, -side - 1, side + 0.4)); if (down) keep.push(stairBox(stairs, long - 0.25, long + free, -side - 1, side + 0.4)); }
  // What else is in the way of people: the stairs, railings, the pillar, and the open door, as short bits of it because it stands askew.
  const bit = (i) => ({ x: leaf.from.x + ((leaf.to.x - leaf.from.x) * i) / 10, z: leaf.from.z + ((leaf.to.z - leaf.from.z) * i) / 10 }), fixed = [...(stairs ? [stairs.floor] : []), ...rails.map(around), ...(pillar ? [pillar] : []), ...(leaf ? Array.from({ length: 10 }, (_, i) => around({ from: bit(i), to: bit(i + 1), half: leaf.half })) : [])];
  /** Whether a piece that stands with its back to a wall is before one of its windows. */
  const covers = ({ x, z, angle, w, d }) => TURNS.some((t, side) => cos(angle - t) < -0.9 && half[side] - (x * sin(t) + z * cos(t)) - d / 2 < 0.4 && openings[side].some((o) => Math.abs(o.x - (x * cos(t) - z * sin(t))) < (o.w + w) / 2 + 0.08));
  const put = (kind, x, z, angle, gap = 0.06) => {
    const [w, d, h] = FURNITURE[kind], piece = { kind, x, z, angle, w, d }, own = floorOf(piece);
    if (h > 0.9 && kind !== 'hearth' && kind !== 'fireplace' && covers(piece)) return false;
    if (Math.abs(own.x) + own.w / 2 > main.w / 2 + 0.01 || Math.abs(own.z) + own.d / 2 > main.d / 2 + 0.01) return false;
    if (keep.some((k) => meet(own, k)) || list.some((o) => meet(own, floorOf(o), o.kind === 'table' || kind === 'table' ? GAP.open : gap))) return false;
    // The first piece is the fire. It is where the chimney is, whatever gap that leaves.
    if (list.length && ([main.w / 2 - own.x - own.w / 2, main.w / 2 + own.x - own.w / 2, main.d / 2 - own.z - own.d / 2, main.d / 2 + own.z - own.d / 2].some(narrow) || [...fixed, ...list.map(floorOf)].some((o) => narrow(between(own, o))))) return false;
    list.push(piece); return true;
  };
  /** Stands a piece against a side, with its middle `u` along it. */
  const against = (kind, side, u) => { const t = TURNS[side], out = half[side] - FURNITURE[kind][1] / 2; return put(kind, sin(t) * out + cos(t) * u, cos(t) * out - sin(t) * u, t + Math.PI); };
  /** Looks for a place against one of the sides, more often in a corner than not, and returns it: [side, u]. */
  const some = (kind, sides, tries = 60) => { for (let i = 0; i < tries; i++) { const side = r.pick(sides), length = side % 2 ? main.d : main.w, w = FURNITURE[kind][0], u = r.chance(0.55) ? r.pick([-1, 1]) * (length - w) / 2 : r.around((length - w) / 2); if (against(kind, side, u)) return [side, u]; } return null; };

  // The chimney goes up through all storeys, and there is a fire on each.
  const fire = hearthOf(plan), kind = storey ? 'fireplace' : 'hearth'; against(kind, fire.side, fire.x);
  if (use === 'shop') {
    // The shopkeeper stands behind the till, with the shelves at the back.
    for (const [x, z] of [[0, -0.6], [-0.4, -0.8], [0.4, -0.8], [0, 0.1], [-0.8, -0.5]]) if (put('till', x, z, 0, GAP.open)) break;
    for (const [kind, count] of [['goods', 3], ['barrels', 1], ['sacks', 2], ['shelf', 1], ['chest', 1]]) for (let i = 0; i < count; i++) some(kind, [1, 2, 3]);
    return list;
  }
  if (use === 'bedroom') for (let i = r.int(1, 2); i > 0; i--) { const at = some('bed', [0, 1, 2, 3], 40); if (at) for (const s of r.pick([[-1, 1], [1, -1]])) if (against('nightstand', at[0], at[1] + s * 0.93)) break; }
  // A bench beside the fire, turned to it.
  const t = TURNS[fire.side], near = half[fire.side] - 1.45;
  for (const s of r.pick([[-1, 1], [1, -1]])) { const u = fire.x + s * (FURNITURE[kind][0] / 2 + 0.35); if (put('settle', sin(t) * near + cos(t) * u, cos(t) * near - sin(t) * u, t - (s * Math.PI) / 2, 0.05)) break; }
  if (use === 'living' || use === 'parlour') for (let i = 0; i < 40; i++) if (put('table', r.around(main.w / 2 - 1.2), r.around(main.d / 2 - 1.1), r.pick([0, Math.PI / 2]))) break;
  if (plan.floors === 1) some('bed', [1, 2, 3], 40);
  // The bay of the wing gets a desk or a chest under its window.
  if (wing) { const kind = r.pick(['desk', 'desk', 'chest']), [w, d] = FURNITURE[kind]; list.push({ kind, x: wing.x, z: wing.z + wing.d / 2 - d / 2 - 0.02, angle: Math.PI, w, d }); }
  for (const kind of FITTINGS[use]) if (!(wing && kind === 'desk')) some(kind, [1, 2, 3, 0]);
  return list;
}

/** Where the door stands once it is open: a line from its hinge into the room, and half its thickness. */
function openDoor(plan, openings) {
  const { x, w } = openings[0].find((o) => o.kind === 'door'), c = cos(HINGE.swing), s = sin(HINGE.swing), at = (along) => ({ x: x - w / 2 + HINGE.side + along * c - 0.012 * s, z: plan.depth / 2 - HINGE.face - along * s - 0.012 * c });
  return { from: at(-HINGE.side), to: at(w - HINGE.side), half: 0.065 };
}

/**
 * How many metres a place in the building's own axes is from the nearest thing in a room that is in the way: a wall, the open door, a railing, a pillar, a piece
 * of furniture. Below 0 inside of one. With `shut` the stairs are such a thing too. Otherwise one gets on them where they begin or end.
 */
function clearance({ main, wing, door, leaf, floors, rails, stairs, pillar, cutOff = [] }, x, z, shut) {
  if (cutOff.some((f) => Math.abs(x - f.x) < f.w / 2 + 0.06 && Math.abs(z - f.z) < f.d / 2 + 0.06)) return -1;
  const within = (f, w, d, dz = 0) => Math.min(w / 2 - Math.abs(x - f.x), d / 2 - Math.abs(z - f.z - dz)), from = (f) => { const dx = Math.abs(x - f.x) - f.w / 2, dz = Math.abs(z - f.z) - f.d / 2; return dx < 0 && dz < 0 ? Math.max(dx, dz) : hypot(Math.max(0, dx), Math.max(0, dz)); };
  // The doorway and the passage to the wing lead through the walls.
  let least = within(main, main.w, main.d); if (door) least = Math.max(least, within(door, 1.12, 2.4)); if (wing) least = Math.max(least, within(wing, wing.w, wing.d, -0.05), within({ x: wing.x, z: main.d / 2 }, wing.w - 0.3, 2));
  for (const l of leaf ? [leaf, ...rails] : rails) least = Math.min(least, offLine({ x, z }, l.from, l.to) - l.half);
  for (const f of floors) least = Math.min(least, from(f)); if (pillar) least = Math.min(least, from(pillar)); return shut && stairs ? Math.min(least, from(stairs.floor)) : least;
}

/** The side of the squares by which a room is walked through, in metres, and the radius of whoever does it. */
const CELL = 0.08, WIDE = 0.33;
/** How much of the free floor furniture may shut off. */
const SPARE = 0.08;
/**
 * Walks through a room with these pieces in it. Returns
 *   ok      whether that leads from the way in to the front of the fire, to the stairs that go on up, and over nearly all of the floor that is free
 *   cutOff  the free places that are shut off, as boxes { x, z, w, d }: even somebody 40 cm wide does not get there, or only through a narrow gap
 */
function walkThrough(room, list) {
  const { main, wing, door, stairs } = room, own = { ...room, floors: list.map(floorOf) }, [fire] = list, side = Math.ceil(main.w / 2 / CELL), back = Math.floor(-main.d / 2 / CELL), front = Math.ceil((door ? door.z + (wing?.d ?? 0) : main.d / 2) / CELL), row = 2 * side + 1;
  // 0: taken, 1: room for somebody 40 cm wide at this square or beside it, 2: for the widest too, 3: they get there.
  const cells = new Uint8Array(row * (front - back + 1)), at = (i, j) => (Math.abs(i) > side || j < back || j > front ? -1 : (j - back) * row + i + side); let all = 0;
  for (let j = back; j <= front; j++) for (let i = -side; i <= side; i++) { const free = clearance(own, i * CELL, j * CELL, true); if (free >= 0.2 - CELL / 2) { cells[at(i, j)] = free < WIDE ? 1 : 2; if (wing || j * CELL < main.d / 2) all++; } }
  /** Those squares within `far` metres of a place that are of a kind. */
  const near = ({ x, z }, far, kind) => { const list = [], n = Math.ceil(far / CELL), u = Math.round(x / CELL), v = Math.round(z / CELL); for (let j = v - n; j <= v + n; j++) for (let i = u - n; i <= u + n; i++) if (cells[at(i, j)] === kind && hypot(i * CELL - x, j * CELL - z) <= far) list.push([i, j]); return list; };
  const queue = near(door ? { x: door.x, z: main.d / 2 - 0.4 } : onStairs(stairs, stairs.long + STAIRS.free / 2), 0.1, 2);
  while (queue.length) { const [i, j] = queue.pop(), k = at(i, j); if (cells[k] !== 2) continue; cells[k] = 3; queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
  const left = []; let lost = 0;
  for (let j = back; j <= front; j++) for (let i = -side, from = null; i <= side + 1; i++) {
    const kind = cells[at(i, j)], shut = (kind === 1 || kind === 2) && !near({ x: i * CELL, z: j * CELL }, 0.25, 3).length; if (shut) { from ??= i; lost++; continue; }
    if (from !== null) { const above = left.find((b) => b[0] === from && b[1] === i - 1 && b[3] === j - 1); if (above) above[3] = j; else left.push([from, i - 1, j, j]); } from = null;
  }
  const goals = [{ x: fire.x + sin(fire.angle) * 0.9, z: fire.z + cos(fire.angle) * 0.9 }, ...(stairs?.up ? [onStairs(stairs, -STAIRS.free / 2)] : [])];
  return { ok: lost <= all * SPARE && goals.every((p) => near(p, 0.1, 3).length && clearance(own, p.x, p.z, true) >= WIDE), cutOff: left.map(([i0, i1, j0, j1]) => ({ x: ((i0 + i1) / 2) * CELL, z: ((j0 + j1) / 2) * CELL, w: (i1 - i0 + 1) * CELL, d: (j1 - j0 + 1) * CELL })) };
}

function makeRoom(plan, storey) {
  const { w, d } = sizeOf(plan, storey), main = { x: 0, z: 0, w: w - INNER * 2, d: d - INNER * 2 }, openings = openingsOf(plan, storey).map((side) => side.filter((o) => o.kind !== 'blind')), out = !storey && plan.wing && wingOf(plan), from = main.d / 2, to = out && out.z + out.d / 2 - WALL - 0.04;
  const wing = out ? { x: out.x, z: (from + to) / 2, w: out.w - WALL * 2 - 0.08, d: to - from } : undefined, ground = storey ? {} : { door: doorOf(plan, 0), leaf: openDoor(plan, openings) }, room = { floor: BASE + 0.02 + storey * STOREY[plan.kind], height: STOREY[plan.kind] - 0.18, main, wing, openings, pillar: pillarOf(plan, storey), ...ground, ...stairway(plan, storey) };
  let furniture = furnish(plan, storey, room), walk = walkThrough(room, furniture);
  // A piece that shuts off a part of the room goes: the last one put in for which that helps, or else the last one. The first is the fire.
  while (furniture.length > 1 && !walk.ok) { const without = furniture.map((_, i) => furniture.filter((f, k) => k !== i)); furniture = without.findLast((list, i) => i && walkThrough(room, list).ok) ?? furniture.slice(0, -1); walk = walkThrough(room, furniture); }
  return { ...room, furniture, floors: furniture.map(floorOf), cutOff: walk.cutOff };
}

const known = new WeakMap();
/**
 * A storey of a building from inside, counted from the ground floor: 0. Null if there is none, or if the building cannot be entered (a tower).
 *   floor, height   metres from the building's `y` to the floor, and from there to the ceiling
 *   main, wing      free floor between the walls: { x, z, w, d }. `wing` may be missing
 *   openings        for the front, right, back and left wall: doors, windows and the passage to the wing
 *   furniture       { kind, x, z, angle, w, d }, always turned by quarters. Somebody 64 cm wide gets round it, to the fire and to the stairs
 *   floors          the floor that each piece covers, { x, z, w, d } with sides along the axes
 *   cutOff          free places that furniture shuts off, as such boxes. Players cannot get there, so these count as taken
 *   stairs          what stairsOf tells, and whether they go `up` and `down` from here. `floor` is the box that they or their well take
 *   rails           the railings around them and the handrail on the wall, as lines: { from, to, half }, with half their thickness
 *   pillar          the box { x, z, w, d } of the one at the round tower of a house, or null
 *   door, leaf      on the ground floor: the middle of the doorway, and where the door stands once it is open, as such a line
 * A plan cannot be changed any more once a room of it is known. Make a new one: { ...plan, floors: 1 }.
 */
export function roomOf(plan, storey = 0) {
  if (!Object.hasOwn(STOREY, plan.kind) || !(storey >= 0 && storey < plan.floors)) return null;
  if (!known.has(plan)) known.set(Object.freeze(plan), []);
  return (known.get(plan)[storey] ??= makeRoom(plan, storey));
}

/** The storey of a building that a place { x, y, z } is in, such as the head of a player or a camera, or null if it is not in one of its rooms. */
export function roomAt(b, { x, y, z }) {
  const room = roomOf(b.plan), up = y - b.y - BASE; if (!room || up < 0 || up > b.plan.floors * STOREY[b.plan.kind]) return null;
  const storey = Math.floor(up / STOREY[b.plan.kind]), { w, d } = sizeOf(b.plan, storey), p = toLocal(b, { x, z }), { wing } = room;
  return (Math.abs(p.x) < w / 2 && Math.abs(p.z) < d / 2) || (!storey && wing && Math.abs(p.x - wing.x) < wing.w / 2 && p.z > 0 && p.z < wing.z + wing.d / 2) ? storey : null;
}

/** The storey on which somebody stands whose feet are at the height `y`. Halfway up the stairs they get to the next one. */
export const storeyAt = (b, y) => (y === undefined ? 0 : clamp(Math.round((y - b.y - BASE) / STOREY[b.plan.kind]), 0, b.plan.floors - 1));

/** How far the steps before a door reach out from the wall. */
const STEPS = 1.12;
/** Nobody's feet are this close under a floor or a flight of stairs, nor this high above one in a jump under a ceiling. So it tells which of them somebody is on. */
const REACH = 1;
/** How high somebody stands `s` metres up a flight. This line runs through the middle of every step. */
function climb({ long, rise, steps }, s) { const up = rise / steps, at = (s / long) * (steps - 1); return Math.max(Math.min((at + 0.5) * up, at * 2 * up), rise - (steps - 1 - at) * 2 * up); }

/**
 * The height of the floor, the stairs or the doorstep of a building at a place, or null where there is none of them. The doorstep climbs from the ground of
 * `field`, or else from the height of the plot. `y` is the height of whoever stands there. It tells the storeys apart: they get the highest of the floors and
 * stairs over each other that is less than 1 m above their feet. Whether they can step up that far is for the caller to say. Without `y` only the ground floor counts.
 */
export function floorAt(b, x, z, field, y) {
  const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > b.reach * b.reach * 2) return null;
  const room = roomOf(b.plan); if (!room) return null;
  const p = toLocal(b, { x, z }), { door, stairs } = room, out = p.z - door.z, base = b.y + room.floor; let low = null;
  if (Math.abs(p.x - door.x) < 0.95 && out > -WALL - 0.1 && out < STEPS) {
    const foot = field && toWorld(b, { x: p.x, z: door.z + STEPS }), ground = field ? field.heightAt(foot.x, foot.z) : b.y;
    low = Math.max(ground + (base - ground) * clamp((STEPS - out) / (STEPS - 0.36), 0, 1), field ? field.heightAt(x, z) : -Infinity);
  } else if ([room.main, room.wing].some((f) => f && Math.abs(p.x - f.x) <= f.w / 2 + 0.05 && Math.abs(p.z - f.z) <= f.d / 2 + 0.05)) low = base;
  if (y === undefined || !stairs) return low;
  // All there is to stand on here, from the lowest up: either the flights, which take the place of the floors, or the floors.
  const s = stepsTo(stairs, p), levels = s === null && low !== null ? [low] : [];
  for (let k = 0; k < b.plan.floors; k++) {
    if (s !== null) { if (k < b.plan.floors - 1) levels.push(base + k * stairs.rise + climb(stairs, s)); continue; }
    const { w, d } = sizeOf(b.plan, k); if (k && Math.abs(p.x) <= w / 2 - INNER + 0.05 && Math.abs(p.z) <= d / 2 - INNER + 0.05) levels.push(base + k * stairs.rise);
  }
  return levels.findLast((h) => h <= y + REACH) ?? (s === null ? low : levels[0]);
}

/**
 * Whether the walls, the railings or the furniture of a building are at a place, or closer to it than `gap` metres. The door counts as open, and is in the way
 * where it then stands. `y` is the height of whoever stands there. Without it they are on the ground floor and the stairs are closed.
 * Under the first flight is a cupboard, which is always closed.
 */
export function insideWall(b, x, z, gap = 0, y) {
  const storey = Object.hasOwn(STOREY, b.plan.kind) ? storeyAt(b, y) : 0, { w, d } = sizeOf(b.plan, storey), p = toLocal(b, { x, z });
  // The upper storeys of a house hang out over the ground that it covers.
  if (!insideBuilding(b, x, z, gap) && !(storey && Math.abs(p.x) < w / 2 + gap && Math.abs(p.z) < d / 2 + gap)) return false;
  const room = roomOf(b.plan, storey); if (!room || clearance(room, p.x, p.z, y === undefined) < gap) return true;
  const s = !storey && room.stairs ? stepsTo(room.stairs, p) : null; return s !== null && b.y + room.floor + climb(room.stairs, s) > y + REACH;
}
