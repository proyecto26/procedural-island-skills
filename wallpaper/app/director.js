import { routeAt, WHALE } from '../../skills/procedural-worlds/assets/engine/src/world/whale.js';

/** One round of the whale takes 64 s: it breathes at 5, 15, 25 and 56, dives at 25 and leaps at 43. The camera knows. */
const ROUND = 64, TURN = Math.PI * 2;
const ease = (lo, hi, v) => { const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return t * t * t * (t * (t * 6 - 15) + 10); };

/** Whether it is on its way out of the water or back into it. */
export const leaping = (time) => { const u = time - Math.floor(time / ROUND) * ROUND; return u > 41 && u < 50; };

/**
 * Where the camera is and what it looks at, for a moment in seconds: a pure function, so there is no state that could drift in a day.
 * It keeps to the open sea with the island behind the whale, and swings slowly from ahead of it to behind it. While the whale is
 * deep down there is nothing to see of it, so the camera rises and shows the island, and it is back in time for the leap.
 */
export function shotAt(world, time) {
  const { whale, center } = world, p = routeAt(whale, whale.start + WHALE.speed * time), u = time - Math.floor(time / ROUND) * ROUND;
  // The way out to sea: across the route, away from the middle of the map, which the route goes around.
  let out = { x: Math.cos(p.heading), z: -Math.sin(p.heading) }; if (out.x * p.x + out.z * p.z < 0) out = { x: -out.x, z: -out.z };
  const along = { x: Math.sin(p.heading), z: Math.cos(p.heading) };
  const swing = 0.62 * Math.sin((time * TURN) / 211 + 0.9) + 0.24 * Math.sin((time * TURN) / 131), wide = ease(27.5, 34.5, u) * (1 - ease(34.5, 42.5, u)), leap = ease(37.5, 44, u) * (1 - ease(45, 52, u));
  const away = 19.5 + 2.5 * Math.sin((time * TURN) / 173) + 9 * wide + 3.5 * leap, high = 4.1 + 1.1 * Math.sin((time * TURN) / 97 + 2) + 4.5 * wide - 0.6 * leap;
  const side = Math.sin(swing) * away, off = Math.cos(swing) * away;
  const mid = { x: p.x + along.x * 1.5, z: p.z + along.z * 1.5 }, pull = 0.22 * wide;
  return {
    position: { x: p.x + out.x * off + along.x * side, y: high, z: p.z + out.z * off + along.z * side },
    target: { x: mid.x + (center.x - mid.x) * pull, y: 1.9 + 2 * leap + 2.6 * wide, z: mid.z + (center.z - mid.z) * pull },
  };
}
