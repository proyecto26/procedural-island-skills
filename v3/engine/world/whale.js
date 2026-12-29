import { atan2, cos, hypot, sin } from '../core/math.js';
import { clamp, lerp, stream } from '../core/random.js';

/**
 * A humpback whale, in metres and seconds. `length`: from its snout to its flukes. `speed`: along its route. `every`: metres between the places of the
 * route. `water`: the least depth it swims in: as it sinks back from a leap its flukes reach 8.2 m down, and the floor is drawn about 0.4 m higher than it is in the worst spots.
 * `wide`: how far its flippers reach to each side. Its back lies `back` metres over the line that its joints are on.
 */
export const WHALE = { length: 13, speed: 2.2, every: 6, water: 8.7, wide: 5, back: 1.22 };
/** Joints 1 m apart, from the snout to the root of the flukes. Its blowholes and the middle of its body lie this far behind the snout. */
const JOINTS = 13, HOLES = 2.5, MIDDLE = 5.5;

/** What it does over and over: seconds after which it breathes, dives with its flukes in the air, and leaps out of the water. */
const ROUND = 64, BREATHS = [5, 15, 25, 56], DIVE = 25, LEAP = 43;
/** How deep the line through its joints lies: under way, when it breathes, and after a dive. */
const CRUISE = -2.6, TOP = -0.66, DEEP = -4.3;
/** The leap: seconds of the run-up, in the air and of the way back, and the speed upwards at which its middle leaves the water. */
const RUN = 3.4, RISE = 6.8, AIR = (2 * RISE) / 9.81, SINK = 3.6;

const ease = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const swell = (x) => (Math.abs(x) < 1 ? (1 - x * x) * (1 - x * x) : 0);
/** A curve through a list of [time, value], level at every one of them. */
const keys = (list, t) => { let i = 1; while (i < list.length - 1 && t > list[i][0]) i++; return lerp(list[i - 1][1], list[i][1], ease(list[i - 1][0], list[i][0], t)); };
/** A cubic from height a to height b in `long` seconds, with speeds va and vb at its ends. */
const cubic = (a, va, b, vb, long, t) => { const u = clamp(t / long, 0, 1), w = 1 - u; return a * (1 + 2 * u) * w * w + va * long * u * w * w + b * u * u * (3 - 2 * u) + vb * long * u * u * (u - 1); };

/**
 * The way around the island: a ring of places `step` metres apart, the corners of a smooth curve, over water that is deep enough and clear of the pier.
 * `start` is where on it the whale is at first, in metres.
 */
export function layRoute(field, seed, dock) {
  const r = stream(seed, 'whale'), n = 96, turn = (Math.PI * 2) / n, shore = [], at = (list, i) => list[((i % n) + n) % n];
  // How far out the last shallow place lies, in every direction. Three looks for each corner, or a narrow bank could hide between two of them.
  for (let i = 0; i < n; i++) { let far = 10; for (const off of [-1 / 3, 0, 1 / 3]) { const x = cos((i + off) * turn), z = sin((i + off) * turn); let d = field.size * 0.75; while (d > far && field.heightAt(x * d, z * d) < -WHALE.water) d -= 0.5; far = Math.max(far, d); } shore.push(far); }
  if (dock) for (let far = 0; far <= dock.length; far += 1.5) { const x = dock.x + sin(dock.angle) * far, z = dock.z + cos(dock.angle) * far, i = Math.round(atan2(z, x) / turn); for (const k of [i - 1, i, i + 1]) shore[((k % n) + n) % n] = Math.max(at(shore, k), hypot(x, z)); }
  // A string pulled tight around everything shallow, that then goes slack in places.
  const least = shore.map((_, i) => { let far = 0; for (let k = -4; k <= 4; k++) far = Math.max(far, at(shore, i + k) * cos(k * turn * 0.7)); return far + WHALE.wide + 5; });
  const a = r.range(0, 6.283), b = r.range(0, 6.283), loose = least.map((_, i) => 3.5 * (2 + sin(i * turn * 2 + a) + sin(i * turn * 3 + b)));
  let ring = least.map((v, i) => v + loose[i]);
  for (let pass = 0; pass < 60; pass++) ring = ring.map((_, i) => { const mean = (at(ring, i - 1) + at(ring, i) * 2 + at(ring, i + 1)) / 4; return pass < 54 ? Math.max(least[i], mean) : mean; });
  const places = ring.map((d, i) => ({ x: cos(i * turn) * d, z: sin(i * turn) * d })), gap = places.map((p, i) => hypot(at(places, i + 1).x - p.x, at(places, i + 1).z - p.z)), total = gap.reduce((s, v) => s + v, 0);
  const count = Math.round(total / WHALE.every), route = []; let i = 0, before = 0;
  for (let k = 0; k < count; k++) { const s = (k / count) * total; while (before + gap[i] < s) before += gap[i++]; const t = (s - before) / gap[i], p = places[i], q = at(places, i + 1); route.push({ x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t) }); }
  if (r.chance(0.5)) route.reverse();
  return { route, step: total / count, start: r.range(0, total) };
}

