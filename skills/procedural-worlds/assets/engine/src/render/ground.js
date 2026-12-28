import * as THREE from 'three';
import { underClouds } from './detail.js';
import { drawLevels } from './simple.js';
import { SURFACE_GLSL } from './surfaces.js';
import { createGroundMap } from './water.js';

/** Colour of the turf at a place. Grass blades use it too, so they melt into the ground. Needs DETAIL_GLSL. */
export const TURF_GLSL = /* glsl */ `
  vec3 turf(vec2 p, vec3 grass, vec3 meadow) {
    float wide = fbm(p * 0.09) * 0.65 + fbm(p * 0.37 + 5.0) * 0.35;
    return mix(grass, meadow, smoothstep(0.48, 0.74, wide)) * (0.78 + fbm(p * 1.3) * 0.44);
  }`;

/** Stones about one unit wide that fill a plane. x: 0 in the gaps, 1 on top of a stone. y, z: two random numbers, the same all over one stone. */
const COBBLES_GLSL = /* glsl */ `
  vec3 cobbles(vec2 p) {
    vec2 cell = floor(p), own = cell; float first = 9.0, second = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = cell + vec2(float(i), float(j)), away = id + 0.14 + 0.72 * vec2(islandHash(id), islandHash(id + 41.0)) - p; float d = dot(away, away);
      if (d < first) { second = first; first = d; own = id; } else second = min(second, d);
    }
    first = sqrt(first); float inside = min((sqrt(second) - first) * 1.25, (0.70 - first) * 1.5);
    return vec3(sqrt(clamp((inside - 0.07) * 2.1, 0.0, 1.0)), islandHash(own + 17.0), islandHash(own + 83.0));
  }`;

/** Blocks of stone about one unit wide that fill space. x: 0 in the cracks, 1 inside a block. y: a number, the same all over one block. z: the height of its broken face, which leans its own way. */
const BLOCKS_GLSL = /* glsl */ `
  vec3 blocks(vec3 p) {
    vec3 cell = floor(p - 0.5), to = vec3(0.0), lean = vec3(0.0); float first = 9.0, second = 9.0;
    for (int i = 0; i < 8; i++) {
      vec3 id = cell + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2)), r = vec3(islandHash(id.xz + id.y * 37.0), islandHash(id.zx + id.y * 17.0 + 5.0), 0.0); r.z = fract(r.x * 57.3 + r.y * 31.7);
      vec3 away = p - id - 0.2 - 0.6 * r; float d = dot(away, away);
      if (d < first) { second = first; first = d; to = away; lean = r; } else second = min(second, d);
    }
    return vec3(smoothstep(0.02, 0.20, sqrt(second) - sqrt(first)), lean.z, dot(to, lean - 0.5));
  }`;

/** For every grid point three numbers: how much it belongs to the river, the height of the water there, and 1 beside the water to 0 five metres away. */
function streamside({ field, river }) {
  const out = new Float32Array(field.heights.length * 3);
  for (let k = 0; k < field.heights.length; k++) { out[k * 3] = field.river[k]; out[k * 3 + 1] = field.water[k]; }
  for (const p of river?.points ?? []) field.around(p.x, p.z, p.half + 5, (x, z, k) => { out[k * 3 + 2] = Math.max(out[k * 3 + 2], Math.min(1, 1 - (Math.hypot(x - p.x, z - p.z) - p.half) / 5)); });
  return out;
}

/**
 * How the ground is drawn from a distance on, for a lens of 90 degrees. Seen from far away its triangles would be smaller than
 * the dots of the picture, and each costs as much as a large one. So pieces that are flat to within `flat` metres become one.
 */
const LEVELS = [{ far: 0, flat: 0 }, { far: 40, flat: 0.08 }, { far: 100, flat: 0.2 }];
/** The floor of the sea from here down, metres, is drawn simply from everywhere. */
const DEEP = { from: -3, flat: 0.3 };

