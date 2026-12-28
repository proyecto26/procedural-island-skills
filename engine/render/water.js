import * as THREE from 'three';
import { clock, DETAIL_GLSL, details, SHARED } from './detail.js';
import { AIR_GLSL, airUniforms, CLOUDS_GLSL } from './sky.js';
import { FLOW } from '../world/terrain.js';
import { drawSimply } from './simple.js';

/** How far the sea reaches, and up to where its mesh is fine enough for waves. */
export const WATER = { extent: 4800, fine: 170 };
/** How many places at once may still show that a whale stirred the water there. */
export const STIRS = 6;

const GROUND_GLSL = /* glsl */ `
  uniform sampler2D uGround; uniform vec2 uCenter; uniform float uSize, uTexels, uSeabed;
  /** x: height of the ground. y: metres to the shore, positive over the sea. z: 1 where a river runs in. Beyond the map lies open water. */
  vec3 ground(vec2 p) {
    vec2 uv = (p - uCenter) / uSize + 0.5, inside = min(uv, 1.0 - uv);
    // Grid points sit on texel centres, so the map spans from the first centre to the last.
    return mix(vec3(uSeabed, 60.0, 0.0), texture2D(uGround, (uv * (uTexels - 1.0) + 0.5) / uTexels).rgb, smoothstep(0.0, 0.04, min(inside.x, inside.y)));
  }
`;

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

/**
 * What sea and river share: light bent on its way through, absorbed by the water, and mirrored on its surface.
 * With BEHIND, `uBehind` is the picture of the scene without water (rgb) and its distance from the camera (a).
 * Without it, the water is see-through and mirrors only the sky.
 */
