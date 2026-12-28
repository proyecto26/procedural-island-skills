import * as THREE from 'three';
import { DETAIL_GLSL, details, SHARED } from './detail.js';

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

/** Smoke that rises from chimneys and fires: soft puffs that turn towards the camera, grow, drift with the wind and fade. */
export function createSmoke(places, uTime, atmosphere) {
  const uniforms = { ...details(), ...SHARED, uTime, uSunColor: { value: atmosphere.sunColor }, uSkyTop: { value: atmosphere.top }, uStrength: { value: 1 }, uAmbient: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 source, order; uniform float uTime; varying vec2 vAt; varying float vAge, vLuck;
      void main() {
        float age = fract(uTime * 0.055 + order.x + order.y * 0.013); vAge = age; vLuck = order.y; vAt = position.xy;
        vec3 at = source + vec3(0.8, 0.0, 0.55) * (age * age * 3.4 + sin(uTime * 0.5 + order.y) * 0.16 * age) + vec3(sin(order.y * 3.0) * 0.4 * age, age * 4.6, cos(order.y * 5.0) * 0.4 * age);
        float turn = order.y + uTime * 0.12, size = 0.10 + age * 0.85; vec2 corner = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * size;
        vec4 p = viewMatrix * modelMatrix * vec4(at, 1.0); p.xy += corner; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunColor, uSkyTop; uniform float uStrength, uAmbient, uTime; varying vec2 vAt; varying float vAge, vLuck;
      ${DETAIL_GLSL}
      void main() {
        float body = 1.0 - smoothstep(0.15, 1.0, length(vAt) + (fbm(vAt * 1.6 + vLuck * 3.0 + uTime * 0.05) - 0.5) * 1.5), a = body * smoothstep(0.0, 0.08, vAge) * pow(max(1.0 - vAge, 0.0), 1.6) * 0.42;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.62, 0.62, 0.64) * (uSunColor * uStrength * 0.17 * (0.75 + vAt.y * 0.25) + uSkyTop * uAmbient * 0.75), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return { mesh: drawn('smoke', places, squares(places, PUFFS), material), update() { uniforms.uStrength.value = atmosphere.strength; uniforms.uAmbient.value = atmosphere.ambient; } };
}

/** Flames of open fires: tongues that lick upwards, white at the root and red at their tips. */
export function createFlames(places, uTime) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...details(), ...SHARED, uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 source, order; varying vec2 vAt; varying float vLuck;
      void main() {
        vAt = vec2(position.x, position.y * 0.5 + 0.5); vLuck = order.y; float a = order.x * 6.2832, tall = 0.72 + 0.4 * fract(order.y * 3.7);
        vec3 at = source + vec3(cos(a), 0.0, sin(a)) * 0.11 * order.z, side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - at));
        gl_Position = projectionMatrix * viewMatrix * vec4(at + (side * position.x * 0.34 + vec3(0.0, vAt.y * tall, 0.0)) * order.z, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vAt; varying float vLuck;
      ${DETAIL_GLSL}
      void main() {
        vec2 q = vec2(vAt.x * 1.1 + vLuck * 3.0, vAt.y * 1.5 - uTime * 1.5); float lick = fbm(q) - 0.5, x = vAt.x + (fbm(q * 0.6 + 5.0) - 0.5) * 1.6 * vAt.y;
        float wide = 1.55 * sqrt(max(vAt.y + 0.04, 0.0)) * (1.0 - vAt.y), heat = (1.0 - abs(x) / max(wide, 0.02)) * 1.15 + lick * 1.5 - vAt.y * 0.35;
        if (heat < 0.02) discard;
        gl_FragColor = vec4(mix(mix(vec3(0.9, 0.08, 0.01), vec3(2.6, 0.72, 0.08), smoothstep(0.05, 0.45, heat)), vec3(3.4, 2.1, 0.75), smoothstep(0.45, 1.0, heat)), smoothstep(0.02, 0.30, heat) * 0.75);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return drawn('flames', places, squares(places, FLAMES), material);
}
