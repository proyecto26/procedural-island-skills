import * as THREE from 'three/webgpu';
import { abs, attribute, Break, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, Continue, cos, dFdx, dFdy, distance, dot, exp, float, floor, Fn, fract, If, interleavedGradientNoise, length, Loop, max, min, mix, mod, modelWorldMatrix, normalGeometry, normalize, positionGeometry, positionWorld, pow, reflect, screenCoordinate, screenUV, select, sin, smoothstep, step, sub, texture, uniformArray, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { clock, cloudShade, details, fbm, fbm2, fbmWith, grainOf, shared, SHARED } from './detail.js';
import { ebb, islandNoise } from './noise.js';
import { air, airUniforms, cloudy } from './sky.js';
import { FLOW } from '../world/terrain.js';
import { drawSimply } from './simple.js';

/** How far the sea reaches, and up to where its mesh is fine enough for waves. */
export const WATER = { extent: 4800, fine: 170 };
/** How many places at once may still show that a whale stirred the water there. */
export const STIRS = 6;

/** Squared distance, in cells, to the nearest seed of a square grid, plus the value of that seed (Felzenszwalb and Huttenlocher, 2012). */
function spread(grid, n) {
  const line = new Float64Array(n), from = new Int32Array(n), start = new Float64Array(n + 1);
  const sweep = (first, step) => {
    for (let i = 0; i < n; i++) line[i] = grid[first + i * step];
    let k = 0; from[0] = 0; start[0] = -Infinity; start[1] = Infinity;
    for (let i = 1; i < n; i++) {
      let cross; for (;;) { const p = from[k]; cross = (line[i] + i * i - line[p] - p * p) / (2 * (i - p)); if (cross > start[k]) break; k--; }
      from[++k] = i; start[k] = cross; start[k + 1] = Infinity;
    }
    for (let i = 0, k = 0; i < n; i++) { while (start[k + 1] < i) k++; const d = i - from[k]; grid[first + i * step] = d * d + line[from[k]]; }
  };
  for (let i = 0; i < n; i++) sweep(i, n);
  for (let i = 0; i < n; i++) sweep(i * n, 1);
}

/**
 * The picture of the ground that `setGround` needs. heights: metres, `n` by `n`, rows along +z. size: metres it covers.
 * river: optional, 1 where a river runs. Red holds the height, green the distance to the shore, negative on land.
 */
export function createGroundMap(heights, n, size, { seaLevel = 0, river } = {}) {
  const grid = new Float64Array(n * n).fill(1e9), over = (k) => heights[k] - seaLevel, step = size / (n - 1);
  // Next to the shore the distance is where the height crosses the sea between two grid points.
  for (let k = 0; k < n * n; k++) for (const [o, ok] of [[1, k % n < n - 1], [n, k < n * n - n]]) if (ok && over(k) > 0 !== over(k + o) > 0) {
    const t = Math.abs(over(k)) / (Math.abs(over(k)) + Math.abs(over(k + o))); grid[k] = Math.min(grid[k], t * t); grid[k + o] = Math.min(grid[k + o], (1 - t) ** 2);
  }
  spread(grid, n);
  let far = Float32Array.from(grid, (d, k) => Math.min(60, Math.sqrt(d) * step) * (over(k) > 0 ? -1 : 1));
  // A little blur rounds the kinks that waves would otherwise draw as straight lines.
  for (let pass = 0; pass < 3; pass++) for (const o of [1, n]) far = far.map((v, k) => { const a = far[k - o] ?? v, b = far[k + o] ?? v; return (a + v * 2 + b) / 4; });
  const data = new Uint16Array(n * n * 4), half = THREE.DataUtils.toHalfFloat;
  for (let k = 0; k < n * n; k++) { data[k * 4] = half(heights[k]); data[k * 4 + 1] = half(far[k]); data[k * 4 + 2] = half(river?.[k] ?? 0); }
  return Object.assign(new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
}

const ripples = (p) => texture(details().waves, p);

/** x: height of the ground. y: metres to the shore, positive over the sea. z: 1 where a river runs in. Beyond the map lies open water. */
function groundAt({ uGround, uCenter, uSize, uTexels, uSeabed }, p) {
  const uv = p.sub(uCenter).div(uSize).add(0.5).toVar(), inside = min(uv, uv.oneMinus());
  // Grid points sit on texel centres, so the map spans from the first centre to the last.
  return mix(vec3(uSeabed, 60, 0), texture(uGround, uv.mul(uTexels.sub(1)).add(0.5).div(uTexels)).rgb, smoothstep(0, 0.04, min(inside.x, inside.y)));
}

/** Waves on their way to the shore: whole numbers are crests. Add 0.2 for each metre from it. */
const surf = (p) => SHARED.uTime.mul(0.135).add(fbm(p.mul(0.05)).mul(3)).add(fbm(p.mul(0.27).add(9)).mul(0.45));

/** 1 where the sun reaches the water, 0 in the shade of banks, trees and bridges. The pipeline knows what the sun sees; without it everything is lit. */
function sunlit({ depth, view, taken }, p) {
  const sum = float(1).toVar();
  If(taken.greaterThan(0.5), () => {
    const s = view.mul(vec4(p, 1)).xyz.toVar();
    If(max(abs(s.x.sub(0.5)), abs(s.y.sub(0.5))).lessThan(0.49), () => {
      const spin = interleavedGradientNoise(screenCoordinate).mul(6.2832).toVar(); sum.assign(0);
      Loop(6, ({ i }) => { const k = float(i).toVar(), a = spin.add(k.mul(2.4)).toVar(); sum.addAssign(step(s.z.sub(0.0012), texture(depth, s.xy.add(vec2(cos(a), sin(a)).mul(k.mul(0.00026).add(0.0004)))).level(0).r)); });
      sum.divAssign(6);
    });
  });
  return sum;
}

/** Foam that covers a share of the water: its thickest threads last longest. From afar only the average is left. */
function foamy(uv, share, dist) {
  const soft = mix(0.13, 0.5, smoothstep(30, 170, dist)).toVar();
  return smoothstep(0, 0.08, share).mul(smoothstep(soft.negate(), soft, texture(details().detail, uv).a.sub(1).add(float(share).mul(soft.add(1))).sub(soft.mul(0.5))));
}

/** The mean over the four pixels that are shaded together. It calms the grain that random steps leave. */
function calm(v) {
  const odd = mod(floor(screenCoordinate.xy), 2).toVar(), row = v.add(dFdx(v).mul(sub(0.5, odd.x).mul(dFdx(odd.x)))).toVar();
  return row.add(dFdy(row).mul(sub(0.5, odd.y).mul(dFdy(odd.y))));
}

/** A place in the world as one in the picture, x and y from its top left corner, and its distance from the camera. */
function project(p) {
  const v = cameraViewMatrix.mul(vec4(p, 1)).toVar(), c = cameraProjectionMatrix.mul(v).toVar();
  return vec3(c.x.div(c.w).mul(0.5).add(0.5), sub(0.5, c.y.div(c.w).mul(0.5)), v.z.negate());
}

/** 1 where a stone breaks through the surface, 0 from `reach` metres in front of it. The floor itself does not count: it lies as far behind the surface as the depth tells. */
function touches({ picture }, p, depth, reach) {
  const gap = texture(picture, screenUV).a.add(cameraViewMatrix.mul(vec4(p, 1)).z).toVar(), way = depth.div(max(normalize(cameraPosition.sub(p)).y, 0.15));
  return ebb(reach, 0, gap).mul(ebb(0.55, 0.15, gap.div(max(way, 0.01)))).mul(step(0, gap));
}

/**
 * Follows the mirrored ray through the picture in growing steps: short ones near the eye, where thin things matter.
 * Alpha is 0 where it meets nothing that is on screen. The colour comes multiplied by it.
 */
function mirrored({ picture, mirror }, from, ray, jitter, dist) {
  const found = vec4(0).toVar(), look = (at) => texture(picture, at).level(0); if (!mirror) return found;
  const first = dist.mul(0.006).add(0.08).toVar(), t = jitter.mul(first).add(0.08).toVar(), last = float(0).toVar();
  Loop(mirror, () => {
    const s = project(from.add(ray.mul(t))).toVar(); If(s.z.lessThan(0.1).or(s.x.lessThan(0)).or(s.x.greaterThan(1)).or(s.y.lessThan(0)).or(s.y.greaterThan(1)), () => { Break(); });
    const over = s.z.sub(look(s.xy).a).toVar();
    If(over.greaterThan(0).and(over.lessThan(t.sub(last).mul(1.5).add(0.6))), () => {
      const a = last.toVar(), b = t.toVar();
      Loop(5, () => { const m = a.add(b).mul(0.5).toVar(); s.assign(project(from.add(ray.mul(m)))); If(s.z.greaterThan(look(s.xy).a), () => { b.assign(m); }).Else(() => { a.assign(m); }); });
      // Ripples too small to see draw the picture out, up and down, the more the farther away the thing is that they mirror.
      const seen = look(s.xy).rgb.toVar(), smear = min(b.mul(0.012).mul(cameraProjectionMatrix[1].y).div(s.z), 0.03).toVar(), edge = smoothstep(vec2(0), vec2(0.08), min(s.xy, s.xy.oneMinus()));
      for (let k = 0; k < 4; k++) { const more = look(s.xy.add(vec2(0, jitter.mul(0.8).add(k - 1.9).mul(smear)))).toVar(); seen.addAssign(select(more.a.greaterThan(s.z.mul(0.6)), more.rgb, seen.div(k + 1))); }
      found.assign(vec4(seen.div(5), 1).mul(edge.x).mul(edge.y)); Break();
    });
    last.assign(t); t.assign(t.mul(1.26).add(first));
  });
  return found;
}

/**
 * What sea and river share: light bent on its way through, absorbed by the water, and mirrored on its surface.
 * p: the surface. n: its ripples. depth: water below it, in metres. clear: how far light travels. foam: 0 to 1.
 * ripple: the part of the slope that comes from the smallest ripples. lucid: how much further than usual one sees into the water, without changing its colour.
 * `behind` comes from the pipeline: the picture of the scene without water (rgb) and its distance from the camera (a), how many
 * steps a reflection may take, and what the sun sees. Without it the water is see-through and mirrors only the sky.
 */
function shadeWater({ sky: colours, uStrength, uAmbient }, behind, { shallow, deep, p, n, depth, clear, foam, ripple, lucid = 1 }) {
  const { uSunDir, uSunColor, uSkyTop, uHorizon } = colours, way = cameraPosition.sub(p).toVar(), dist = length(way).toVar(), view = way.div(dist).toVar(), far = smoothstep(30, 320, dist).toVar(), glare = (c) => max(c.r, max(c.g, c.b));
  // Far away the ripples are smaller than a pixel. What is left of them: a duller mirror that shows the sky higher up, where it is bluer.
  const fresnel = pow(clamp(dot(n, view).oneMinus(), 0, 1), 5).mul(0.98).add(0.02).mul(mix(1, 0.50, far)).toVar(), raise = (r) => normalize(vec3(r.x, abs(r.y).add(far.mul(0.38)), r.z)), ray = raise(reflect(view.negate(), n).toVar()).toVar();
  // Clouds in the mirror cost six more looks at textures, so only the better qualities have them.
  const sky = (behind?.mirror > 10 ? cloudy(colours, ray).color : air(colours, ray)).toVar(), body = vec3(0).toVar(), alpha = float(1).toVar();
  // The light that falls on the water, and on the foam that floats on it.
  const open = (behind ? (behind.sun.open ?? calm(sunlit(behind.sun, p))) : float(1)).mul(cloudShade(p)).toVar(), direct = uSunColor.mul(uStrength).mul(0.25).mul(open).toVar(), around = mix(uHorizon, uSkyTop, 0.5).mul(uAmbient).toVar();
  const tint = mix(shallow, deep, exp(depth.mul(-0.35).div(clear)).oneMinus()).mul(direct.mul(uSunDir.y.mul(0.6).add(0.4)).add(around.mul(0.85))).toVar();
  if (behind) {
    // On the edge of a triangle seen from the side, the place of a smoothed pixel can lie outside it, even behind the eye. Without the limit one such pixel would be infinitely bright.
    const own = max(cameraViewMatrix.mul(vec4(p, 1)).z.negate(), 0.05).toVar(), bend = cameraViewMatrix.mul(vec4(n.x, 0, n.z, 0)).xy.mul(vec2(1, -1)).mul(min(depth, 1.2)).mul(0.55).div(max(own, 1));
    const below = texture(behind.picture, screenUV.add(bend)).toVar(), straight = texture(behind.picture, screenUV).toVar(); If(below.a.lessThan(own), () => { below.assign(straight); }); // the bent ray hit something in front of the water
    // Far away the stored distance is too coarse for shallow water, so the depth map takes over.
    const through = exp(mix(max(below.a.sub(own), 0).mul(dist).div(own), depth.div(max(view.y, 0.2)), smoothstep(35, 80, dist)).negate().mul(vec3(0.62, 0.16, 0.13)).div(float(clear).mul(lucid))).toVar();
    body.assign(below.rgb.mul(through).add(tint.mul(through.oneMinus()).mul(0.85)));
    // A lit window that only one of four rays meets would leave a glaring speck. Squeezed before the mean and stretched after it, it counts for little, and a whole reflection keeps its light.
    // From some way off the smallest ripples only blur what the water mirrors. A ray that followed each of them would leave grains of sand and leaf.
    const even = raise(reflect(view.negate(), normalize(n.add(vec3(ripple.x, 0, ripple.y).mul(smoothstep(3, 14, dist))))).toVar()).toVar();
    const mirror = mirrored(behind, p, even, interleavedGradientNoise(screenCoordinate).toVar(), dist); mirror.rgb.divAssign(glare(mirror).add(1)); mirror.assign(max(calm(mirror), 0)); mirror.rgb.divAssign(min(glare(mirror), 0.85).oneMinus());
    sky.assign(sky.mul(clamp(mirror.a, 0, 1).oneMinus()).add(mirror.rgb));
  } else { body.assign(tint); alpha.assign(max(mix(0.30, 0.97, smoothstep(0, 0.9, exp(depth.mul(-0.55).div(clear)).oneMinus())), max(foam, fresnel))); }
  const color = mix(body, sky, fresnel.mul(0.9)).toVar(), shine = max(dot(ray, uSunDir), 0).toVar();
  color.addAssign(uSunColor.mul(pow(shine, 420).mul(2.4).add(pow(shine, 60).mul(0.10))).mul(mix(1, 0.45, far)).mul(open).mul(SHARED.uNight.mul(0.8).oneMinus()));
  // Foam scatters light like snow: brightest where it faces the sun, blue from the sky where it does not.
  const white = direct.mul(clamp(dot(n, uSunDir).add(0.35).div(1.35), 0, 1)).add(around.mul(n.y.mul(0.35).add(0.55)));
  color.assign(mix(color, vec3(0.84, 0.90, 0.91).mul(white), foam));
  if (!behind) color.assign(mix(color, air(colours, normalize(vec3(view.x.negate(), 0.0001, view.z.negate()))), exp(dist.mul(-0.0007)).oneMinus()));
  return vec4(color, alpha);
}

// Four trains of waves: direction, metres from crest to crest, height. In deep water long waves travel faster.
const SWELL = [[0.5, 33, 0.15], [1.2, 20.5, 0.09], [-0.2, 12.4, 0.05], [2.1, 7.3, 0.024]].map(([turn, length, height]) => { const k = (Math.PI * 2) / length; return { x: Math.cos(turn) * k, z: Math.sin(turn) * k, speed: Math.sqrt(9.81 * k), height }; });
/** What the sea hands from its corners to its pixels: the place, and the slope of the swell. */
const place = varyingProperty('vec3', 'vSeaPlace'), lean = varyingProperty('vec2', 'vSeaLean');

/** Where each corner of the sea lies in the world, with its swell; `after` makes what is wanted of it. */
const seaShape = (u, after = (p) => p) => Fn(() => {
  const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz.toVar(), below = groundAt(u, p.xz).toVar(), slope = vec2(0).toVar(), y = float(0).toVar();
  for (const { x, z, speed, height } of SWELL) { const a = p.x.mul(x).add(p.z.mul(z)).sub(SHARED.uTime.mul(speed)).toVar(); y.addAssign(sin(a).mul(height)); slope.addAssign(vec2(x, z).mul(cos(a).mul(height))); }
  // The swell dies out over the shallows, so it never climbs the beach, and far away, where the mesh is too coarse for it. Where a river runs in, the sea lies still just under its surface.
  const still = below.z.oneMinus().toVar(), open = smoothstep(0.4, 5, p.y.sub(below.x)).mul(smoothstep(120, 420, distance(p.xz, u.uCenter)).oneMinus()).mul(still).toVar();
  // At the shore the water breathes instead: after each wave its edge runs up the sand and drains back.
  p.y.addAssign(y.mul(open).add(sin(surf(p.xz).sub(0.2).mul(6.2832)).mul(0.055).mul(ebb(6, 0.5, abs(below.y))).mul(still)).sub(below.z.mul(0.03)));
  lean.assign(slope.mul(open)); place.assign(p); return after(p);
})();

/** Rings that run outwards from where a whale stirred the water, foam that dissolves, and the smooth water that the beat of its flukes leaves behind. Returns foam and smoothness, 0 to 1. */
function stirred({ uStirs }, p, grain, slope) {
  const left = vec2(0).toVar(), torn = fbmWith(p.mul(0.9), grain, 0.9).mul(0.6).add(fbmWith(p.mul(2.6).add(7), grain, 2.6).mul(0.4)).sub(0.5).toVar();
  Loop(STIRS, ({ i }) => {
    const s = uStirs.element(i).toVar(), age = s.z, size = s.w, far = distance(p, s.xy).toVar(), since = max(age, 0).toVar(), wide = size.mul(sub(1.35, exp(since.mul(-0.8)).mul(0.85))).add(since.mul(0.09)).toVar();
    If(size.lessThanEqual(0).or(age.lessThan(0)).or(far.greaterThan(wide.add(30))), () => { Continue(); });
    const front = far.sub(age.mul(2.1)).sub(size.mul(0.35)).toVar(), ring = exp(front.mul(front).mul(-0.16)).mul(exp(age.mul(-0.26))).mul(smoothstep(0, 1.5, far)).mul(min(1, size.div(5)));
    slope.addAssign(p.sub(s.xy).div(max(far, 0.1)).mul(sin(front.mul(2.6)).mul(ring).mul(0.34)));
    const inside = ebb(1, 0.30, far.div(wide).add(torn.mul(1.1))), foam = inside.mul(min(1, size.mul(0.11).add(0.35))).mul(exp(age.negate().mul(mix(0.42, 0.17, min(1, size.div(7)))))).mul(smoothstep(0, 0.25, age));
    left.assign(max(left, vec2(foam, ebb(1, 0.75, far.div(wide)).mul(smoothstep(1, 3.5, age)).mul(ebb(15, 7, age)))));
  });
  return left;
}

const seaFragment = (u, behind, colours) => Fn(() => {
  const { uWhale } = u, { uTime } = SHARED, p = place.xz, below = groundAt(u, p).toVar(), dist = distance(cameraPosition, place).toVar(), depth = max(0, place.y.sub(below.x)).toVar(), shore = below.y;
  // Wind waves of three sizes that slide over each other. Their mipmaps calm them with distance.
  const deeper = mix(0.4, 1, smoothstep(0.1, 2.5, depth)).toVar(), ripple = ripples(p.mul(0.21).add(uTime.mul(vec2(-0.034, 0.021)))).rg.mul(0.045).mul(deeper).toVar();
  const slope = lean.add(ripples(p.mul(0.021).add(uTime.mul(vec2(-0.0050, -0.0032)))).rg.mul(0.055).add(ripples(p.yx.mul(0.063).add(uTime.mul(vec2(0.0085, -0.0125)))).gr.mul(0.07)).mul(deeper)).add(ripple).toVar();

  // Breakers: a steep front that walks to the shore and drags a net of foam behind it. They come in stretches, never as one ring.
  // back: how far behind its crest a place lies, from -0.14 at the foot of the front to 0.86, where the next front begins.
  const wave = surf(p).toVar(), phase = wave.add(shore.mul(0.2)).toVar(), crest = floor(phase.add(0.14)).toVar(), back = phase.sub(crest).toVar();
  const here = ebb(12, 5, shore).mul(smoothstep(-0.4, 1.2, shore)).mul(smoothstep(0.30, 0.62, islandNoise(p.mul(0.075).add(crest.mul(5.3))))).mul(below.z.oneMinus()).toVar();
  const shoreAt = (x, z) => groundAt(u, p.add(vec2(x, z))).y, outwards = vec2(shoreAt(0.6, 0).sub(shoreAt(-0.6, 0)), shoreAt(0, 0.6).sub(shoreAt(0, -0.6))).div(1.2);
  slope.addAssign(outwards.mul(here).mul(smoothstep(-0.14, -0.04, back).mul(0.30).mul(ebb(0.05, -0.02, back)).sub(smoothstep(0, 0.06, back).mul(0.12).mul(exp(back.mul(-7))))).mul(ebb(120, 40, dist)));
  const whale = distance(p, uWhale.xy).toVar(), churned = float(0).toVar(), lucid = float(1).toVar(), grain = grainOf(p);
  If(whale.lessThan(uWhale.z), () => { const left = stirred(u, p, grain, slope); churned.assign(left.x); slope.assign(mix(slope, lean, left.y.mul(0.75))); lucid.addAssign(ebb(12, 5, whale).mul(2.4)); });
  const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

  const drift = fbm2(p.mul(0.35).add(uTime.mul(0.03))).sub(0.5).mul(0.05).toVar();
  const share = here.mul(mix(1, 0.55, smoothstep(2, 9, shore))).mul(select(back.lessThan(0), smoothstep(-0.05, 0, back), exp(back.mul(-3.4)))).mul(1.05).toVar(), atLeast = (x) => share.assign(max(share, x));
  // Where the water ends it carries the foam of the waves before, thicker just after one has arrived.
  atLeast(ebb(0.20, 0, depth).mul(exp(fract(wave.sub(0.1)).mul(-3)).mul(0.45).add(0.50))); atLeast(ebb(5, 0.5, shore).mul(0.20));
  if (behind) atLeast(touches(behind, place, depth, 0.45).mul(smoothstep(0.05, 0.3, depth)).mul(0.6));
  atLeast(churned);
  // A few white caps in the open, where gusts pass.
  atLeast(smoothstep(0.56, 0.70, fbm(p.mul(0.017).add(uTime.mul(vec2(-0.006, 0.004))))).mul(0.17).mul(smoothstep(8, 20, shore)));
  const foam = foamy(p.mul(0.082).add(drift), share, dist).mul(foamy(p.mul(0.31).sub(drift.mul(2)), 0.70, dist).mul(0.45).add(0.55)).mul(fbm(p.mul(7)).mul(0.56).add(0.72));
  // The floor ends at the border of the map, so the water hides it before: light travels less far the deeper it is.
  const clear = mix(1, 0.22, smoothstep(0.35, 0.95, depth.div(max(1, place.y.sub(u.uSeabed))))).toVar();
  return shadeWater(u, behind, { ...colours, p: place, n, depth, clear, foam: clamp(foam, 0, 1).mul(0.94).toVar(), ripple, lucid });
})();

const riverFragment = (u, behind, colours) => Fn(() => {
  // The attribute `flow` holds x: seconds the water needs to get here from the spring, y: metres from the middle, z: how much it falls, w: fades into the sea.
  // Subtracting the time from the travel time makes a pattern ride the current, stretched where it runs fast.
  const { uTime } = SHARED, flow = attribute('flow', 'vec4'), p = positionWorld, dist = distance(cameraPosition, p).toVar(), depth = max(0, p.y.sub(groundAt(u, p.xz).x)).toVar(), fall = flow.z, q = vec2(flow.x.sub(uTime), flow.y).toVar();
  const up = normalize(normalGeometry).toVar(), steep = ebb(0.93, 0.60, up.y).toVar();
  const slope = ripples(vec2(q.x.mul(0.17), q.y.mul(0.20))).rg.mul(0.07).add(ripples(vec2(q.x.mul(0.43).add(0.3), q.y.mul(0.52))).rg.mul(0.06)).add(ripples(p.xz.mul(0.16).add(uTime.mul(0.013))).gr.mul(0.04)).toVar();
  const n = normalize(up.sub(vec3(slope.x, 0, slope.y).mul(fall.mul(1.6).add(1)))).toVar(); If(dot(n, cameraPosition.sub(p)).lessThan(0), () => { n.assign(up); });

  // Water leaves the lip as a clear sheet and tears into white strands the further it falls. Below, bubbles rise and
  // thin out downstream: threads whose edges are eaten by finer bubbles, over a milky veil of the smallest ones.
  const sway = fbm(vec2(q.y.mul(0.9), q.x.mul(0.7))).sub(0.5).toVar(), fine = fbm(vec2(q.y.mul(11).add(sway.mul(4)), q.x.mul(2.1).add(9))), strands = fbm(vec2(q.y.mul(4.2).add(sway.mul(2.5)), q.x.mul(1.15))).mul(0.55).add(fine.mul(0.45));
  const veil = smoothstep(sub(0.66, fall.mul(0.24)), sub(0.80, fall.mul(0.14)), strands).mul(fall.mul(0.40).add(0.45)), bubbles = fbm(vec2(q.x.mul(5), q.y.mul(6.5))).sub(0.5).toVar(), share = fall.mul(0.62).toVar();
  const froth = foamy(vec2(q.x.mul(0.23), q.y.mul(0.15)).add(sway.mul(0.05)), clamp(share.add(bubbles.mul(0.8).mul(share)), 0, 1), dist).mul(bubbles.mul(0.9).add(0.55)).add(share.mul(0.16));
  const rim = foamy(p.xz.mul(0.17).add(sway.mul(0.04)), 0.30, dist).mul(ebb(0.10, 0.01, depth)).mul(0.4), foam = max(mix(froth, veil, steep), rim).toVar();
  // Stones that stand in the current wear a collar of foam, the wider the faster it runs.
  if (behind) foam.assign(max(foam, touches(behind, p, depth, fall.mul(0.5).add(0.20)).mul(smoothstep(0.03, 0.2, fall)).mul(steep.oneMinus()).mul(smoothstep(0.03, 0.12, depth)).mul(foamy(p.xz.mul(0.21).add(sway.mul(0.06)), 0.66, dist)).mul(0.85)));
  // The edge of the water is as ragged as the stones it runs over.
  foam.mulAssign(smoothstep(-0.02, 0.10, depth.add(fbm(p.xz.mul(2.7)).sub(0.5).mul(0.14))));
  const shaded = shadeWater(u, behind, { ...colours, p, n, depth, clear: 1.15, foam: clamp(foam, 0, 0.9).toVar(), ripple: vec2(0) }).toVar();
  return vec4(shaded.rgb, shaded.a.mul(flow.w));
})();

/** A flat disc of rings: fine around the island, wider and wider towards the horizon. For a view from high above it has a version of every second ring and side. */
function createSeaGeometry() {
  const rings = [0], sides = 360, position = [], index = [], geometry = new THREE.BufferGeometry();
  while (rings.at(-1) < WATER.extent || rings.length % 2 === 0) rings.push(rings.at(-1) < WATER.fine ? rings.at(-1) + 1.2 : rings.at(-1) * 1.09);
  for (const r of rings) for (let s = 0; s < sides; s++) { const a = (s / sides) * Math.PI * 2; position.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  const weave = (step) => { const first = index.length; for (let i = step; i < rings.length; i += step) for (let s = 0; s < sides; s += step) { const a = (i - step) * sides + s, b = (i - step) * sides + ((s + step) % sides), out = step * sides; if (i > step) index.push(a, b, a + out); index.push(b, b + out, a + out); } return [first, index.length - first]; };
  geometry.userData.ranges = { full: weave(1), simple: weave(2) };
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setIndex(index); geometry.computeBoundingSphere();
  return geometry;
}

const limit = THREE.MathUtils;

/**
 * The surface of a world's river: the cells of the terrain grid that it covers, in finer parts. Its heights are those
 * that `field.waterAt` gives to a game, and that the validator has checked against the ground.
 */
export function createRiverGeometry({ field, river }) {
  const { points, mouth } = river, n = field.resolution, last = points.length - 1, seconds = [0], fall = [0];
  // Water turns white with every metre it falls, up to two, and clears again over the next metres.
  for (let i = 1, fallen = 0; i <= last; i++) {
    const drop = points[i - 1].y - points[i].y; fallen = drop > 0.09 ? Math.min(fallen + drop, 2) : fallen * 0.84;
    fall.push(fallen / 2); seconds.push(seconds[i - 1] + 0.5 / (0.8 + limit.clamp(drop * 2.2, fall[i] * 0.7, 1) * 2.4));
  }
  const near = new Map(), read = (list, at) => limit.lerp(list[Math.floor(at)], list[Math.min(last, Math.floor(at) + 1)], at % 1);
  points.forEach((p, i) => field.around(p.x, p.z, p.half + 2.2, (x, z, k) => { const d = (x - p.x) ** 2 + (z - p.z) ** 2; if (!(d >= near.get(k)?.d)) near.set(k, { d, i }); }));
  const position = [], flow = [], index = [], flat = [], ids = new Map(), wide = n * FLOW;
  const vertex = (fx, fz, guess) => {
    const key = fz * wide + fx; if (ids.has(key)) return ids.get(key);
    const x = field.world(fx / FLOW), z = field.world(fz / FLOW); let best = Infinity, along = 0, across = 0;
    for (let i = Math.max(0, guess - 5); i < Math.min(last, guess + 5); i++) {
      const p = points[i], ex = points[i + 1].x - p.x, ez = points[i + 1].z - p.z, t = limit.clamp(((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = x - p.x - ex * t, dz = z - p.z - ez * t, d = Math.hypot(dx, dz);
      if (d < best) { best = d; along = i + t; across = dx * ez - dz * ex < 0 ? -d : d; }
    }
    position.push(x, field.flowPoint(fx, fz), z);
    flow.push(read(seconds, along), across, read(fall, along), 1 - limit.smoothstep(along, mouth - 2, mouth + 12));
    ids.set(key, ids.size); return ids.size - 1;
  };
  for (const [k, { i }] of near) {
    const cell = [k, k + 1, k + n, k + n + 1], x = (k % n) * FLOW, z = Math.floor(k / n) * FLOW;
    if (k % n > n - 4 || k % n < 2 || k < n * 2 || k > n * (n - 3) || !cell.every((c) => near.has(c)) || !cell.some((c) => field.river[c] > 0)) continue;
    for (let b = 0; b < FLOW; b++) for (let a = 0; a < FLOW; a++) { const [p, q, r, s] = [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]].map(([c, d]) => vertex(x + c, z + d, i)); index.push(p, r, q, r, s, q); }
    const [p, q, r, s] = [[0, 0], [FLOW, 0], [0, FLOW], [FLOW, FLOW]].map(([c, d]) => vertex(x + c, z + d, i)); flat.push(p, r, q, r, s, q);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 4));
  geometry.setIndex(index); geometry.computeVertexNormals();
  // For a view from far away, a version with two triangles to a cell.
  geometry.setIndex([...index, ...flat]); geometry.userData.ranges = { full: [0, index.length], simple: [index.length, flat.length] }; geometry.setDrawRange(0, index.length);
  return geometry;
}

/**
 * Sea and river. The sea knows nothing about the island: call `setGround` with any height map to give it a shore.
 * `atmosphere` holds the shared sky colours and sun (see sky.js). Pass the whole object to `pipeline.render`, which
 * draws it after the scene with refraction and reflections. Without the pipeline, add `group` to your scene.
 */
export function createWater({ atmosphere, seaLevel = 0 }) {
  const calmWater = Array.from({ length: STIRS }, () => new THREE.Vector4()), alone = new THREE.Vector3(), blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const u = {
    sky: airUniforms(atmosphere), uStrength: shared(1), uAmbient: shared(1), uGround: texture(blank), uCenter: shared(new THREE.Vector2()), uSize: shared(1), uTexels: shared(1), uSeabed: shared(seaLevel - 10),
    // A whale: where it is (x, z) and how far from there to look for places that it stirred. Each of those: x, z, how many seconds ago, and its size in metres.
    uWhale: shared(alone), uStirs: uniformArray(calmWater),
  };
  // Fresh water is greener.
  const parts = [[createSeaGeometry(), seaFragment, '#3fb8b0', '#0b4f70'], [new THREE.BufferGeometry(), riverFragment, '#5f9a86', '#1f5a55']].map(([geometry, fragment, shallow, deep]) => {
    const material = new THREE.NodeMaterial(), colours = { shallow: shared(new THREE.Color(shallow)), deep: shared(new THREE.Color(deep)) }; Object.assign(material, { transparent: true, fog: false });
    const { sky, ...own } = u; material.userData.values = { ...sky, ...own, uShallow: colours.shallow, uDeep: colours.deep };
    return { mesh: new THREE.Mesh(geometry, material), write: (behind) => { material.fragmentNode = fragment(u, behind, colours); material.needsUpdate = true; } };
  });
  const [sea, river] = parts.map(({ mesh }) => mesh), { full, simple } = sea.geometry.userData.ranges; let spray = null, known = null;
  sea.material.vertexNode = seaShape(u, (p) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)))); sea.userData.shape = seaShape(u); for (const { write } of parts) write(null);
  sea.name = 'sea'; river.name = 'river'; sea.position.y = seaLevel; sea.frustumCulled = false; river.renderOrder = 1; river.visible = false;
  // Nobody sees single waves from high above.
  sea.userData.ranges = (camera) => ({ picture: camera.matrixWorld.elements[13] - seaLevel > 36 * camera.projectionMatrix.elements[5] ? simple : full });
  sea.onBeforeRender = (_, scene, camera) => sea.geometry.setDrawRange(...sea.userData.ranges(camera).picture);
  const group = new THREE.Group(), empty = river.geometry; group.name = 'water'; group.add(sea, river);
  return {
    group,
    /**
     * texture: from createGroundMap. size: metres it covers. center: its middle in the world. seabed: height beyond
     * the map. river: optional, the geometry from createRiverGeometry. whale: optional, from createWhale. Its spray is
     * drawn over the water, and the water shows where it swam.
     */
    setGround({ texture: map, size, seabed, center = { x: 0, z: 0 }, river: shape = null, whale = null }) {
      spray?.removeFromParent(); spray = whale ? whale.spray : null; if (spray) group.add(spray);
      u.uWhale.value = whale ? whale.near : alone; u.uStirs.array = whale ? whale.stirs : calmWater;
      u.uGround.value = map; u.uTexels.value = map.image.width; u.uSize.value = size; u.uSeabed.value = seabed;
      u.uCenter.value.set(center.x, center.z);
      sea.position.set(center.x, seaLevel, center.z);
      river.geometry = shape ?? empty; river.visible = Boolean(shape); if (shape) drawSimply(river, shape.userData.ranges, 30);
    },
    /** Called by the pipeline: the scene without water, how many steps a reflection may take, and what the sun sees: { depth, view, taken }, or { open }, a node that is 1 in the sun and 0 in the shade. */
    setBehind(picture, mirror, sun) {
      if (known?.picture === picture && known.mirror === mirror && known.sun === sun) return;
      known = { picture, mirror, sun }; for (const { write } of parts) write(known);
    },
    update(time) { SHARED.uTime.value = clock(time); u.uStrength.value = atmosphere.strength; u.uAmbient.value = atmosphere.ambient; },
    dispose() { group.removeFromParent(); sea.geometry.dispose(); empty.dispose(); sea.material.dispose(); river.material.dispose(); blank.dispose(); },
  };
}
