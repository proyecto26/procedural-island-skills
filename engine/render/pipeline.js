import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { EBB_GLSL } from '../core/random.js';
import { DETAIL_GLSL, details, SHARED } from './detail.js';
import { AIR_GLSL, airUniforms } from './sky.js';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false }));

const NOISE = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))'; // interleaved gradient noise, Jimenez 2014
const VIEW_GLSL = /* glsl */ `${EBB_GLSL}
  uniform sampler2D tDepth; uniform mat4 uInverse; varying vec2 vUv;
  vec3 at(vec2 uv) { vec4 p = uInverse * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  // The direction of the surface along one screen axis, from whichever neighbour is nearer: the other may lie past an edge.
  vec3 along(vec3 p, vec2 o) { vec3 ahead = at(vUv + o) - p, behind = p - at(vUv - o); return dot(ahead, ahead) < dot(behind, behind) ? ahead : behind; }
  vec3 facing(vec3 p, vec2 texel) { return normalize(cross(along(p, vec2(texel.x, 0.0)), along(p, vec2(0.0, texel.y)))); }`;

/** a: how open each point is to the sky. rgb: the light its surroundings throw on it, so lawns tint walls green. */
const AO = (samples) => /* glsl */ `
  uniform sampler2D tColor; uniform vec2 uTexel; uniform float uScale;
  ${VIEW_GLSL}
  void main() {
    vec3 p = at(vUv);
    if (-p.z > 400.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    vec3 n = facing(p, uTexel), glow = vec3(0.0);
    float spin = ${NOISE} * 6.2831, sum = 0.0;
    // Half of the samples look for creases, the other half for the shade under eaves and crowns.
    for (int i = 0; i < ${samples}; i++) {
      float wide = mod(float(i), 2.0), radius = mix(0.40, 3.4, wide), k = (float(i) + 0.5) / float(${samples}), a = spin + float(i) * 2.39996;
      vec2 step = vec2(cos(a), sin(a)) * sqrt(k) * min(radius * uScale / -p.z, 0.25) * vec2(uTexel.x / uTexel.y, 1.0), uv = vUv + step;
      vec3 v = at(uv) - p; float dist = length(v), above = max(0.0, dot(n, v) / (dist + 1e-4) - 0.10), near = ebb(1.0, 0.0, dist / (radius * 1.4));
      sum += above * near * mix(1.25, 1.0, wide);
      glow += clamp(texture2D(tColor, uv).rgb, 0.0, 3.0) * above * near;
    }
    gl_FragColor = vec4(glow / float(${samples}), clamp(1.0 - 2.1 * sum / float(${samples}), 0.0, 1.0));
  }`;

/** r: how much sunlit mist lies between the camera and each point. g: how far the point is. */
const MIST = (steps) => /* glsl */ `
  uniform sampler2D tSun; uniform mat4 uCamera, uSunView; uniform float uTaken;
  ${VIEW_GLSL}
  ${DETAIL_GLSL}
  void main() {
    vec3 v = at(vUv); float lit = 0.0, far = length(v), whole = -v.z;
    #if ${steps} > 0
      if (uTaken > 0.5) {
        far = min(far, 150.0); vec3 from = uCamera[3].xyz, dir = normalize(mat3(uCamera) * v); float jitter = ${NOISE}, last = 0.0;
        for (int i = 0; i < ${steps}; i++) {
          float end = far * pow((float(i) + 1.0) / float(${steps}), 1.5), t = mix(last, end, jitter); vec3 p = from + dir * t;
          // Mist gathers low and drifts in banks. The sun reaches it only where nothing stands in between.
          float mist = exp(-max(p.y, 0.0) * 0.075) * (0.25 + 1.5 * smoothstep(0.38, 0.72, fbm(p.xz * 0.05 + uClouds.xy * 60.0 + p.y * 0.04)));
          vec3 s = (uSunView * vec4(p, 1.0)).xyz * 0.5 + 0.5; vec2 inside = step(abs(s.xy - 0.5), vec2(0.5));
          lit += mix(1.0, step(s.z - 0.0012, texture2D(tSun, s.xy).r), inside.x * inside.y) * mist * (end - last); last = end;
        }
        lit *= cloudShade(from + dir * far * 0.5);
      }
    #endif
    gl_FragColor = vec4(lit, min(whole, 60000.0), 0.0, 1.0);
  }`;

