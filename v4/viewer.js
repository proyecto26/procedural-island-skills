// Shows an island and lets a visitor look at it from the air, on foot or beside the whale.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWalker } from './engine/walk.js';
import { createPipeline } from './engine/render/pipeline.js';
import { createRenderer } from './engine/render/renderer.js';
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
 * `keys` is what the walker listens to for the keyboard. `prefer` asks for 'webgpu' or 'webgl'. Left out, it is whichever is faster here.
 * `onStop` is called when the graphics card gives up, with `api: 'WebGPU'` or `'WebGL'`: this viewer then never draws again. `onMode` is called with
 * 'air', 'walk' or 'whale' when that changes, and `onFrame` with the seconds since the last picture, once the camera is in its place for the next.
 */
export async function createViewer({ parent, keys, quality, hour, prefer, onStop, onMode = () => {}, onFrame = () => {} }) {
  const renderer = await createRenderer({ prefer, onDeviceLost: onStop }).catch((cause) => { throw new Error('No graphics card can be used', { cause }); }), { gl } = renderer.backend;
  // Light is worked out in pictures that hold more than a screen can show. WebGPU can always draw into them, WebGL 2 not with every graphics card.
  if (gl && !['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some((name) => gl.getExtension(name))) throw new Error('This graphics card cannot draw into half-float pictures');
  renderer.shadowMap.enabled = true; parent.prepend(renderer.domElement);
  const atmosphere = createAtmosphere({ hour }), scene = new THREE.Scene(), sky = createSky(atmosphere), water = createWater({ atmosphere });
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
  let pipeline, exposure, environment, world = null, view = null, mode = 'air', width = 1, height = 1, coarse = 1;

  /** While shaders are made the renderer must be left alone: nothing is drawn, and what needs it waits in `later`. `idle` is there when it is free again. */
  let busy = false, idle = Promise.resolve(); const later = new Set(), whenFree = (work) => { if (busy) later.add(work); else work(); };
  /**
   * Has the graphics card make the shaders of all that is in the scene, in sight or not, side by side, and draws the first picture. The page goes on meanwhile, and the last picture stays.
   * Fails if the card refuses one of them.
   */
  function prepare() {
    // Everything goes to its place first, as what is far away or indoors is not drawn.
    busy = true; frame(performance.now()); const made = pipeline.prepare(scene, camera, water).finally(() => { busy = false; const works = [...later]; later.clear(); for (const work of works) work(); });
    idle = made.catch(() => {}); return made;
  }

  /** Everything reads the atmosphere, except the lights of three.js, which are set here. */
  function light() {
    environment = environment?.update() ?? createEnvironment(renderer, atmosphere);
    scene.environment = environment.texture; scene.environmentIntensity = atmosphere.ambient;
    sun.color.copy(atmosphere.sunColor); sun.intensity = atmosphere.strength;
  }
  function setHour(value) { if (environment && value === atmosphere.hour) return; atmosphere.setHour(value); whenFree(light); }
  function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio, width * height < PHONE ? 2 : pipeline.quality.pixelRatio, Math.sqrt(PIXELS[quality] / (width * height))) * coarse); pipeline.setSize(width, height); }
  /** Gives the camera the shape of the window. On foot the walker has set how wide it looks. */
  function fit() {
    camera.aspect = width / height; if (mode !== 'walk') camera.fov = Math.min(74, radToDeg(2 * Math.atan(Math.tan(degToRad(FOV / 2)) * Math.max(1, ASPECT / camera.aspect))));
    camera.updateProjectionMatrix();
  }
  function setSize(w, h) { width = w; height = h; fit(); whenFree(resize); }
  /** `scale` makes the picture coarser still, for the slowest devices. Call it when `idle`. The last picture stays until the shaders of the other quality are there. */
  async function setQuality(name, scale = 1) {
    coarse = scale; if (pipeline && name === quality) { resize(); return; }
    quality = name; pipeline?.dispose(); pipeline = createPipeline(renderer, { atmosphere, quality }); exposure = renderer.toneMappingExposure; sun.shadow.mapSize.setScalar(pipeline.quality.shadow);
    resize(); if (view) { castShafts(); await prepare(); }
  }
  const castShafts = () => pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });

  /** Puts a world from generateWorld in the place of the last one. Call it when `idle`, then `prepare` once the camera is where it should be. */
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
    mode = next; fit();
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
  /** Puts everything where it is at a moment, and draws it unless shaders are being made. */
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
    if (!busy) pipeline.render(scene, camera, water);
  }

  const strip = Object.assign(document.createElement('canvas'), { width: 1, height: 200 }).getContext('2d', { willReadFrequently: true });
  /** Whether the last picture is the same from top to bottom, which no island is, not even at night. Then the graphics card could not do what it was asked. Right only straight after `frame`. */
  function blank() {
    const { canvas: { height: rows } } = strip, picture = renderer.domElement; if (picture.height < 60) return false; strip.drawImage(picture, picture.width >> 1, 0, 1, picture.height, 0, 0, 1, rows);
    const { data } = strip.getImageData(0, 0, 1, rows); let least = 255, most = 0; for (let i = 1; i < data.length; i += 4) { least = Math.min(least, data[i]); most = Math.max(most, data[i]); } return most - least < 8;
  }
  /** Turns the head of the walker to the right by an angle in radians, as if somebody had dragged. */
  function look(angle) { if (angle) for (const [type, clientX] of [['pointerdown', 0], ['pointermove', -angle / 0.0042], ['pointerup', 0]]) drag(type, { pointerId: 'keys', clientX, clientY: 0 }); }

  await setQuality(quality); light();
  return { renderer, scene, camera, controls, atmosphere, walker, webgpu: renderer.backend.isWebGPUBackend === true, show, prepare, setHour, setMode, setQuality, setSize, frame, look, blank, get idle() { return idle; }, get busy() { return busy; }, get world() { return world; }, get view() { return view; }, get mode() { return mode; }, get quality() { return quality; } };
}
