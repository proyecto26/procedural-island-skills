import { atan2, cos, hypot, sin } from '../core/math.js';
import { cheapest, offLine, rounded } from '../core/route.js';
import { clamp, createNoise, lerp, smoothstep, stream } from '../core/random.js';
import { doorOf, insideBuilding, planBuilding, reachOf, toWorld } from '../build/plans.js';
import { createLand, FIXED, Heightfield, keepWalkable, slopeBanks } from './terrain.js';
import { deckAt, landings, landPier, nearPier, pierAt, pierSteps, placeBridges } from './bridges.js';
import { carveRiver } from './river.js';
import { RECIPES, SOLID, TREES } from './recipes.js';
import { placeProps, PROPS } from './props.js';
import { MAX_GRADE, validateWorld } from './validate.js';
import { headroom } from './walk.js';
import { layRoute } from './whale.js';

export const VERSION = 1;

/** Radius of the level ground in the middle of the village, in metres. Its paving ends 2 m before it. */
const SQUARE = 6.3;
const ATTEMPTS = 12, spread = (t) => t * Math.sqrt(t);

/**
 * The whole world as plain data. No three.js: a game can use it for collisions, maps, tests or a server.
 * A layout that fails validation is thrown away and drawn again from the same seed, so the result is always
 * valid and always the same. Throws when a recipe cannot give a valid world.
 */
export function generateWorld(recipeName, seed) {
  if (!Object.hasOwn(RECIPES, recipeName)) throw new Error(`Unknown recipe "${recipeName}". Available: ${Object.keys(RECIPES).join(', ')}`);
  let problems;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const world = { ...layOut(structuredClone(RECIPES[recipeName]), attempt ? Math.floor(stream(seed, `attempt ${attempt}`).next() * 4294967296) : seed), version: VERSION, recipe: recipeName, seed, attempt };
    problems = validateWorld(world);
    if (!problems.length) return world;
  }
  throw new Error(`Recipe "${recipeName}" gave no valid world for seed ${seed}: ${problems.join('; ')}`);
}

/** Makes a world usable again after structuredClone, postMessage from a worker, or a similar copy. */
export const reviveWorld = (data) => ({ ...data, field: Heightfield.from(data.field) });

function layOut(recipe, seed) {
  const { field, peaks } = createLand(recipe, seed);
  const center = findCenter(field, recipe);
  const river = recipe.river ? carveRiver(field, recipe.river, seed, center) : null, sites = river ? placeBridges(field, river, seed, center) : [];
  const buildings = placeBuildings(field, recipe, seed, center, sites);
  const dock = placeDock(field, recipe, center, river);
  // Everything that moves the ground comes before anything that stands on it.
  const paths = layPaths(field, center, buildings, dock, sites);
  slopeBanks(field, seed); keepWalkable(field);
  const bridges = sites.filter((b) => paths.some((line) => line.some((p) => deckAt(b, p.x, p.z) !== null)));
  const lamps = placeLamps(field, paths, buildings), things = placeProps(field, seed, { center, buildings, lamps, dock, bridges });
  return { radius: recipe.radius, ground: recipe.ground, snow: recipe.snow, wanted: { ...recipe.village, river: Boolean(recipe.river), whale: Boolean(recipe.whale) }, field, peaks, center, river, bridges, buildings, paths, lamps, dock, whale: recipe.whale ? layRoute(field, seed, dock) : null, ...things, ...scatter(field, recipe, seed, center, buildings, dock, lamps, river, bridges, things) };
}

function findCenter(field, recipe) {
  let best = { score: Infinity, x: 0, z: 0 };
  for (let x = -recipe.radius * 0.6; x <= recipe.radius * 0.6; x += 3) for (let z = -recipe.radius * 0.6; z <= recipe.radius * 0.6; z += 3) {
    const y = field.heightAt(x, z);
    if (y < 2 || y > 11) continue;
    let score = hypot(x, z) * 0.02;
    for (let a = 0; a < 12; a++) for (const d of [7, 15, 23]) { const v = field.heightAt(x + cos(a * 0.5236) * d, z + sin(a * 0.5236) * d); score += Math.abs(v - y) * (8 / d) + (v < 1.2 ? 2.5 : 0); }
    if (score < best.score) best = { score, x, z };
  }
  const y = Math.max(2, field.heightAt(best.x, best.z));
  // Level as far as the benches that stand around the paving.
  field.level(best.x, best.z, y, SQUARE + 0.3, 7);
  field.build(best.x, best.z, SQUARE, (x, z) => hypot(x - best.x, z - best.z) < SQUARE);
  return { x: best.x, y, z: best.z };
}

