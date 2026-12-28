import * as THREE from 'three';
import { clock, DETAIL_GLSL, HEAPS, details, SHARED } from './detail.js';

/**
 * Light and air by the height of the sun in degrees; what lies between two rows is blended.
 * light: colour and strength of the sun, or of the moon below -6. top, horizon, glow: the sky overhead, along the
 * horizon, and around the sun. ambient: light from everywhere else. night: 0 by day, 1 when lamps are on and stars out.
 */
const HOURS = [
  { at: -18, light: '#93abe0', strength: 2.7, top: '#0c1734', horizon: '#223458', glow: '#2b3f68', ambient: 2.6, night: 1 },
  { at: -8, light: '#93abe0', strength: 1.2, top: '#13234e', horizon: '#3a4a76', glow: '#6b5a72', ambient: 2.3, night: 1 },
  { at: -6, light: '#c88a78', strength: 0, top: '#1a2e68', horizon: '#565f8c', glow: '#a86f68', ambient: 1.9, night: 0.9 },
  { at: 0, light: '#ff9a60', strength: 1.7, top: '#33539a', horizon: '#9c90a8', glow: '#f3a26a', ambient: 1.25, night: 0.45 },
  { at: 9, light: '#ffb070', strength: 3.6, top: '#3567a8', horizon: '#b9b9c0', glow: '#f7bd83', ambient: 0.92, night: 0.05 },
  { at: 32, light: '#ffd9a8', strength: 4.7, top: '#2f74ba', horizon: '#b7d0e0', glow: '#ecdcc2', ambient: 1.06, night: 0 },
  { at: 62, light: '#fff0d8', strength: 5, top: '#2369b6', horizon: '#b4d3e8', glow: '#d8e2e4', ambient: 1.15, night: 0 },
];

/** Shared state of the air: sky, water, haze and lights all read these colours. `setHour` changes them in place. */
export function createAtmosphere({ hour = 15.5 } = {}) {
  const color = () => new THREE.Color(), a = color(), b = color();
  const air = {
    sunDirection: new THREE.Vector3(), sunColor: color(), top: color(), horizon: color(), glow: color(), strength: 1, ambient: 1, night: 0, hour,
    setHour(value) {
      air.hour = ((value % 24) + 24) % 24;
      const height = 60 * Math.sin(((air.hour - 6) / 12) * Math.PI), i = Math.max(1, HOURS.findIndex((h) => h.at >= height)), p = HOURS[height > 62 ? HOURS.length - 1 : i - 1], q = HOURS[height > 62 ? HOURS.length - 1 : i], t = p === q ? 0 : THREE.MathUtils.clamp((height - p.at) / (q.at - p.at), 0, 1);
      for (const [key, name] of [['sunColor', 'light'], ['top', 'top'], ['horizon', 'horizon'], ['glow', 'glow']]) air[key].copy(a.set(p[name])).lerp(b.set(q[name]), t);
      for (const key of ['strength', 'ambient', 'night']) air[key] = THREE.MathUtils.lerp(p[key], q[key], t);
      // The sun goes from east (+x) over the south (+z) to west (-x). After dusk the moon takes its place.
      const moon = height < -6, up = THREE.MathUtils.degToRad(moon ? 24 + 0.35 * -height : Math.max(height, 1.5)), around = THREE.MathUtils.degToRad((12 - air.hour) * 15 + (moon ? 180 : 0));
      air.sunDirection.set(Math.cos(up) * Math.sin(around), Math.sin(up), Math.cos(up) * Math.cos(around));
      SHARED.uNight.value = air.night;
      return air;
    },
  };
  return air.setHour(hour);
}

/** The uniforms that shaders with AIR_GLSL need. */
export const airUniforms = (air) => ({ uSunDir: { value: air.sunDirection }, uSunColor: { value: air.sunColor }, uSkyTop: { value: air.top }, uHorizon: { value: air.horizon }, uGlow: { value: air.glow } });

