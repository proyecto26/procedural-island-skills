import { cos, hypot, sin } from '../core/math.js';
import { deckAt, nearPier, PIER } from './bridges.js';
import { FENCES, PROPS } from './props.js';
import { SOLID, TREES } from './recipes.js';
import { climbs, inPlace } from './river.js';
import { eachPaved } from './terrain.js';
import { blockedAt, headroom, LAMP, thingAt, walkAt } from './walk.js';
import { routeAt, WHALE } from './whale.js';
import { doorOf, faultOf, footprint, insideBuilding, reachOf, toWorld } from '../build/plans.js';
import { roomOf } from '../build/rooms.js';

/** Steepest climb allowed on a path, in metres up per metre walked, measured over every 2 m of finished ground. */
export const MAX_GRADE = 0.5;

/** How far apart the checks along a path are, in metres. */
const STRIDE = 0.05;
/** Rejecting a little below the limit covers what the strides may step over. */
const SURE_GRADE = MAX_GRADE - 0.03;

const FIELDS = { building: ['x', 'y', 'z', 'angle', 'reach'], plant: ['x', 'y', 'z', 'gap', 'radius', 'angle', 'scale', 'tint', 'variant'], place: ['x', 'y', 'z'], prop: ['x', 'y', 'z', 'angle', 'radius'], point: ['x', 'z'], dock: ['x', 'y', 'z', 'angle', 'length'], bridge: ['x', 'z', 'angle', 'length', 'width', 'from', 'to', 'rise', 'water'], water: ['x', 'y', 'z', 'half'] };
/** Sizes: a thing with none of them would vanish, or turn its drawing into numbers that are not numbers. */
const SIZES = ['reach', 'radius', 'scale', 'length', 'width', 'depth', 'half'], near = (a, b) => Math.abs(a - b) < 1e-6;
/** No number of a world comes near this one. With larger ones from a damaged save, the checks that walk along things would take hours. */
const MOST = 2000, sane = (v) => Number.isFinite(v) && Math.abs(v) < MOST;
const complete = (item, kind) => Boolean(item) && FIELDS[kind].every((key) => sane(item[key])) && SIZES.every((key) => !(key in item) || (sane(item[key]) && item[key] > 0));
/** Array.from fills the gaps of a list. `every`, `some` and `flat` pass over them. */
const all = (list, test) => Array.from(list).every(test);