function placeBuildings(field, recipe, seed, center, bridges) {
  const r = stream(seed, 'village'), list = [];
  // The first buildings go across the river, one for each bridge, so that the bridges lead somewhere.
  const across = bridges.map((b) => landings(b).sort((p, q) => hypot(q.outer.x - center.x, q.outer.z - center.z) - hypot(p.outer.x - center.x, p.outer.z - center.z))[0]);
  for (const kind of ['town', 'house', 'tower']) for (let n = 0; n < recipe.village[kind]; n++) {
    const plan = planBuilding(Math.floor(r.next() * 4294967296), { kind, style: recipe.styles?.[kind] && r.pick(recipe.styles[kind]) });
    const reach = reachOf(plan);
    const beyond = across.pop();
    let best = null;
    for (let i = 0; i < 800; i++) {
      if (i === 400 && best) break;
      const a = r.range(0, Math.PI * 2); let d = kind === 'tower' ? r.range(18, recipe.radius * 0.75) : reach + SQUARE + spread(r.next()) * recipe.radius * 0.46, x = center.x + cos(a) * d, z = center.z + sin(a) * d;
      if (beyond && i < 400) {
        const { outer: o, inner } = beyond, far = reach + 1 + r.next() * 14; x = o.x + cos(a) * far; z = o.z + sin(a) * far; d = hypot(x - center.x, z - center.z);
        if ((x - o.x) * (o.x - inner.x) + (z - o.z) * (o.z - inner.z) < 0.5 || Math.abs(field.heightAt(x, z) - field.heightAt(o.x, o.z)) > (far - reach) * 0.3) continue;
      }
      const y = field.heightAt(x, z);
      if (y < 1.8 || y > (kind === 'tower' ? 18 : 12) || Math.abs(y - center.y) > (d - reach) * 0.3 || list.some((b) => hypot(b.x - x, b.z - z) < b.reach + reach + 1.6)) continue;
      if (bridges.some((b) => hypot(b.x - x, b.z - z) < b.length / 2 + reach + 2.5)) continue;
      let uneven = 0, wet = false;
      for (let k = 0; k < 8; k++) { const v = field.heightAt(x + cos(k * 0.785) * reach, z + sin(k * 0.785) * reach); uneven = Math.max(uneven, Math.abs(v - y)); wet ||= v < 1.2; for (const d of [0.35, 0.7, 1]) wet ||= field.riverAt(x + cos(k * 0.785) * reach * d, z + sin(k * 0.785) * reach * d) > 0; }
      if (wet || uneven > (kind === 'tower' ? 4 : 2.6)) continue;
      const score = uneven * 3 + (kind === 'tower' ? -y * 0.8 : d * 0.25);
      if (!best || score < best.score) best = { score, x, z, y };
    }
    if (!best) continue;
    const angle = atan2(center.x - best.x, center.z - best.z) + (kind === 'tower' ? 0 : r.around(0.2));
    field.level(best.x, best.z, best.y, reach, 4.5);
    const building = { plan, x: best.x, y: best.y, z: best.z, angle, reach };
    const door = toWorld(building, doorOf(plan));
    field.build(best.x, best.z, reach + 1, (x, z) => insideBuilding(building, x, z, 0.7) || hypot(x - door.x, z - door.z) < 1);
    list.push({ ...building, door });
  }
  return list;
}

/**
 * Cheapest walk between two places on a 1.5 m grid: prefers flat ground and existing paths, never enters water or houses, and crosses rivers on
 * bridges. `onto` are more places to go to from there, in straight lines: the steps onto the pier.
 */