/** A place on the route, `s` metres after its first point, and the direction there: { x, z, heading }. */
export function routeAt({ route, step }, s) {
  const n = route.length, u = s / step, i = Math.floor(u), t = u - i, w = 1 - t; let x = 0, z = 0, dx = 0, dz = 0;
  const near = [w * w * w, 3 * t * t * t - 6 * t * t + 4, 3 * w * w * w - 6 * w * w + 4, t * t * t], turn = [-w * w, 3 * t * t - 4 * t, -3 * w * w + 4 * w, t * t];
  for (let k = 0; k < 4; k++) { const p = route[(((i + k - 1) % n) + n) % n]; x += (p.x * near[k]) / 6; z += (p.z * near[k]) / 6; dx += p.x * turn[k]; dz += p.z * turn[k]; }
  return { x, z, heading: atan2(dx, dz) };
}

/** Seconds since the round began that a moment belongs to. */
const inRound = (time) => time - Math.floor(time / ROUND) * ROUND;

/** From 0, near the surface, to 1, deep down between its dive and its leap. */
const deepAt = (u) => ease(DIVE + 0.4, DIVE + 4.4, u) * (1 - ease(LEAP - 2, LEAP + 6, u));

/** How deep the line through its joints lies under its blowholes, as long as it does not leap. */
function level(time) {
  const u = inRound(time); let up = 0;
  for (const b of BREATHS) up = Math.max(up, swell((u - b) / (u < b ? 4.7 : b === DIVE ? 3.4 : 4.3)));
  return lerp(CRUISE, TOP, up) + (DEEP - CRUISE) * deepAt(u);
}

/** What happens between two moments, for spray, sound or a game: { kind, time }. It blows, its flukes rise and go under, it leaps and lands. */
export function whaleEvents(from, to) {
  const list = [], add = (kind, time) => { if (time > from && time <= to) list.push({ kind, time }); };
  for (let n = Math.floor(from / ROUND); n <= Math.floor(to / ROUND); n++) {
    for (const b of BREATHS) add('blow', n * ROUND + b - 0.5);
    add('flukes', n * ROUND + DIVE + 1.9); add('dive', n * ROUND + DIVE + 4); add('leap', n * ROUND + LEAP - 0.75); add('land', n * ROUND + LEAP + AIR - 0.1);
  }
  return list.sort((a, b) => a.time - b.time);
}

/**
 * Where a whale is at a moment, in seconds, and how it bends: a pure function, so a server and every player see the same.
 * x, y, z: the middle of its body. back: the height of its back there; topOf gives the height of its highest part. heading, pitch, roll: in radians, 0 is along +z.
 * joints: { x, y, z, heading, pitch, roll }, 1 m apart from the snout to the root of the flukes.
 * flukes: their pitch against the last joint, and `tips` how far their tips are bent up. flippers: { sweep, lift } of the left and the right one.
 */
