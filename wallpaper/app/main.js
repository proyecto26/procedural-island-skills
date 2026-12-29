// The whale of a procedural island as a live wallpaper, on the desktop host of ThreeRT.
// Everything that is drawn comes from the engine in skills/procedural-worlds. This file only sets the scene up, asks for frames and stops asking.
import * as THREE from 'three/webgpu';
import { generateWorld } from '../../skills/procedural-worlds/assets/engine/src/world/generate.js';
import { RECIPES } from '../../skills/procedural-worlds/assets/engine/src/world/recipes.js';
import { buildWorld } from '../../skills/procedural-worlds/assets/engine/src/world/build.js';
import { createPipeline, QUALITY } from '../../skills/procedural-worlds/assets/engine/src/render/pipeline.js';
import { createRenderer } from '../../skills/procedural-worlds/assets/engine/src/render/renderer.js';
import { createAtmosphere, createEnvironment, createSky } from '../../skills/procedural-worlds/assets/engine/src/render/sky.js';
import { createWater } from '../../skills/procedural-worlds/assets/engine/src/render/water.js';
import { hiddenShare } from './covered.js';
import { leaping, shotAt } from './director.js';
import { plainer } from './wgsl.js';

const desktop = globalThis.__native.desktop, os = globalThis.ThreeRT?.os, info = desktop.info(), log = (...a) => console.log('[whale]', ...a);
const flag = (name, other) => { const i = info.args.indexOf(`--${name}`); return i < 0 ? other : info.args[i + 1]; }, number = (name, other) => { const v = Number(flag(name, other)); return Number.isFinite(v) ? v : other; };
/** 'overlay' is the wallpaper here, behind the icons of the desktop. 'saver' covers the screen until somebody comes back. */
const { window: kind } = info, wallpaper = kind === 'overlay', saver = kind === 'saver';
// A picture for the whole day: one that a graphics card draws 30 times a second beside its other work.
QUALITY.calm = { ...QUALITY.medium, pixelRatio: 1, ao: 8, mirror: 12, mist: 6 };
const recipe = flag('world', 'village') in RECIPES ? flag('world', 'village') : 'village', quality = flag('quality', 'calm') in QUALITY ? flag('quality', 'calm') : 'calm', FPS = number('rate', 30);

