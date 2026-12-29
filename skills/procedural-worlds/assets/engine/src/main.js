import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseSeed } from './core/random.js';
import { generateWorld } from './world/generate.js';
import { RECIPES } from './world/recipes.js';
import { walkAt } from './world/walk.js';
import { whaleEvents } from './world/whale.js';
import { buildWorld } from './world/build.js';
import { createPipeline } from './render/pipeline.js';
import { createRenderer } from './render/renderer.js';
import { createAtmosphere, createEnvironment, createSky } from './render/sky.js';
import { createWater } from './render/water.js';
import { createWalker } from './walk.js';

const params = new URLSearchParams(location.search), $ = (id) => document.querySelector(id);
// WebGPU or WebGL 2, whichever is faster here. `?webgpu` and `?webgl` ask for one of them.
const renderer = await createRenderer({ prefer: ['webgpu', 'webgl'].find((k) => params.has(k)), onDeviceLost: startAgain });
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
/** When the graphics card gives up, three.js stops drawing for good. The address holds the world, so the page starts again, with WebGL 2. If that gives up at once too, it is left to the visitor, or it would never end. */
function startAgain() {
  if (params.has('webgl') && performance.now() < 20000) { $('#lost').hidden = false; return; }
  const again = new URLSearchParams(location.search); again.delete('webgpu'); again.set('webgl', ''); location.search = again;
}
const atmosphere = createAtmosphere(), pipeline = createPipeline(renderer, { atmosphere, quality: params.get('quality') ?? 'high' });
const scene = new THREE.Scene(), sky = createSky(atmosphere), water = createWater({ atmosphere });
const sun = new THREE.DirectionalLight();
sun.castShadow = true; sun.shadow.mapSize.setScalar(pipeline.quality.shadow); sun.shadow.normalBias = 0.04;
scene.add(sky.mesh, sun, sun.target);
const camera = new THREE.PerspectiveCamera(36, 1, 0.3, 5500), controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, minDistance: 5, maxDistance: 340, maxPolarAngle: 1.54 });
const walker = createWalker(camera, renderer.domElement), EXPOSURE = renderer.toneMappingExposure;

/** Moves the sun. Everything reads the atmosphere, except the lights of three.js, which are set here. */
let around;
function setHour(hour) {
  atmosphere.setHour(hour); around = around?.update() ?? createEnvironment(renderer, atmosphere);
  scene.environment = around.texture; scene.environmentIntensity = atmosphere.ambient;
  sun.color.copy(atmosphere.sunColor); sun.intensity = atmosphere.strength;
}
const hour = Number(params.get('hour') ?? atmosphere.hour); setHour(Number.isFinite(hour) ? hour : atmosphere.hour);
const dial = () => setHour(Number($('#hour').value)); $('#hour').value = atmosphere.hour; $('#hour').oninput = () => later(dial);

