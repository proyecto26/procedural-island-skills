import * as THREE from 'three/webgpu';
import { abs, agxToneMapping, clamp, Continue, cos, cross, dot, exp, float, Fn, fract, getViewPosition, If, int, interleavedGradientNoise, length, Loop, max, min, mix, normalize, positionGeometry, pow, screenCoordinate, screenUV, select, sin, smoothstep, sqrt, sRGBTransferOETF, step, sub, texture, toneMappingExposure, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { bloom as bloomOf } from 'three/addons/tsl/display/BloomNode.js';
import { cloudShade, fbm, shared, SHARED } from './detail.js';
import { ebb } from './noise.js';
import { borrow, take } from './renderer.js';
import { air, airUniforms } from './sky.js';

// One triangle over the whole picture. Draw it with `renderer.render`: `QuadMesh.render` swaps the vertex shader while it draws, so what `prepare` compiles would not be what is drawn.
const pass = (fragmentNode) => new THREE.QuadMesh(Object.assign(new THREE.NodeMaterial(), { vertexNode: vec4(positionGeometry.xy, 0, 1), fragmentNode, depthTest: false, depthWrite: false, fog: false }));
const luminance = (c) => dot(c, vec3(0.2126, 0.7152, 0.0722));
// What the pipeline draws has one size only. Saying so lets a pass read it inside an `If`, where a graphics card cannot tell which size it needs.
const read = (map, p) => texture(map, p).level(0);

// In these passes `screenUV` is the place in the picture, from the top left corner.
/** What the depth of the picture tells: where each point is, seen from the camera, and which way its surface faces. */
function sightOf(depth, inverse) {
  // Not an Fn with a layout: in one of those three.js 0.188 forgets to ask WebGPU for the size of a depth texture, and reads its first point.
  const at = (p) => getViewPosition(p, read(depth, p).r, inverse);
  // The direction of the surface along one screen axis, from whichever neighbour is nearer: the other may lie past an edge.
  const along = (p, o) => { const ahead = at(screenUV.add(o)).sub(p).toVar(), behind = p.sub(at(screenUV.sub(o))).toVar(); return select(dot(ahead, ahead).lessThan(dot(behind, behind)), ahead, behind); };
  return { at, facing: (p, texel) => normalize(cross(along(p, vec2(texel.x, 0)), along(p, vec2(0, texel.y.negate())))) };
}

/** a: how open each point is to the sky. rgb: the light its surroundings throw on it, so lawns tint walls green. */
const AO = (samples, { at, facing }, { color, texel, scale }) => Fn(() => {
  const p = at(screenUV).toVar(), open = vec4(0, 0, 0, 1).toVar();
  If(p.z.greaterThan(-400), () => {
    const n = facing(p, texel).toVar(), glow = vec3(0).toVar(), sum = float(0).toVar(), spin = interleavedGradientNoise(screenCoordinate).mul(6.2831).toVar();
    // Each depth stands for a whole pixel, so a point can lie this far off its surface. Uncounted, it draws dark bands on a calm sea.
    const unsure = p.z.mul(texel.y).div(scale).mul(0.5).toVar();
    // Half of the samples look for creases, the other half for the shade under eaves and crowns.
    Loop(samples, ({ i }) => {
      const k = float(i).toVar(), wide = k.mod(2).toVar(), radius = mix(0.40, 3.4, wide).toVar(), a = k.mul(2.39996).add(spin).toVar();
      const q = screenUV.add(vec2(cos(a), sin(a)).mul(sqrt(k.add(0.5).div(samples))).mul(min(radius.mul(scale).div(p.z.negate()), 0.25)).mul(vec2(texel.x.div(texel.y), 1))).toVar();
      const v = at(q).sub(p).toVar(), dist = length(v).toVar(), shade = max(dot(n, v).add(unsure).div(dist.add(1e-4)).sub(0.10), 0).mul(ebb(1, 0, dist.div(radius.mul(1.4)))).toVar();
      sum.addAssign(shade.mul(mix(1.25, 1, wide))); glow.addAssign(clamp(read(color, q).rgb, 0, 3).mul(shade));
    });
    open.assign(vec4(glow.div(samples), clamp(sum.mul(2.1 / samples).oneMinus(), 0, 1)));
  });
  return open;
})();

/** r: how much sunlit mist lies between the camera and each point. g: how far the point is. */
const MIST = (steps, { at }, { camera, eye, sun: { depth, view, taken, reached: open } }) => Fn(() => {
  const v = at(screenUV).toVar(), lit = float(0).toVar();
  if (steps) If(taken.greaterThan(0.5), () => {
    const far = min(length(v), 150).toVar(), dir = camera.mul(vec4(normalize(v), 0)).xyz.toVar(), jitter = interleavedGradientNoise(screenCoordinate).toVar(), last = float(0).toVar();
    Loop(steps, ({ i }) => {
      const end = far.mul(pow(float(i).add(1).div(steps), 1.5)).toVar(), p = eye.add(dir.mul(mix(last, end, jitter))).toVar();
      // Mist gathers low and drifts in banks. The sun reaches it only where nothing stands in between.
      const mist = exp(max(p.y, 0).mul(-0.075)).mul(smoothstep(0.38, 0.72, fbm(p.xz.mul(0.05).add(SHARED.uClouds.xy.mul(60)).add(p.y.mul(0.04)))).mul(1.5).add(0.25));
      const seen = () => { const s = view.mul(vec4(p, 1)).xyz.toVar(), inside = step(abs(s.xy.sub(0.5)), vec2(0.5)), reached = step(s.z.sub(0.0012), read(depth, s.xy).r); return mix(1, reached, inside.x.mul(inside.y)); };
      lit.addAssign((open ? open(p) : seen()).mul(mist).mul(end.sub(last))); last.assign(end);
    });
    lit.mulAssign(cloudShade(eye.add(dir.mul(far.mul(0.5)))));
  });
  return vec4(lit, min(v.z.negate(), 60000), 0, 1);
})();

/** Softens a picture along one axis, but not across the edges of things. */
const BLUR = (map, far, away) => Fn(() => {
  const sum = read(map, screenUV).toVar(), own = read(far, screenUV).g.toVar(), weight = float(1).toVar();
  for (const i of [-3, -2, -1, 1, 2, 3]) { const q = screenUV.add(away.mul(i)).toVar(), w = exp(abs(read(far, q).g.sub(own)).mul(-6).div(max(own.mul(0.08), 1))).toVar(); sum.addAssign(read(map, q).mul(w)); weight.addAssign(w); }
  return sum.div(weight);
})();

/** The scene without water, with its distance from the camera beside the colour. Water bends and mirrors this. */
const BEHIND = ({ at }, { color }) => vec4(clamp(read(color, screenUV).rgb, 0, 1000), min(at(screenUV).z.negate(), 60000));

/**
 * Adds what the picture of the scene lacks: shade in corners, light thrown between surfaces, up to `lamps` lamps, haze and shafts of sun.
 * The alpha of `color` tells what a thing is: 0.5 for blades, 2 for the inside of a room. A renderer that keeps no alpha gives `mark`, a picture with half of that in its red.
 */
const LIGHT = ({ at, facing }, sky, { color, depth, open, mist, camera, eye, texel, lamps, burning, strength, density, shafts, mark }) => Fn(() => {
  // A smoothed pixel on the horizon holds sea and sky, but its depth may be that of the sky alone. Without the haze of what lies under it, it would be a dark line.
  const spot = select(read(depth, screenUV).r.lessThan(1), screenUV, screenUV.add(vec2(0, texel.y))).toVar(), solid = read(depth, spot).r.lessThan(1).toVar(), v = at(spot).toVar();
  const { uNight, uInside } = SHARED, seen = read(color, screenUV).toVar(), c = clamp(seen.rgb, 0, 1000).toVar(), kind = (mark ? read(mark, screenUV).r.mul(2) : seen.a).toVar(), thin = clamp(sub(2, kind.mul(2)), 0, 1).toVar();
  const dir = camera.mul(vec4(normalize(v), 0)).xyz.toVar(), place = camera.mul(vec4(v, 1)).xyz.toVar(), dist = length(v).toVar();
  If(solid, () => {
    const around = read(open, screenUV).toVar(), ao = around.a, hue = c.div(max(c.r, max(c.g, c.b)).add(mix(0.05, 0.012, thin))).toVar();
    // Corners go dark towards a purplish brown. Points in full sun lose less, for the sun reaches them all the same.
    c.mulAssign(mix(mix(vec3(ao), vec3(1), vec3(0.17, 0.07, 0.05).mul(ao.oneMinus())), vec3(1), smoothstep(0.35, 1.6, luminance(c)).mul(0.5)));
    c.addAssign(around.rgb.mul(hue).mul(1.15));
    // Surfaces in rooms have an alpha of 2. They have lamps of their own, and walls between them and these.
    If(uNight.greaterThan(0.1).and(kind.lessThan(1.5)), () => {
      const n = camera.mul(vec4(facing(v, texel), 0)).xyz.toVar();
      Loop({ start: int(0), end: burning, type: 'int', condition: '<' }, ({ i }) => {
        const lamp = lamps.element(i).toVar(), to = lamp.xyz.sub(place).toVar(), d2 = dot(to, to).toVar(), reach2 = lamp.w.mul(lamp.w).toVar();
        If(d2.greaterThan(reach2.mul(4)), () => { Continue(); });
        const fall = ebb(4, 0.6, d2.div(reach2)).div(d2.mul(0.55).add(1));
        c.addAssign(hue.mul(0.75).add(0.05).mul(vec3(1, 0.56, 0.22)).mul(uNight.mul(2.6)).mul(fall).mul(mix(max(dot(n, to).div(sqrt(d2.add(0.01))).mul(0.68).add(0.32), 0), 0.5, thin)));
      });
    });
    const level = normalize(vec3(dir.x, max(dir.y, 0).mul(0.4), dir.z)).toVar();
    c.assign(mix(c, air(sky, level), exp(dist.mul(density).mul(exp(max(place.y, 0).mul(-0.012)).mul(0.75).add(0.25)).negate()).oneMinus()));
  });
  const toward = pow(max(dot(dir, sky.uSunDir).mul(0.5).add(0.5), 0), 7);
  c.addAssign(sky.uSunColor.mul(read(mist, screenUV).r).mul(shafts).mul(strength).mul(toward.mul(0.95).add(0.12)));
  // A halo around each lamp: the light it leaves in the air on the way to the eye. The walls of a room are in front of all of it.
  If(uNight.greaterThan(0.1).and(kind.lessThan(1.5).or(uInside.lessThan(0.5))), () => {
    Loop({ start: int(0), end: burning, type: 'int', condition: '<' }, ({ i }) => {
      const to = lamps.element(i).xyz.sub(eye).toVar(), t = clamp(dot(to, dir), 0, dist).toVar(), gap = to.sub(dir.mul(t)).toVar();
      c.addAssign(vec3(1, 0.55, 0.22).mul(uNight.mul(0.045)).div(dot(gap, gap).mul(1.6).add(0.05)).mul(ebb(9, 0, length(gap))).mul(smoothstep(0, 4, t)).mul(step(length(to).sub(0.6), dist)));
    });
  });
  // One broken pixel is a dot that nobody sees. Bloom would spread it over blocks of the picture.
  return vec4(clamp(c, 0, 1000), 1);
})();

/** Depth of field, bloom, a touch of sharpening, tone mapping and grading. */
const FINAL = ({ map, mist, glow, focus, blur, texel, exposure = toneMappingExposure }) => Fn(() => {
  const { uNight, uInside } = SHARED, coc = (d) => clamp(abs(d.sub(focus)).div(d).sub(0.18), 0, 1).mul(blur);
  const c = read(map, screenUV).rgb.toVar(), depth = read(mist, screenUV).g.toVar(), size = coc(depth).toVar();
  If(blur.greaterThan(0), () => {
    const w = float(1).toVar();
    Loop({ start: 1, end: 28 }, ({ i }) => {
      const k = float(i).toVar(), a = k.mul(2.39996).toVar(), r = sqrt(k.div(28)).mul(blur).toVar(), q = screenUV.add(vec2(cos(a), sin(a)).mul(r).mul(texel)).toVar();
      const d = read(mist, q).g.toVar(), own = coc(d).toVar(), share = smoothstep(r.sub(1), r.add(1), select(d.lessThan(depth), own, min(own, size))).toVar();
      c.addAssign(read(map, q).rgb.mul(share)); w.addAssign(share);
    });
    c.divAssign(w);
  });
  // A touch of sharpening where the picture is in focus.
  If(size.lessThan(0.5), () => {
    const near = (x, y) => read(map, screenUV.add(vec2(texel.x.mul(x), texel.y.mul(y)))).rgb, soft = near(1, 0).add(near(-1, 0)).add(near(0, 1)).add(near(0, -1)).mul(0.25);
    c.assign(max(c.add(clamp(c.sub(soft).mul(0.45), c.mul(-0.25), c.mul(0.25))), 0));
  });
  if (glow) c.addAssign(glow.rgb);
  const g = agxToneMapping(c, exposure).toVar(), luma = luminance(g).toVar();
  // More contrast and colour than AgX leaves, cool in the shadows and warm in the lights. Less contrast after dark, or the shadows would be black.
  g.assign(pow(max(mix(vec3(luma), g, 1.2), 0), vec3(mix(1.54, 1.32, uNight))).mul(mix(1.92, 1.62, uNight)));
  // Eyes that are used to the dark see deep blue in it, not black.
  g.addAssign(vec3(0.0022, 0.0036, 0.0085).mul(uNight).mul(uInside.oneMinus()).mul(ebb(0.3, 0, luma)));
  g.mulAssign(mix(vec3(0.95, 0.985, 1.07), vec3(1.065, 1, 0.895), smoothstep(0.02, 0.42, luma)));
  // The brightest tones bend towards white instead of being cut off there.
  const over = clamp(g.sub(0.8), 0, 0.4).toVar(); g.assign(min(g, 0.8).add(over).sub(over.mul(over).mul(1.25)));
  const e = screenUV.sub(0.5); g.mulAssign(dot(e, e).mul(0.42).oneMinus());
  // Half a step of noise hides the bands of an 8-bit sky.
  return vec4(sRGBTransferOETF(g).add(interleavedGradientNoise(screenCoordinate).sub(0.5).div(255)), 1);
})();

/** The passes themselves, for a renderer that has pictures and shadows of its own. `sun` in MIST may then be { taken, reached }: a function that gives 1 where the sun reaches a place. */
export const PASSES = { sightOf, AO, MIST, BLUR, LIGHT, FINAL };

export const QUALITY = {
  low: { pixelRatio: 1, samples: 0, ao: 6, mirror: 0, mist: 0, bloom: false, blur: 0, shadow: 1024, lamps: 8 },
  medium: { pixelRatio: 1.25, samples: 4, ao: 10, mirror: 14, mist: 10, bloom: true, blur: 0, shadow: 2048, lamps: 16 },
  high: { pixelRatio: 1.5, samples: 4, ao: 16, mirror: 20, mist: 18, bloom: true, blur: 6, shadow: 4096, lamps: 24 },
};

const eye = new THREE.Vector3(), sight = new THREE.Frustum(), look = new THREE.Matrix4(), glow = new THREE.Sphere();
/** The lamps whose light reaches into the picture, nearest first, each as [x, y, z, reach]. If there are more than `most` the last ones fade, so that none goes out suddenly. */
export function lampsInSight(lights, camera, most) {
  const near = []; eye.setFromMatrixPosition(camera.matrixWorld); sight.setFromProjectionMatrix(look.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  // A lamp lights surfaces up to twice its reach away, and the air for 9 m.
  for (const l of lights) { glow.center.set(l.x, l.y, l.z); glow.radius = Math.max(l.reach * 2, 9); if (sight.intersectsSphere(glow)) near.push([eye.distanceTo(glow.center), l]); }
  near.sort((a, b) => a[0] - b[0]); const last = near[most]?.[0] ?? Infinity;
  return near.slice(0, most).map(([d, { x, y, z, reach }]) => [x, y, z, reach * THREE.MathUtils.smoothstep(last, d, d * 1.25 + 1)]);
}

/** What a renderer leaves out for good, as the device has refused a shader for it. Three.js says so only in the console. */
const refusedBy = (renderer) => [...(renderer._pipelines?.caches.values() ?? [])].filter((made) => renderer.backend.get(made).error);
/** One thing of each kind in a scene, that is, one for each shader. What has no shape yet, as the river of a world without one, needs none. */
function kindsIn(scene) {
  const kinds = new Map(), names = new Map(), nameOf = (m) => names.get(m) ?? names.set(m, [m.isNodeMaterial ? m.customProgramCacheKey() : m.uuid, m.side, m.transparent].join()).get(m);
  scene.traverse((o) => { if (o.geometry?.attributes.position && o.material) kinds.set([o.type, !!o.instanceColor, Object.keys(o.geometry.attributes), ...[o.material].flat().map(nameOf)].join(), o); });
  return [...kinds.values()];
}
/** Works while these are shown, wherever they are. */
function shown(things, work) {
  const were = things.map(({ visible, frustumCulled }) => ({ visible, frustumCulled })); for (const o of things) Object.assign(o, { visible: true, frustumCulled: false });
  try { return work(things); } finally { things.forEach((o, i) => Object.assign(o, were[i])); }
}

/** Draws a scene in HDR, then adds occlusion, haze, bloom, depth of field, AgX tone mapping and grading. */
export function createPipeline(renderer, { atmosphere, quality = 'high' }) {
  if (!renderer.isWebGPURenderer || renderer.reversedDepthBuffer || renderer.logarithmicDepthBuffer) throw new Error('This needs the WebGPURenderer of three.js, which also draws with WebGL 2, with its usual depth buffer. createRenderer makes one.');
  const q = QUALITY[quality], sky = airUniforms(atmosphere);
  renderer.toneMappingExposure = 1.3;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  const half = { type: THREE.HalfFloatType }, plain = { ...half, depthBuffer: false }, target = (options) => new THREE.RenderTarget(1, 1, options);
  // A renderer that the game has made may run on a device with only a part of WebGPU. That cannot smooth an HDR picture.
  const scene = target({ ...half, samples: renderer.backend?.compatibilityMode ? 0 : q.samples, depthTexture: new THREE.DepthTexture(1, 1) }), lit = target(plain), surface = new THREE.Scene();
  // The sea looks at the picture without it before anything else is written there, and blurs follow one another, so each of these two serves twice.
  const behind = lit, [aoA, mistA, spare] = [0, 1, 2].map(() => target(plain)), spot = target({ depthBuffer: false });
  // What the sun sees of the world, for the shafts of light.
  const sunSize = q.mist ? q.shadow / 2 : 1, sunSees = new THREE.RenderTarget(sunSize, sunSize, { count: 0, depthTexture: new THREE.DepthTexture(sunSize, sunSize) });
  const sunEye = new THREE.OrthographicCamera(), takenFrom = new THREE.Vector3(), stage = new THREE.Scene(), flat = new THREE.NodeMaterial();
  // Like the material that three.js draws shadows with: it asks each material for the holes between its leaves and for its movement.
  stage.overrideMaterial = Object.assign(flat, { colorNode: vec4(0, 0, 0, 1), isShadowPassMaterial: true, blending: THREE.NoBlending, fog: false });
  const texel = shared(new THREE.Vector2()), aoTexel = shared(new THREE.Vector2()), number = (value) => shared(value);
  const lamps = Array.from({ length: q.lamps }, () => new THREE.Vector4()), burning = uniform(0, 'int');
  const inverse = number(new THREE.Matrix4()), camera = number(new THREE.Matrix4()), cameraAt = number(new THREE.Vector3()), scale = number(1), sunView = number(new THREE.Matrix4()), taken = number(0), strength = number(1), sun = { depth: sunSees.depthTexture, view: sunView, taken };
  const density = number(0.00075), shafts = number(0.0008), focus = number(20), blurred = number(q.blur), seen = sightOf(scene.depthTexture, inverse), color = scene.texture, view = { camera, eye: cameraAt };
  const copy = pass(BEHIND(seen, { color })), ao = pass(AO(q.ao, seen, { color, texel: aoTexel, scale })), mist = pass(MIST(q.mist, seen, { ...view, sun }));
  const blurs = [[aoA, spare, 1, 0, mistA], [spare, aoA, 0, 1, mistA], ...(q.mist ? [[mistA, spare, 1, 0, mistA], [spare, mistA, 0, 1, spare]] : [])].map(([from, to, x, y, far]) => [pass(BLUR(from.texture, far.texture, aoTexel.mul(vec2(x, y)))), to]);
  const light = pass(LIGHT(seen, sky, { color, depth: scene.depthTexture, open: aoA.texture, mist: mistA.texture, ...view, texel, lamps: uniformArray(lamps), burning, strength, density, shafts }));
  const bloom = q.bloom && bloomOf(texture(lit.texture), 0.077, 0.6, 1), final = pass(FINAL({ map: lit.texture, mist: mistA.texture, glow: bloom, focus, blur: blurred, texel }));
  const draw = (quad, to) => { renderer.setRenderTarget(to); renderer.render(quad, quad.camera); };
  // The last pass maps the tones itself, straight onto the screen.
  const bare = { toneMapping: THREE.NoToneMapping, outputColorSpace: THREE.LinearSRGBColorSpace };
  let place = null;

  function pour(water) { if (water.group.parent !== surface) { surface.clear(); surface.add(water.group); } water.setBehind(behind.texture, q.mirror, sun); }
  /** Takes the picture that the sun sees, once and again when it has moved: trees sway, but shafts hardly do. What swims about, marked `userData.moves`, is left out. */
  function takeSun() {
    if (!place || !q.mist || (taken.value && takenFrom.dot(atmosphere.sunDirection) >= 0.99995)) return;
    const { root, radius, center } = place, hidden = [], { x, y, z } = atmosphere.sunDirection;
    Object.assign(sunEye, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: radius * 4 });
    sunEye.position.set(center.x + x * radius * 2, center.y + y * radius * 2, center.z + z * radius * 2); sunEye.lookAt(center.x, center.y, center.z); sunEye.updateProjectionMatrix(); sunEye.updateMatrixWorld();
    try {
      root.traverse((o) => { if (o.isMesh && o.visible && (!o.castShadow || o.userData.moves)) { hidden.push(o); o.visible = false; } });
      // The world stays where it is in its own scene. This one only looks at it.
      stage.children = [root]; renderer.setRenderTarget(sunSees); renderer.render(stage, sunEye);
    } finally { stage.children = []; for (const o of hidden) o.visible = true; }
    // From a place in the world to a place in that picture, from its top left corner, and the depth there. Depth starts at 0 in WebGPU and at -1 in WebGL.
    const [k, o] = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem ? [1, 0] : [0.5, 0.5];
    sunView.value.set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, k, o, 0, 0, 0, 1).multiply(sunEye.projectionMatrix).multiply(sunEye.matrixWorldInverse); takenFrom.copy(atmosphere.sunDirection); taken.value = 1;
  }
  return {
    quality: q,
    uniforms: { density, shafts, focus, blur: blurred },
    /** Optional. root: what casts shafts of light, within `radius` metres of `center`. lights: { x, y, z, reach }, lit after dark. */
    setWorld(world) { place = world && { radius: 100, center: { x: 0, y: 0, z: 0 }, lights: [], ...world }; taken.value = 0; },
    setSize(width, height) {
      renderer.setSize(width, height);
      const { x: W, y: H } = renderer.getDrawingBufferSize(new THREE.Vector2());
      for (const t of [scene, lit]) t.setSize(W, H);
      for (const t of [aoA, mistA, spare]) t.setSize(W >> 1, H >> 1);
      texel.value.set(1 / W, 1 / H); aoTexel.value.set(2 / W, 2 / H);
    },
    dispose() {
      for (const t of [scene, lit, aoA, mistA, spare, spot, sunSees]) t.dispose();
      scene.depthTexture.dispose(); sunSees.depthTexture.dispose(); flat.dispose(); bloom && bloom.dispose();
      for (const quad of [copy, ao, mist, light, final, ...blurs.map(([quad]) => quad)]) quad.material.dispose();
    },
    /**
     * Makes a world ready while the page goes on, and draws its first picture. Takes what `render` takes. It is optional: `render` compiles the
     * shaders that are missing, but one after another, and the page stands still until all are done. Worth it at the start and after `setWorld`.
     * Until it is done, or has failed, draw nothing else with this renderer, leave its size alone and dispose of nothing in the world. With WebGPU
     * it fails if the device refuses a shader.
     */
    async prepare(world, camera, water) {
      const before = new Set(refusedBy(renderer));
      // Which buffers there are three asks of the renderer here, and not of the picture as when it draws. WebGPU would make other pipelines then.
      const ahead = (what, eyes, to, place) => borrow(renderer, () => { renderer.setRenderTarget(to); Object.assign(renderer, { depth: to.depthBuffer, stencil: to.stencilBuffer }); return renderer.compileAsync(what, eyes, place); });
      // What is out of sight now, such as a whale deep down or a room, would hold up the game when it appears.
      const hidden = (place) => shown(kindsIn(place), (children) => ahead(Object.assign(new THREE.Object3D(), { children, matrixWorldAutoUpdate: false }), camera, scene, place));
      const places = [world], quads = [[ao, aoA], [mist, mistA], ...blurs, [light, lit]]; if (water) { pour(water); places.push(surface); quads.push([copy, behind]); }
      const jobs = await Promise.allSettled([...places.flatMap((place) => [ahead(place, camera, scene), hidden(place)]), ...quads.map(([quad, to]) => ahead(quad, quad.camera, to))]);
      const failed = jobs.find((j) => j.status === 'rejected'); if (failed) throw failed.reason;
      // Three compiles those of shadows and bloom only as it draws. The sun's picture needs the same ones as the shadows. In between the page gets a turn.
      borrow(renderer, takeSun); await new Promise(requestAnimationFrame);
      const back = take(renderer); try { Object.assign(renderer, bare); renderer.setRenderTarget(null); await renderer.compileAsync(final, final.camera); } finally { back(); }
      // WebGL completes a shader only when it is first used, so a picture is drawn too. A pixel that is wiped after it can be read as soon as the picture is there.
      this.render(world, camera, water); borrow(renderer, () => { renderer.setRenderTarget(spot); renderer.clear(); }); await renderer.readRenderTargetPixelsAsync(spot, 0, 0, 1, 1);
      const refused = refusedBy(renderer).filter((made) => !before.has(made)).length; if (refused) throw new Error(`This device refuses ${refused} of the shaders.`);
    },
    /** `water` is optional: the object from createWater, drawn over the scene once the scene is known. */
    render(world, camera, water) { try { borrow(renderer, () => passes(world, camera, water)); } finally { SHARED.uThin.value = 0; } },
  };

  function passes(world, eyes, water) {
    takeSun();
    SHARED.uThin.value = 1; renderer.setRenderTarget(scene); renderer.render(world, eyes); SHARED.uThin.value = 0;
    inverse.value.copy(eyes.projectionMatrixInverse); camera.value.copy(eyes.matrixWorld); cameraAt.value.setFromMatrixPosition(eyes.matrixWorld); strength.value = atmosphere.strength; scale.value = eyes.projectionMatrix.elements[5] / 2;
    if (water) {
      draw(copy, behind); pour(water);
      // Over the scene, so nothing is wiped.
      renderer.setRenderTarget(scene); renderer.autoClear = false; renderer.render(surface, eyes); renderer.autoClear = true;
    }
    if (atmosphere.night > 0.05) { const lit = lampsInSight(place?.lights ?? [], eyes, q.lamps); lit.forEach((l, i) => lamps[i].fromArray(l)); burning.value = lit.length; }
    draw(ao, aoA); draw(mist, mistA); for (const [quad, to] of blurs) draw(quad, to);
    draw(light, lit);
    Object.assign(renderer, bare); draw(final, null);
  }
}