function walk(field, from, to, buildings, bridges, dock, onto = []) {
  const cell = 1.5, n = Math.floor(field.size / cell), id = (p) => clamp(Math.round(p.z / cell + n / 2), 0, n - 1) * n + clamp(Math.round(p.x / cell + n / 2), 0, n - 1);
  // Numbers from n * n on are the two landings of each bridge.
  const doors = bridges.flatMap(landings), at = (k) => (k >= n * n ? doors[k - n * n].outer : { x: ((k % n) - n / 2) * cell, z: (Math.floor(k / n) - n / 2) * cell }), goal = id(to), first = id(from);
  const step = (p, q, length) => { const rise = (field.heightAt(q.x, q.z) - field.heightAt(p.x, p.z)) / length; return length * (1 + rise * rise * 40) * (field.pathAt(q.x, q.z) > 0.5 ? 0.45 : 1); };
  // A path that climbs in bends needs room between them, or a wall would stand where one runs above the other.
  const LEG = 4.6, STEP = 0.9, beside = new Map();
  const bends = (k, q, y, trail) => { let i = 0; for (let b = trail.get(k); b !== undefined && i < 40; b = trail.get(b), i++) { if (i < 3) continue; const p = at(b), dx = p.x - q.x, dz = p.z - q.z; if (dx * dx + dz * dz < LEG * LEG && Math.abs(field.heightAt(p.x, p.z) - y) > STEP) return true; } return false; };
  /** Whether another path runs close by at another height. */
  const below = (k, q, y) => { if (!beside.has(k)) { let close = false; for (let a = 0; a < 8 && !close; a++) { const x = q.x + cos(a * 0.7854) * 3, z = q.z + sin(a * 0.7854) * 3; close = field.pathAt(x, z) > 0.5 && Math.abs(field.heightAt(x, z) - y) > STEP; } beside.set(k, close); } return beside.get(k); };
  /** 0 beside a house, 1 where its plot would leave a step in the path, 2 further away. */
  const rooms = new Map(), room = (k, q) => { if (!rooms.has(k)) rooms.set(k, buildings.reduce((least, b) => Math.min(least, insideBuilding(b, q.x, q.z, 1) ? 0 : insideBuilding(b, q.x, q.z, 2.1) ? 1 : 2), 2)); return rooms.get(k); };
  /** Whether the straight way between two places keeps clear of every house. Rounding a corner later takes up to 30 cm of this. */
  const clear = (p, q) => { for (let i = 1, parts = Math.ceil(hypot(q.x - p.x, q.z - p.z) / 0.3); i < parts; i++) { const x = lerp(p.x, q.x, i / parts), z = lerp(p.z, q.z, i / parts); if (buildings.some((b) => insideBuilding(b, x, z, 0.75))) return false; } return true; };
  const found = cheapest(first, (k) => k === goal, (k, visit, trail) => {
    const p = at(k);
    if (k >= n * n) {
      const door = k - n * n, over = n * n + (door ^ 1), q = at(over); visit(over, hypot(q.x - p.x, q.z - p.z) * 0.6);
      // Leave away from the river, never back beside the bridge.
      const { outer, inner } = doors[door];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const next = id({ x: p.x + dx * cell, z: p.z + dz * cell }), c = at(next), length = hypot(c.x - p.x, c.z - p.z); if (length > 0.2 && (c.x - outer.x) * (outer.x - inner.x) + (c.z - outer.z) * (outer.z - inner.z) > -0.2 && field.riverAt(c.x, c.z) <= 0) visit(next, step(p, c, length)); }
      return;
    }
    doors.forEach(({ outer, inner }, i) => { const length = hypot(outer.x - p.x, outer.z - p.z); if (length < 2.2 && length > 0.2 && (p.x - outer.x) * (outer.x - inner.x) + (p.z - outer.z) * (outer.z - inner.z) > -0.2) visit(n * n + i, step(p, outer, length)); });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const next = k + dz * n + dx;
      if (next < 0 || next >= n * n || Math.abs((next % n) - (k % n)) > 1) continue;
      const q = at(next);
      if (next !== goal && (field.heightAt(q.x, q.z) < 0.5 || field.riverAt(q.x, q.z) > 0 || field.riverAt((p.x + q.x) / 2, (p.z + q.z) / 2) > 0 || !room(next, q) || nearPier(dock, q.x, q.z, 0.8))) continue;
      if (next === goal ? !clear(p, to) : room(k, p) + room(next, q) < 4 && !clear(p, q)) continue;
      const y = field.heightAt(q.x, q.z);
      if (next !== goal && bends(k, q, y, trail)) continue;
      visit(next, step(p, q, hypot(dx, dz) * cell) * (below(next, q, y) ? 4 : 1) * (room(next, q) < 2 ? 3 : 1));
    }
  }, (k) => { const p = at(k); return hypot(p.x - to.x, p.z - to.z) * 0.45; });
  if (!found) return [];
  const inner = found.nodes.slice(1, -1).flatMap((k, i, list) => { if (k < n * n) return [at(k)]; const door = doors[k - n * n]; return list[i + 1] === n * n + ((k - n * n) ^ 1) ? [door.outer, door.inner] : [door.inner, door.outer]; });
  const line = [...rounded([{ x: from.x, z: from.z }, ...inner, { x: to.x, z: to.z }]), ...onto];
  // Only the dry parts are paved. A bridge and the pier bring their own floor.
  let dry = [];
  for (const p of [...line, null]) if (p && pierAt(dock, p.x, p.z) === null && !bridges.some((b) => deckAt(b, p.x, p.z) !== null)) dry.push(p); else { if (dry.length > 1) pave(field, dry, 1.05); dry = []; }
  return line;
}