/**
 * Cuts the grid into the largest pieces, of up to 8 cells a side, that are `flat` enough, and returns a function that adds the
 * triangles of one cell's piece to a list. A piece keeps every corner that a neighbour has on their common side, or there would be
 * cracks. On the lines between squares, `wide` cells apart, all corners stay, for the next square may be drawn at another level.
 */
function pieces({ heights, path, resolution: n, cells }, stream, flat, wide) {
  const sides = new Uint8Array(n * n), used = new Uint8Array(n * n);
  const isFlat = (k, s) => {
    let top = -Infinity; for (let z = 0; z <= s; z++) for (let x = 0; x <= s; x++) top = Math.max(top, heights[k + z * n + x]);
    const most = top < DEEP.from ? DEEP.flat : flat; if (!most) return false;
    // The sides of paths and rivers are lines that one sees from afar.
    for (const [list, size, first, limit] of [[heights, 1, 0, most], [path, 1, 0, 0.2], [stream, 3, 0, 0.2], [stream, 3, 2, 0.2]]) {
      const read = (p) => list[p * size + first], a = read(k), b = read(k + s), c = read(k + s * n), d = read(k + s * n + s);
      for (let z = 0; z <= s; z++) for (let x = 0; x <= s; x++) { const u = x / s, v = z / s; if (Math.abs((u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) - read(k + z * n + x)) > limit) return false; }
    }
    return true;
  };
  const cut = (x, z, s) => {
    if (x >= cells || z >= cells) return; const k = z * n + x;
    if (s === 1 || (x + s <= cells && z + s <= cells && isFlat(k, s))) { sides[k] = s; used[k] = used[k + s] = used[k + s * n] = used[k + s * n + s] = 1; return; }
    const h = s / 2; cut(x, z, h); cut(x + h, z, h); cut(x, z + h, h); cut(x + h, z + h, h);
  };
  for (let z = 0; z < cells; z += 8) for (let x = 0; x < cells; x += 8) cut(x, z, 8);
  for (let i = 0; i < n; i++) for (let line = 0; line < n; line += wide) used[line * n + i] = used[i * n + line] = 1;
  return (k, out) => {
    const s = sides[k], a = k, b = k + s, c = k + s * n, d = c + s, rim = []; if (!s) return;
    for (const [from, step] of [[a, n], [c, 1], [d, -n], [b, -1]]) for (let i = 0; i < s; i++) if (used[from + step * i]) rim.push(from + step * i);
    if (rim.length === 4) out.push(a, c, b, c, d, b); else rim.forEach((p, i) => out.push(k + (s / 2) * (n + 1), p, rim[(i + 1) % rim.length]));
  };
}