const BLUR = /* glsl */ `
  uniform sampler2D tMap, tFar; uniform vec2 uStep; varying vec2 vUv;
  void main() {
    vec4 sum = texture2D(tMap, vUv); float own = texture2D(tFar, vUv).g, weight = 1.0;
    for (int i = -3; i <= 3; i++) { if (i == 0) continue;
      vec2 uv = vUv + uStep * float(i); float w = exp(-abs(texture2D(tFar, uv).g - own) * 6.0 / max(1.0, own * 0.08)); sum += texture2D(tMap, uv) * w; weight += w; }
    gl_FragColor = sum / weight;
  }`;

/** The scene without water, with its distance from the camera beside the colour. Water bends and mirrors this. */
const BEHIND = /* glsl */ `
  uniform sampler2D tColor, tDepth; uniform mat4 uInverse; varying vec2 vUv;
  void main() { vec4 p = uInverse * vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2.0 - 1.0, 1.0); gl_FragColor = vec4(clamp(texture2D(tColor, vUv).rgb, 0.0, 1000.0), min(-p.z / p.w, 60000.0)); }`;

/** Adds what the picture of the scene lacks: shade in corners, light thrown between surfaces, up to `lamps` lamps, haze and shafts of sun. */
const LIGHT = (lamps) => /* glsl */ `
  uniform sampler2D tColor, tAO, tMist; uniform mat4 uCamera; uniform vec4 uLamps[${lamps}]; uniform int uLit; uniform vec2 uTexel; uniform float uDensity, uShafts, uStrength, uNight, uInside;
  ${VIEW_GLSL}
  ${AIR_GLSL}
  void main() {
    vec4 seen = texture2D(tColor, vUv); vec3 c = clamp(seen.rgb, 0.0, 1000.0); float z = texture2D(tDepth, vUv).r, thin = clamp(2.0 - 2.0 * seen.a, 0.0, 1.0);
    vec3 v = at(vUv), eye = uCamera[3].xyz, dir = normalize(mat3(uCamera) * v), world = eye + mat3(uCamera) * v; float dist = length(v);
    if (z < 1.0) {
      vec4 around = texture2D(tAO, vUv); float ao = around.a, bright = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec3 hue = c / (max(c.r, max(c.g, c.b)) + mix(0.05, 0.012, thin));
      // Corners go dark towards a purplish brown. Points in full sun lose less, for the sun reaches them all the same.
      c *= mix(mix(vec3(ao), vec3(1.0), vec3(0.17, 0.07, 0.05) * (1.0 - ao)), vec3(1.0), smoothstep(0.35, 1.6, bright) * 0.5);
      c += around.rgb * hue * 1.15;
      // Surfaces in rooms have an alpha of 2. They have lamps of their own, and walls between them and these.
      if (uNight > 0.1 && seen.a < 1.5) {
        vec3 n = mat3(uCamera) * facing(v, uTexel);
        for (int i = 0; i < ${lamps}; i++) { if (i >= uLit) break; vec3 to = uLamps[i].xyz - world; float d2 = dot(to, to), reach = uLamps[i].w; if (d2 > reach * reach * 4.0) continue;
          float fall = 1.0 / (1.0 + d2 * 0.55) * ebb(4.0, 0.6, d2 / (reach * reach)); c += (hue * 0.75 + 0.05) * vec3(1.0, 0.56, 0.22) * 2.6 * uNight * fall * mix(max(dot(n, to) / sqrt(d2 + 0.01) * 0.68 + 0.32, 0.0), 0.5, thin); }
      }
    }
    vec3 level = normalize(vec3(dir.x, max(dir.y, 0.0) * 0.4, dir.z));
    if (z < 1.0) c = mix(c, air(level), 1.0 - exp(-dist * uDensity * (0.25 + 0.75 * exp(-max(world.y, 0.0) * 0.012))));
    float toward = pow(max(dot(dir, uSunDir) * 0.5 + 0.5, 0.0), 7.0);
    c += uSunColor * texture2D(tMist, vUv).r * uShafts * uStrength * (0.12 + toward * 0.95);
    // A halo around each lamp: the light it leaves in the air on the way to the eye. The walls of a room are in front of all of it.
    if (uNight > 0.1 && (seen.a < 1.5 || uInside < 0.5)) for (int i = 0; i < ${lamps}; i++) { if (i >= uLit) break; vec3 to = uLamps[i].xyz - eye; float t = clamp(dot(to, dir), 0.0, dist); vec3 gap = to - dir * t; c += vec3(1.0, 0.55, 0.22) * 0.045 * uNight / (0.05 + dot(gap, gap) * 1.6) * ebb(9.0, 0.0, length(gap)) * smoothstep(0.0, 4.0, t) * step(length(to) - 0.6, dist); }
    // One broken pixel is a dot that nobody sees. Bloom would spread it over blocks of the picture.
    gl_FragColor = vec4(clamp(c, 0.0, 1000.0), 1.0);
  }`;