/**
 * Makes the heights `y` between two fixed ones, `a` and `b`, climb gently: halfway between only filling hollows and only cutting humps.
 * Steeper than MAX_GRADE only if the two ends leave no other way. Heights stay over `least` where that is possible.
 */
function grade(y, gap, least, a, b) {
  const from = [0]; for (let i = a + 1; i <= b; i++) from.push(from[i - a - 1] + gap[i]);
  const all = from[b - a], g = Math.max(MAX_GRADE * 0.7, Math.abs(y[b] - y[a]) / Math.max(all, 1e-6)), most = [];
  for (let i = a; i <= b; i++) { const p = from[i - a] * g, q = (all - from[i - a]) * g; most.push(Math.min(y[a] + p, y[b] + q)); y[i] = clamp(y[i], Math.max(y[a] - p, y[b] - q), most[i - a]); }
  /** The lowest line over a list of heights that is nowhere steeper than g. */
  const over = (list) => { for (let i = 1; i < list.length; i++) list[i] = Math.max(list[i], list[i - 1] - gap[a + i] * g); for (let i = list.length - 2; i >= 0; i--) list[i] = Math.max(list[i], list[i + 1] - gap[a + i + 1] * g); return list; };
  const now = y.slice(a, b + 1), filled = over([...now]), cut = over(now.map((v) => -v)), bank = over(least.slice(a, b + 1));
  for (let i = a + 1; i < b; i++) y[i] = Math.min(most[i - a], Math.max((filled[i - a] - cut[i - a]) / 2, bank[i - a]));
}

