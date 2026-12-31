// The islands with PixiJS 3D, to look at and walk through: what main.js of the engine does with three.js.
import * as THREE from 'three/webgpu';
import { Application, isWebKit, RendererType } from 'pixi.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseSeed } from '@engine/core/random.js';
import { generateWorld } from '@engine/world/generate.js';
import { RECIPES } from '@engine/world/recipes.js';
import { walkAt } from '@engine/world/walk.js';
import { whaleEvents } from '@engine/world/whale.js';
import { buildWorld } from '@engine/world/build.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { QUALITY } from '@engine/render/pipeline.js';
import { SPOTS } from '@bake/spots.js';
import { createWalker } from '@engine/walk.js';
import { createCode } from '@islands/code-baked.js';
import { createIsland } from '@islands/island.js';
import { prepare } from '@islands/prepare.js';

const params = new URLSearchParams(location.search), $ = (id) => document.querySelector(id), { clamp } = THREE.MathUtils;
const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600, quality = params.get('quality') in QUALITY ? params.get('quality') : phone ? 'low' : 'high', ratio = Math.min(devicePixelRatio, QUALITY[quality].pixelRatio);
// Safari 27 loses the graphics card with this picture in WebGPU in many of the openings, and the cause is not known (IPAD.md). There WebGL 2 is first, and ?api=webgpu still asks for the other.
const SAFARI_27 = isWebKit({ from: '27', before: '28' });
const app = new Application(); await app.init({ width: innerWidth, height: innerHeight, resolution: ratio, autoDensity: true, preference: ['webgl', 'webgpu'].includes(params.get('api')) ? params.get('api') : SAFARI_27 ? 'webgl' : 'webgpu', antialias: QUALITY[quality].samples > 0, useBackBuffer: true, powerPreference: 'high-performance', backgroundColor: 0xbcd9e6 });
app.ticker.stop(); document.body.prepend(app.canvas); const api = app.renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl'; $('#engine').textContent = `PixiJS 3D, ${api === 'webgpu' ? 'WebGPU' : 'WebGL 2'}`;
/** When the graphics card gives up, the page starts again with WebGL 2: the address holds the world. If that gives up too it is left to the visitor, or it would never end. */
let lost = false;
function startAgain() { if (lost) return; lost = true; if (api === 'webgl') { $('#lost').hidden = false; return; } const again = new URLSearchParams(location.search); again.set('api', 'webgl'); location.search = again; }
if (api === 'webgpu') { let leaving = false; addEventListener('pagehide', () => { leaving = true; }); /* Safari says `destroyed` also when its graphics process has gone, and this page never destroys the device. */ app.renderer.gpu.device.lost.then(() => leaving || startAgain()); } else app.canvas.addEventListener('webglcontextlost', startAgain);