const FINAL = /* glsl */ `${EBB_GLSL}
  uniform sampler2D tMap, tMist; uniform float uFocus, uBlur, uNight, uInside; uniform vec2 uTexel; varying vec2 vUv;
  float coc(float d) { return clamp(abs(d - uFocus) / d - 0.18, 0.0, 1.0) * uBlur; }
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb; float depth = texture2D(tMist, vUv).g, size = coc(depth);
    if (uBlur > 0.0) { float w = 1.0;
      for (int i = 1; i < 28; i++) { float a = float(i) * 2.39996, r = sqrt(float(i) / 28.0) * uBlur; vec2 q = vUv + vec2(cos(a), sin(a)) * r * uTexel;
        float d = texture2D(tMist, q).g, s = d < depth ? coc(d) : min(coc(d), size), k = smoothstep(r - 1.0, r + 1.0, s); c += texture2D(tMap, q).rgb * k; w += k; }
      c /= w; }
    // A touch of sharpening where the picture is in focus.
    if (size < 0.5) { vec3 soft = (texture2D(tMap, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tMap, vUv - vec2(uTexel.x, 0.0)).rgb + texture2D(tMap, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tMap, vUv - vec2(0.0, uTexel.y)).rgb) * 0.25; c = max(c + clamp((c - soft) * 0.45, -c * 0.25, c * 0.25), 0.0); }
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    vec3 g = gl_FragColor.rgb; float luma = dot(g, vec3(0.2126, 0.7152, 0.0722));
    // More contrast and colour than AgX leaves, cool in the shadows and warm in the lights. Less contrast after dark, or the shadows would be black.
    g = mix(vec3(luma), g, 1.2); g = pow(max(g, 0.0), vec3(mix(1.54, 1.32, uNight))) * mix(1.92, 1.62, uNight);
    // Eyes that are used to the dark see deep blue in it, not black.
    g += vec3(0.0022, 0.0036, 0.0085) * uNight * (1.0 - uInside) * ebb(0.3, 0.0, luma);
    g *= mix(vec3(0.95, 0.985, 1.07), vec3(1.065, 1.0, 0.895), smoothstep(0.02, 0.42, luma));
    // The brightest tones bend towards white instead of being cut off there.
    vec3 over = clamp(g - 0.8, 0.0, 0.4); g = min(g, 0.8) + over - over * over * 1.25;
    vec2 e = vUv - 0.5; g *= 1.0 - dot(e, e) * 0.42;
    gl_FragColor.rgb = g;
    #include <colorspace_fragment>
    // Half a step of noise hides the bands of an 8-bit sky (interleaved gradient noise, Jimenez 2014).
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }`;

export const QUALITY = {
  low: { pixelRatio: 1, samples: 0, ao: 6, mirror: 0, mist: 0, bloom: false, blur: 0, shadow: 1024, lamps: 8 },
  medium: { pixelRatio: 1.25, samples: 2, ao: 10, mirror: 14, mist: 10, bloom: true, blur: 0, shadow: 2048, lamps: 16 },
  high: { pixelRatio: 1.5, samples: 4, ao: 16, mirror: 20, mist: 18, bloom: true, blur: 6, shadow: 4096, lamps: 24 },
};