const WATER_GLSL = /* glsl */ `
  uniform float uTime, uStrength, uAmbient;
  uniform vec3 uShallow, uDeep;
  /** How much further than usual one sees into the water, without changing its colour. */
  float lucid = 1.0;
  /** The part of the slope that comes from the smallest ripples. */
  vec2 ripple = vec2(0.0);
  ${DETAIL_GLSL}
  ${AIR_GLSL}
  ${CLOUDS_GLSL}
  uniform sampler2D uWaves;
  uniform sampler2D uSunDepth; uniform mat4 uSunView; uniform float uSunTaken;
  /** 1 where the sun reaches the water, 0 in the shade of banks, trees and bridges. The pipeline knows what the sun sees; without it everything is lit. */
  float sunlit(vec3 p) {
    if (uSunTaken < 0.5) return 1.0;
    vec3 s = (uSunView * vec4(p, 1.0)).xyz * 0.5 + 0.5; if (max(abs(s.x - 0.5), abs(s.y - 0.5)) > 0.49) return 1.0;
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, sum = 0.0;
    for (int i = 0; i < 6; i++) { float a = spin + float(i) * 2.4; sum += step(s.z - 0.0012, texture2D(uSunDepth, s.xy + vec2(cos(a), sin(a)) * (0.0004 + float(i) * 0.00026)).r); }
    return sum / 6.0;
  }
  /** Foam that covers a share of the water: its thickest threads last longest. From afar only the average is left. */
  float foamy(vec2 uv, float share, float dist) { float soft = mix(0.13, 0.5, smoothstep(30.0, 170.0, dist)); return smoothstep(0.0, 0.08, share) * smoothstep(-soft, soft, texture2D(uDetail, uv).a - 1.0 + share * (1.0 + soft) - soft * 0.5); }
  #ifdef BEHIND
    uniform sampler2D uBehind; uniform vec2 uPixels; uniform mat4 projectionMatrix;
    vec3 project(vec3 p) { vec4 v = viewMatrix * vec4(p, 1.0), c = projectionMatrix * v; return vec3(c.xy / c.w * 0.5 + 0.5, -v.z); }
    /** The mean over the four pixels that are shaded together. It calms the grain that random steps leave. */
    vec4 calm(vec4 v) { vec2 way = 0.5 - mod(floor(gl_FragCoord.xy), 2.0); v += dFdx(v) * way.x; return v + dFdy(v) * way.y; }
    /** 1 where a stone breaks through the surface, 0 from reach metres in front of it. The floor itself does not count: it lies as far behind the surface as the depth tells. */
    float touches(vec3 p, float depth, float reach) {
      float gap = texture2D(uBehind, gl_FragCoord.xy / uPixels).a + (viewMatrix * vec4(p, 1.0)).z, way = depth / max(normalize(cameraPosition - p).y, 0.15);
      return ebb(reach, 0.0, gap) * ebb(0.55, 0.15, gap / max(way, 0.01)) * step(0.0, gap);
    }
    // Follows the mirrored ray through the picture in growing steps: short ones near the eye, where thin things matter.
    // Alpha is 0 where it meets nothing that is on screen. The colour comes multiplied by it.
    vec4 mirrored(vec3 from, vec3 ray, float jitter, float dist) {
      #if MIRROR > 0
        float first = 0.08 + dist * 0.006, t = 0.08 + jitter * first, last = 0.0;
        for (int i = 0; i < MIRROR; i++) {
          vec3 s = project(from + ray * t);
          if (s.z < 0.1 || s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) break;
          float over = s.z - texture2D(uBehind, s.xy).a;
          if (over > 0.0 && over < 0.6 + (t - last) * 1.5) {
            float a = last, b = t;
            for (int k = 0; k < 5; k++) { float m = (a + b) * 0.5; s = project(from + ray * m); if (s.z > texture2D(uBehind, s.xy).a) b = m; else a = m; }
            vec2 e = smoothstep(vec2(0.0), vec2(0.08), min(s.xy, 1.0 - s.xy));
            // Ripples too small to see draw the picture out, up and down, the more the farther away the thing is that they mirror.
            vec3 seen = texture2D(uBehind, s.xy).rgb; float smear = min(0.012 * b * projectionMatrix[1][1] / s.z, 0.03);
            for (int k = 0; k < 4; k++) { vec4 more = texture2D(uBehind, s.xy + vec2(0.0, (float(k) - 1.5 + jitter * 0.8 - 0.4) * smear)); seen += more.a > s.z * 0.6 ? more.rgb : seen / float(k + 1); }
            return vec4(seen / 5.0, 1.0) * e.x * e.y;
          }
          last = t; t = t * 1.26 + first;
        }
      #endif
      return vec4(0.0);
    }
  #endif

  /** p: the surface. n: its ripples. depth: water below it, in metres. clear: how far light travels. foam: 0 to 1. */
  vec4 shadeWater(vec3 p, vec3 n, float depth, float clear, float foam) {
    vec3 view = cameraPosition - p; float dist = length(view), far = smoothstep(30.0, 320.0, dist); view /= dist;
    // Far away the ripples are smaller than a pixel. What is left of them: a duller mirror that shows the sky higher up, where it is bluer.
    float fresnel = (0.02 + 0.98 * pow(clamp(1.0 - dot(n, view), 0.0, 1.0), 5.0)) * mix(1.0, 0.50, far), alpha = 1.0;
    vec3 ray = reflect(-view, n); ray.y = abs(ray.y) + 0.38 * far; ray = normalize(ray);
    vec3 sky = ${'${SKY}'}, body;
    // The light that falls on the water, and on the foam that floats on it.
    float open = sunlit(p);
    #ifdef BEHIND
      open = calm(vec4(open)).x;
    #endif
    open *= cloudShade(p);
    vec3 light = uSunColor * uStrength * 0.25 * open * (0.4 + 0.6 * uSunDir.y) + mix(uHorizon, uSkyTop, 0.5) * uAmbient * 0.85, tint = mix(uShallow, uDeep, 1.0 - exp(-depth * 0.35 / clear)) * light;
    #ifdef BEHIND
      // On the edge of a triangle seen from the side, the place of a smoothed pixel can lie outside it, even behind the eye. Without the limit one such pixel would be infinitely bright.
      vec2 uv = gl_FragCoord.xy / uPixels; float own = max(-(viewMatrix * vec4(p, 1.0)).z, 0.05);
      vec2 bend = (viewMatrix * vec4(n.x, 0.0, n.z, 0.0)).xy * min(depth, 1.2) * 0.55 / max(own, 1.0);
      vec4 below = texture2D(uBehind, uv + bend);
      if (below.a < own) below = texture2D(uBehind, uv); // the bent ray hit something in front of the water
      // Far away the stored distance is too coarse for shallow water, so the depth map takes over.
      float way = mix(max(below.a - own, 0.0) * dist / own, depth / max(view.y, 0.2), smoothstep(35.0, 80.0, dist));
      vec3 through = exp(-way * vec3(0.62, 0.16, 0.13) / (clear * lucid));
      body = below.rgb * through + tint * (1.0 - through) * 0.85;
      // A lit window that only one of four rays meets would leave a glaring speck. Squeezed before the mean and stretched after it, it counts for little, and a whole reflection keeps its light.
      // From some way off the smallest ripples only blur what the water mirrors. A ray that followed each of them would leave grains of sand and leaf.
      vec3 even = reflect(-view, normalize(n + vec3(ripple.x, 0.0, ripple.y) * smoothstep(3.0, 14.0, dist))); even.y = abs(even.y) + 0.38 * far;
      vec4 mirror = mirrored(p, normalize(even), fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), dist);
      mirror.rgb /= 1.0 + max(mirror.r, max(mirror.g, mirror.b)); mirror = max(calm(mirror), 0.0); mirror.rgb /= 1.0 - min(max(mirror.r, max(mirror.g, mirror.b)), 0.85);
      sky = sky * (1.0 - clamp(mirror.a, 0.0, 1.0)) + mirror.rgb;
    #else
      float murk = 1.0 - exp(-depth * 0.55 / clear);
      body = tint;
      alpha = max(mix(0.30, 0.97, smoothstep(0.0, 0.9, murk)), max(foam, fresnel));
    #endif
    vec3 color = mix(body, sky, fresnel * 0.9);
    float shine = max(dot(ray, uSunDir), 0.0);
    color += uSunColor * (pow(shine, 420.0) * 2.4 + pow(shine, 60.0) * 0.10) * mix(1.0, 0.45, far) * open * (1.0 - uNight * 0.8);
    // Foam scatters light like snow: brightest where it faces the sun, blue from the sky where it does not.
    vec3 white = uSunColor * uStrength * 0.25 * open * clamp((dot(n, uSunDir) + 0.35) / 1.35, 0.0, 1.0) + mix(uHorizon, uSkyTop, 0.5) * uAmbient * (0.55 + 0.35 * n.y);
    color = mix(color, vec3(0.84, 0.90, 0.91) * white, foam);
    #ifndef BEHIND
      color = mix(color, air(normalize(vec3(-view.x, 0.0001, -view.z))), 1.0 - exp(-dist * 0.0007));
    #endif
    return vec4(color, alpha);
  }
`;
// Clouds in the mirror cost six more looks at textures, so only the better qualities have them.
const waterGlsl = WATER_GLSL.replace('${SKY}', /* glsl */ `
    #if defined(MIRROR) && MIRROR > 10
      cloudy(ray)
    #else
      air(ray)
    #endif
  `);

