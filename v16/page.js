// The page: what its controls do, how one island gives way to the next, and what visitors read meanwhile.
import * as THREE from 'three/webgpu';
import { createCover } from './cover.js';
import { parseSeed } from './engine/core/random.js';
import { began, first, generate, wanted } from './islands.js';
import { engine } from './stage.js';
import { createStick } from './stick.js';
import { createViewer } from './viewer.js';

/* global OFFERED, SHOWN, shapeOf, written -- index.html has them, for what it does before this file arrives */
/** When the photos were taken. */
const HOUR = 15.5, STEPS = ['high', 'medium', 'low'];
/** WebGPU also in Safari and in all browsers of an iPad or iPhone, where the engine by itself would take WebGL 2. If a device does not have it, it gets WebGL 2. There PixiJS often loses the graphics card with WebGPU. */
const APPLE = navigator.vendor.startsWith('Apple'), OWN = engine !== 'three', USUAL = APPLE ? (OWN ? 'webgl' : 'webgpu') : undefined, ENGINES = { three: 'three.js', pixi: 'PixiJS', babylon: 'Babylon.js', playcanvas: 'PlayCanvas' };
const $ = (id) => document.getElementById(id), { body } = document, stage = $('stage'), photo = $('photo'), kinds = [...document.querySelectorAll('#kinds button')];
const wait = (ms) => new Promise((done) => setTimeout(done, ms)), say = (text) => { $('caption').textContent = text; }, named = (word) => word[0].toUpperCase() + word.slice(1);
const still = matchMedia('(prefers-reduced-motion: reduce)'), growing = () => body.classList.contains('growing');
let touch = matchMedia('(pointer: coarse)').matches; body.classList.toggle('touch', touch);

/** What the address asks for. What it leaves out or gets wrong is as usual. `renderer` says what to draw with, and `engine` who draws: index.html has read that, and `written` there makes an address again. */
function address() {
  const q = new URLSearchParams(location.search), hour = Number(q.get('hour') ?? NaN);
  return { ...wanted(), hour: hour >= 0 && hour <= 24 ? Math.round(hour * 10) / 10 : HOUR, quality: STEPS.find((name) => name === q.get('quality')), prefer: ['webgl', 'webgpu'].find((name) => name === q.get('renderer')), photo: q.get('photo') };
}
function writeAddress(how, { recipe, seed } = island) {
  const q = new URLSearchParams(location.search); q.set('world', recipe); q.set('seed', seed); if (viewer.atmosphere.hour === HOUR) q.delete('hour'); else q.set('hour', viewer.atmosphere.hour.toFixed(1));
  history[how](null, '', written(q));
}

const asked = address(), keys = new EventTarget(), press = (code, on) => keys.dispatchEvent(Object.assign(new Event(on ? 'keydown' : 'keyup'), { code }));
let viewer, cover, island = { recipe: asked.recipe, seed: asked.seed, seconds: 0 };
/** Until somebody touches it, the picture sways a little, so that the peaks move in front of the name. */
let untouched = asked.photo === null, swayed = 0, name = 1, shape = 'wide', laid = {}, hourWanted = null;
/** After a failure the fog stays, and every control that asks for an island tries again. A graphics card that gave up only comes back with a new page. */
let turns = 0, failed = false, lost = false;
/** Whether the page was out of sight since the last island was asked for. Nothing is drawn then, so the time that it took would say nothing. */
let away = document.hidden;
/** The typeface of the names. A slow one is not waited for. */
const letters = Promise.race([document.fonts.load('700 40px Grenze').catch(() => {}), wait(3000)]);

