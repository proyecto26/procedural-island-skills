// Shows an island and lets a visitor look at it from the air, on foot or beside the whale.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWalker } from './engine/walk.js';
import { createPipeline } from './engine/render/pipeline.js';
import { createAtmosphere, createEnvironment, createSky } from './engine/render/sky.js';
import { createWater } from './engine/render/water.js';
import { buildWorld } from './engine/world/build.js';
import { walkAt } from './engine/world/walk.js';
import { whaleEvents } from './engine/world/whale.js';

/** By quality: the share of the grass that is drawn, and the most pixels, so that a very large window stays smooth. */
const GRASS = { low: 0.35, medium: 0.7, high: 1 }, PIXELS = { low: 1.1e6, medium: 2.2e6, high: 3.8e6 };
/** Up to this size in CSS pixels a window is a phone. Its screen is so fine that every quality may draw two pixels for one. */
const PHONE = 5e5;
/** Degrees from the bottom of the picture to its top. A window that is narrower than `ASPECT` keeps the width of the view instead. */
const FOV = 34, ASPECT = 1.25;
const { clamp, degToRad, lerp, radToDeg } = THREE.MathUtils;

/**
 * `keys` is what the walker listens to for the keyboard. `onMode` is called with 'air', 'walk' or 'whale' when that changes,
 * and `onFrame` with the seconds since the last picture, once the camera is in its place for the next.
 */
