import { cos, hypot, sin } from '../core/math.js';
import { stream } from '../core/random.js';
import { STYLES } from './styles.js';

// What a building is, as plain data. No three.js here: generation also runs in workers and on servers.

/** Thickness of the walls, height of the ground floor over the plot, and height of a storey. Kinds with a storey have rooms to go into. */
export const WALL = 0.24, BASE = 0.5, STOREY = { house: 2.8, town: 3 };
/** From the outer face of a wall to its face inside a room. */
export const INNER = WALL + 0.04;
/** How much wider and deeper each storey of a house is than the one below: it hangs out over it by half of that on every side. */
export const LEAN = 0.32;
/** The stairs: how wide they are, how much floor stays free before the first step and behind the last, and about how high a step is. */
export const STAIRS = { wide: 1.1, free: 0.85, step: 0.215, hand: 0.085, grip: 0.0225 };
/** The door of a room: how far its hinge is from the side of the doorway and from the face of the wall, and how far it opens. */
export const HINGE = { side: 0.09, face: 0.12, swing: 1.72 };

/** The measurements of a building. The same seed always gives the same plan. */
export function planBuilding(seed, { kind = 'house', style } = {}) {
  if (style !== undefined && !Object.hasOwn(STYLES, style)) throw new Error(`Unknown style "${style}". Available: ${Object.keys(STYLES).join(', ')}`);
  const r = stream(seed, 'plan');
  if (kind === 'tower') return { kind, seed, style: style ?? 'storybook', radius: r.range(2.1, 2.7), height: r.range(8, 11), top: r.chance(0.6) ? 'cone' : 'battlements' };
  if (kind === 'town') return { kind, seed, style: style ?? 'town', width: r.range(7, 9), depth: r.range(6.5, 8), floors: r.int(3, 5), shop: r.chance(0.7) };
  if (kind !== 'house') throw new Error(`Unknown building kind "${kind}"`);
  const width = r.range(6.6, 8.6), usual = r.pick(['storybook', 'storybook', 'cottage', 'seaside']);
  const plan = { kind, seed, style: style ?? usual, width, depth: r.range(5, 6), floors: r.chance(0.7) ? 2 : 1, rise: r.range(2.8, 3.6), wing: r.chance(0.6) ? r.pick([-1, 1]) : 0, dormers: r.int(0, 2) };
  // A round tower takes the front corner that the wing leaves free, and the big chimney the gable that the tower leaves free.
  const turret = r.chance(0.45) && !(plan.wing && width < 7.5) ? -plan.wing || r.pick([-1, 1]) : 0;
  return { ...plan, turret, stack: r.chance(0.65) ? -turret || r.pick([-1, 1]) : 0 };
}

/** The round tower of a house, in the building's own axes. */
export const turretOf = (plan) => ({ x: plan.turret * (plan.width / 2 + 0.1), z: plan.depth / 2 - 0.55, r: 1.45 });

/** A side of a house: left, right or 0 for none. */
const SIDES = new Set([-1, 1, 0]);
/**
 * What the plan of each kind holds, besides `kind`, `style` and `seed`: the least and the most of a number, or the values to choose from.
 * A new kind adds its own. In a smaller house there is no place for a door, a fire and stairs.
 */
const NEEDS = {
  house: { width: [6.5, 14], depth: [4.5, 12], floors: [1, 5], rise: [1, 8], dormers: [0, 6], wing: SIDES, turret: SIDES, stack: SIDES },
  town: { width: [6, 14], depth: [4.5, 12], floors: [1, 12], shop: new Set([true, false]) },
  tower: { radius: [1.5, 6], height: [4, 40], top: new Set(['cone', 'battlements']) },
};
const WHOLE = new Set(['floors', 'dormers']);

/** Why a plan cannot be built, in words, or null if it can. What its kind does not know is refused too: the drawing would leave it out, and a player bump into it. */
export function faultOf(plan) {
  const { kind, style, seed, ...rest } = plan ?? {}, needs = Object.hasOwn(NEEDS, String(kind)) && NEEDS[kind];
  if (!needs) return `there is no building kind "${kind}"`;
  if (!Object.hasOwn(STYLES, String(style))) return `there is no style "${style}"`;
  if (!Number.isFinite(seed)) return 'its seed is not a number';
  const extra = Object.keys(rest).find((key) => !Object.hasOwn(needs, key)); if (extra) return `a ${kind} has no "${extra}"`;
  for (const [key, may] of Object.entries(needs)) {
    const v = rest[key], choice = may instanceof Set, whole = WHOLE.has(key);
    if (choice ? !may.has(v) : !(v >= may[0] && v <= may[1] && (whole ? Number.isInteger : Number.isFinite)(v))) return `the ${key} of a ${kind} must be ${choice ? [...may].join(' or ') : `a ${whole ? 'whole ' : ''}number from ${may[0]} to ${may[1]}`}, not ${v}`;
  }
  if (rest.turret && (rest.turret === rest.wing || rest.turret === rest.stack)) return 'the round tower of a house (turret) needs a side without a wing or a big chimney (stack)';
  return null;
}