export const AIR_GLSL = /* glsl */ `
  uniform vec3 uSunDir, uSunColor, uSkyTop, uHorizon, uGlow;
  /** The colour of clear air in a direction: warm around the sun, blue away from it. */
  vec3 air(vec3 d) {
    float near = dot(d, uSunDir) * 0.5 + 0.5;
    return mix(mix(uHorizon, uGlow, near * near * near * near), uSkyTop, pow(clamp(d.y, 0.0, 1.0), 0.55));
  }`;

/** Needs DETAIL_GLSL and AIR_GLSL. */
export const CLOUDS_GLSL = /* glsl */ `
  uniform sampler2D uHeaps;
  /** Clear air with clouds over it. Afterwards hidden says how much of what is behind them they cover. */
  float hidden = 0.0;
  vec3 cloudy(vec3 d) {
    vec3 c = air(d); float e = max(d.y, 0.0), day = 1.0 - uNight * 0.86;
    vec2 flat2 = normalize(d.xz + 1e-5), side = vec2(-flat2.y, flat2.x);
    vec3 lit = (mix(uSunColor, vec3(1.0), 0.35) * 0.66 + uHorizon * 0.45) * day, shade = mix(uHorizon, vec3(dot(uHorizon, vec3(0.3, 0.5, 0.2))), 0.45) * vec3(0.80, 0.77, 0.86);
    lit = mix(lit, uSunColor * vec3(0.10, 0.13, 0.17) + uHorizon * 0.5, uNight); // under the moon they are blue
    // A thin high layer, drawn out by the wind.
    vec2 p = d.xz / (e + 0.16) * 1.5 + uClouds.yx * 9.0; float bend = fbm(p * 0.7) * 1.8;
    float veil = fbm(vec2(p.x * 0.8 + bend, p.y * 2.6 - bend)) * 0.6 + fbm(p * vec2(2.9, 6.1) + bend * 2.0) * 0.4;
    hidden = smoothstep(0.50, 0.80, veil) * smoothstep(0.05, 0.35, e) * 0.62; c = mix(c, lit, hidden);
    // Cumulus along the horizon, from the panorama. Noise frays their edges and roughens their surface.
    vec2 rough = fbm2(flat2 * (36.0 + e * 38.0)) + fbm2(flat2 * (103.0 + e * 108.0)) * 0.5 - 0.75;
    vec4 heap = textureLod(uHeaps, vec2(atan(d.z, d.x) * 0.1591549 + uClouds.x * 0.12 + rough.x * 0.002, clamp(asin(min(e, 1.0)) / ${HEAPS.top.toFixed(3)} + rough.y * 0.03, 0.004, 0.996)), 0.0);
    vec2 lean = heap.xy + rough * 0.55; vec3 bulge = vec3(lean, sqrt(max(1.0 - dot(lean, lean), 0.0)));
    float light = dot(bulge, vec3(dot(uSunDir.xz, side), uSunDir.y, -dot(uSunDir.xz, flat2))), cover = smoothstep(0.08, 0.75, heap.a + rough.x * 1.8 * heap.a * (1.0 - heap.a));
    float bright = clamp((light + 0.42) / 1.25, 0.0, 1.0) * (0.40 + 0.60 * smoothstep(0.0, 0.7, heap.b));
    bright = mix(bright, 0.95, (1.0 - smoothstep(0.1, 0.7, heap.a)) * 0.6); // thin edges let the sun through
    shade *= 1.0 - 0.22 * max(dot(uSunDir.xz, flat2), 0.0); // seen against the light
    c = mix(c, mix(mix(shade, lit, bright), c, 0.12 + 0.55 * ebb(0.14, 0.0, e)), cover * 0.95); hidden = max(hidden, cover * 0.95);
    return c;
  }`;