export function whaleAt(whale, time) {
  const v = WHALE.speed, u = inRound(time), since = u - LEAP, angle = [];
  // Each part of the body follows the part before it. In a dive the back half stays straight instead, which lifts the flukes out of the water.
  const diving = ease(DIVE - 1, DIVE + 3, u) * (1 - ease(DIVE + 9, DIVE + 14, u)), lag = lerp(0.9, 0.5, diving), beat = time * 1.42, busy = lerp(1, 0.12, diving);
  const pitchOf = (d) => { const t = time - ((d - HOLES) * lag) / v; return atan2(level(t + 0.05) - level(t - 0.05), v * 0.1); };
  for (let i = 0; i < JOINTS - 1; i++) { const d = i + 0.5; angle.push(pitchOf(d) + busy * (0.02 + 0.17 * (d / 12) * (d / 12)) * sin(beat - d * 0.42)); }
  const over = (from, to) => { let sum = 0; for (let d = from; d < to - 1e-9; ) { const i = Math.floor(d + 1e-9), end = Math.min(to, i + 1); sum -= sin(angle[i]) * (end - d); d = end; } return sum; };
  let y = level(time) + over(HOLES, MIDDLE), roll = 0.05 * sin(time * 0.31) + 0.04 * sin(time * 0.173 + 2), flukes = busy * 0.32 * sin(beat - 12 * 0.42 - 1.1) - diving * 0.15;
  // Under way its flippers hang down. Near the floor it glides on them, spread out.
  const deep = deepAt(u), flippers = [0, 1].map((k) => ({ sweep: 0.72 - 0.3 * deep + 0.12 * sin(time * 0.47 + k), lift: -0.42 + 0.36 * deep + lerp(0.22, 0.10, deep) * sin(time * 0.71) }));
  const own = ease(-RUN - 1, -RUN + 1, since) * (1 - ease(AIR + SINK - 1.6, AIR + SINK + 1, since));
  if (own > 0) {
    const high = since < 0 ? cubic(DEEP, 0, 0, RISE, RUN, since + RUN) : since < AIR ? RISE * since - 4.905 * since * since : cubic(0, -RISE, CRUISE, 0, SINK, since - AIR);
    const up = keys([[-2.1, 0], [0.35, 1.12], [AIR + 0.25, 0.14], [AIR + SINK, 0]], since), arch = keys([[-RUN, 0], [-0.8, 0.42], [0.5, -0.05], [AIR, -0.2], [AIR + SINK, 0]], since);
    y = lerp(y, high, own); roll = lerp(roll, keys([[-0.8, 0], [AIR + 0.5, 2], [AIR + SINK + 0.8, 0]], since), own); flukes = lerp(flukes, 0.1, own);
    for (let i = 0; i < angle.length; i++) angle[i] = lerp(angle[i], up + (arch * (MIDDLE - i - 0.5)) / 6, own);
    const open = own * ease(-1, 0.2, since) * (1 - ease(AIR, AIR + 1.5, since)); flippers.forEach((f, k) => { f.sweep = lerp(f.sweep, 0.2 + 0.2 * k, open); f.lift = lerp(f.lift, 0.35 - 0.3 * k + 0.2 * sin(since * 4), open); });
  }
  const s = whale.start + v * time, joints = [], here = Math.floor(MIDDLE), place = (i, along, high) => { const p = routeAt(whale, s + along); joints[i] = { x: p.x, y: high, z: p.z, heading: p.heading, pitch: (angle[Math.max(i - 1, 0)] + angle[Math.min(i, JOINTS - 2)]) / 2, roll }; };
  for (let i = here, along = (MIDDLE - here) * cos(angle[here]), high = y + (MIDDLE - here) * sin(angle[here]); i >= 0; i--) { place(i, along, high); if (i) { along += cos(angle[i - 1]); high += sin(angle[i - 1]); } }
  for (let i = here + 1, along = -(here + 1 - MIDDLE) * cos(angle[here]), high = y - (here + 1 - MIDDLE) * sin(angle[here]); i < JOINTS; i++) { place(i, along, high); along -= cos(angle[Math.min(i, JOINTS - 2)]); high -= sin(angle[Math.min(i, JOINTS - 2)]); }
  const p = routeAt(whale, s), pitch = angle[here];
  return { x: p.x, y, z: p.z, heading: p.heading, pitch, roll, back: y + WHALE.back * cos(pitch) * Math.abs(cos(roll)), joints, flukes, tips: (busy * sin(beat - 12 * 0.42 - 2.2) - diving * 0.5) * 0.22 * (1 - own), flippers };
}

/** How high its skin lies over each of its joints. */
const UPPER = [0.16, 0.33, 0.53, 0.77, 1.01, 1.17, 1.22, 1.13, 1.2, 0.76, 0.57, 0.41, 0.22];
/** The height of its highest part in a pose from whaleAt, flukes and flippers included, to within 0.25 m near the surface. From 0.5 on something of it is surely above the waves. */
export function topOf({ joints, flukes, tips, flippers }) {
  const chest = joints[4], tail = joints[JOINTS - 1], high = joints.map((j, i) => j.y + UPPER[i] * cos(j.pitch));
  /** The height of a place on a part that hangs on a joint: x to the left, y up and z ahead of it. */
  const at = (j, pitch, x, y, z) => j.y + z * sin(pitch) + (x * sin(j.roll) + y * cos(j.roll)) * cos(pitch);
  [1, -1].forEach((side, k) => {
    // The outer half of a flipper bends half as far again, and its tip lies 0.8 m behind its shoulder.
    const { sweep, lift } = flippers[k], out = 2 * cos(lift) + 2.2 * cos(lift * 1.45);
    high.push(at(chest, chest.pitch, side * (0.8 + out * cos(sweep) - 0.8 * sin(sweep)), 2 * sin(lift) + 2.2 * sin(lift * 1.45) - 0.84, -0.25 - out * sin(sweep) - 0.8 * cos(sweep)), at(tail, tail.pitch + flukes, side * 2, 0.1 + sin(tips), -1.4));
  });
  return Math.max(...high);
}

/** A place on its body: `d` metres behind its snout, `x` to its left and `y` over the line through its joints. Works for a pose from whaleAt. */
export function placeOn({ joints }, d, x = 0, y = 0) {
  const i = clamp(Math.floor(d), 0, JOINTS - 2), t = d - i, p = joints[i], q = joints[i + 1], pitch = lerp(p.pitch, q.pitch, t), roll = p.roll, side = x * cos(roll) - y * sin(roll), up = x * sin(roll) + y * cos(roll);
  const ahead = -up * sin(pitch), h = p.heading, s = sin(h), c = cos(h);
  return { x: lerp(p.x, q.x, t) + side * c + ahead * s, y: lerp(p.y, q.y, t) + up * cos(pitch), z: lerp(p.z, q.z, t) - side * s + ahead * c };
}
