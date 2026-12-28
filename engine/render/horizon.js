import * as THREE from 'three';
import { createNoise, stream } from '../core/random.js';
import { erode, Heightfield } from '../world/terrain.js';
import { DETAIL_GLSL, details, SHARED } from './detail.js';
import { AIR_GLSL, airUniforms } from './sky.js';

/** A mountain on its own island, worn down by the same rain as the worlds. One metre here is one thousandth of its width. */
function mountain(seed, { peaks, sharp }) {
  const field = new Heightfield(400, 128), r = stream(seed, 'peak'), { noise, fbm } = createNoise(seed), n = field.resolution;
  const tops = Array.from({ length: peaks }, (_, i) => ({ x: r.around(95) * Math.min(1, i), z: r.around(70) * Math.min(1, i), h: i ? r.range(0.45, 0.85) : 1, w: r.range(105, 150) }));
  const ridge = (x, z) => { let sum = 0, amp = 0.55, keep = 1; for (let o = 0; o < 5; o++) { const v = (1 - Math.abs(noise(x, z))) ** 2 * keep; sum += v * amp; keep = Math.min(1, v * 1.6); x = x * 2.1 + 9.2; z = z * 2.1 - 5.7; amp *= 0.5; } return sum; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = field.world(i), z = field.world(j), wx = x + fbm(x * 0.013, z * 0.013) * 46, wz = z + fbm(x * 0.013 + 40, z * 0.013) * 46;
    let y = 0; for (const t of tops) y = Math.max(y, t.h * Math.max(0, 1 - Math.hypot(wx - t.x, wz - t.z) / t.w) ** sharp);
    field.heights[j * n + i] = y * (70 + ridge(x * 0.014, z * 0.014) * 95) + (Math.hypot(wx, wz * 1.15) < 172 ? 3 + fbm(x * 0.03, z * 0.03) * 7 : -12);
  }
  erode(field, stream(seed, 'rain'), 16000);
  // The full mountain, one with a quarter of its triangles for the far range, and one with a sixteenth for islets.
  return [1, 2, 4].map((step) => {
    const position = [], index = [], m = (n - 1) / step + 1, h = (i, j) => field.heights[j * step * n + i * step];
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) position.push(field.world(i * step) / 400, h(i, j) / 165, field.world(j * step) / 400);
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; if (Math.max(h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1)) > -6) index.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index); g.computeVertexNormals(); g.userData.shared = true;
    return g;
  });
}
const SHAPES = [{ peaks: 3, sharp: 1.15 }, { peaks: 2, sharp: 1.5 }, { peaks: 4, sharp: 0.85 }];
let shapes;
export function disposeHorizon() { for (const g of shapes ?? []) g.dispose(); shapes = undefined; }

/** Distant ranges and small islands, so that a world has something behind it. Only scenery: nobody can get there. */
export function createHorizon(atmosphere, seed = 1) {
  shapes ??= SHAPES.flatMap((s, i) => mountain(101 + i * 7, s));
  const material = new THREE.ShaderMaterial({
    uniforms: { ...details(), ...SHARED, ...airUniforms(atmosphere), uStrength: { value: 1 }, uAmbient: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld, vNormal2; varying vec2 vUv2; varying float vTall;
      void main() {
        mat3 turn = mat3(instanceMatrix); vec3 size = vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
        vNormal2 = turn * (normal / size); vTall = sqrt(size.y); vUv2 = position.xz * sqrt(size.x) * 0.03;
        vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vWorld = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uStrength, uAmbient; varying vec3 vWorld, vNormal2; varying vec2 vUv2; varying float vTall;
      ${DETAIL_GLSL}
      ${AIR_GLSL}
      void main() {
        vec3 n = normalize(vNormal2); float broad = fbm(vUv2), fine = fbm(vUv2 * 5.0 + 3.0), up = vWorld.y / vTall, y = vWorld.y;
        vec3 rock = mix(vec3(0.13, 0.12, 0.12), vec3(0.30, 0.27, 0.24), fbm(vec2(up * 26.0 + broad * 5.0, 3.0)) * 0.7 + fine * 0.3);
        vec3 woods = mix(vec3(0.030, 0.055, 0.026), vec3(0.085, 0.115, 0.042), fine * 0.7 + broad * 0.3);
        float green = smoothstep(0.60, 0.82, n.y + (fine - 0.5) * 0.5) * ebb(0.62, 0.40, up * smoothstep(30.0, 110.0, vTall) + (broad - 0.5) * 0.4);
        float snow = smoothstep(0.45, 0.68, up + (broad - 0.5) * 0.44 + (n.y - 0.72) * 0.5) * smoothstep(0.42, 0.66, n.y + (fine - 0.5) * 0.3) * smoothstep(60.0, 130.0, vTall);
        vec3 c = mix(rock, woods, green); c = mix(c, vec3(0.80, 0.84, 0.90), snow);
        c = mix(vec3(0.42, 0.35, 0.25), c, smoothstep(0.6, 2.4, y + (fine - 0.5) * 2.0));
        float direct = max(dot(n, uSunDir), 0.0) * cloudShade(vWorld);
        vec3 light = uSunColor * uStrength * direct * 0.32 + mix(uGlow * 0.35, uSkyTop, n.y * 0.5 + 0.5) * uAmbient * 0.8;
        gl_FragColor = vec4(c * light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const r = stream(seed, 'horizon'), spots = shapes.map(() => []), open = r.range(0, 6.283), at = new THREE.Object3D();
  const put = (detail, angle, far, wide, tall) => { const shape = r.int(0, SHAPES.length - 1) * 3 + detail; at.position.set(Math.cos(angle) * far, -0.5, Math.sin(angle) * far); at.rotation.y = r.range(0, 6.283); at.scale.set(wide, tall, wide * r.range(0.75, 1.1)); at.updateMatrix(); spots[shape].push(at.matrix.clone()); };
  // Two ranges, one behind the other, that leave part of the sea open; and a few low islands nearer by.
  for (let i = 0; i < 9; i++) { const a = open + 0.55 + (i / 9) * 5.2 + r.around(0.2); put(0, a, r.range(900, 1250), r.range(560, 820), r.range(120, 215)); }
  for (let i = 0; i < 8; i++) { const a = open + 0.25 + (i / 8) * 5.8 + r.around(0.25); put(1, a, r.range(1700, 2300), r.range(900, 1300), r.range(210, 330)); }
  for (let i = 0; i < 6; i++) put(2, open + (i / 6) * 6.283 + r.around(0.4), r.range(330, 560), r.range(50, 120), r.range(9, 24));
  const group = new THREE.Group(); group.name = 'horizon';
  shapes.forEach((g, i) => { if (!spots[i].length) return; const mesh = new THREE.InstancedMesh(g, material, spots[i].length); spots[i].forEach((m, k) => mesh.setMatrixAt(k, m)); mesh.frustumCulled = false; mesh.name = 'horizon'; mesh.renderOrder = 2; group.add(mesh); });
  return { group, update() { material.uniforms.uStrength.value = atmosphere.strength; material.uniforms.uAmbient.value = atmosphere.ambient; }, dispose() { group.removeFromParent(); for (const m of group.children) m.dispose(); material.dispose(); } };
}
