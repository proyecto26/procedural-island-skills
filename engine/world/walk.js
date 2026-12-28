import { cos, hypot, sin } from '../core/math.js';
import { offLine } from '../core/route.js';
import { insideBuilding, sizeOf } from '../build/plans.js';
import { floorAt, insideWall } from '../build/rooms.js';
import { deckAt, pierAt } from './bridges.js';
import { FENCES, insideProp } from './props.js';
import { HEAD } from './recipes.js';

/** Half the width of a lamp's stone foot, in metres. */
export const LAMP = 0.22;

/**
 * The height a walker stands at: the deck of a bridge, the pier, a floor, the stairs or the doorstep of a house, or the ground.
 * `y` is the height of their feet before this step. It tells the storeys of a house apart, so that they can climb its stairs. Without it only the ground floor counts.
 * What comes back may be up to 1 m higher than that: compare the two, and refuse what is too high to step up.
 */
export function walkAt(world, x, z, y) {
  for (const b of world.bridges) { const deck = deckAt(b, x, z); if (deck !== null) return deck; }
  for (const b of world.buildings) { const floor = floorAt(b, x, z, world.field, y); if (floor !== null) return floor; }
  return pierAt(world.dock, x, z) ?? world.field.heightAt(x, z);
}

/** How far the upper storeys of a building hang out over the ground that it covers. */
const hangsOut = ({ plan }) => (plan.floors ? (sizeOf(plan, plan.floors - 1).w - plan.width) / 2 : 0);
/**
 * Whether the thick limbs of a tree, which reach `limbs` metres at scale 1, keep out of buildings and players can walk under them. Close to a steep bank
 * or a bridge they would hang at the height of a head, or grow into it. They leave the trunk at HEAD or above it and climb 0.3 m per metre or more.
 */
export function headroom(world, { x, y, z, scale }, { limbs = 0, size }) {
  if (limbs && world.buildings.some((b) => insideBuilding(b, x, z, limbs * scale + hangsOut(b)))) return false;
  for (let d = 0.5; d <= limbs; d += 0.5) for (let k = 0; k < 12; k++) {
    if (walkAt(world, x + cos(k * 0.5236) * d * scale, z + sin(k * 0.5236) * d * scale) - y > (HEAD / size[0] + 0.3 * d) * scale - HEAD) return false;
  }
  return true;
}

/** Whether a tree, a bush, a rock, a prop, a fence or a lamp is at a place, or closer to it than `gap` metres. */
export function thingAt({ trees, rocks, bushes, props, fences, lamps }, x, z, gap = 0) {
  const near = (o, radius) => Math.abs(o.x - x) < radius + gap && hypot(o.x - x, o.z - z) < radius + gap, p = { x, z };
  return rocks.some((o) => near(o, o.radius)) || bushes.some((o) => near(o, o.radius)) || Object.values(trees).some((list) => list.some((o) => near(o, o.radius)))
    || lamps.some((o) => near(o, LAMP)) || props.some((o) => insideProp(o, x, z, gap)) || fences.some((f) => f.points.some((q, i) => i > 0 && offLine(p, f.points[i - 1], q) < FENCES[f.kind] + gap));
}

/** What stands on the ground is not in the way of somebody this many metres above it. */
const OVER = 2.5;
/**
 * Whether a walker of radius `gap` would touch something solid here: one of those things, or a wall, a railing or the furniture of a building.
 * `y` is the height of their feet, as for walkAt. Without it they are on the ground floor and the stairs are closed.
 * With `rooms` false whole houses are solid, for a game in which nobody goes in.
 */
export const blockedAt = (world, x, z, gap = 0.3, y, rooms = true) => world.buildings.some((b) => (rooms ? insideWall(b, x, z, gap, y) : insideBuilding(b, x, z, gap))) || (!(y - world.field.heightAt(x, z) > OVER) && thingAt(world, x, z, gap));
