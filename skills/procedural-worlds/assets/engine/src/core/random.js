import { cos, sin } from './math.js';
// Seeded randomness. Everything in the world derives from these two, so a seed always gives the same island.

/** Small seeded PRNG (mulberry32): returns a function giving numbers in [0, 1). */
export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reads a seed from text: a whole number from 0 to 4294967295, or `fallback` for anything else. */
export function parseSeed(text, fallback) {
  const seed = /^\d{1,10}$/.test(text ?? '') ? Number(text) : NaN;
  return seed <= 0xffffffff ? seed : fallback;
}

/** `ebb` falls from 1 at `low` to 0 at `high`. GLSL leaves smoothstep undefined when its first limit is the larger one. */
export const EBB_GLSL = /* glsl */ `
#ifndef ebb
#define ebb(high, low, x) (1.0 - smoothstep(low, high, x))
#endif
`;

/**
 * GLSL value noise in 0..1. The hash is Dave Hoskins' public `hash12` ("Hash without Sine", MIT,
 * https://www.shadertoy.com/view/4djSRW). Names carry a prefix so it can be injected in three's own shaders.
 */
export const NOISE_GLSL = /* glsl */ `${EBB_GLSL}
  float islandHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float islandNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(islandHash(i), islandHash(i + vec2(1, 0)), f.x),
               mix(islandHash(i + vec2(0, 1)), islandHash(i + vec2(1, 1)), f.x), f.y);
  }
`;

export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(lo, hi, v) {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 2D gradient noise in about [-1, 1], with `fbm` layering octaves of it. */
export function createNoise(seed) {
  const random = createRandom(seed);
  const perm = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  // Only 256 directions exist, so each is worked out once.
  const east = Float64Array.from(perm, (_, i) => cos((i / 256) * Math.PI * 2)), south = Float64Array.from(perm, (_, i) => sin((i / 256) * Math.PI * 2));
  const corner = (ix, iz, dx, dz) => { const k = perm[(perm[ix & 255] + iz) & 255]; return east[k] * dx + south[k] * dz; };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  const noise = (x, z) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const u = fade(fx);
    const near = lerp(corner(ix, iz, fx, fz), corner(ix + 1, iz, fx - 1, fz), u);
    const far = lerp(corner(ix, iz + 1, fx, fz - 1), corner(ix + 1, iz + 1, fx - 1, fz - 1), u);
    return lerp(near, far, fade(fz)) * 1.41;
  };
  const fbm = (x, z, octaves = 4) => {
    let sum = 0;
    let amp = 0.5;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x, z) * amp;
      x = x * 2.03 + 17.1;
      z = z * 2.03 - 9.7;
      amp *= 0.5;
    }
    return sum;
  };
  return { noise, fbm };
}

/** A random stream of its own for each system, so adding trees never moves the houses. */
export function stream(seed, name) {
  let h = seed >>> 0;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  const next = createRandom(h);
  return {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    around: (amount) => (next() * 2 - 1) * amount,
  };
}