export function createGround(world, uTime) {
  const at = new THREE.Vector3();
  const { field } = world, n = field.resolution;
  const geometry = new THREE.PlaneGeometry(field.size, field.size, field.cells, field.cells).rotateX(-Math.PI / 2);
  field.heights.forEach((y, i) => geometry.attributes.position.setY(i, y));
  geometry.setAttribute('path', new THREE.BufferAttribute(field.path, 1));
  geometry.setAttribute('stream', new THREE.BufferAttribute(streamside(world), 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    for (const [name, color] of Object.entries(world.ground)) shader.uniforms[`u_${name}`] = { value: new THREE.Color(color) };
    shader.uniforms.uSnow = { value: Math.min(world.snow, 9999) }; shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float path; attribute vec3 stream; varying vec3 vStream; varying float vPath; varying vec3 vWorld, vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = position; vUp = normal; vPath = path; vStream = stream;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vStream; varying float vPath; varying vec3 vWorld, vUp; uniform float uSnow, uTime; uniform sampler2D uWaves; float relief = 0.0, wetness = 0.0;
        uniform vec3 ${Object.keys(world.ground).map((k) => `u_${k}`).join(', ')};\n${SURFACE_GLSL}\n${TURF_GLSL}\n${COBBLES_GLSL}\n${BLOCKS_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          vec3 p = vWorld, up = normalize(vUp); float px = length(fwidth(p)), y = p.y, slope = length(up.xz) / max(up.y, 0.05);
          vec2 wide = fbm2(p.xz * 0.35), mid = fbm2(p.xz * 2.3 + 11.0), small = fbm2(p.xz * 15.0); float slow = wide.x;
          // Seen from above, noise stretches on steep faces. There it is read from three sides instead. Where a slope breaks
          // sharply, as on the banks of a path, the smooth normal looks too flat, so the face itself decides.
          vec3 face = normalize(cross(dFdx(p), dFdy(p))); float fall = length(face.xz) / max(abs(face.y), 0.05), sharp = smoothstep(0.2, 0.6, fall - slope);
          vec3 w = pow(mix(abs(up), abs(face), sharp), vec3(4.0)); w /= w.x + w.y + w.z; float steep = smoothstep(0.45, 0.95, mix(slope, fall, sharp));
          vec4 lump = texture2D(uDetail, p.zy * 0.034) * w.x + texture2D(uDetail, p.xz * 0.034) * w.y + texture2D(uDetail, p.xy * 0.034) * w.z;
          vec4 rough = texture2D(uDetail, p.zy * 0.19) * w.x + texture2D(uDetail, p.xz * 0.19) * w.y + texture2D(uDetail, p.xy * 0.19) * w.z;
          vec4 grain = texture2D(uDetail, p.zy * 0.93) * w.x + texture2D(uDetail, p.xz * 0.93) * w.y + texture2D(uDetail, p.xy * 0.93) * w.z;
          wide = mix(wide, vec2(rough.g, lump.r), steep); small = mix(small, grain.rg, steep); mid = mix(mid, rough.rg, steep);
          float broad = wide.x, fine = mid.x, grit = small.x, over = y - vStream.y, below = mix(y, over, step(0.3, vStream.x));

          // Beach: pale dry sand with grains, wind ripples and bits of shell; dark and smooth where the waves reach.
          float wet = 1.0 - smoothstep(0.10, 0.50, y + (fine - 0.5) * 0.30), grains = mix(fbm(p.xz * 67.0), grain.g, steep), wave = sin((p.x * 0.55 + p.z * 0.84 + (broad - 0.5) * 5.0 + (fine - 0.5) * 0.5) * 11.0);
          float shells = smoothstep(0.735, 0.76, fbm(p.xz * 7.0 + 3.0)) * ebb(1.4, 0.3, abs(y - 0.5));
          vec3 c = u_sand * (1.0 + (broad - 0.5) * 0.30 + (fine - 0.5) * 0.24 + (grit - 0.5) * 0.24 + (grains - 0.5) * 0.35);
          c = mix(c, u_sand * mix(1.45, 0.36, step(0.5, small.y)), shells * 0.7) * mix(vec3(1.0), vec3(0.60, 0.555, 0.50), wet);
          float h = fine * 0.025 + grit * 0.006 + shells * 0.008 + wave * 0.0045 * smoothstep(0.35, 0.65, wide.y) * (1.0 - wet * 0.6);
          wetness = wet * smoothstep(-0.4, 0.05, y);

          // Turf, thinning to soil on steeper ground.
          float green = smoothstep(1.10, 1.65, y + (broad - 0.5) * 1.3 + (fine - 0.5) * 0.7);
          vec3 soil = u_soil * (1.0 + (fine - 0.5) * 0.9 + (grit - 0.5) * 0.7 + (broad - 0.5) * 0.4), lawn = turf(p.xz, u_grass, u_meadow) * (0.52 + grit * 0.55 + small.y * 0.30);
          // Bare earth is lumpy, darker where it is moist, with small stones in it.
          float earth = smoothstep(0.44, 0.74, slope + (fine - 0.5) * 0.6), clod = smoothstep(0.30, 0.70, rough.r), crumb = smoothstep(0.30, 0.70, grain.r), chipped = 0.0, chalk = 0.0;
          if (earth * green > 0.02 && px < 0.03) { vec3 bit = blocks(p * 7.0 + (vec3(rough.r, rough.g, rough.r) - 0.5) * 1.6); chipped = bit.x * smoothstep(0.74, 0.78, bit.y + (lump.g - 0.5) * 0.4) * ebb(0.03, 0.015, px); chalk = fract(bit.y * 37.0); }
          soil *= (0.76 + 0.40 * clod) * (0.76 + 0.40 * crumb) * (1.0 - 0.28 * smoothstep(0.50, 0.66, lump.g)); soil = mix(soil, mix(u_cliff, mix(u_rock, u_sand, 0.20), chalk) * (0.50 + grain.r * 0.7) * (0.6 + 0.4 * chipped), smoothstep(0.0, 0.35, chipped));
          lawn = mix(lawn, soil, earth * 0.88);
          c = mix(c, lawn, green); h = mix(h, mix(fine * 0.05 + grit * 0.028, fine * 0.07 + clod * 0.030 + crumb * 0.007 + chipped * 0.014, earth), green);

          // Rock: beds of stone tilted a little, split by cracks, stained in long streaks. Beside a river the soil is washed off sooner.
          float brook = smoothstep(0.0, 0.75, vStream.z), rocky = smoothstep(0.68, 0.98, slope + (broad - 0.5) * 0.55 + (fine - 0.5) * 0.35 + brook * 0.34), close = ebb(0.10, 0.05, px);
          // Close by, whole blocks come out of the soil one after the other. Only what changes slowly decides which. Their colour
          // ends sharply but they rise slowly: a steep rise would show the small steps in the values of a coarse texture.
          float bare = slope + (slow - 0.5) * 0.7 + brook * 0.34, rise = rocky; vec3 block = vec3(1.0, 0.5, 0.0);
          if (close > 0.0 && bare > 0.6) {
            block = blocks(p * vec3(1.2, 1.9, 1.2) + (vec3(lump.r, lump.r + rough.r * 0.5, lump.g) - vec3(0.5, 0.75, 0.5)) * vec3(2.8, 1.2, 2.8));
            float shown = bare - 0.64 - block.y * 0.34, edge = mix(block.x, 1.0, smoothstep(0.95, 1.35, bare));
            rise = mix(rise, smoothstep(0.0, 0.45, shown) * edge, close); rocky = mix(rocky, smoothstep(0.0, 0.05, shown) * edge, close); block = mix(vec3(1.0, 0.5, 0.0), block, close);
          } else rise = rocky *= 1.0 - close;
          float inland = smoothstep(0.4, 2.0, y + brook * 1.3); rocky *= inland; rise *= inland;
          float bed = y * 0.62 + p.x * 0.09 - p.z * 0.06 + (lump.r - 0.5) * 2.4, layer = texture2D(uDetail, vec2(bed * 0.055, lump.g * 0.10)).r * 0.72 + texture2D(uDetail, vec2(bed * 0.17, rough.g * 0.06)).g * 0.28;
          float split = (1.0 - smoothstep(0.02, 0.16, lump.b)) * 0.8, chip = 1.0 - smoothstep(0.02, 0.20, rough.b);
          vec3 stone = mix(u_cliff, u_rock, smoothstep(0.36, 0.62, layer)) * (1.0 + (lump.r - 0.5) * 0.6 + (rough.r - 0.5) * 0.75 + (grain.r - 0.5) * 0.6);
          stone *= (1.0 - split * 0.45 - chip * 0.24) * (0.74 + 0.52 * block.y) * (0.52 + 0.48 * block.x);
          stone *= mix(vec3(1.0), vec3(1.20, 1.0, 0.78), smoothstep(0.50, 0.68, lump.g) * 0.7);
          stone *= 1.0 - 0.30 * smoothstep(0.54, 0.76, fbm(vec2((p.x + p.z) * 1.1, y * 0.13))) * smoothstep(1.1, 1.9, slope);
          // Moss starts in the cracks and has a ragged edge.
          stone = mix(stone, mix(u_grass, u_soil, 0.18) * (0.30 + rough.r * 0.36 + grain.r * 0.42), smoothstep(0.0, 0.07, slow * 0.55 + rough.g * 0.45 - 0.52 + (grain.g - 0.5) * 0.34 - block.x * 0.05) * ebb(1.5, 0.75, slope) * 0.85);
          c = mix(c, stone, rocky); float wall = mix(1.0, smoothstep(0.95, 1.35, bare), close); h = mix(h, ((layer - 0.5) * 0.34 + (lump.r - 0.5) * 0.42) * wall + 0.06 + rough.r * 0.12 + grain.r * 0.020 - split * 0.12 - chip * 0.022 + (block.z * 0.22 + 0.05) * block.x, rise);

          // Snow fills hollows and cracks first, and where it ends its edge is sharp.
          float lies = smoothstep(uSnow - 3.0, uSnow + 4.0, y + (slow - 0.5) * 12.0) * ebb(1.9, 0.95, slope + (fine - 0.5) * 0.4), pile = lies * 1.35 - 0.12 - rough.r * 0.62 - grain.r * 0.18 - block.x * rocky * 0.20, snow = smoothstep(0.0, 0.10, pile);
          c = mix(c, u_snow * (0.86 + fine * 0.16 + (grains - 0.5) * 0.08), snow); h = mix(h, 0.10 + slow * 0.14 + fine * 0.02, smoothstep(0.0, 0.5, pile));

          // River bed: cobbles and pebbles in silt, dark and shiny where they are wet. Along the banks more and more soil lies between them.
          float gravel = smoothstep(0.15, 0.75, vStream.x + (fine - 0.5) * 0.9) * ebb(1.5, 0.8, slope) * smoothstep(-1.1, -0.15, y) * (1.0 - rocky * 0.85 * smoothstep(-0.25, 0.15, over)), damp = 1.0 - smoothstep(0.02, 0.28, over + (fine - 0.5) * 0.25);
          vec3 silt = mix(u_soil, u_sand, 0.40) * (0.62 + fine * 0.5 + (grit - 0.5) * 0.4) * (0.76 + 0.34 * crumb) * mix(1.0, 0.62, damp);
          c = mix(c, silt, gravel); h = mix(h, fine * 0.03 + grit * 0.012 + grains * 0.004, gravel);
          // Only what changes slowly decides where stones lie, or it would cut through them.
          float strewn = max(smoothstep(0.1, 0.6, vStream.x) * 0.96, vStream.z * vStream.z * ebb(1.3, 0.1, over + (broad - 0.5) * 0.7) * 0.62) * ebb(1.06, 0.82, slope + brook * 0.30) * smoothstep(-1.4, -0.3, y);
          if (strewn > 0.02) {
            vec3 mean = mix(u_rock, u_sand, 0.32) * 0.92; float alga = smoothstep(0.52, 0.70, wide.y) * gravel;
            for (int k = 0; k < 2; k++) {
              // First the pebbles, then the cobbles over them. From afar only their average is left.
              float wideness = k == 0 ? 0.115 : 0.40, sharp = ebb(0.32, 0.12, px / wideness), many = k == 0 ? strewn : strewn * 0.72;
              vec3 s = cobbles(p.xz / wideness + (vec2(islandNoise(p.xz * 2.3 / wideness), islandNoise(p.zx * 2.3 / wideness + 9.0)) - 0.5) * 0.16 + float(k) * 7.3); float body = s.x * smoothstep(s.y, s.y + 0.10, many);
              vec3 own = mix(mix(u_cliff, u_rock, s.z), u_sand, smoothstep(0.45, 1.0, fract(s.z * 7.7)) * 0.8) * (0.62 + 0.75 * fract(s.z * 13.1)) * mix(vec3(1.0), vec3(1.16, 0.97, 0.82), step(0.72, fract(s.z * 3.3)));
              own *= (0.55 + 0.45 * s.x) * (1.0 + (grit - 0.5) * 0.5 + (grains - 0.5) * 0.3) * mix(1.0, 0.60, damp); own = mix(own, u_grass * 0.42, alga * 0.42 * s.x);
              c = mix(c, mix(mean * mix(1.0, 0.60, damp), own, sharp), mix(many * 0.72, smoothstep(0.0, 0.30, body), sharp)); h += body * wideness * 0.17 * sharp;
            }
          }
          wetness = max(wetness, max(gravel, strewn) * damp * step(0.0, over));

          // Under the stones of a path lies trodden earth with gravel, and moss along its sides.
          float path = smoothstep(0.30, 0.62, vPath + (fine - 0.5) * 0.7);
          vec3 trodden = mix(soil * 0.85, u_sand * 0.62, smoothstep(0.42, 0.62, grains) * 0.45 + 0.15) * (0.85 + (grit - 0.5) * 0.5);
          c = mix(c, mix(lawn * 0.8, trodden, smoothstep(0.35, 0.8, vPath + (broad - 0.5) * 0.8)), path); h = mix(h, fine * 0.012 + grit * 0.010 + grains * 0.004, path);

          // Webs of light that the waves throw on the floor: two layers, bright only where both are.
          vec2 q = p.xz + up.xz * 0.6; float fresh = step(0.3, vStream.x), size = 1.0 + fresh * 0.7, web = min(texture2D(uWaves, q * 0.097 * size + uTime * vec2(0.013, 0.005)).a, texture2D(uWaves, q.yx * 0.079 * size - uTime * vec2(0.007, 0.012)).a);
          c *= 1.0 + (web - 0.55) * (0.80 + fresh * 0.5) * smoothstep(-5.0, -0.5, below) * ebb(-0.02, mix(-0.25, -0.16, fresh), below);
          // Light fades on its way down, red first.
          c *= exp(min(below, 0.0) * vec3(0.42, 0.13, 0.10));
          diffuseColor.rgb = max(c, 0.0); relief = h;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.96, 0.32, wetness);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bump(normal, relief);');
    underClouds(shader);
  };
  // In squares, so that those out of sight need not be drawn. They share their corners.
  const mesh = new THREE.Group(), wide = Math.ceil(field.cells / 32) * 8, box = new THREE.Box3(), high = field.heights, levels = LEVELS.map(({ far, flat }) => ({ far, add: pieces(field, geometry.attributes.stream.array, flat, wide) }));
  for (let j = 0; j < field.cells; j += wide) for (let i = 0; i < field.cells; i += wide) {
    const own = new THREE.BufferGeometry(), index = [], right = Math.min(i + wide, field.cells), low = Math.min(j + wide, field.cells); box.makeEmpty();
    for (const [name, a] of Object.entries(geometry.attributes)) own.setAttribute(name, a);
    for (let z = j; z <= low; z++) for (let x = i; x <= right; x++) box.expandByPoint(at.fromBufferAttribute(geometry.attributes.position, z * n + x));
    const drawn = levels.map(({ far, add }) => {
      const all = [], dry = [], wet = []; for (let z = j; z < low; z++) for (let x = i; x < right; x++) add(z * n + x, all);
      // The floor of the sea throws no shadow that anybody sees.
      for (let t = 0; t < all.length; t += 3) (Math.max(high[all[t]], high[all[t + 1]], high[all[t + 2]]) > -1 ? dry : wet).push(all[t], all[t + 1], all[t + 2]);
      const first = index.length; for (const p of dry) index.push(p); for (const p of wet) index.push(p); return { far, picture: [first, all.length], shadow: [first, dry.length] };
    });
    own.setIndex(index); own.boundingBox = box.clone(); own.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const square = new THREE.Mesh(own, material); square.name = 'ground'; square.renderOrder = 1; square.castShadow = drawn[0].shadow[1] > 0; square.receiveShadow = true; drawLevels(square, drawn); mesh.add(square);
  }
  return { mesh, map: createGroundMap(field.heights, n, field.size, { river: field.river }) };
}