/**
 * The ground a building covers, in its own axes (front = +z): circles { x, z, r } and rectangles { x, z, w, d }.
 * Placement, routes, plants, validation and a game's collisions all read this. A new kind only has to be added here.
 */
export function footprint(plan) {
  if (plan.radius) return [{ x: 0, z: 0, r: plan.radius + 0.3 }];
  const shapes = [{ x: 0, z: 0, w: plan.width + 0.4, d: plan.depth + 0.4 }];
  if (plan.wing) shapes.push({ x: plan.wing * plan.width * 0.29, z: plan.depth / 2 + 0.95, w: plan.width * 0.42 + 0.4, d: 2.3 });
  if (plan.turret) { const { x, z, r } = turretOf(plan); shapes.push({ x, z, r: r + 0.25 }); }
  if (plan.stack) shapes.push({ x: plan.stack * (plan.width / 2 + 0.3), z: 0, w: 1, d: 1.8 });
  return shapes;
}

/** Where the front door is, in the building's own axes, and `out` metres in front of it. */
export function doorOf(plan, out = 1.4) {
  if (plan.radius) return { x: 0, z: plan.radius + out };
  // Beside the wing of a house, or halfway between the wing and the round tower.
  return { x: plan.kind === 'town' ? plan.width * 0.3 : -(plan.wing ?? 0) * plan.width * (plan.turret ? 0.125 : 0.2), z: plan.depth / 2 + out };
}

/** The radius of a circle around a building and its doorstep. It is levelled and kept free of other buildings. */
export const reachOf = (plan) => Math.max(...footprint(plan).map((f) => (f.r ? hypot(f.x, f.z) + f.r : hypot(Math.abs(f.x) + f.w / 2, Math.abs(f.z) + f.d / 2))), hypot(doorOf(plan).x, doorOf(plan).z)) + 0.3;

/** The part of a house that stands out in front, beside its door. `h` is the height of its walls. */
export const wingOf = (plan) => { const w = plan.width * 0.42; return { x: plan.wing * (plan.width - w) / 2, z: plan.depth / 2 + 0.85, w, d: 2.1, h: 2.3 }; };

/** Where the fire burns, as a side of the building (0 front, 1 right, 2 back, 3 left) and a place along it. The chimney stands over it. */
export const hearthOf = (plan) => (plan.stack ? { side: plan.stack > 0 ? 1 : 3, x: 0 } : { side: 2, x: -(plan.wing || 1) * plan.width * 0.28 });

/** The outer width and depth of a storey. The ground floor is storey 0. */
export const sizeOf = (plan, storey = 0) => { const more = plan.kind === 'house' ? storey * LEAN : 0; return { w: plan.width + more, d: plan.depth + more }; };

/**
 * The stairs of a building, or null if it has a single storey:
 *   side       the wall they lean on: 0 front, 1 right, 2 back, 3 left      room    the way from there into the room
 *   from, to   the middle of the front of the first step, and of the edge of the floor above      long   metres between them
 *   rise       metres from one floor to the next, in `steps` steps
 * The flights of all storeys stand over each other and rise the same way. So where one arrives, the next is a whole storey overhead,
 * and there is never a doubt whether somebody goes up or down.
 */
export function stairsOf(plan) {
  if (!(plan.floors > 1)) return null;
  const w = plan.width / 2 - INNER, d = plan.depth / 2 - INNER, { wide, free } = STAIRS, rise = STOREY[plan.kind], long = Math.min(rise * 1.05, 2 * ((plan.stack ? w : d) - free)), steps = Math.round(rise / STAIRS.step);
  // On the back wall they rise into the corner far from the fire; on the side wall far from the fire, from the back to the front.
  if (plan.stack) { const z = wide / 2 - d, x = -plan.stack * (w - free); return { side: 2, from: { x: x + plan.stack * long, z }, to: { x, z }, room: { x: 0, z: 1 }, long, rise, steps }; }
  const s = (plan.wing || 1) > 0 ? -1 : 1, x = s * (w - wide / 2); return { side: s < 0 ? 3 : 1, from: { x, z: free - d }, to: { x, z: free - d + long }, room: { x: -s, z: 0 }, long, rise, steps };
}

/** The pillar in a room of a house that hides where the wall of its round tower comes in. Upstairs the room goes further out, and more of that wall is in it. */
export function pillarOf(plan, storey = 0) {
  if (!plan.turret) return null;
  const out = (storey * LEAN) / 2, w = 0.15 + out, d = 0.44; return { x: plan.turret * (sizeOf(plan, storey).w / 2 - INNER - w / 2), z: turretOf(plan).z - 1.35, w, d };
}

/** Whether a house has a balcony over its door. */
export const balconyOf = (plan) => Boolean(STYLES[plan.style].balcony) && plan.floors > 1 && !plan.wing;