/** Draws a scene in HDR, then adds occlusion, haze, bloom, depth of field, AgX tone mapping and grading. */
export function createPipeline(renderer, { atmosphere, quality = 'high' }) {
  const q = QUALITY[quality];
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  const half = { type: THREE.HalfFloatType }, plain = { ...half, depthBuffer: false };
  const scene = new THREE.WebGLRenderTarget(1, 1, { ...half, samples: q.samples, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const lit = new THREE.WebGLRenderTarget(1, 1, plain), behind = lit.clone(), surface = new THREE.Scene();
  const [aoA, aoB, mistA, mistB] = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(1, 1, plain));
  // What the sun sees of the world. It is taken once and again when the sun has moved: trees sway, but shafts hardly do. What swims about, marked `userData.moves`, is left out.
  const sunSize = q.mist ? q.shadow / 2 : 1, sunSees = new THREE.WebGLRenderTarget(sunSize, sunSize, { depthTexture: new THREE.DepthTexture(sunSize, sunSize, THREE.UnsignedIntType) });
  const sunEye = new THREE.OrthographicCamera(), sunView = new THREE.Matrix4(), takenFrom = new THREE.Vector3(), flat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  const texel = new THREE.Vector2(), aoTexel = new THREE.Vector2(), eye = new THREE.Vector3(), cleared = new THREE.Color();
  const lamps = { value: Array.from({ length: q.lamps }, () => new THREE.Vector4()) }, burning = { value: 0 }, sight = new THREE.Frustum(), look = new THREE.Matrix4(), glow = new THREE.Sphere();
  const inverse = { value: null }, cameraAt = { value: null }, depth = { value: scene.depthTexture }, color = { value: scene.texture }, far = { value: mistA.texture }, taken = { value: 0 }, strength = { value: 1 };
  const copy = pass({ tColor: color, tDepth: depth, uInverse: inverse }, BEHIND);
  const ao = pass({ tColor: color, tDepth: depth, uInverse: inverse, uTexel: { value: aoTexel }, uScale: { value: 1 } }, AO(q.ao));
  const mist = pass({ ...details(), ...SHARED, tSun: { value: sunSees.depthTexture }, tDepth: depth, uInverse: inverse, uCamera: cameraAt, uSunView: { value: sunView }, uTaken: taken }, MIST(q.mist));
  const blur = pass({ tMap: { value: null }, tFar: far, uStep: { value: new THREE.Vector2() } }, BLUR);
  const light = pass({ ...airUniforms(atmosphere), uNight: SHARED.uNight, uInside: SHARED.uInside, tColor: color, tDepth: depth, tAO: { value: aoA.texture }, tMist: far, uInverse: inverse, uCamera: cameraAt, uLamps: lamps, uLit: burning, uTexel: { value: texel }, uStrength: strength, uDensity: { value: 0.00075 }, uShafts: { value: 0.0008 } }, LIGHT(q.lamps));
  const final = pass({ uNight: SHARED.uNight, uInside: SHARED.uInside, tMap: { value: lit.texture }, tMist: far, uFocus: { value: 20 }, uBlur: { value: q.blur }, uTexel: { value: texel } }, FINAL);
  const bloom = q.bloom && new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.6, 1.0);
  const draw = (quad, target) => { renderer.setRenderTarget(target); quad.render(renderer); };
  let place = null;

  function takeSun() {
    const { root, radius, center } = place, hidden = [], dressed = [], { x, y, z } = atmosphere.sunDirection;
    Object.assign(sunEye, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: radius * 4 });
    sunEye.position.set(center.x + x * radius * 2, center.y + y * radius * 2, center.z + z * radius * 2); sunEye.lookAt(center.x, center.y, center.z); sunEye.updateProjectionMatrix(); sunEye.updateMatrixWorld();
    try {
      root.traverse((o) => { if (!o.isMesh) return; if (o.castShadow && !o.userData.moves) { dressed.push([o, o.material]); o.material = o.customDepthMaterial ?? flat; } else if (o.visible) { hidden.push(o); o.visible = false; } });
      renderer.setRenderTarget(sunSees); renderer.clear(); renderer.render(root, sunEye);
    } finally {
      for (const [o, material] of dressed) o.material = material;
      for (const o of hidden) o.visible = true;
    }
    sunView.multiplyMatrices(sunEye.projectionMatrix, sunEye.matrixWorldInverse); takenFrom.copy(atmosphere.sunDirection); taken.value = 1;
  }
  /** The lamps whose light reaches into the picture, nearest first. If there are too many the last ones fade, so that none goes out suddenly. */
  function pickLamps(camera) {
    const near = []; eye.setFromMatrixPosition(camera.matrixWorld); sight.setFromProjectionMatrix(look.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // A lamp lights surfaces up to twice its reach away, and the air for 9 m.
    for (const l of place?.lights ?? []) { glow.center.set(l.x, l.y, l.z); glow.radius = Math.max(l.reach * 2, 9); if (sight.intersectsSphere(glow)) near.push([eye.distanceTo(glow.center), l]); }
    near.sort((a, b) => a[0] - b[0]); const last = near[q.lamps]?.[0] ?? Infinity; burning.value = Math.min(near.length, q.lamps);
    for (let i = 0; i < burning.value; i++) { const [d, l] = near[i]; lamps.value[i].set(l.x, l.y, l.z, l.reach * THREE.MathUtils.smoothstep(last, d, d * 1.25 + 1)); }
  }
  return {
    quality: q,
    uniforms: { density: light.material.uniforms.uDensity, shafts: light.material.uniforms.uShafts, focus: final.material.uniforms.uFocus, blur: final.material.uniforms.uBlur },
    /** Optional. root: what casts shafts of light, within `radius` metres of `center`. lights: { x, y, z, reach }, lit after dark. */
    setWorld(world) { place = world && { radius: 100, center: { x: 0, y: 0, z: 0 }, lights: [], ...world }; taken.value = 0; },
    setSize(width, height) {
      renderer.setSize(width, height);
      const k = renderer.getPixelRatio(), W = Math.floor(width * k), H = Math.floor(height * k);
      for (const t of [scene, lit, behind]) t.setSize(W, H);
      for (const t of [aoA, aoB, mistA, mistB]) t.setSize(W >> 1, H >> 1);
      bloom && bloom.setSize(W, H);
      texel.set(1 / W, 1 / H); aoTexel.set(2 / W, 2 / H);
    },
    dispose() {
      for (const t of [scene, lit, behind, aoA, aoB, mistA, mistB, sunSees]) t.dispose();
      scene.depthTexture.dispose(); sunSees.depthTexture.dispose(); flat.dispose();
      for (const quad of [copy, ao, mist, blur, light, final]) { quad.material.dispose(); quad.dispose(); }
      if (bloom) { bloom.dispose(); bloom.materialHighPassFilter?.dispose(); } // three's own dispose forgets this one
    },
    /** `water` is optional: the object from createWater, drawn over the scene once the scene is known. */
    render(world, camera, water) {
      inverse.value = camera.projectionMatrixInverse; cameraAt.value = camera.matrixWorld; strength.value = atmosphere.strength;
      ao.material.uniforms.uScale.value = camera.projectionMatrix.elements[5] / 2;
      const clear = renderer.autoClear, alpha = renderer.getClearAlpha(); renderer.getClearColor(cleared); renderer.autoClear = false;
      // Whatever happens on the way, the renderer and the shared switches are left as they were found.
      try { passes(world, camera, water); } finally { renderer.autoClear = clear; renderer.setClearColor(cleared, alpha); SHARED.uThin.value = 0; renderer.setRenderTarget(null); }
    },
  };

  function passes(world, camera, water) {
    if (place && q.mist && (!taken.value || takenFrom.dot(atmosphere.sunDirection) < 0.99995)) takeSun();
    SHARED.uThin.value = 1; renderer.setRenderTarget(scene); renderer.clear(); renderer.render(world, camera); SHARED.uThin.value = 0;
    if (water) {
      if (water.group.parent !== surface) { surface.clear(); surface.add(water.group); }
      draw(copy, behind); water.setBehind(behind.texture, behind.width, behind.height, q.mirror, { depth: sunSees.depthTexture, view: sunView, taken: taken.value });
      renderer.setRenderTarget(scene); renderer.render(surface, camera);
    }
    if (atmosphere.night > 0.05) pickLamps(camera);
    draw(ao, aoA); draw(mist, mistA);
    for (const [from, to, x, y] of [[aoA, aoB, 1, 0], [aoB, aoA, 0, 1], ...(q.mist ? [[mistA, mistB, 1, 0], [mistB, mistA, 0, 1]] : [])]) { far.value = to === mistA ? mistB.texture : mistA.texture; blur.material.uniforms.tMap.value = from.texture; blur.material.uniforms.uStep.value.set(x * aoTexel.x, y * aoTexel.y); draw(blur, to); }
    far.value = mistA.texture;
    draw(light, lit);
    bloom && bloom.render(renderer, null, lit, 0, false);
    draw(final, null);
  }
}