/** Names what is missing, of the wrong type or not a number. Until this is clean, the other checks cannot be trusted and nothing can be drawn. */
function malformed(w) {
  const array = Array.isArray, typed = (v, bytes) => ArrayBuffer.isView(v) && v.BYTES_PER_ELEMENT === bytes;
  if (![w?.buildings, w?.paths, w?.lamps, w?.props, w?.fences, w?.bridges, w?.rocks, w?.bushes].every(array) || !w.field || !w.wanted || !w.trees) return ['the world is incomplete'];
  const lists = { plant: [w.rocks, w.bushes, ...Object.values(w.trees)], place: [w.lamps, [w.center], ...w.fences.map((f) => f?.points)], prop: [w.props], point: w.paths, dock: [w.dock ? [w.dock] : []], bridge: [w.bridges], water: [w.river ? w.river.points : []] };
  if (!all(Object.values(lists).flatMap((l) => Array.from(l)), array)) return ['the world is incomplete'];
  const bad = [];
  const { size, cells, step, resolution, heights, path, river, water, fixed } = w.field, points = resolution * resolution;
  if (!(size > 0) || !sane(size) || resolution !== cells + 1 || !near(step, size / cells) || ![heights, path, river, water].every((grid) => typed(grid, 4)) || !typed(fixed, 1) || [heights, path, river, water, fixed].some((grid) => grid.length !== points || !grid.every(sane))) bad.push('the terrain has invalid data');
  if (!(w.radius > 0 && w.radius < size)) bad.push('the world has no radius');
  if (!Number.isFinite(w.snow) || !Number.isFinite(w.seed) || !['sand', 'grass', 'meadow', 'soil', 'rock', 'cliff', 'snow'].every((key) => /^#[0-9a-f]{6}$/i.test(w.ground?.[key]))) bad.push('the look of the ground has invalid data');
  const fault = Array.from(w.buildings, (b) => (complete(b, 'building') && complete(b.door, 'point') ? faultOf(b.plan) ?? (near(b.reach, reachOf(b.plan)) ? null : 'its reach is not the one of its plan') : 'a number is missing or impossible')).find(Boolean);
  if (fault) bad.push(`a building has invalid data: ${fault}`);
  for (const kind of Object.keys(lists)) if (!all(lists[kind].flatMap((l) => Array.from(l)), (item) => complete(item, kind))) bad.push(`a ${kind} has invalid data`);
  if (Object.keys(w.trees).some((name) => !Object.hasOwn(TREES, name)) || ![[w.rocks, SOLID.rock], [w.bushes, SOLID.bush], ...Object.entries(w.trees).map(([name, list]) => [list, TREES[name]?.trunk])].every(([list, solid]) => all(list, (p) => [0, 1, 2].includes(p?.variant) && near(p.radius, solid * p.scale)))) bad.push('a plant has invalid data: unknown species or variant, or a radius that does not fit its scale');
  if (!all(w.props, (p) => Object.hasOwn(PROPS, p?.kind) && ['width', 'depth', 'radius'].every((key) => p[key] === PROPS[p.kind][key])) || !all(w.fences, (f) => Object.hasOwn(FENCES, f.kind) && f.points.length > 1)) bad.push('a prop or fence has invalid data: unknown kind or another size than its kind has');
  if (w.river && !(w.river.points.length > 1 && Number.isInteger(w.river.mouth) && w.river.mouth > 0 && w.river.mouth < w.river.points.length)) bad.push('the river has invalid data');
  if (w.whale && !(array(w.whale.route) && w.whale.route.length > 7 && all(w.whale.route, (p) => complete(p, 'point')) && Math.abs(w.whale.step / WHALE.every - 1) < 0.05 && sane(w.whale.start))) bad.push('the whale has invalid data');
  // Five numbers for each tuft: x, y, z, angle and scale. Reeds are the tallest, up to 2.9.
  for (const cover of ['grass', 'flowers']) if (!typed(w[cover], 4) || w[cover].length % 5 || !w[cover].every((v, i) => (i % 5 === 4 ? v > 0 && v < 4 : sane(v)))) bad.push(`the ${cover} has invalid data`);
  return bad;
}

/** A world without anything but its houses. */
const NOTHING = { trees: {}, rocks: [], bushes: [], props: [], fences: [], lamps: [] };

/** Checks a world from generateWorld. Returns a list of problems; an empty list means it can be used. */
export function validateWorld(world) {
  const problems = malformed(world), say = (text) => problems.push(text);
  if (problems.length) return problems;
  const { field, buildings, paths, trees, rocks, bushes, lamps, props, fences, center, dock, river, bridges, whale, wanted } = world, standing = props.filter((p) => p.kind !== 'boat'), boats = props.filter((p) => p.kind === 'boat');

  const plants = [...Object.values(trees).flat(), ...rocks, ...bushes], blocked = (p, gap) => thingAt(world, p.x, p.z, gap);
  /** Whether a circle of this radius reaches into a building. */
  const housed = (p, radius) => buildings.some((b) => insideBuilding(b, p.x, p.z, radius));
  const n = field.resolution;
  for (let i = 0; i < n; i++) if ([i, (n - 1) * n + i, i * n, i * n + n - 1].some((k) => field.heights[k] > -1)) { say('land reaches the edge of the map'); break; }

  if (wanted.river && !river) say('the river found no way to the sea');
  if (river ? !inPlace(field, river.points) : field.river.some((v) => v > 0)) say('there is water where no river runs, or a river without water');
  if (river) {
    if (river.points.some((p, i) => i && p.y > river.points[i - 1].y + 1e-6)) say('the river climbs');
    if (river.points.at(-1).y > 0.1 || field.heightAt(river.points.at(-1).x, river.points.at(-1).z) > 0) say('the river does not reach the sea');
    if (climbs(field, river.points, 0.05) || river.points.some((p) => Math.abs(field.flowAt(p.x, p.z) - p.y) > 0.05)) say('the surface of the river does not follow its course');
    const { points, mouth } = river; if (points[Math.min(mouth + 3, points.length - 1)].y > 0.1 || field.heightAt(points[mouth].x, points[mouth].z) > 0.35) say('the mouth of the river is not at the sea');
    if (river.points.slice(0, river.mouth).some((p) => !(field.waterAt(p.x, p.z) > field.heightAt(p.x, p.z) + 0.1))) say('the river runs dry');
    // The drawn water covers every cell with a wet corner. Its dry corners must be higher than the water, or its edge would hang in the air.
    const wet = field.river, dry = (k) => wet[k] < 0.12 && field.water[k] > 0.1 && field.heights[k] < field.water[k] + 0.05;
    let spills = false; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const k = j * n + i; if ((wet[k] || wet[k + 1] || wet[k + n] || wet[k + n + 1]) && (dry(k) || dry(k + 1) || dry(k + n) || dry(k + n + 1))) spills = true; }
    if (spills) say('the river spills over its bank');
  }
  bridges.forEach((b, i) => {
    for (const [side, y] of [[-1, b.from], [1, b.to]]) for (const past of [0.02, 0.7, 1.38]) for (const x of [-0.49, -0.25, 0, 0.25, 0.49]) { const p = toWorld(b, { x: x * b.width, z: side * (b.length / 2 + past) }); if (Math.abs(field.heightAt(p.x, p.z) - y) > 0.12) return say(`bridge ${i} does not meet the ground`); }
    if (deckAt(b, b.x, b.z) < b.water + 0.8) say(`bridge ${i} is too close to the water`);
    for (let z = -b.length / 2 - 1.4; z < b.length / 2 + 1.5; z += 0.4) if ([-0.5, 0, 0.5].some((x) => housed(toWorld(b, { x: x * b.width, z }), 0))) { say(`a building stands on bridge ${i}`); break; }
  });

  if (dock) {
    for (const x of [-0.95, -0.5, 0, 0.5, 0.95]) for (const past of [0.03, 0.7, 1.35]) { const p = toWorld(dock, { x: x * PIER.half, z: -PIER.back - past }); if (Math.abs(field.heightAt(p.x, p.z) - dock.y - PIER.plank) > 0.12) { say('the pier does not meet the ground'); break; } }
    for (let z = -PIER.back; z < dock.length; z += 0.4) for (const x of [-0.6, 0, 0.6]) { const p = toWorld(dock, { x, z }); if (blocked(p, 0.4) || housed(p, 0.4)) { say('something stands in the way on the pier'); z = Infinity; break; } }
    if (plants.some((t) => nearPier(dock, t.x, t.z, t.radius))) say('a plant or a rock comes through the pier');
  }
  if (boats.some((b) => Math.abs(b.y) > 0.3 || [-0.5, 0.5].some((s) => [-0.5, 0.5].some((t) => { const p = toWorld(b, { x: s * b.width, z: t * b.depth }); return field.heightAt(p.x, p.z) > -0.3; })))) say('a boat does not float');
  if (wanted.whale && !whale) say('the whale has nowhere to swim');
  if (whale) {
    const { route, step } = whale;
    const legs = route.map((p, i) => { const q = route[(i + 1) % route.length], x = q.x - p.x, z = q.z - p.z; return { x, z, long: hypot(x, z) }; });
    if (legs.some((leg) => Math.abs(leg.long - step) > step * 0.05)) say('the places on the route of the whale are not evenly spaced');
    // From place to place it turns by 20 degrees at most.
    else if (legs.some((a, i) => { const b = legs[(i + 1) % legs.length]; return a.x * b.x + a.z * b.z < 0.94 * a.long * b.long; })) say('the route of the whale turns too sharply');
    else {
      let shallow = false, crosses = false;
      for (let s = 0; s < route.length * step; s += 2) {
        // Every point of the ground under it. Its belly and flukes need the whole depth, its flippers, which reach farther out, a little less.
        const p = routeAt(whale, s); field.around(p.x, p.z, WHALE.wide, (x, z, k) => { const off = hypot(x - p.x, z - p.z); if (off < WHALE.wide + 0.5 && field.heights[k] > (off < 3.5 ? 0 : 1) - WHALE.water) shallow = true; });
        if (dock) for (let far = 0; far <= dock.length; far += 1.5) crosses ||= hypot(p.x - dock.x - sin(dock.angle) * far, p.z - dock.z - cos(dock.angle) * far) < WHALE.wide + 2;
      }
      if (shallow) say('the whale swims in shallow water'); if (crosses) say('the whale swims through the pier');
    }
  }
  let wall = false; eachPaved(field, (_, slope) => { if (slope > 1) wall = true; }); if (wall) say('ground too steep to walk on is marked as path');

  if (!buildings.length && (wanted.house || wanted.town || wanted.tower)) say('no building found a place');
  buildings.forEach((b, i) => {
    const name = `${b.plan.kind} ${i}`;
    if (b.y < 1.2) say(`${name} is in the water`);
    // The stone base goes 0.7 m down and 0.5 m up, so the ground must stay between them all around the walls.
    const uneven = footprint(b.plan).some((f) => [-1, 0, 1].some((u) => [-1, 0, 1].some((t) => {
      const k = u && t ? 0.7 : 1, p = toWorld(b, f.r ? { x: f.x + u * f.r * k, z: f.z + t * f.r * k } : { x: f.x + (u * f.w) / 2, z: f.z + (t * f.d) / 2 }), gap = field.heightAt(p.x, p.z) - b.y;
      return gap < -0.6 || gap > 0.45;
    })));
    const door = toWorld(b, doorOf(b.plan));
    if (hypot(door.x - b.door.x, door.z - b.door.z) > 0.1) say(`${name} has its door somewhere else`);
    if (footprint(b.plan).some((f) => [-1, 0, 1].some((u) => [-1, 0, 1].some((t) => { const p = toWorld(b, { x: f.x + u * (f.r ?? f.w / 2), z: f.z + t * (f.r ?? f.d / 2) }); return field.riverAt(p.x, p.z) > 0.5; })))) say(`${name} stands in the river`);
    if (uneven) say(`${name} does not stand on the ground`);
    for (const o of buildings.slice(i + 1)) if (hypot(o.x - b.x, o.z - b.z) < o.reach + b.reach) say(`${name} overlaps a ${o.plan.kind}`);
  });

  const ends = [...buildings.map((b, i) => [`${b.plan.kind} ${i}`, b.door]), ...(dock ? [['the dock', dock]] : [])];
  ends.forEach(([name, end], i) => {
    const line = paths[i];
    if (!line || line.length < 2 || hypot(line.at(-1).x - end.x, line.at(-1).z - end.z) > 0.1 || hypot(line[0].x - center.x, line[0].z - center.z) > 0.1) return say(`${name} has no path to it`);
    checkPath(line, name, buildings[i]);
  });
  function checkPath(line, name, building) {
    // Walk the whole line in short, equal strides, so nothing hides between its points.
    const walked = [];
    let rest = 0;
    for (let j = 1; j < line.length; j++) {
      const p = line[j - 1], q = line[j], length = hypot(q.x - p.x, q.z - p.z);
      for (; rest <= length; rest += STRIDE) { const t = length ? rest / length : 0; walked.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }); }
      rest -= length;
    }
    walked.push(line.at(-1));
    // The last steps go from the end of the path through the door, or up to the wall of a building that nobody can enter.
    if (building) for (let out = 1.4 - STRIDE, last = roomOf(building.plan) ? -0.7 : 0.8; out > last; out -= STRIDE) walked.push(toWorld(building, doorOf(building.plan, out)));
    if (walked.some((p, k) => k % 3 === 0 && blocked(p, 0.41))) say(`the path to ${name} is blocked by a plant, a rock, a prop, a fence or a lamp`);
    if (walked.some((p) => blockedAt({ ...world, ...NOTHING }, p.x, p.z, 0.4))) say(`the path to ${name} runs into a building`);
    // A walker is about a metre wide, so half a metre to each side the ground must be there too, without a step.
    if (walked.some((p, k) => {
      if (k < 5 || k % 2) return false;
      const o = walked[k - 1], length = hypot(p.x - o.x, p.z - o.z) || 1, y = walkAt(world, p.x, p.z);
      return Math.abs(y - walkAt(world, walked[k - 5].x, walked[k - 5].z)) > 0.3 || [-0.5, 0.5].some((side) => Math.abs(walkAt(world, p.x - ((p.z - o.z) / length) * side, p.z + ((p.x - o.x) / length) * side) - y) > 0.4);
    })) say(`the path to ${name} has a step in it`);
    // Land may climb or fall beside a path, but not as a wall. Only the gorge of a river may be that steep.
    const byRiver = (p) => { for (let a = 0; a < 8; a++) if (field.riverAt(p.x + cos(a * 0.7854) * 4.5, p.z + sin(a * 0.7854) * 4.5) > 0) return true; return false; };
    if (walked.some((p, k) => {
      if (!k || k % 10) return false;
      const o = walked[k - 1], length = hypot(p.x - o.x, p.z - o.z) || 1, y = field.heightAt(p.x, p.z);
      return [-2.2, 2.2].some((side) => Math.abs(field.heightAt(p.x - ((p.z - o.z) / length) * side, p.z + ((p.x - o.x) / length) * side) - y) > 3) && !byRiver(p);
    })) say(`a wall stands beside the path to ${name}`);
    const y = walked.map((p) => walkAt(world, p.x, p.z)), window = Math.round(2 / STRIDE);
    if (y.some((h, k) => h < 0.2 || (h <= (field.waterAt(walked[k].x, walked[k].z) ?? -Infinity)))) say(`the path to ${name} goes under water`);
    if (y.some((h, k) => k >= window && Math.abs(h - y[k - window]) / 2 > SURE_GRADE)) say(`the path to ${name} is too steep to walk`);
  }

  // Between its posts a fence is looked at every 25 cm or less.
  const along = ({ kind, points }) => points.slice(1).flatMap((q, i) => { const p = points[i], parts = Math.max(1, Math.ceil(hypot(q.x - p.x, q.z - p.z) * 4)); return Array.from({ length: parts + 1 }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / parts, z: p.z + ((q.z - p.z) * k) / parts, radius: FENCES[kind] })); });
  for (const [name, list, sides = list] of [...Object.entries(trees), ['rock', rocks], ['bush', bushes], ['lamp', lamps], ['prop', standing], ['fence', fences.flatMap((f) => f.points), fences.flatMap(along)]]) {
    if (list.some((t) => field.pathAt(t.x, t.z) > 0.5)) say(`a ${name} blocks a path`);
    if (list.some((t) => Math.abs(field.heightAt(t.x, t.z) - t.y) > 0.05)) say(`a ${name} does not touch the ground`);
    if (name !== 'rock' && list.some((t) => field.riverAt(t.x, t.z) > 0.5)) say(`a ${name} stands in the river`);
    if (sides.some((t) => housed(t, t.radius ?? LAMP))) say(`a ${name} stands in a building or its wall`);
    if (TREES[name] && list.some((t) => !headroom(world, t, TREES[name]))) say(`the limbs of a tree (${name}) hang at the height of a head, or grow into a slope or a building`);
  }
  for (const cover of ['grass', 'flowers']) { const list = world[cover]; for (let i = 0; i < list.length; i += 5) if (!(Math.abs(field.heightAt(list[i], list[i + 2]) - list[i + 1]) < 0.05)) { say(`the ${cover} does not touch the ground`); break; } }
  if (lamps.some((l) => thingAt({ ...world, lamps: [] }, l.x, l.z, 0.2))) say('a lamp stands inside a plant, a rock, a prop or a fence');
  return problems;
}
