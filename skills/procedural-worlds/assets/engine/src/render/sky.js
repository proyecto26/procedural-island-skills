import * as THREE from 'three/webgpu';
import { abs, asin, atan, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, float, floor, Fn, fract, If, length, mat3, max, min, mix, normalize, positionGeometry, pow, select, sin, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { clock, details, fbm, fbm2, HEAPS, shared, SHARED } from './detail.js';
import { ebb, islandHash } from './noise.js';
import { borrow } from './renderer.js';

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

/** The state of the air as shaders read it. */
export const airUniforms = (air) => ({ uSunDir: shared(air.sunDirection), uSunColor: shared(air.sunColor), uSkyTop: shared(air.top), uHorizon: shared(air.horizon), uGlow: shared(air.glow) });

/** The colour of clear air in a direction: warm around the sun, blue away from it. `sky` comes from `airUniforms`. */
export function air({ uSunDir, uSkyTop, uHorizon, uGlow }, d) {
  const near = dot(d, uSunDir).mul(0.5).add(0.5).toVar();
  return mix(mix(uHorizon, uGlow, near.mul(near).mul(near).mul(near)), uSkyTop, pow(clamp(d.y, 0, 1), 0.55));
}

/** Clear air with clouds over it, and how much of what is behind them they hide. */
export function cloudy(sky, d) {
  const { uSunDir, uSunColor, uHorizon } = sky, { uClouds, uNight } = SHARED, c = air(sky, d).toVar(), e = max(d.y, 0).toVar(), day = uNight.mul(0.86).oneMinus();
  const flat = normalize(d.xz.add(1e-5)).toVar(), side = vec2(flat.y.negate(), flat.x);
  // Under the moon they are blue. Seen against the light they are darker.
  const lit = mix(mix(uSunColor, vec3(1), 0.35).mul(0.66).add(uHorizon.mul(0.45)).mul(day), uSunColor.mul(vec3(0.10, 0.13, 0.17)).add(uHorizon.mul(0.5)), uNight).toVar();
  const shade = mix(uHorizon, vec3(dot(uHorizon, vec3(0.3, 0.5, 0.2))), 0.45).mul(vec3(0.80, 0.77, 0.86)).mul(max(dot(uSunDir.xz, flat), 0).mul(0.22).oneMinus());
  // A thin high layer, drawn out by the wind.
  const p = d.xz.div(e.add(0.16)).mul(1.5).add(uClouds.yx.mul(9)).toVar(), bend = fbm(p.mul(0.7)).mul(1.8).toVar();
  const veil = fbm(vec2(p.x.mul(0.8).add(bend), p.y.mul(2.6).sub(bend))).mul(0.6).add(fbm(p.mul(vec2(2.9, 6.1)).add(bend.mul(2))).mul(0.4));
  const hidden = smoothstep(0.50, 0.80, veil).mul(smoothstep(0.05, 0.35, e)).mul(0.62).toVar(); c.assign(mix(c, lit, hidden));
  // Cumulus along the horizon, from the panorama. Noise frays their edges and roughens their surface.
  const rough = fbm2(flat.mul(e.mul(38).add(36))).add(fbm2(flat.mul(e.mul(108).add(103))).mul(0.5)).sub(0.75).toVar();
  const heap = texture(details().heaps, vec2(atan(d.z, d.x).mul(0.1591549).add(uClouds.x.mul(0.12)).add(rough.x.mul(0.002)), clamp(asin(min(e, 1)).div(HEAPS.top).add(rough.y.mul(0.03)), 0.004, 0.996))).level(0).toVar();
  const lean = heap.xy.add(rough.mul(0.55)).toVar(), bulge = vec3(lean, sqrt(max(dot(lean, lean).oneMinus(), 0)));
  const light = dot(bulge, vec3(dot(uSunDir.xz, side), uSunDir.y, dot(uSunDir.xz, flat).negate())), cover = smoothstep(0.08, 0.75, heap.a.add(rough.x.mul(1.8).mul(heap.a).mul(heap.a.oneMinus()))).mul(0.95).toVar();
  // Thin edges let the sun through.
  const bright = mix(clamp(light.add(0.42).div(1.25), 0, 1).mul(smoothstep(0, 0.7, heap.b).mul(0.60).add(0.40)), 0.95, smoothstep(0.1, 0.7, heap.a).oneMinus().mul(0.6));
  c.assign(mix(c, mix(mix(shade, lit, bright), c, ebb(0.14, 0, e).mul(0.55).add(0.12)), cover)); hidden.assign(max(hidden, cover));
  return { color: c, hidden };
}

/** What one sees of the sky along `way`: air, clouds, the sun or the moon, and stars. `sky` comes from `airUniforms`. */
const skyAlong = (sky, way) => Fn(() => {
  const { uSunDir, uSunColor } = sky, { uNight, uTime } = SHARED;
  const d = normalize(way).toVar(), { color, hidden } = cloudy(sky, d), sun = max(dot(d, uSunDir), 0).toVar(), clear = hidden.oneMinus().toVar();
  If(uNight.greaterThan(0.05), () => {
    // Stars: a few cells of a fine grid around the viewer hold one, each with its own brightness and flicker.
    const a = abs(d), g = select(a.y.greaterThan(max(a.x, a.z)), d.xz.div(a.y), select(a.x.greaterThan(a.z), d.yz.div(a.x).add(9), d.xy.div(a.z).add(19))).mul(90).toVar(), cell = floor(g).toVar();
    const h = islandHash(cell), k = islandHash(cell.add(31)), spot = length(fract(g).sub(0.5).sub(vec2(k, fract(k.mul(17))).sub(0.5).mul(0.6)));
    color.addAssign(vec3(0.9, 0.95, 1.1).mul(step(0.965, h)).mul(ebb(0.16, 0, spot)).mul(k.mul(k).mul(1.4).add(0.35)).mul(sin(uTime.mul(k.mul(3).add(1)).add(h.mul(90))).mul(0.25).add(0.75)).mul(smoothstep(0.4, 1, uNight)).mul(smoothstep(0.02, 0.3, d.y)).mul(clear));
    // The moon, with its darker seas.
    const disc = smoothstep(0.99955, 0.99968, sun); color.assign(mix(color, vec3(1.5, 1.5, 1.4).mul(fbm(d.xy.mul(90)).mul(0.5).add(0.7)), disc.mul(smoothstep(0.7, 1, uNight)).mul(clear)));
    color.addAssign(uSunColor.mul(pow(sun, 90)).mul(0.16).mul(uNight));
  });
  return vec4(color.add(uSunColor.mul(smoothstep(0.99970, 0.99985, sun).mul(9).mul(clear).add(pow(sun, 700).mul(0.9)).add(pow(sun, 14).mul(0.16))).mul(uNight.oneMinus())), 1);
})();

export function createSky(atmosphere) {
  const sky = airUniforms(atmosphere), material = new THREE.NodeMaterial();
  Object.assign(material, { side: THREE.BackSide, depthWrite: false, fog: false }); material.userData.values = sky;
  // Drawn around the camera and as far away as the depth buffer goes.
  material.vertexNode = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(positionGeometry), 1)).xyww;
  material.fragmentNode = skyAlong(sky, positionGeometry);
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), material);
  mesh.name = 'sky'; mesh.renderOrder = 3; mesh.frustumCulled = false; // last: what stands in front of it is not coloured twice
  return { mesh, update(time) { const now = clock(time); SHARED.uTime.value = now; SHARED.uClouds.value.x = now * 0.00035; SHARED.uClouds.value.y = now * 0.00021; }, dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); material.dispose(); } };
}