export function createViewer({ parent, keys, quality, hour, onMode = () => {}, onFrame = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.info.autoReset = false; parent.prepend(renderer.domElement);
  // three.js would wait for the report on every shader.
  renderer.debug.checkShaderErrors = false;
  const atmosphere = createAtmosphere({ hour }), scene = new THREE.Scene(), sky = createSky(atmosphere), water = createWater({ atmosphere });
  // Haze is added by distance, and the sky has none. So the far edge of the sea, half sea and half sky, would be a thin dark line: out there the sea takes the colour of the air.
  const { material } = water.group.getObjectByName('sea'); material.fragmentShader = material.fragmentShader.replace('#include <tonemapping_fragment>', `
    gl_FragColor.rgb = mix(gl_FragColor.rgb, air(normalize(vec3(vWorld.x - cameraPosition.x, 0.0, vWorld.z - cameraPosition.z))), smoothstep(1500.0, 4000.0, distance(vWorld, cameraPosition)));
    #include <tonemapping_fragment>`);
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.normalBias = 0.04; scene.add(sky.mesh, sun, sun.target);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.3, 5500), controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, minDistance: 5, maxDistance: 340, maxPolarAngle: 1.54 });
  // The walker hears of dragging through this, so that keys can turn its head as well.
  const drags = new EventTarget(), drag = (type, { pointerId, clientX, clientY }) => drags.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY })), walker = createWalker(camera, drags, keys);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) renderer.domElement.addEventListener(type, (e) => {
    // Or else it would go on turning after a button that was let go outside the picture.
    if (type === 'pointerdown' && mode === 'walk') renderer.domElement.setPointerCapture(e.pointerId);
    drag(type, e);
  });
  // Light is worked out in pictures that hold more than a screen can show. Not every graphics card can draw into them.
  const picture = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), gl = renderer.getContext();
  renderer.setRenderTarget(picture); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('This graphics card cannot draw into half-float pictures'); renderer.setRenderTarget(null);
  let pipeline, exposure, environment, world = null, view = null, mode = 'air', width = 1, height = 1, coarse = 1;

  /** Everything reads the atmosphere, except the lights of three.js, which are set here. */
  function setHour(value) {
    atmosphere.setHour(value); environment?.dispose(); environment = createEnvironment(renderer, atmosphere);
    scene.environment = environment.texture; scene.environmentIntensity = atmosphere.ambient;
    sun.color.copy(atmosphere.sunColor); sun.intensity = atmosphere.strength;
  }
  /** `scale` makes the picture coarser still, for the slowest devices. */
  function setQuality(name, scale = 1) {
    quality = name; coarse = scale; pipeline?.dispose(); pipeline = createPipeline(renderer, { atmosphere, quality }); exposure = renderer.toneMappingExposure;
    sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.setScalar(pipeline.quality.shadow);
    if (view) castShafts(); setSize(width, height);
  }
  const castShafts = () => pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });
  function setSize(w, h) {
    width = w; height = h; camera.aspect = w / h;
    if (mode !== 'walk') camera.fov = Math.min(74, radToDeg(2 * Math.atan(Math.tan(degToRad(FOV / 2)) * Math.max(1, ASPECT / camera.aspect))));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, w * h < PHONE ? 2 : pipeline.quality.pixelRatio, Math.sqrt(PIXELS[quality] / (w * h))) * coarse); pipeline.setSize(w, h);
  }

  /** Shows a world from generateWorld in place of the last one. */
  function show(next) {
    setMode('air'); view?.dispose(); view = null; world = next; view = buildWorld(world, { atmosphere }); scene.add(view.root);
    water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); castShafts();
  }

  /** Where a walk begins: at the place one looks at, or if that is in the sea, at the first dry one towards the middle of the island. */
  function landing({ x, z }) {
    const { field, center } = world; for (let t = 0; t < 1; t += 0.02) { const at = { x: lerp(x, center.x, t), z: lerp(z, center.z, t) }; if (field.heightAt(at.x, at.z) > 0.4) return at; }
    return { x: center.x, z: center.z };
  }

  /** The clock of the page skips ahead when somebody calls the whale. Otherwise it could stay below for a while. */
  let before = 0, skipped = 0, whaleWas = null, above = null;
  function setMode(next) {
    if (next === mode || (next === 'whale' && !view?.whale)) return;
    const { target } = controls;
    if (mode === 'walk') { const { x, y, z } = walker.position; walker.leave(); target.set(x, y + 1, z); camera.position.set(x + 14, y + 11, z + 18); controls.enabled = true; }
    if (mode === 'whale') { camera.position.copy(above.position); target.copy(above.target); }
    mode = next; setSize(width, height);
    if (mode === 'walk') { walker.enter(world, landing(target), { x: 2 * target.x - camera.position.x, z: 2 * target.z - camera.position.z }); controls.enabled = false; }
    if (mode === 'whale') {
      const now = before / 1000 + skipped, soon = whaleEvents(now + 2, now + 66).find((e) => e.kind === 'blow' || e.kind === 'leap').time - 2; skipped += soon - now; view.whale.update(soon);
      const { x, z } = view.whale.pose, away = Math.hypot(x, z) || 1; above = { position: camera.position.clone(), target: target.clone() }; whaleWas = { x, z };
      // From the open sea, so that the island is behind it, and high enough to see it under water too.
      target.set(x, 1.2, z); camera.position.set(x + (x / away) * 17 + (z / away) * 8, 8, z + (z / away) * 17 - (x / away) * 8);
    }
    onMode(mode);
  }

  const ahead = new THREE.Vector3();
  function frame(ms) {
    if (!view) return;
    const passed = clamp((ms - before) / 1000, 0, 0.1), seconds = ms / 1000 + skipped, { target } = controls; before = ms;
    if (mode === 'walk') { walker.update(passed); camera.updateMatrixWorld(); target.copy(camera.position).addScaledVector(camera.getWorldDirection(ahead), 9); view.visitors = [walker.position]; } else {
      if (mode === 'whale') { const { x, z } = view.whale.pose; for (const p of [camera.position, target]) { p.x += x - whaleWas.x; p.z += z - whaleWas.z; } whaleWas = { x, z }; }
      // Nobody gets lost at sea.
      const most = world.radius * 1.5, off = Math.hypot(target.x, target.z); if (mode === 'air' && off > most) for (const axis of ['x', 'z']) { const back = target[axis] * (1 - most / off); target[axis] -= back; camera.position[axis] -= back; }
      controls.update(); view.visitors = []; const { x, z } = camera.position; camera.position.y = Math.max(camera.position.y, Math.max(0, walkAt(world, x, z), world.field.waterAt(x, z) ?? 0) + 1);
    }
    onFrame(passed);
    // Eyes get used to the dark of a room.
    renderer.toneMappingExposure += (exposure * (walker.indoors ? 1.6 : 1) - renderer.toneMappingExposure) * (1 - Math.exp(-passed * 3));
    // One shadow map, fitted to what the camera is looking at.
    const distance = camera.position.distanceTo(target), reach = mode === 'walk' ? 24 : clamp(distance * 0.9, 16, world.radius * 1.25), eye = sun.shadow.camera;
    sun.target.position.copy(target); sun.position.copy(target).addScaledVector(atmosphere.sunDirection, 160);
    if (eye.right !== reach) { Object.assign(eye, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 340 }); eye.updateProjectionMatrix(); }
    sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
    pipeline.uniforms.focus.value = distance; pipeline.uniforms.blur.value = mode === 'walk' ? 0 : pipeline.quality.blur * clamp(1.4 - distance / 40, 0, 1);
    renderer.info.reset(); pipeline.render(scene, camera, water);
  }

  /** Makes the shaders that need no world, while the first one is still on its way. */
  function warmUp() { pipeline.render(new THREE.Scene(), camera); }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  /**
   * Has the graphics card make the shaders of a world and its water, all at the same time. If it only got to know each of them when it is first drawn, a first visit would take twice as long.
   * They are made for a picture that is worked on further, which is what `picture` stands for: those for the screen are different. Nobody waits longer than a few seconds, or for a world that has gone.
   */
  async function prepare() {
    const mine = view, until = performance.now() + 6000;
    // The pipeline sets these switches of the water when it draws it.
    water.setBehind(picture.texture, 1, 1, pipeline.quality.mirror, { depth: null, view: camera.matrixWorldInverse, taken: 0 });
    renderer.setRenderTarget(picture); const materials = [scene, water.group].flatMap((part) => [...renderer.compile(part, camera)]); renderer.setRenderTarget(null);
    while (view === mine && performance.now() < until && materials.some((m) => renderer.properties.get(m).currentProgram?.isReady() === false)) await wait(10);
    // three.js was told not to look for faults, so this does.
    if (view === mine && !gl.isContextLost()) for (const m of materials) { const made = renderer.properties.get(m).currentProgram?.program; if (made && !gl.getProgramParameter(made, gl.LINK_STATUS)) console.error(`A shader failed: ${m.name || m.type}. ${gl.getProgramInfoLog(made)}`); }
  }
  /** Waits until the graphics card has drawn what it was given, but no longer than a few seconds. False if it stopped working. */
  async function drawn() {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), until = performance.now() + 6000; gl.flush();
    while (!gl.isContextLost() && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < until) await wait(12);
    gl.deleteSync(sync); return !gl.isContextLost();
  }
  /** Whether the last picture is the same from top to bottom, which no island is, not even at night. Then the graphics card could not do what it was asked. Right only straight after `frame`. */
  function blank() {
    const { width, height } = renderer.domElement, line = new Uint8Array(height * 4); if (height < 60) return false; gl.readPixels(width >> 1, 0, 1, height, gl.RGBA, gl.UNSIGNED_BYTE, line);
    let least = 255, most = 0; for (let i = 0; i < line.length; i += 4) { const v = line[i + 1]; least = Math.min(least, v); most = Math.max(most, v); } return most - least < 8;
  }
  /** Turns the head of the walker to the right by an angle in radians, as if somebody had dragged. */
  function look(angle) { if (angle) for (const [type, clientX] of [['pointerdown', 0], ['pointermove', -angle / 0.0042], ['pointerup', 0]]) drag(type, { pointerId: 'keys', clientX, clientY: 0 }); }

  setHour(atmosphere.hour); setQuality(quality);
  return { renderer, scene, camera, controls, atmosphere, walker, show, setHour, setMode, setQuality, setSize, frame, look, warmUp, prepare, drawn, blank, get world() { return world; }, get view() { return view; }, get mode() { return mode; }, get quality() { return quality; } };
}