/** Where the camera starts: `away` metres from the middle and `up` metres over it, with light from the side, and neither a mountain nor a wood in the way. */
function viewFrom({ field, center: c }, away, up, look) {
  const sun = Math.atan2(atmosphere.sunDirection.x, atmosphere.sunDirection.z); let best = 0, least = Infinity;
  for (let turn = -2.4; turn < 2.5; turn += 0.2) {
    const a = sun + turn, s = Math.sin(a), k = Math.cos(a); let hidden = 0;
    for (const side of [-24, 0, 24]) for (let t = 0.2; t <= 1; t += 0.05) { const w = side * (1 - t); hidden = Math.max(hidden, field.heightAt(c.x + s * away * t + k * w, c.z + k * away * t - s * w) + 7 - c.y - look - (up - look) * t); }
    const score = Math.abs(Math.abs(turn) - 1.2) + hidden * 0.2; if (score < least) { least = score; best = a; }
  }
  const x = c.x + Math.sin(best) * away, z = c.z + Math.cos(best) * away; return new THREE.Vector3(x, Math.max(c.y + up, field.heightAt(x, z) + 3), z);
}
let world, view, asked = 0, ready, drawing = false; const waiting = new Set();
/** Does what needs the renderer as soon as no shaders are being made, and once, however often it was asked for meanwhile. */
async function later(work) { if (waiting.has(work)) return; waiting.add(work); let was; do { was = ready; await was; } while (was !== ready); waiting.delete(work); work(); }
/** Makes another world. The last picture stays until the shaders of the new one are there. */
async function show(recipe, seed) {
  // Of several in a row only the last is made.
  const turn = ++asked; await ready; if (turn !== asked) return;
  const started = performance.now(), next = generateWorld(recipe, seed), generated = performance.now();
  drawing = false; walk(false); follow(false); view?.dispose(); world = next;
  view = buildWorld(world, { atmosphere }); scene.add(view.root);
  water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale });
  pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });
  const { x, y, z } = world.center; controls.target.set(x, y + 6, z); camera.position.copy(viewFrom(world, 74, 18, 6)); controls.update();
  $('#recipe').value = recipe; $('#seed').value = seed;
  $('#whale').hidden = !world.whale;
  history.replaceState(null, '', `?${new URLSearchParams({ ...Object.fromEntries(params), world: recipe, seed })}`);
  window.__WORLD__ = { world, view, camera, controls, renderer, scene, show, setHour, atmosphere, pipeline, water, walker, walk, frame, times: { generate: Math.round(generated - started), build: Math.round(performance.now() - generated) } };
  // Everything goes to its place first, as what is far away or indoors is not drawn.
  frame(before);
  // If it fails, WebGL 2 may do better. There is nothing else after that, so it draws what it can.
  ready = pipeline.prepare(scene, camera, water).catch((error) => { console.error(error); if (renderer.backend.isWebGPUBackend) startAgain(); }); await ready; drawing = turn === asked;
}
/** Swims along with the whale, seen from the open sea with the island behind it, or goes back to where the camera was. */
let along = null, skipped = 0;
function follow(on) {
  if (on) {
    // The clock of this page skips to two seconds before it breathes or leaps. Otherwise it could stay below for a while.
    walk(false); const now = before / 1000 + skipped, next = whaleEvents(now + 2, now + 66).find((e) => e.kind === 'blow' || e.kind === 'leap').time - 2; skipped += next - now; view.whale.update(next);
    const { x, z } = view.whale.pose, away = Math.hypot(x, z) || 1; along = { x, z, position: camera.position.clone(), target: controls.target.clone() };
    // From so high up one sees it under water too.
    controls.target.set(x, 1.2, z); camera.position.set(x + (x / away) * 17 + (z / away) * 8, 8, z + (z / away) * 17 - (x / away) * 8);
  } else if (along) { camera.position.copy(along.position); controls.target.copy(along.target); along = null; }
  $('#whale').textContent = on ? 'Leave whale' : 'Whale'; $('#whale').hidden = !on && !world?.whale;
}
/** Goes down to the ground at what the camera looks at, or back up. */
function walk(on) {
  if (on) follow(false); const { target } = controls;
  if (on) walker.enter(world, { x: target.x, z: target.z }, { x: 2 * target.x - camera.position.x, z: 2 * target.z - camera.position.z }); else if (walker.on) { const { x, y, z } = walker.position; walker.leave(); target.set(x, y + 1, z); camera.position.set(x + 14, y + 11, z + 18); }
  controls.enabled = !on; document.body.classList.toggle('walking', on); $('#walk').textContent = on ? 'Leave' : 'Walk';
}
$('#walk').onclick = () => { walk(!walker.on); $('#walk').blur(); }; addEventListener('keydown', (e) => { if (e.code === 'Escape' && walker.on) walk(false); });
$('#whale').onclick = () => { follow(!along); $('#whale').blur(); };
$('#recipe').append(...Object.keys(RECIPES).map((k) => new Option(k, k)));
$('#recipe').onchange = $('#seed').onchange = () => show($('#recipe').value, parseSeed($('#seed').value, world.seed));
$('#next').onclick = () => show(world.recipe, Math.floor(Math.random() * 100000));

const resize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); pipeline.setSize(innerWidth, innerHeight); };
addEventListener('resize', () => later(resize)); resize();
let frames = 0, last = performance.now(), before = 0; const ahead = new THREE.Vector3();
function frame(ms) {
  const passed = Math.min(0.1, (ms - before) / 1000), seconds = ms / 1000 + skipped; before = ms;
  if (along) { const { x, z } = view.whale.pose; for (const p of [camera.position, controls.target]) { p.x += x - along.x; p.z += z - along.z; } along.x = x; along.z = z; }
  if (walker.on) { walker.update(passed); camera.updateMatrixWorld(); controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(ahead), 9); view.visitors = [walker.position]; } else { controls.update(); view.visitors = []; }
  // Eyes get used to the dark of a room.
  renderer.toneMappingExposure += (EXPOSURE * (walker.indoors ? 1.6 : 1) - renderer.toneMappingExposure) * (1 - Math.exp(-passed * 3));
  if (!walker.on) camera.position.y = Math.max(camera.position.y, Math.max(0, walkAt(world, camera.position.x, camera.position.z), world.field.waterAt(camera.position.x, camera.position.z) ?? 0) + 1);
  const distance = camera.position.distanceTo(controls.target), reach = walker.on ? 24 : THREE.MathUtils.clamp(distance * 0.9, 16, world.radius * 1.25);
  // One shadow map, fitted to what the camera is looking at.
  sun.target.position.copy(controls.target); sun.position.copy(controls.target).addScaledVector(atmosphere.sunDirection, 160);
  if (sun.shadow.camera.right !== reach) { Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 340 }); sun.shadow.camera.updateProjectionMatrix(); }
  sky.update(seconds); water.update(seconds); view.update(seconds, camera, { low: 0.35, medium: 0.7, high: 1 }[params.get('quality') ?? 'high']);
  pipeline.uniforms.focus.value = distance; pipeline.uniforms.blur.value = walker.on ? 0 : pipeline.quality.blur * THREE.MathUtils.clamp(1.4 - distance / 40, 0, 1);
  if (!drawing) return;
  pipeline.render(scene, camera, water);
  if (++frames === 60) { window.__STATS__ = { fps: Math.round(60000 / (performance.now() - last)), calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }; frames = 0; last = performance.now(); }
}
const start = params.get('world'); await show(start in RECIPES ? start : 'village', parseSeed(params.get('seed'), 26));
renderer.setAnimationLoop(frame);