// Four trains of waves: direction, metres from crest to crest, height. In deep water long waves travel faster.
const SWELL = [[0.5, 33, 0.15], [1.2, 20.5, 0.09], [-0.2, 12.4, 0.05], [2.1, 7.3, 0.024]].map(([turn, length, height]) => {
  const k = (Math.PI * 2) / length, x = (Math.cos(turn) * k).toFixed(4), z = (Math.sin(turn) * k).toFixed(4);
  return `a = p.x * ${x} + p.z * ${z} - uTime * ${Math.sqrt(9.81 * k).toFixed(4)}; y += sin(a) * ${height.toFixed(3)}; slope += vec2(${x}, ${z}) * cos(a) * ${height.toFixed(3)};`;
}).join('\n    ');

const SURF_GLSL = /* glsl */ `
  /** Waves on their way to the shore: whole numbers are crests. Add 0.2 for each metre from it. */
  float surf(vec2 p) { return uTime * 0.135 + fbm(p * 0.05) * 3.0 + fbm(p * 0.27 + 9.0) * 0.45; }`;

const seaVertex = /* glsl */ `
  uniform float uTime;
  ${GROUND_GLSL}
  ${DETAIL_GLSL}
  ${SURF_GLSL}
  varying vec3 vWorld; varying vec2 vSlope;
  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz, below = ground(p.xz); vec2 slope = vec2(0.0); float y = 0.0, a;
    ${SWELL}
    // The swell dies out over the shallows, so it never climbs the beach, and far away, where the mesh is too coarse for it.
    float open = smoothstep(0.4, 5.0, p.y - below.x) * (1.0 - smoothstep(120.0, 420.0, distance(p.xz, uCenter)));
    // At the shore the water breathes instead: after each wave its edge runs up the sand and drains back.
    // Where a river runs in, the sea lies still just under its surface.
    open *= 1.0 - below.z; p.y += y * open + 0.055 * sin((surf(p.xz) - 0.2) * 6.2832) * ebb(6.0, 0.5, abs(below.y)) * (1.0 - below.z) - 0.03 * below.z;
    vSlope = slope * open; vWorld = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const seaFragment = /* glsl */ `
  ${GROUND_GLSL}
  ${waterGlsl}
  ${SURF_GLSL}
  varying vec3 vWorld; varying vec2 vSlope;
  // A whale: where it is (x, z) and how far from there to look for places that it stirred. Each of those: x, z, how many seconds ago, and its size in metres.
  uniform vec3 uWhale; uniform vec4 uStirs[STIRS];
  /** Rings that run outwards, foam that dissolves, and the smooth water that the beat of its flukes leaves behind. Returns foam and smoothness, 0 to 1. */
  vec2 stirred(vec2 p, inout vec2 slope) {
    vec2 left = vec2(0.0); float torn = fbm(p * 0.9) * 0.6 + fbm(p * 2.6 + 7.0) * 0.4 - 0.5;
    for (int i = 0; i < STIRS; i++) {
      vec4 s = uStirs[i]; float age = s.z, far = distance(p, s.xy), wide = s.w * (1.35 - 0.85 * exp(-max(age, 0.0) * 0.8)) + max(age, 0.0) * 0.09;
      if (s.w <= 0.0 || age < 0.0 || far > wide + 30.0) continue;
      float front = far - age * 2.1 - s.w * 0.35, ring = exp(-front * front * 0.16) * exp(-age * 0.26) * smoothstep(0.0, 1.5, far) * min(1.0, s.w / 5.0);
      slope += (p - s.xy) / max(far, 0.1) * sin(front * 2.6) * ring * 0.34;
      float inside = ebb(1.0, 0.30, far / wide + torn * 1.1);
      left = max(left, vec2(inside * min(1.0, 0.35 + s.w * 0.11) * exp(-age * mix(0.42, 0.17, min(1.0, s.w / 7.0))) * smoothstep(0.0, 0.25, age), ebb(1.0, 0.75, far / wide) * smoothstep(1.0, 3.5, age) * ebb(15.0, 7.0, age)));
    }
    return left;
  }
  void main() {
    vec2 p = vWorld.xz; vec3 below = ground(p); float dist = distance(cameraPosition, vWorld), depth = max(0.0, vWorld.y - below.x), shore = below.y;
    // Wind waves of three sizes that slide over each other. Their mipmaps calm them with distance.
    vec2 slope = vSlope + (texture2D(uWaves, p * 0.021 + uTime * vec2(-0.0050, -0.0032)).rg * 0.055 + texture2D(uWaves, p.yx * 0.063 + uTime * vec2(0.0085, -0.0125)).gr * 0.07) * mix(0.4, 1.0, smoothstep(0.1, 2.5, depth));
    ripple = texture2D(uWaves, p * 0.21 + uTime * vec2(-0.034, 0.021)).rg * 0.045 * mix(0.4, 1.0, smoothstep(0.1, 2.5, depth)); slope += ripple;

    // Breakers: a steep front that walks to the shore and drags a net of foam behind it. They come in stretches, never as one ring.
    // back: how far behind its crest a place lies, from -0.14 at the foot of the front to 0.86, where the next front begins.
    float phase = surf(p) + shore * 0.2, crest = floor(phase + 0.14), back = phase - crest, here = ebb(12.0, 5.0, shore) * smoothstep(-0.4, 1.2, shore) * smoothstep(0.30, 0.62, islandNoise(p * 0.075 + crest * 5.3)) * (1.0 - below.z);
    vec2 out2 = vec2(ground(p + vec2(0.6, 0.0)).y - ground(p - vec2(0.6, 0.0)).y, ground(p + vec2(0.0, 0.6)).y - ground(p - vec2(0.0, 0.6)).y) / 1.2;
    slope += out2 * here * (0.30 * smoothstep(-0.14, -0.04, back) * ebb(0.05, -0.02, back) - 0.12 * smoothstep(0.0, 0.06, back) * exp(-back * 7.0)) * ebb(120.0, 40.0, dist);
    float whale = distance(p, uWhale.xy), churned = 0.0;
    if (whale < uWhale.z) { vec2 left = stirred(p, slope); churned = left.x; slope = mix(slope, vSlope, left.y * 0.75); lucid += 2.4 * ebb(12.0, 5.0, whale); }
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

    vec2 drift = (fbm2(p * 0.35 + uTime * 0.03) - 0.5) * 0.05;
    float share = here * mix(1.0, 0.55, smoothstep(2.0, 9.0, shore)) * (back < 0.0 ? smoothstep(-0.05, 0.0, back) : exp(-back * 3.4)) * 1.05;
    // Where the water ends it carries the foam of the waves before, thicker just after one has arrived.
    float last = fract(surf(p) - 0.1); share = max(share, ebb(0.20, 0.0, depth) * (0.50 + 0.45 * exp(-last * 3.0)));
    share = max(share, 0.20 * ebb(5.0, 0.5, shore));
    #ifdef BEHIND
      share = max(share, touches(vWorld, depth, 0.45) * smoothstep(0.05, 0.3, depth) * 0.6);
    #endif
    share = max(share, churned);
    // A few white caps in the open, where gusts pass.
    share = max(share, 0.17 * smoothstep(0.56, 0.70, fbm(p * 0.017 + uTime * vec2(-0.006, 0.004))) * smoothstep(8.0, 20.0, shore));
    float foam = foamy(p * 0.082 + drift, share, dist) * (0.55 + 0.45 * foamy(p * 0.31 - drift * 2.0, 0.70, dist)) * (0.72 + 0.56 * fbm(p * 7.0));
    // The floor ends at the border of the map, so the water hides it before: light travels less far the deeper it is.
    gl_FragColor = shadeWater(vWorld, n, depth, mix(1.0, 0.22, smoothstep(0.35, 0.95, depth / max(1.0, vWorld.y - uSeabed))), clamp(foam, 0.0, 1.0) * 0.94);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const riverVertex = /* glsl */ `
  // x: seconds the water needs to get here from the spring, y: metres from the middle, z: how much it falls, w: fades into the sea
  attribute vec4 flow; varying vec4 vFlow; varying vec3 vWorld, vUp;
  void main() { vFlow = flow; vUp = normal; vec4 p = modelMatrix * vec4(position, 1.0); vWorld = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }
`;

const riverFragment = /* glsl */ `
  ${GROUND_GLSL}
  ${waterGlsl}
  varying vec4 vFlow; varying vec3 vWorld, vUp;
  void main() {
    // Subtracting the time from the travel time makes a pattern ride the current, stretched where it runs fast.
    float dist = distance(cameraPosition, vWorld), depth = max(0.0, vWorld.y - ground(vWorld.xz).x), fall = vFlow.z; vec2 q = vec2(vFlow.x - uTime, vFlow.y);
    vec3 up = normalize(vUp); float steep = ebb(0.93, 0.60, up.y);
    vec2 slope = texture2D(uWaves, vec2(q.x * 0.17, q.y * 0.20)).rg * 0.07 + texture2D(uWaves, vec2(q.x * 0.43 + 0.3, q.y * 0.52)).rg * 0.06 + texture2D(uWaves, vWorld.xz * 0.16 + uTime * 0.013).gr * 0.04;
    vec3 n = normalize(up - vec3(slope.x, 0.0, slope.y) * (1.0 + fall * 1.6));
    if (dot(n, cameraPosition - vWorld) < 0.0) n = up;

    // Water leaves the lip as a clear sheet and tears into white strands the further it falls. Below, bubbles rise and
    // thin out downstream: threads whose edges are eaten by finer bubbles, over a milky veil of the smallest ones.
    float sway = fbm(vec2(q.y * 0.9, q.x * 0.7)) - 0.5, fine = fbm(vec2(q.y * 11.0 + sway * 4.0, q.x * 2.1 + 9.0)), strands = fbm(vec2(q.y * 4.2 + sway * 2.5, q.x * 1.15)) * 0.55 + fine * 0.45;
    float veil = smoothstep(0.66 - fall * 0.24, 0.80 - fall * 0.14, strands) * (0.45 + fall * 0.40), bubbles = fbm(vec2(q.x * 5.0, q.y * 6.5)) - 0.5, share = fall * 0.62;
    float froth = foamy(vec2(q.x * 0.23, q.y * 0.15) + sway * 0.05, clamp(share + bubbles * 0.8 * share, 0.0, 1.0), dist) * (0.55 + bubbles * 0.9) + share * 0.16;
    float rim = foamy(vWorld.xz * 0.17 + sway * 0.04, 0.30, dist) * ebb(0.10, 0.01, depth) * 0.4, foam = max(mix(froth, veil, steep), rim);
    #ifdef BEHIND
      // Stones that stand in the current wear a collar of foam, the wider the faster it runs.
      foam = max(foam, touches(vWorld, depth, 0.20 + fall * 0.5) * smoothstep(0.03, 0.2, fall) * (1.0 - steep) * smoothstep(0.03, 0.12, depth) * foamy(vWorld.xz * 0.21 + sway * 0.06, 0.66, dist) * 0.85);
    #endif
    // The edge of the water is as ragged as the stones it runs over.
    foam *= smoothstep(-0.02, 0.10, depth + (fbm(vWorld.xz * 2.7) - 0.5) * 0.14);
    gl_FragColor = shadeWater(vWorld, n, depth, 1.15, clamp(foam, 0.0, 0.9));
    gl_FragColor.a *= vFlow.w;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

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

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/**
 * The surface of a world's river: the cells of the terrain grid that it covers, in finer parts. Its heights are those
 * that `field.waterAt` gives to a game, and that the validator has checked against the ground.
 */
export function createRiverGeometry({ field, river }) {
  const { points, mouth } = river, n = field.resolution, last = points.length - 1, seconds = [0], fall = [0];
  // Water turns white with every metre it falls, up to two, and clears again over the next metres.
  for (let i = 1, fallen = 0; i <= last; i++) {
    const drop = points[i - 1].y - points[i].y; fallen = drop > 0.09 ? Math.min(fallen + drop, 2) : fallen * 0.84;
    fall.push(fallen / 2); seconds.push(seconds[i - 1] + 0.5 / (0.8 + clamp(drop * 2.2, fall[i] * 0.7, 1) * 2.4));
  }
  const near = new Map(), read = (list, at) => lerp(list[Math.floor(at)], list[Math.min(last, Math.floor(at) + 1)], at % 1);
  points.forEach((p, i) => field.around(p.x, p.z, p.half + 2.2, (x, z, k) => { const d = (x - p.x) ** 2 + (z - p.z) ** 2; if (!(d >= near.get(k)?.d)) near.set(k, { d, i }); }));
  const position = [], flow = [], index = [], flat = [], ids = new Map(), wide = n * FLOW;
  const vertex = (fx, fz, guess) => {
    const key = fz * wide + fx; if (ids.has(key)) return ids.get(key);
    const x = field.world(fx / FLOW), z = field.world(fz / FLOW); let best = Infinity, along = 0, across = 0;
    for (let i = Math.max(0, guess - 5); i < Math.min(last, guess + 5); i++) {
      const p = points[i], ex = points[i + 1].x - p.x, ez = points[i + 1].z - p.z, t = clamp(((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = x - p.x - ex * t, dz = z - p.z - ez * t, d = Math.hypot(dx, dz);
      if (d < best) { best = d; along = i + t; across = dx * ez - dz * ex < 0 ? -d : d; }
    }
    position.push(x, field.flowPoint(fx, fz), z);
    flow.push(read(seconds, along), across, read(fall, along), 1 - smoothstep(along, mouth - 2, mouth + 12));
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
  const uniforms = {
    ...details(), ...SHARED, ...airUniforms(atmosphere), uStrength: { value: 1 }, uAmbient: { value: 1 },
    uTime: { value: 0 }, uGround: { value: null }, uCenter: { value: new THREE.Vector2() }, uSize: { value: 1 }, uTexels: { value: 1 }, uSeabed: { value: seaLevel - 10 },
    uWhale: { value: new THREE.Vector3() }, uStirs: { value: [] }, uBehind: { value: null }, uPixels: { value: new THREE.Vector2(1, 1) }, uSunDepth: { value: null }, uSunView: { value: new THREE.Matrix4() }, uSunTaken: { value: 0 },
  };
  // Every uniform is shared but the colours: fresh water is greener.
  const material = (vertexShader, fragmentShader, shallow, deep) => new THREE.ShaderMaterial({ vertexShader, fragmentShader: `#define STIRS ${STIRS}\n${fragmentShader}`, transparent: true, uniforms: { ...uniforms, uShallow: { value: new THREE.Color(shallow) }, uDeep: { value: new THREE.Color(deep) } } });
  const sea = new THREE.Mesh(createSeaGeometry(), material(seaVertex, seaFragment, '#3fb8b0', '#0b4f70')), river = new THREE.Mesh(new THREE.BufferGeometry(), material(riverVertex, riverFragment, '#5f9a86', '#1f5a55'));
  sea.name = 'sea'; river.name = 'river'; sea.position.y = seaLevel; sea.frustumCulled = false; river.renderOrder = 1; river.visible = false;
  // Nobody sees single waves from high above.
  const { full, simple } = sea.geometry.userData.ranges; sea.onBeforeRender = (_, scene, camera) => sea.geometry.setDrawRange(...(camera.matrixWorld.elements[13] - seaLevel > 36 * camera.projectionMatrix.elements[5] ? simple : full));
  const calm = Array.from({ length: STIRS }, () => new THREE.Vector4()), alone = new THREE.Vector3(); let spray = null;
  const group = new THREE.Group(), empty = river.geometry; group.name = 'water'; group.add(sea, river);
  return {
    group,
    /**
     * texture: from createGroundMap. size: metres it covers. center: its middle in the world. seabed: height beyond
     * the map. river: optional, the geometry from createRiverGeometry. whale: optional, from createWhale. Its spray is
     * drawn over the water, and the water shows where it swam.
     */
    setGround({ texture, size, seabed, center = { x: 0, z: 0 }, river: shape = null, whale = null }) {
      spray?.removeFromParent(); spray = whale ? whale.spray : null; if (spray) group.add(spray);
      uniforms.uWhale.value = whale ? whale.near : alone; uniforms.uStirs.value = whale ? whale.stirs : calm;
      uniforms.uGround.value = texture; uniforms.uTexels.value = texture.image.width; uniforms.uSize.value = size; uniforms.uSeabed.value = seabed;
      uniforms.uCenter.value.set(center.x, center.z);
      sea.position.set(center.x, seaLevel, center.z);
      river.geometry = shape ?? empty; river.visible = Boolean(shape); if (shape) drawSimply(river, shape.userData.ranges, 30);
    },
    /** Called by the pipeline: the scene without water, its size in pixels, how many steps a reflection may take, and what the sun sees. */
    setBehind(texture, width, height, mirror, sun) {
      uniforms.uBehind.value = texture; uniforms.uPixels.value.set(width, height);
      uniforms.uSunDepth.value = sun.depth; uniforms.uSunView.value.copy(sun.view); uniforms.uSunTaken.value = sun.taken;
      for (const { material: m } of [sea, river]) if (m.defines.MIRROR !== mirror) { m.defines = { BEHIND: 1, MIRROR: mirror }; m.needsUpdate = true; }
    },
    update(time) { uniforms.uTime.value = clock(time); uniforms.uStrength.value = atmosphere.strength; uniforms.uAmbient.value = atmosphere.ambient; },
    dispose() { group.removeFromParent(); sea.geometry.dispose(); empty.dispose(); sea.material.dispose(); river.material.dispose(); },
  };
}