/** What stands on an island, in words. */
function contents(world) {
  const buildings = (kind) => world.buildings.filter((b) => b.plan.kind === kind).length, all = (list) => (Array.isArray(list) ? list.length : Object.values(list).reduce((sum, some) => sum + some.length, 0));
  const parts = [[buildings('house'), 'house'], [buildings('town'), 'brick building'], [buildings('tower'), 'tower'], [world.bridges.length, 'bridge'], [all(world.trees), 'tree']].filter(([n]) => n).map(([n, thing]) => `${n} ${thing}${n === 1 ? '' : 's'}`);
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
function tell() {
  if (growing()) say(photo.classList.contains('ready') ? 'This is a photo. The living island is growing…' : `${named(island.recipe)} ${island.seed} is growing…`);
  else if (viewer.mode === 'walk') say(`${touch ? 'Push the stick to walk and drag to look around.' : 'Walk and turn with the arrow keys, or walk with W A S D and drag to look around. Shift runs.'} Doors open as you come near.`);
  else if (viewer.mode === 'whale') say('In a moment it will breathe or leap. Drag to see it from another side.');
  else say(`${contents(viewer.world)}, all grown from the number ${island.seed}${island.seconds ? ` in ${island.seconds.toFixed(1)} seconds` : ''}.${untouched ? ` Drag to turn it, ${touch ? 'pinch' : 'scroll'} to come closer.` : ''}`);
}

const photoOf = (recipe) => `pictures/${recipe}-${shape}.webp`; photo.onload = () => { if (!growing()) return; photo.classList.add('ready'); if (!failed) tell(); };
/** Covers the picture with fog, and that with a photo of the next island if there is one in this light. */
function close(recipe, seed) {
  photo.classList.remove('ready'); body.classList.add('growing');
  if (SHOWN[recipe] === seed && viewer.atmosphere.hour === HOUR) photo.src = photoOf(recipe); else photo.removeAttribute('src');
  return wait(still.matches ? 30 : 480).then(() => viewer.setMode('air'));
}
/** Puts the camera where the island makes a good cover. */
function compose() {
  if (!cover) { cover = createCover(viewer, 'Grenze, Georgia, serif'); }
  cover.write(named(island.recipe), island.seed, shape === 'tall'); cover.compose(viewer.world); swayed = 0; laid = { shape, width: stage.clientWidth, height: stage.clientHeight };
}

/** Says which island the controls stand for. */
function mark(recipe, seed) { $('seed').value = seed; for (const b of kinds) if (b.value === recipe) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
/** Ends in the fog, or on a photo, with the controls ready for another try. */
function fail(words) { failed = true; window.__READY__ = false; viewer.loop(null); viewer.setMode('air'); $('walk').disabled = $('whale').disabled = true; if (!growing()) close(island.recipe, island.seed); say(words); }
/** Where WebGPU fails WebGL 2 may still do, and where another engine fails with that too, three.js. The address holds the island, so the page starts again with that. */
const canAgain = () => viewer.webgpu || OWN, startAgain = () => (viewer.webgpu ? drawWith('webgl') : useEngine('three'));
let leaving = false;
function reopen(change) { const q = new URLSearchParams(location.search); change(q); turns++; leaving = true; try { sessionStorage.removeItem('again'); } catch { /* not allowed */ } location.replace(written(q)); }
const drawWith = (api) => reopen((q) => { q.set('renderer', api); }), useEngine = (next) => reopen((q) => { if (next === 'three') q.delete('engine'); else q.set('engine', next); });
/** Whether this device can also draw with the one that is not at work. WebGPU that has worked in this visit is always offered: just after a change, a browser may say that it has none. */
const worked = (now) => { try { if (now) sessionStorage.webgpu = 1; return !!sessionStorage.webgpu; } catch { return false; } };
async function hasOther() {
  try {
    if (!viewer.webgpu) return worked() || !!(await navigator.gpu?.requestAdapter());
    worked(true);
    const gl = document.createElement('canvas').getContext('webgl2'), able = ['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some((name) => gl?.getExtension(name)); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return able;
  } catch { return false; }
}
/** Tells what draws the island, and lets visitors choose where there is a choice. */
async function showApi() {
  const own = viewer.webgpu ? 'webgpu' : 'webgl', names = { webgpu: 'WebGPU', webgl: 'WebGL 2' };
  const choice = (id, all, now, choose) => $(id).replaceChildren(...Object.entries(all).map(([key, name]) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, onclick: () => { if (key !== now) choose(key); } }); b.setAttribute('aria-pressed', key === now); return b; }));
  $('api').textContent = names[own]; if (OWN) $('gpu').textContent = `It comes with one engine for three.js, one for PixiJS 3D, one for Babylon.js and one for PlayCanvas. You are looking at the one for ${ENGINES[engine]}, with ${names[own]}.`; else $('gpu').append(` Here it is ${names[own]}.`);
  if (OFFERED) choice('engine', ENGINES, engine, useEngine); if (await hasOther()) choice('api', names, own, drawWith);
}
/** In Safari a page that follows another one may be refused the graphics card, or lose it while the island starts, as if the one before still held it. The shaders that are made by then stay, so the next start gets further. So an engine that somebody chose gets two more chances. */
function anotherChance() {
  if (!OWN || viewer?.webgpu) return false;
  try { const again = Number(sessionStorage.again ?? 0); if (again >= 2) return false; sessionStorage.again = again + 1; } catch { return false; }
  turns++; leaving = true; viewer?.loop(null); setTimeout(() => location.reload(), 1000); return true;
}
/** The graphics card gave up. After WebGL 2 with three.js there is nothing else. */
function stopped({ api }) {
  if (leaving) return;
  if (viewer && anotherChance()) return;
  if (viewer && canAgain()) startAgain(); else if (api === 'WebGPU') drawWith('webgl'); else if (viewer) { lost = true; turns++; fail('The graphics card stopped drawing. Load the page again, or choose an island, to go on.'); $('hour').disabled = true; }
}
/** Brings an island. Whoever asks for another one meanwhile gets that: after every wait, an older turn gives way. */
async function grow(recipe, seed) {
  if (lost) { location.reload(); return; }
  const turn = ++turns, [made, since] = turn === 1 ? [first, began] : [generate(recipe, seed), performance.now()], covered = turn === 1 ? null : close(recipe, seed); island = { recipe, seed, seconds: 0 }; failed = false; away &&= turn === 1;
  mark(recipe, seed); $('walk').disabled = $('whale').disabled = true; if (location.search || turn > 1) document.title = `${named(recipe)} ${seed}, a procedural island`; tell();
  try {
    const world = await made; await covered; await letters; await viewer.idle; if (turn !== turns) return;
    if (!world) { fail(`No island grows from the number ${seed}. Try another one.`); return; }
    viewer.loop(null); viewer.show(world); untouched = asked.photo === null; compose(); await viewer.prepare();
    for (;;) {
      if (turn !== turns) return;
      // The window may have changed since.
      if (laid.width !== stage.clientWidth || laid.height !== stage.clientHeight) compose();
      viewer.frame(performance.now()); if (!viewer.blank()) break;
      // What a graphics card cannot draw it may still draw plainly.
      if (canAgain()) throw new Error('The picture is empty');
      if (viewer.quality === 'low') { fail(`${photo.classList.contains('ready') ? 'This is a photo. ' : ''}Your graphics card could not draw the living island.`); return; } await viewer.setQuality('low');
    }
    island.seconds = away ? 0 : (performance.now() - since) / 1000; $('walk').disabled = false; $('whale').disabled = !world.whale; body.classList.remove('growing'); tell(); rest(); viewer.loop(draw); window.__READY__ = true; // for tools/photos.sh
  } catch (error) { console.error(error); if (turn !== turns) return; if (canAgain()) startAgain(); else fail('This island could not be drawn. Load the page again, or try another one.'); }
}
function visit(recipe, seed) {
  const same = recipe === island.recipe && seed === island.seed;
  if (!same || failed) { writeAddress(same ? 'replaceState' : 'pushState', { recipe, seed }); grow(recipe, seed); } else if (!growing()) { viewer.setMode('air'); compose(); untouched = true; tell(); }
}