/** How far along a side a place is, counted from its middle to the right as seen from outside. */
export const alongSide = (side, { x, z }) => [x, -z, -x, z][side];

/** What stands against a side of a house, as [place along it, room it needs to both sides]. No window goes there. */
export function coveredOn(plan, side) {
  const t = plan.turret && turretOf(plan), list = [];
  if (t && side === 0) list.push([t.x, t.r + 0.55]);
  if (t && (side === 1 ? t.x > 0 : side === 3 && t.x < 0)) list.push([side === 1 ? -t.z : t.z, t.r + 0.45]);
  if (side === (plan.stack > 0 ? 1 : plan.stack < 0 ? 3 : -1)) list.push([0, 1.3]);
  return list;
}

const row = (length, gap) => { const n = Math.max(1, Math.floor(length / gap)); return Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * length); };
/** The windows along a wall of a storey: { kind, x, y, w, h }, with x along the wall as seen from outside. */
export const windowsAlong = (plan, length) => (plan.kind === 'town' ? row(length - 1.2, 1.75).map((x) => ({ kind: 'window', x, y: 0.75, w: 1, h: 1.65 })) : row(length - 0.7, 2.05).map((x) => ({ kind: 'window', x, y: 0.95, w: 0.98, h: 1.25 })));

/**
 * Doors, windows and passages of a storey, for its front, right, back and left wall, and on the ground floor for the front of the wing if there is one.
 * No window is left where a chimney or a flight of stairs stands before it. A house has none there, and in a town it is bricked up: 'blind'.
 */
export function openingsOf(plan, storey = 0) {
  const { w, d } = sizeOf(plan, storey), doorX = doorOf(plan).x, hearth = hearthOf(plan), stairs = storey < plan.floors - 1 && stairsOf(plan), town = plan.kind === 'town', wing = !storey && plan.wing && wingOf(plan);
  const sides = [w, d - WALL * 2, w, d - WALL * 2].map((length, side) => {
    const flight = stairs && side === stairs.side && (alongSide(side, stairs.from) + alongSide(side, stairs.to)) / 2;
    const shut = ({ x }) => (side === hearth.side && Math.abs(x - hearth.x) < 1.5) || (flight !== false && Math.abs(x - flight) < stairs.long / 2 + 0.6) || (side === 2 && !storey && plan.shop); // the back wall of a shop is for its shelves
    const free = windowsAlong(plan, length).filter((o) => !coveredOn(plan, side).some(([x, room]) => Math.abs(o.x - x) < room)).flatMap((o) => (!shut(o) ? [o] : town ? [{ ...o, kind: 'blind' }] : []));
    if (side) return free;
    if (storey) return storey === 1 && balconyOf(plan) ? [...free.filter((o) => Math.abs(o.x - doorX) > 1.7), { kind: 'window', x: doorX, y: 0.06, w: 1.15, h: 2.1 }] : free;
    if (town) return [{ kind: 'door', x: doorX, y: 0, w: 1.15, h: 2.35 }, ...(plan.shop ? [{ kind: 'window', x: -w * 0.14, y: 0.55, w: w * 0.48, h: 1.75 }] : free.filter((o) => Math.abs(o.x - doorX) > 1.5))];
    return [...free.filter((o) => Math.abs(o.x - doorX) > 1.45 && !(wing && Math.abs(o.x - wing.x) < wing.w / 2 + 0.6)), ...(wing ? [{ kind: 'gap', x: wing.x, y: 0, w: wing.w - 0.62, h: 2.12 }] : []), { kind: 'door', x: doorX, y: 0, w: 1.12, h: 2.15 }];
  });
  return wing ? [...sides, [{ kind: 'window', x: 0, y: 0.85, w: 1.2, h: 1.15 }]] : sides;
}

/** From a building's own axes to the world, and back. */
export const toWorld = (b, { x, z }) => ({ x: b.x + x * cos(b.angle) + z * sin(b.angle), z: b.z - x * sin(b.angle) + z * cos(b.angle) });
export const toLocal = (b, { x, z }) => { const dx = x - b.x, dz = z - b.z, c = cos(b.angle), s = sin(b.angle); return { x: dx * c - dz * s, z: dx * s + dz * c }; };

/** Whether a place is inside a building, or closer to it than `gap` metres. */
export function insideBuilding(b, x, z, gap = 0) {
  // Most questions are about places far away. `reach` is a circle around the whole footprint.
  const dx = x - b.x, dz = z - b.z, far = b.reach + gap;
  if (dx * dx + dz * dz > far * far * 2) return false;
  const p = toLocal(b, { x, z });
  return footprint(b.plan).some((f) => (f.r ? hypot(p.x - f.x, p.z - f.z) < f.r + gap : Math.abs(p.x - f.x) < f.w / 2 + gap && Math.abs(p.z - f.z) < f.d / 2 + gap));
}