export function createSky(atmosphere) {
  const uniforms = { ...details(), ...SHARED, ...airUniforms(atmosphere), uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    // Drawn around the camera and as far away as the depth buffer goes.
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec3 vDir;
      ${DETAIL_GLSL}
      ${AIR_GLSL}
      ${CLOUDS_GLSL}
      void main() {
        vec3 d = normalize(vDir), color = cloudy(d); float sun = max(dot(d, uSunDir), 0.0), clear = 1.0 - hidden;
        if (uNight > 0.05) {
          // Stars: a few cells of a fine grid around the viewer hold one, each with its own brightness and flicker.
          vec3 a = abs(d); vec2 g = (a.y > max(a.x, a.z) ? d.xz / a.y : a.x > a.z ? d.yz / a.x + 9.0 : d.xy / a.z + 19.0) * 90.0, cell = floor(g), f = fract(g) - 0.5;
          float h = islandHash(cell), k = islandHash(cell + 31.0);
          color += vec3(0.9, 0.95, 1.1) * step(0.965, h) * ebb(0.16, 0.0, length(f - (vec2(k, fract(k * 17.0)) - 0.5) * 0.6)) * (0.35 + 1.4 * k * k) * (0.75 + 0.25 * sin(uTime * (1.0 + k * 3.0) + h * 90.0)) * smoothstep(0.4, 1.0, uNight) * smoothstep(0.02, 0.3, d.y) * clear;
          // The moon, with its darker seas.
          float disc = smoothstep(0.99955, 0.99968, sun); color = mix(color, vec3(1.5, 1.5, 1.4) * (0.7 + 0.5 * fbm(d.xy * 90.0)), disc * smoothstep(0.7, 1.0, uNight) * clear);
          color += uSunColor * pow(sun, 90.0) * 0.16 * uNight;
        }
        color += uSunColor * (smoothstep(0.99970, 0.99985, sun) * 9.0 * clear + pow(sun, 700.0) * 0.9 + pow(sun, 14.0) * 0.16) * (1.0 - uNight);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), material);
  mesh.name = 'sky'; mesh.renderOrder = 3; mesh.frustumCulled = false; // last: what stands in front of it is not coloured twice
  return { mesh, update(time) { const now = clock(time); uniforms.uTime.value = now; SHARED.uClouds.value.x = now * 0.00035; SHARED.uClouds.value.y = now * 0.00021; }, dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); material.dispose(); } };
}

/**
 * Light that comes from everywhere but the sun: a softer sky above and warm light bounced off the ground below.
 * With the plain sky alone, everything in the shade turns blue. Make it again after a change of hour.
 */
export function createEnvironment(renderer, atmosphere, ground = '#6f6a4c') {
  const soft = { ...atmosphere, top: atmosphere.top.clone().lerp(new THREE.Color('#c9c8c0').lerp(new THREE.Color('#33415f'), atmosphere.night), 0.5), horizon: atmosphere.horizon.clone().lerp(atmosphere.glow, 0.4) }, sky = createSky(soft);
  // The lower half: ground that fades into the haze, or windows would mirror a hard line where it meets the sky.
  const below = new THREE.SphereGeometry(800, 24, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), near = new THREE.Color(ground).multiplyScalar(1 - atmosphere.night * 0.85), far = soft.horizon.clone().multiplyScalar(0.7), tint = new THREE.Color(), colors = [];
  for (let i = 0; i < below.attributes.position.count; i++) tint.copy(far).lerp(near, THREE.MathUtils.smoothstep(-below.attributes.position.getY(i) / 800, 0, 0.28)).toArray(colors, i * 3);
  below.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const floor = new THREE.Mesh(below, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  const generator = new THREE.PMREMGenerator(renderer), target = generator.fromScene(new THREE.Scene().add(sky.mesh, floor), 0, 0.1, 2000);
  generator.dispose();
  for (const mesh of [sky.mesh, floor]) { mesh.geometry.dispose(); mesh.material.dispose(); }
  return target; // use target.texture; target.dispose() frees it
}