function setHour(hour) {
  viewer.setHour(hour); $('hour').value = hour; const { night, horizon } = viewer.atmosphere, minutes = Math.round(hour * 60) % 1440;
  const clock = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); $('clock').textContent = clock; $('hour').setAttribute('aria-valuetext', clock);
  if (hour !== HOUR && !failed) { photo.classList.remove('ready'); photo.removeAttribute('src'); }
  body.style.setProperty('--air', `#${horizon.getHexString()}`); body.style.setProperty('--light', night > 0.6 ? '#e4ebf7' : '#ffc861');
}

/** Draws plainer pictures where the device cannot keep up: fewer effects first, then fewer pixels. It never goes back, so that the picture does not flicker between two of them. */
let times = [], shown = 0, late = 0, coarse = 1;
function rest() { times = []; shown = 0; late = 0; }
/** The last picture stays while the shaders for it are made. */
function plainer(quality, scale) { viewer.setQuality(quality, scale).then(rest, (error) => { console.error(error); if (canAgain()) startAgain(); }); }
function keepUp(ms) {
  if (asked.quality || asked.photo !== null || viewer.busy) return;
  if (shown) times.push(ms - shown); shown = ms; const sum = times.reduce((a, b) => a + b, 0); if (times.length < 80 && sum < 2400) return;
  const usual = times.sort((a, b) => a - b)[times.length >> 1]; times = []; late = usual > 27 ? late + (usual > 55 ? 2 : 1) : 0; if (late < 2) return;
  const next = usual > 55 ? 'low' : STEPS[STEPS.indexOf(viewer.quality) + 1]; rest();
  if (viewer.quality !== 'low') plainer(next); else if (usual > 36 && coarse > 0.6) plainer('low', (coarse *= 0.8));
}
addEventListener('visibilitychange', () => { away ||= document.hidden; rest(); });