const atmosphere = createAtmosphere(), wanted = Number(params.get('hour') ?? atmosphere.hour); atmosphere.setHour(Number.isFinite(wanted) ? wanted : atmosphere.hour);
const island = createIsland(app, { coder: await createCode(api), atmosphere, quality, width: innerWidth, height: innerHeight }), { camera } = island, controls = new OrbitControls(camera, app.canvas), walker = createWalker(camera, app.canvas);
Object.assign(controls, { enableDamping: true, minDistance: 5, maxDistance: 340, maxPolarAngle: 1.54 });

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
let world, view, skipped = 0, before = 0, along = null, busy = false;
/** Makes another world in the place of the one that is shown. */
async function show(recipe, seed) {
  if (busy) return; busy = true; $('#wait').hidden = false; await new Promise((r) => setTimeout(r, 30));
  const started = performance.now(); walk(false); follow(false); const old = view; world = generateWorld(recipe, seed); view = buildWorld(world, { atmosphere }); view.wind = Number($('#wind').value); const built = performance.now();
  island.show(world, view); island.sweep(); old?.dispose();
  const { x, y, z } = world.center; controls.target.set(x, y + 6, z); camera.position.copy(viewFrom(world, 74, 18, 6)); controls.update();
  $('#recipe').value = recipe; $('#seed').value = seed; $('#whale').hidden = !world.whale; history.replaceState(null, '', `?${new URLSearchParams({ ...Object.fromEntries(params), world: recipe, seed })}`);
  // Once with everything, also what is far away or indoors, so that no shader has to be made while somebody plays.
  step(0, true); try { await prepare(app.renderer, () => app.render()); } catch (error) { console.warn(error.message); startAgain(); } if (lost) return; island.refresh(); step(0, true); app.render(); busy = false; $('#wait').hidden = true; window.__WORLD__ = { app, island, world, view, camera, controls, walker, atmosphere, show, walk, follow, step, setHour, times: { build: Math.round(built - started), show: Math.round(performance.now() - built) }, get skipped() { return skipped; } };
}
/** Swims along with the whale, seen from the open sea with the island behind it, or goes back to where the camera was. */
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
const ahead = new THREE.Vector3(), setHour = (hour) => { atmosphere.setHour(hour); $('#hour').value = hour; };
/** Goes on by `passed` seconds, without drawing. */
function step(passed, everything = false) {
  before += passed * 1000; const seconds = before / 1000 + skipped, walking = walker.on;
  if (along) { const { x, z } = view.whale.pose; for (const p of [camera.position, controls.target]) { p.x += x - along.x; p.z += z - along.z; } along.x = x; along.z = z; }
  if (walking) { walker.update(passed); camera.updateMatrixWorld(); controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(ahead), 9); view.visitors = [walker.position]; } else { controls.update(); view.visitors = []; }
  if (!walking) camera.position.y = Math.max(camera.position.y, Math.max(0, walkAt(world, camera.position.x, camera.position.z), world.field.waterAt(camera.position.x, camera.position.z) ?? 0) + 1);
  island.update(seconds, { target: controls.target, reach: walking ? 24 : clamp(camera.position.distanceTo(controls.target) * 0.9, 16, world.radius * 1.25), indoors: walker.indoors, passed, walking, everything });
}
$('#recipe').append(...Object.keys(RECIPES).map((k) => new Option(k, k))); $('#quality').value = quality; $('#hour').value = atmosphere.hour; $('#wind').value = params.get('wind') ?? 1;
$('#walk').onclick = () => { walk(!walker.on); $('#walk').blur(); }; $('#whale').onclick = () => { follow(!along); $('#whale').blur(); }; addEventListener('keydown', (e) => { if (e.code === 'Escape' && walker.on) walk(false); });
$('#recipe').onchange = $('#seed').onchange = () => show($('#recipe').value, parseSeed($('#seed').value, world.seed)); $('#next').onclick = () => show(world.recipe, Math.floor(Math.random() * 100000));
$('#hour').oninput = () => atmosphere.setHour(Number($('#hour').value)); $('#wind').oninput = () => { view.wind = Number($('#wind').value); };
$('#quality').onchange = () => { const again = new URLSearchParams(location.search); again.set('quality', $('#quality').value); location.search = again; };
const resize = () => { app.renderer.resize(innerWidth, innerHeight); island.resize(innerWidth, innerHeight, ratio); }; addEventListener('resize', resize); island.resize(innerWidth, innerHeight, ratio);

const start = params.get('world'); await show(start in RECIPES ? start : 'village', parseSeed(params.get('seed'), 26));
// With `still` a test moves the clock itself, by `step`.
let last = performance.now(), frames = 0, since = last;
if (!params.has('still')) requestAnimationFrame(function frame(ms) {
  if (lost) return; const passed = clamp((ms - last) / 1000, 0, 0.1); last = ms; if (!busy) { step(passed); app.render(); } if (++frames === 60) { window.__STATS__ = { fps: Math.round(60000 / (performance.now() - since)) }; frames = 0; since = performance.now(); } requestAnimationFrame(frame);
});
window.SPOTS = SPOTS; window.READY = true;