/** Marks a path and cuts or fills the ground under it, so it climbs gently. */
export function pave(field, line, half) {
  const gap = line.map((p, i) => (i ? hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0)), y = [], least = [], held = [], last = line.length - 1;
  line.forEach((p, i) => {
    // Ground that nothing may move lies beside the path at its own height: the plot of a house, the square, a bridge. The path runs level with it, and never below the top of a river bank.
    let sum = 0, count = 0, bank = -Infinity;
    field.around(p.x, p.z, half, (x, z, k) => { if (hypot(x - p.x, z - p.z) > half) return; if (field.fixed[k] === FIXED.built) { sum += field.heights[k]; count++; } else if (field.fixed[k] === FIXED.river) bank = Math.max(bank, field.heights[k]); });
    const here = field.heightAt(p.x, p.z), old = i === 0 || i === last || field.pathAt(p.x, p.z) > 0.6;
    held.push(old || count > 0); least.push(held[i] ? -Infinity : bank); y.push(old ? here : count ? sum / count : Math.max(here, bank));
  });
  for (let a = 0, b = 1; b <= last; b++) if (held[b]) { if (b > a + 1) grade(y, gap, least, a, b); a = b; }
  // The ground takes the height of the stretches around it, the nearest most of all. In a sharp bend two of them run side by side, and taking
  // only the nearest would leave a step between them, in the middle of the path.
  const reach = half + 3, ground = new Map();
  for (let i = 0; i < last; i++) {
    const p = line[i], q = line[i + 1], l2 = Math.max(gap[i + 1] * gap[i + 1], 1e-6);
    field.around((p.x + q.x) / 2, (p.z + q.z) / 2, gap[i + 1] / 2 + reach, (x, z, k) => {
      const t = clamp(((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / l2, 0, 1), d = hypot(x - lerp(p.x, q.x, t), z - lerp(p.z, q.z, t));
      if (d >= reach) return;
      const near = (1 - d / reach) * (1 - d / reach), pull = near * near * near * (gap[i + 1] + 1e-3), at = ground.get(k) ?? { d: reach, sum: 0, pull: 0 };
      at.d = Math.min(at.d, d); at.sum += pull * lerp(y[i], y[i + 1], t); at.pull += pull; ground.set(k, at);
    });
  }
  for (const [k, { d, sum, pull }] of ground) {
    const before = field.path[k], level = sum / pull;
    if (field.river[k] < 0.3) field.path[k] = Math.max(before, 1 - smoothstep(half - 0.35, half + 0.45, d));
    // Beside this path, an earlier one keeps its own level.
    if (field.fixed[k] < FIXED.built && (before < 0.5 || d < half * 0.9)) field.move(k, lerp(level, field.heights[k], smoothstep(half * 0.9, reach, d)));
  }
}

function layPaths(field, center, buildings, dock, bridges) {
  field.around(center.x, center.z, 5, (x, z, k) => { field.path[k] = Math.max(field.path[k], 1 - smoothstep(3.4, 4.3, hypot(x - center.x, z - center.z))); });
  const lines = buildings.map((b) => walk(field, center, b.door, buildings, bridges, dock));
  if (dock) { const [before, ...onto] = pierSteps(dock); lines.push(walk(field, center, before, buildings, bridges, dock, onto)); }
  return lines;
}

function placeLamps(field, paths, buildings) {
  const lamps = [];
  for (const line of paths) for (let i = 2; i < line.length - 1; i++) {
    const p = line[i], q = line[i + 1], l = hypot(q.x - p.x, q.z - p.z) || 1, x = p.x + ((q.z - p.z) / l) * 1.7, z = p.z - ((q.x - p.x) / l) * 1.7;
    if (field.pathAt(x, z) > 0.15 || field.riverAt(x, z) > 0 || lamps.some((o) => hypot(o.x - x, o.z - z) < 11) || buildings.some((b) => insideBuilding(b, x, z, 0.5))) continue;
    // The marks on the ground may end before the path does: beside a bridge, on the pier, on steep land.
    if (paths.some((other) => other.some((o, k) => k > 0 && offLine({ x, z }, other[k - 1], o) < 1.2))) continue;
    lamps.push({ x, y: field.heightAt(x, z), z });
  }
  return lamps;
}

/** A pier where the shore is closest to the village. */
function placeDock(field, recipe, center, river) {
  let best = null;
  for (let a = 0; a < 64; a++) {
    const [cx, cz] = [cos((a / 64) * Math.PI * 2), sin((a / 64) * Math.PI * 2)];
    for (let d = 6; d < recipe.radius * 1.3; d += 0.5) {
      const x = center.x + cx * d, z = center.z + cz * d, y = field.heightAt(x, z);
      if (y > 9) break;
      if (y < 0.75) { if (field.heightAt(x + cx * 13, z + cz * 13) < -1.6 && (!best || d < best.d) && !river?.points.some((p) => hypot(p.x - x, p.z - z) < p.half + 7)) best = { d, x, z, y: 0.95, angle: atan2(cx, cz), length: 15 }; break; }
    }
  }
  if (best) landPier(field, best);
  return best;
}

function scatter(field, recipe, seed, center, buildings, dock, lamps, river, bridges, { props, fences }) {
  const { noise } = createNoise(stream(seed, 'meadow').next() * 4294967296), R = recipe.radius * 1.25, taken = [...lamps.map((l) => ({ ...l, gap: 1 })), ...bridges.map((b) => ({ x: b.x, z: b.z, gap: b.length + 2 })), ...props.map((p) => ({ x: p.x, z: p.z, gap: p.radius * 2 + 0.6 })), ...fences.flatMap((f) => f.points.map(({ x, z }) => ({ x, z, gap: 1.4 })))], bare = props.filter((p) => PROPS[p.kind].bare).map((p) => ({ x: p.x, z: p.z, r2: p.radius * PROPS[p.kind].bare * p.radius * PROPS[p.kind].bare }));
  const inHouse = (x, z, gap) => buildings.some((b) => insideBuilding(b, x, z, gap));
  /** Rocks and bushes are as many for each square metre on a large island as on a small one. */
  const some = (count) => Math.round((count * recipe.radius * recipe.radius) / 4800);
  // The path is 2 m wide, so a ring of 12 points around something this size cannot step over it.
  const onPath = (x, z, radius) => { for (let k = 0; k < 12; k++) for (const d of [0, 0.5, 1]) if (field.pathAt(x + cos(k * 0.5236) * radius * d, z + sin(k * 0.5236) * radius * d) > 0.02) return true; return false; };
  const falls = river ? river.points.slice(0, river.mouth - 4).flatMap((p, i) => (i > 4 && p.y - river.points[i + 1].y > 0.16 ? [i] : [])) : [];
  /** Places beside the river: `near` to `far` metres past its edge, or inside it when `share` is less than 1. */
  const alongRiver = (near, far, share = [1, 1]) => (r) => { const p = r.pick(river.points.slice(0, river.mouth)), a = r.range(0, Math.PI * 2), d = p.half * r.range(...share) + r.range(near, far); return { x: p.x + cos(a) * d, z: p.z + sin(a) * d }; };
  /** Places at both ends of the lips where the river falls. */
  const besideFalls = (r) => { const i = r.pick(falls), p = river.points[i], q = river.points[i + 1], l = hypot(q.x - p.x, q.z - p.z) || 1, d = (p.half + r.range(-0.35, 0.9)) * r.pick([-1, 1]), along = r.range(-0.6, 1.1); return { x: p.x + ((q.x - p.x) * along - (q.z - p.z) * d) / l, z: p.z + ((q.z - p.z) * along + (q.x - p.x) * d) / l }; };
  /**
   * `solid` is the radius, at scale 1, of the part a player bumps into. Without `pick`, places come from the whole map and stay out of the river.
   * `apart` below 1 lets things lie against each other. `fits` has the last word on a spot.
   */
  const place = (name, count, gap, solid, test, scale, pick, apart = 1, fits = () => true) => {
    const r = stream(seed, name), list = [];
    for (let i = 0; i < count * 40 && list.length < count; i++) {
      const { x, z } = pick ? pick(r) : { x: r.around(R), z: r.around(R) }, y = field.heightAt(x, z);
      if (!pick && field.riverAt(x, z) > 0) continue;
      if (!test(x, y, z, field.slopeAt(x, z))) continue;
      const size = r.range(...scale), radius = solid * size, room = Math.max(gap, radius * 2);
      if (onPath(x, z, radius) || inHouse(x, z, Math.max(gap * 0.55, radius)) || taken.some((t) => hypot(t.x - x, t.z - z) < ((t.gap + room) / 2) * apart) || lamps.some((l) => hypot(l.x - x, l.z - z) < radius + 0.6) || hypot(x - center.x, z - center.z) < 5 + gap / 2 || nearPier(dock, x, z, radius + 0.3)) continue;
      const spot = { x, y, z, gap: room, radius, angle: r.range(0, Math.PI * 2), scale: size, tint: r.range(0.8, 1.2), variant: r.int(0, 2) };
      if (!fits(spot)) continue;
      list.push(spot); taken.push(spot);
    }
    return list;
  };
  const trees = Object.fromEntries(Object.entries(recipe.trees).map(([name, count], i) => {
    if (!Object.hasOwn(TREES, name)) throw new Error(`Unknown tree "${name}". Available: ${Object.keys(TREES).join(', ')}`);
    const t = TREES[name], bank = t.bank && river, top = Math.min(t.to, recipe.snow + 6);
    const spots = t.bank && !river ? [] : place(name, count, t.gap, t.trunk, (x, y, z, s) => { const away = hypot(x - center.x, z - center.z); return y > t.from && y < top && s < t.slope && away > (t.near ?? 0) && away < (t.far ?? Infinity) && (!bank || field.riverAt(x, z) <= 0) && noise(x * 0.04 + i * 9, z * 0.04) > t.grove; }, t.size, bank && alongRiver(1.4, t.bank), 1, (spot) => headroom({ field, buildings, bridges, dock }, spot, t));
    return [name, spots];
  }));
  const rocks = [...place('cliffs', some(90), 1.4, SOLID.rock, (x, y, z, s) => y > 3 && y < 22 && s > 0.7 && s < 2, [0.7, 2.4]), ...place('beach', some(60), 1.2, SOLID.rock, (x, y, z, s) => y > -1.4 && y < 1.5 && noise(x * 0.07, z * 0.07 + 5) > 0.05, [0.4, 1.7]), ...place('stones', some(46), 1, SOLID.rock, (x, y) => y > 2 && y < 10, [0.25, 0.8])];
  // Boulders that hold the falls, then smaller ones in the stream and along its banks.
  if (falls.length) rocks.push(...place('falls', Math.min(90, Math.round(falls.length * 1.8)), 0.6, SOLID.rock, (x, y, z, s) => s < (field.riverAt(x, z) > 0.6 ? 0.9 : 2.2), [0.45, 1.5], besideFalls, 0.5));
  if (river) rocks.push(...place('stream', Math.round(river.mouth * 0.32), 0.7, SOLID.rock, (x, y, z, s) => s < 0.9, [0.22, 0.75], alongRiver(0, 0.7, [0.55, 1])));
  const bushes = place('bush', some(70), 1.3, SOLID.bush, (x, y, z, s) => y > 1.8 && y < 12 && s < 0.6, [0.6, 1.25]);
  // Grass and flowers: too many to store as objects, so x, y, z, angle, scale in one array.
  const cover = (name, spacing, test) => {
    const r = stream(seed, name), out = [];
    for (let x = -R; x < R; x += spacing) for (let z = -R; z < R; z += spacing) {
      const px = x + r.range(0, spacing), pz = z + r.range(0, spacing), angle = r.range(0, 6.283), scale = r.range(0.65, 1.3), luck = r.next(), y = field.heightAt(px, pz);
      if (y < 1.25 || y > recipe.snow - 2 || !test(px, y, pz, luck) || field.slopeAt(px, pz) > 0.62 || field.pathAt(px, pz) > 0.3 || field.riverAt(px, pz) > 0.45 || inHouse(px, pz, 0.35) || bare.some((b) => (b.x - px) * (b.x - px) + (b.z - pz) * (b.z - pz) < b.r2)) continue;
      out.push(px, y, pz, angle, scale);
    }
    return Float32Array.from(out);
  };
  const grass = cover('grass', 1 / Math.sqrt(recipe.grass), (x, y, z, luck) => luck < smoothstep(1.2, 2, y));
  const flowers = cover('flowers', 0.5, (x, y, z, luck) => luck < 0.85 * recipe.flowers * smoothstep(0.0, 0.35, noise(x * 0.09 + 30, z * 0.09)));
  return { trees, rocks, bushes, grass: river ? withReeds(field, river, seed, bridges, grass) : grass, flowers };
}

/** Tall grass in clumps at the edge of the water, where the river runs slowly. */
function withReeds(field, river, seed, bridges, grass) {
  const r = stream(seed, 'reeds'), out = [];
  for (let i = 6; i < river.mouth; i += 1) {
    const p = river.points[i], q = river.points[i + 1], side = r.pick([-1, 1]), count = r.int(2, 7), clump = r.chance(0.42);
    if (!clump || river.points[i - 6].y - p.y > 0.5 || bridges.some((b) => hypot(b.x - p.x, b.z - p.z) < b.length / 2 + 1)) continue;
    const l = hypot(q.x - p.x, q.z - p.z) || 1;
    for (let k = 0; k < count; k++) { const d = (p.half + r.range(-0.25, 0.4)) * side, x = p.x - ((q.z - p.z) / l) * d + r.around(0.5), z = p.z + ((q.x - p.x) / l) * d + r.around(0.5); if (field.pathAt(x, z) < 0.1) out.push(x, field.heightAt(x, z), z, r.range(0, 6.283), r.range(1.5, 2.9)); }
  }
  const all = new Float32Array(grass.length + out.length); all.set(grass); all.set(out, grass.length);
  return all;
}