async function main() {
  const began = performance.now(), world = generateWorld(recipe, number('seed', 26)), times = [], mark = (what) => times.push(`${what} ${Math.round(performance.now() - began)}`); mark('island');
  const renderer = await createRenderer({ prefer: 'webgpu', powerPreference: 'low-power', canvas: globalThis.__threertGpuCanvas, onDeviceLost: () => desktop.quit() });
  if (!renderer.backend.isWebGPUBackend) throw new Error('No WebGPU here.');
  const { device } = renderer.backend, make = device.createShaderModule.bind(device); device.createShaderModule = (what) => make({ ...what, code: plainer(what.code) });
  renderer.shadowMap.enabled = true;
  const atmosphere = createAtmosphere({ hour: number('hour', 16.6) }), pipeline = createPipeline(renderer, { atmosphere, quality }), scene = new THREE.Scene(), sky = createSky(atmosphere), water = createWater({ atmosphere });
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.setScalar(pipeline.quality.shadow); sun.shadow.normalBias = 0.04;
  sun.color.copy(atmosphere.sunColor); sun.intensity = atmosphere.strength; scene.environment = createEnvironment(renderer, atmosphere).texture; scene.environmentIntensity = atmosphere.ambient;
  // Nobody goes in, so the houses need no rooms.
  const view = buildWorld(world, { atmosphere, rooms: false }), camera = new THREE.PerspectiveCamera(36, 1, 0.3, 5500), look = new THREE.Vector3();
  scene.add(sky.mesh, sun, sun.target, view.root); water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale });
  pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 20, far: 340 }); sun.shadow.camera.updateProjectionMatrix();
  const resize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); pipeline.setSize(innerWidth, innerHeight); };
  resize(); mark('built');

  /** Puts everything where it is at a moment. */
  function place(seconds) {
    const shot = shotAt(world, seconds); look.copy(shot.target); camera.position.copy(shot.position); camera.lookAt(look); camera.updateMatrixWorld();
    sun.target.position.copy(look); sun.position.copy(look).addScaledVector(atmosphere.sunDirection, 160);
    sky.update(seconds); water.update(seconds); view.update(seconds, camera, 0.7);
    pipeline.uniforms.focus.value = camera.position.distanceTo(look); pipeline.uniforms.blur.value = 0;
  }
  let seconds = number('at-second', 3), last = null, asked = false, awake = true, frames = 0, resized = false;
  place(seconds); await pipeline.prepare(scene, camera, water); renderer._animation?.stop();
  log(`${recipe} ${world.seed} ${quality} ${kind} ${innerWidth}x${innerHeight}@${renderer.getPixelRatio()} three r${THREE.REVISION}, ms: ${times.join(', ')}, shaders ${Math.round(performance.now() - began)}`);

  sun.shadow.autoUpdate = false;
  const wake = () => { if (!asked && awake) { asked = true; requestAnimationFrame(frame); } };
  function frame(now) {
    asked = false; if (!awake) return;
    // Time stands still while nobody looks, so that the whale goes on where it was.
    if (last !== null) seconds += Math.min(0.1, (now - last) / 1000); last = now;
    if (resized) { resized = false; resize(); }
    place(seconds);
    // What the sun sees is half of the work for the processor. Every other time is enough, but not while the whale is in the air.
    sun.shadow.needsUpdate = frames % 2 === 0 || leaping(seconds); pipeline.render(scene, camera, water); frames++;
    // Three.js would ask for frames for ever by itself.
    renderer._animation?.stop(); wake();
  }
  const setAwake = (on) => { if (awake === on) return; awake = on; last = null; log(on ? 'awake' : 'asleep', `after ${frames} frames`); wake(); };

  // Hidden for the host means that not one pixel shows. Then nothing at all runs, not even a timer, until it calls again.
  let visible = true, timer = null, always = false;
  function watch() {
    timer = null; if (!visible) return;
    const [x, y, width, height] = desktop.screen().visible; if (awake) desktop.setFps(os.power().lowPower ? Math.min(FPS, 15) : FPS);
    setAwake(always || hiddenShare({ x, y, width, height }, os.windows()) < 0.97); timer = setTimeout(watch, 3000);
  }
  const setVisible = (on) => { visible = on; clearTimeout(timer); if (wallpaper && on) watch(); else setAwake(on); };

  /** The screensaver goes away as soon as somebody touches the Mac. With `--idle` it waits for the next time. */
  let since = 0, from = null;
  function leave() { desktop.setCursorVisible(true); if (info.idle == null) return desktop.quit(); desktop.show(false); wait(); }
  function wait() { const rest = info.idle - os.idleSeconds(); if (rest > 0) setTimeout(wait, Math.max(500, rest * 1000)); else { since = performance.now(); from = null; desktop.show(true); desktop.setCursorVisible(false); } }
  globalThis.__desktop_input = (what, a, b) => {
    if (what === 'visibility') setVisible(a > 0);
    if (!saver || performance.now() - since < 800) return;
    if (what === 'move') { from ??= [a, b]; if (Math.hypot(a - from[0], b - from[1]) > 12) leave(); } else if (['down', 'key', 'wheel'].includes(what)) leave();
  };
  if (kind === 'window') globalThis.__desktop_input = (what, a, b, c, text) => { if (what === 'visibility') setVisible(a > 0); if (what === 'key' && text.startsWith('Escape')) desktop.quit(); };
  // For tests: goes to another moment, or draws even behind other windows.
  globalThis.__whale = { go(to) { seconds = to; last = null; wake(); }, always(on) { always = on; }, scene, sun, view, renderer, pipeline };
  globalThis.__desktop_stats = () => JSON.stringify({ frames, seconds, awake, calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles });
  addEventListener('resize', () => { resized = true; wake(); });
  desktop.setFps(FPS); desktop.setOpaque(true); since = performance.now();
  if (saver && info.idle != null) wait(); else if (saver) desktop.setCursorVisible(false);
  if (wallpaper) watch(); wake();
}
main().catch((error) => { console.error('[whale]', error?.stack ?? error); globalThis.__native.sys.exit(1); });