const arrows = new Set(), arm = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function draw(ms) { if (hourWanted !== null) { setHour(hourWanted); hourWanted = null; } keepUp(ms); viewer.frame(ms); }
function onFrame(passed) {
  const { camera, controls, mode } = viewer, on = (code) => (arrows.has(code) ? 1 : 0); let turn = 0, nearer = 0;
  if (mode === 'walk') viewer.look((on('ArrowRight') - on('ArrowLeft')) * passed * 2); else { turn = on('ArrowRight') - on('ArrowLeft'); nearer = on('ArrowUp') - on('ArrowDown'); }
  if (untouched && mode === 'air' && !growing() && !still.matches) { swayed += passed; turn += 0.0115 * Math.cos(swayed * 0.15); }
  if (turn || nearer) {
    arm.copy(camera.position).sub(controls.target).applyAxisAngle(UP, turn * passed); arm.setLength(THREE.MathUtils.clamp(arm.length() * Math.exp(-nearer * passed), controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(arm); camera.lookAt(controls.target);
  }
  name += ((mode === 'walk' ? 0 : 1) - name) * (1 - Math.exp(-passed * 4)); cover?.update(asked.photo === 'plain' ? 0 : name);
}
/** Phones have room for one word. */
function label(button, long, short = long) { button.innerHTML = `<span class="long">${long}</span><span class="short">${short}</span>`; }
function onMode(mode) {
  body.dataset.mode = mode; label($('walk'), ...(mode === 'walk' ? ['Back to the air'] : ['Walk around', 'Walk'])); label($('whale'), ...(mode === 'whale' ? ['Back to the island'] : ['Follow the whale', 'Whale']));
  arrows.clear(); keys.dispatchEvent(new Event('blur')); rest(); if (!growing()) tell();
}
function touched() { if (!untouched || growing()) return; untouched = false; if (viewer.mode === 'air') tell(); }

let settled = 0;
function resize() {
  const { clientWidth: w, clientHeight: h } = stage; if (!w || !h) return; shape = shapeOf(stage); viewer.setSize(w, h); rest();
  if (growing() && photo.hasAttribute('src') && photo.getAttribute('src') !== photoOf(island.recipe)) photo.src = photoOf(island.recipe);
  // The name was set for the old window.
  clearTimeout(settled); if (viewer.world) settled = setTimeout(async () => { await viewer.idle; if (viewer.mode === 'air' && !growing() && (untouched || shape !== laid.shape)) compose(); }, 150);
}

function listen() {
  $('band').inert = false;
  // Some computers have a touch screen, and some tablets a mouse.
  addEventListener('pointerdown', (e) => { if ((e.pointerType === 'touch') === touch) return; touch = !touch; body.classList.toggle('touch', touch); if (!growing()) tell(); }, true);
  $('walk').onclick = () => { touched(); viewer.setMode(viewer.mode === 'walk' ? 'air' : 'walk'); stage.focus({ preventScroll: true }); };
  $('whale').onclick = () => { touched(); viewer.setMode(viewer.mode === 'whale' ? 'air' : 'whale'); };
  $('another').onclick = () => visit(island.recipe, Math.floor(Math.random() * 100000));
  const typed = () => { const seed = parseSeed($('seed').value.trim(), null); if (seed === null) { $('seed').value = island.seed; say('The number can be anything from 0 to 4294967295.'); } else if (seed !== island.seed || failed) visit(island.recipe, seed); };
  $('seed').onchange = typed; $('band').onsubmit = (e) => { e.preventDefault(); if (failed) typed(); };
  for (const b of kinds) { b.onclick = () => visit(b.value, SHOWN[b.value]); b.onpointerenter = () => { new Image().src = photoOf(b.value); }; }
  $('hour').oninput = () => { hourWanted = Number($('hour').value); }; $('hour').onchange = () => { if (hourWanted !== null) { setHour(hourWanted); hourWanted = null; } writeAddress('replaceState'); };
  addEventListener('popstate', () => { const to = address(); hourWanted = null; if (to.hour !== viewer.atmosphere.hour) setHour(to.hour); if (to.recipe !== island.recipe || to.seed !== island.seed || failed) grow(to.recipe, to.seed); });
  for (const type of ['pointerdown', 'wheel']) viewer.canvas.addEventListener(type, touched, { passive: true });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#seed, dialog') || (e.target.id === 'hour' && /^(Arrow|Page|Home|End)/.test(e.code))) return;
    if (e.code === 'Escape' && viewer.mode !== 'air') viewer.setMode('air'); else if (viewer.mode === 'walk' && !/^Arrow(Left|Right)/.test(e.code)) press(e.code, true); else if (e.code.startsWith('Arrow')) { arrows.add(e.code); touched(); }
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => { arrows.delete(e.code); press(e.code, false); }); addEventListener('blur', () => { arrows.clear(); keys.dispatchEvent(new Event('blur')); });
  createStick($('stick'), press);
}

try {
  if (asked.photo !== null) body.classList.add('photo');
  shape = shapeOf(stage); tell();
  viewer = await createViewer({ parent: stage, keys, prefer: asked.prefer ?? USUAL, hour: asked.hour, onStop: stopped, onMode, onFrame, quality: asked.quality ?? (!touch ? 'high' : Math.min(innerWidth, innerHeight) < 600 ? 'low' : 'medium') });
  window.__WORLD__ = viewer; showApi(); onMode('air'); resize(); setHour(asked.hour); listen(); new ResizeObserver(resize).observe(stage);
  grow(asked.recipe, asked.seed);
} catch (error) {
  console.error(error); if (OWN && !anotherChance()) useEngine('three'); $('band').inert = true;
  const { recipe } = asked; mark(recipe, SHOWN[recipe]); photo.onload = () => photo.classList.add('ready'); photo.src = photoOf(recipe);
  say(`This is a photo of ${named(recipe)} ${SHOWN[recipe]}. ${/graphics card/.test(error) ? 'Your browser cannot draw the living island: it needs WebGL 2, which may be switched off or incomplete.' : 'The living island could not start. Load the page again.'}`);
}
