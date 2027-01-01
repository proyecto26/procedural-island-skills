import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, Discard, Fn, fract, length, max, mix, modelWorldMatrix, normalize, positionGeometry, pow, rotate, sin, smoothstep, sqrt, varying, vec2, vec3, vec4 } from 'three/tsl';
import { fbm, shared, SHARED } from './detail.js';

const PUFFS = 14, FLAMES = 4;

/** Squares that a shader turns towards the camera: `each` of them for every place, in one draw. order: 0 to 1 within its place, a number of its own, and the `size` of the place, 1 if it has none. */
function squares(places, each) {
  const geometry = new THREE.InstancedBufferGeometry(), source = [], order = [];
  places.forEach((p, i) => { for (let k = 0; k < each; k++) { source.push(p.x, p.y, p.z); order.push(k / each, i * 7.31 + k * 1.73, p.size ?? 1); } });
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); geometry.setIndex([0, 1, 2, 1, 3, 2]);
  geometry.setAttribute('source', new THREE.InstancedBufferAttribute(Float32Array.from(source), 3)); geometry.setAttribute('order', new THREE.InstancedBufferAttribute(Float32Array.from(order), 3));
  geometry.instanceCount = order.length / 3;
  return geometry;
}
const drawn = (name, places, geometry, material) => Object.assign(new THREE.Mesh(geometry, material), { name, frustumCulled: false, visible: places.length > 0 });
const source = attribute('source', 'vec3'), order = attribute('order', 'vec3'), luck = varying(order.y);

/** Smoke that rises from chimneys and fires: soft puffs that turn towards the camera, grow, drift with the wind and fade. */
export function createSmoke(places, atmosphere) {
  const { uTime, uWind } = SHARED, uSunColor = shared(atmosphere.sunColor), uSkyTop = shared(atmosphere.top), uStrength = shared(1), uAmbient = shared(1);
  const material = Object.assign(new THREE.NodeMaterial(), { transparent: true, depthWrite: false, fog: false }), at = varying(positionGeometry.xy), grown = fract(uTime.mul(0.055).add(order.x).add(order.y.mul(0.013))), age = varying(grown);
  // Where each corner lies in the world. The rows of the view matrix are the right and the up of the camera.
  const facing = Fn(() => {
    const t = grown.toVar(), to = source.add(vec3(0.8, 0, 0.55).mul(t.mul(t).mul(3.4).mul(uWind).add(sin(uTime.mul(0.5).add(order.y)).mul(0.16).mul(t)))).add(vec3(sin(order.y.mul(3)).mul(0.4).mul(t), t.mul(4.6), cos(order.y.mul(5)).mul(0.4).mul(t)));
    const corner = rotate(positionGeometry.xy, order.y.add(uTime.mul(0.12))).mul(t.mul(0.85).add(0.10));
    const v = cameraViewMatrix; return modelWorldMatrix.mul(vec4(to, 1)).xyz.add(vec3(v[0].x, v[1].x, v[2].x).mul(corner.x)).add(vec3(v[0].y, v[1].y, v[2].y).mul(corner.y));
  })();
  material.userData.values = { uSunColor, uSkyTop, uStrength, uAmbient }; material.userData.shape = facing; material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(facing, 1)));
  material.fragmentNode = Fn(() => {
    const body = smoothstep(0.15, 1, length(at).add(fbm(at.mul(1.6).add(luck.mul(3)).add(uTime.mul(0.05))).sub(0.5).mul(1.5))).oneMinus(), a = body.mul(smoothstep(0, 0.08, age)).mul(pow(max(age.oneMinus(), 0), 1.6)).mul(0.42).toVar();
    Discard(a.lessThan(0.004));
    return vec4(vec3(0.62, 0.62, 0.64).mul(uSunColor.mul(uStrength).mul(0.17).mul(at.y.mul(0.25).add(0.75)).add(uSkyTop.mul(uAmbient).mul(0.75))), a);
  })();
  return { mesh: drawn('smoke', places, squares(places, PUFFS), material), update() { uStrength.value = atmosphere.strength; uAmbient.value = atmosphere.ambient; } };
}

let burning = null;
/** What all fires are made of. */
function fire() {
  const { uTime } = SHARED, material = Object.assign(new THREE.NodeMaterial(), { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), corner = vec2(positionGeometry.x, positionGeometry.y.mul(0.5).add(0.5)), at = varying(corner);
  const upright = Fn(() => {
    const a = order.x.mul(6.2832), tall = fract(order.y.mul(3.7)).mul(0.4).add(0.72), root = source.add(vec3(cos(a), 0, sin(a)).mul(0.11).mul(order.z)).toVar(), side = normalize(cross(vec3(0, 1, 0), cameraPosition.sub(root)));
    return root.add(side.mul(corner.x).mul(0.34).add(vec3(0, corner.y.mul(tall), 0)).mul(order.z));
  })();
  material.userData.shape = upright; material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(upright, 1)));
  material.fragmentNode = Fn(() => {
    const q = vec2(at.x.mul(1.1).add(luck.mul(3)), at.y.mul(1.5).sub(uTime.mul(1.5))).toVar(), lick = fbm(q).sub(0.5), x = at.x.add(fbm(q.mul(0.6).add(5)).sub(0.5).mul(1.6).mul(at.y));
    const wide = sqrt(max(at.y.add(0.04), 0)).mul(1.55).mul(at.y.oneMinus()), heat = abs(x).div(max(wide, 0.02)).oneMinus().mul(1.15).add(lick.mul(1.5)).sub(at.y.mul(0.35)).toVar();
    Discard(heat.lessThan(0.02));
    return vec4(mix(mix(vec3(0.9, 0.08, 0.01), vec3(2.6, 0.72, 0.08), smoothstep(0.05, 0.45, heat)), vec3(3.4, 2.1, 0.75), smoothstep(0.45, 1, heat)), smoothstep(0.02, 0.30, heat).mul(0.75));
  })();
  material.userData.shared = true; return material;
}
/** Flames of open fires: tongues that lick upwards, white at the root and red at their tips. */
export const createFlames = (places) => drawn('flames', places, squares(places, FLAMES), burning ??= fire());
export function disposeFlames() { burning?.dispose(); burning = null; }