/**
 * Light that comes from everywhere but the sun: a softer sky above and warm light bounced off the ground below.
 * With the plain sky alone, everything in the shade turns blue. This holds its colours, without a renderer: `air` is the state of the softer sky,
 * and `along(way)` a node with its colour. Below the horizon it is `ground(down)`, for `down` from 0 to 1. Call `update` after a change of hour.
 */
export function createSurroundings(atmosphere, ground = '#6f6a4c') {
  const near = new THREE.Color(), far = new THREE.Color(), tint = new THREE.Color(), gray = new THREE.Color('#c9c8c0'), dusk = new THREE.Color('#33415f'), air = { ...atmosphere, top: new THREE.Color(), horizon: new THREE.Color() }, values = airUniforms(air);
  const view = {
    air, values, along: (way) => skyAlong(values, way),
    ground: (down, to = tint) => to.copy(far).lerp(near, THREE.MathUtils.smoothstep(down, 0, 0.28)),
    update() {
      const { night } = atmosphere; air.top.copy(atmosphere.top).lerp(tint.copy(gray).lerp(dusk, night), 0.5); air.horizon.copy(atmosphere.horizon).lerp(atmosphere.glow, 0.4);
      near.set(ground).multiplyScalar(1 - night * 0.85); far.copy(air.horizon).multiplyScalar(0.7); return view;
    },
  };
  return view.update();
}

/** The same light as a map for three.js. Its `texture` goes to `scene.environment`; `scene` is what it shows. Call `update` after a change of hour. */
export function createEnvironment(renderer, atmosphere, ground) {
  const soft = createSurroundings(atmosphere, ground), sky = createSky(soft.air), generator = new THREE.PMREMGenerator(renderer), tint = new THREE.Color();
  // The lower half: ground that fades into the haze, or windows would mirror a hard line where it meets the sky.
  const below = new THREE.SphereGeometry(800, 24, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { position } = below.attributes, colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  const floor = new THREE.Mesh(below.setAttribute('color', colors), new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.BackSide })), around = new THREE.Scene().add(sky.mesh, floor);
  let target = null;
  const view = {
    scene: around,
    get texture() { return target.texture; },
    update() {
      soft.update(); for (let i = 0; i < position.count; i++) soft.ground(-position.getY(i) / 800, tint).toArray(colors.array, i * 3);
      colors.needsUpdate = true; target = borrow(renderer, () => generator.fromScene(around, 0, 0.1, 2000, { renderTarget: target }));
      return view;
    },
    dispose() { for (const { geometry, material } of [sky.mesh, floor]) { geometry.dispose(); material.dispose(); } generator.dispose(); target?.dispose(); target = null; },
  };
  return view.update();
}
