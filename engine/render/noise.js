import { dot, Fn, float, floor, fract, mix, smoothstep, sub, vec2, vec3 } from 'three/tsl';

// Noise for shaders. All shaders here are written in TSL, the shading language of three.js, which becomes WGSL for WebGPU and GLSL for WebGL 2.

/** Falls from 1 at `low` to 0 at `high`. The result of smoothstep is undefined when its first limit is the larger one. */
export const ebb = (high, low, x) => smoothstep(low, high, x).oneMinus();

/** A number in 0..1 for each place: Dave Hoskins' public `hash12` ("Hash without Sine", MIT, https://www.shadertoy.com/view/4djSRW). */
export const islandHash = Fn(([p]) => {
  const q = fract(vec3(p.xyx).mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
}, { p: 'vec2', return: 'float' });

/** Value noise in 0..1. */
export const islandNoise = Fn(([p]) => {
  const i = floor(p).toVar(), t = fract(p).toVar(), f = t.mul(t).mul(sub(3, t.mul(2))).toVar();
  return float(mix(mix(islandHash(i), islandHash(i.add(vec2(1, 0))), f.x), mix(islandHash(i.add(vec2(0, 1))), islandHash(i.add(vec2(1, 1))), f.x), f.y));
}, { p: 'vec2', return: 'float' });
