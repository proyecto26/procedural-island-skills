// The page: what its controls do, how one island gives way to the next, and what visitors read meanwhile.
import * as THREE from 'three';
import { createCover } from './cover.js';
import { parseSeed } from './engine/core/random.js';
import { generateWorld, reviveWorld, VERSION } from './engine/world/generate.js';
import { createStick } from './stick.js';
import { createViewer } from './viewer.js';

/* global SHOWN, shapeOf -- index.html has them, for what it does before this file arrives */
/** When the photos were taken. */
const HOUR = 15.5, STEPS = ['high', 'medium', 'low'];
/** How generateWorld tells that a number gives no island. Anything else that it throws is a fault. */
const NONE = /no valid world/;
const $ = (id) => document.getElementById(id), { body } = document, stage = $('stage'), photo = $('photo'), kinds = [...document.querySelectorAll('#kinds button')];
const wait = (ms) => new Promise((done) => setTimeout(done, ms)), say = (text) => { $('caption').textContent = text; }, named = (word) => word[0].toUpperCase() + word.slice(1);
const still = matchMedia('(prefers-reduced-motion: reduce)'), growing = () => body.classList.contains('growing');
let touch = matchMedia('(pointer: coarse)').matches; body.classList.toggle('touch', touch);

/** What the address asks for. What it leaves out or gets wrong is as usual. */
function address() {
  const q = new URLSearchParams(location.search), world = q.get('world') ?? '', recipe = Object.hasOwn(SHOWN, world) ? world : 'village', hour = Number(q.get('hour') ?? NaN);
  return { recipe, seed: parseSeed(q.get('seed'), SHOWN[recipe]), hour: hour >= 0 && hour <= 24 ? Math.round(hour * 10) / 10 : HOUR, quality: STEPS.find((name) => name === q.get('quality')), photo: q.get('photo') };
}
function writeAddress(how, { recipe, seed } = island) {
  const q = new URLSearchParams(location.search); q.set('world', recipe); q.set('seed', seed); if (viewer.atmosphere.hour === HOUR) q.delete('hour'); else q.set('hour', viewer.atmosphere.hour.toFixed(1));
  history[how](null, '', `?${q}`);
}

const asked = address(), keys = new EventTarget(), press = (code, on) => keys.dispatchEvent(Object.assign(new Event(on ? 'keydown' : 'keyup'), { code }));
let viewer, cover, island = { recipe: asked.recipe, seed: asked.seed, seconds: 0 };
/** Until somebody touches it, the picture sways a little, so that the peaks move in front of the name. */
let untouched = asked.photo === null, swayed = 0, name = 1, shape = 'wide', laid = {}, hourWanted = null;
/** After a failure the fog stays, and every control that asks for an island tries again. A graphics card that gave up only comes back with a new page. */
let turns = 0, failed = false, lost = false;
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
  else say(`${contents(viewer.world)}, all grown from the number ${island.seed} in ${island.seconds.toFixed(1)} seconds.${untouched ? ` Drag to turn it, ${touch ? 'pinch' : 'scroll'} to come closer.` : ''}`);
}

let worker = null, asking = null, alone = false;
/** Has a worker make an island. Gives null if none grows from the number. Fails if the worker does not start, breaks or comes from another version of the page. */
function ask(recipe, seed) {
  return new Promise((resolve, reject) => {
    let late; if (!worker) { worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }); late = setTimeout(reject, 10000, new Error('The worker does not start')); }
    worker.onerror = worker.onmessageerror = () => { clearTimeout(late); reject(new Error('The worker broke')); };
    worker.onmessage = ({ data: { started, world } }) => {
      clearTimeout(late); if (started) return;
      if (world && world.version !== VERSION) reject(new Error('The worker has another version of the engine')); else try { resolve(world ? reviveWorld(world) : null); } catch (error) { reject(error); }
    };
    worker.postMessage({ recipe, seed });
  });
}
/** Asking for an island gives up on the one that is still being made. Once a worker has failed, the page makes its islands itself. */
async function generate(recipe, seed) {
  const mine = {}, dismiss = () => { worker?.terminate(); worker = null; }; if (asking) dismiss(); asking = mine;
  try {
    if (!alone) try { return await ask(recipe, seed); } catch (error) { if (asking !== mine) return null; console.warn(error); dismiss(); alone = true; }
    // Not before there is fog, for the page stands still meanwhile.
    await wait(500); return asking === mine ? generateWorld(recipe, seed) : null;
  } catch (error) { if (NONE.test(error)) return null; throw error; } finally { if (asking === mine) asking = null; }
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
  if (!cover) { cover = createCover(viewer, 'Grenze, Georgia, serif'); viewer.scene.add(cover.group); }
  cover.write(named(island.recipe), island.seed, shape === 'tall'); cover.compose(viewer.world); swayed = 0; laid = { shape, width: stage.clientWidth, height: stage.clientHeight };
}

/** Says which island the controls stand for. */
function mark(recipe, seed) { $('seed').value = seed; for (const b of kinds) if (b.value === recipe) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
/** Ends in the fog, or on a photo, with the controls ready for another try. */
function fail(words) { failed = true; window.__READY__ = false; viewer.renderer.setAnimationLoop(null); viewer.setMode('air'); $('walk').disabled = $('whale').disabled = true; if (!growing()) close(island.recipe, island.seed); say(words); }
/** Brings an island. Whoever asks for another one meanwhile gets that: after every wait, an older turn gives way. */
async function grow(recipe, seed) {
  if (lost) { location.reload(); return; }
  const turn = ++turns, began = performance.now(), covered = turn === 1 ? null : close(recipe, seed); island = { recipe, seed, seconds: 0 }; failed = false;
  mark(recipe, seed); $('walk').disabled = $('whale').disabled = true; if (location.search || turn > 1) document.title = `${named(recipe)} ${seed}, a procedural island`; tell();
  try {
    const made = generate(recipe, seed); if (turn === 1) viewer.warmUp();
    const world = await made; await covered; await letters; if (turn !== turns) return;
    if (!world) { fail(`No island grows from the number ${seed}. Try another one.`); return; }
    viewer.renderer.setAnimationLoop(null); viewer.show(world); untouched = asked.photo === null; compose();
    for (;;) {
      await viewer.prepare(); if (turn !== turns) return;
      viewer.frame(performance.now()); if (!(await viewer.drawn()) || turn !== turns) return;
      // The window may have changed since.
      if (laid.width !== stage.clientWidth || laid.height !== stage.clientHeight) compose();
      viewer.frame(performance.now()); if (!viewer.blank()) break;
      // What a graphics card cannot draw it may still draw plainly.
      if (viewer.quality === 'low') { fail(`${photo.classList.contains('ready') ? 'This is a photo. ' : ''}Your graphics card could not draw the living island.`); return; } viewer.setQuality('low');
    }
    island.seconds = (performance.now() - began) / 1000; $('walk').disabled = false; $('whale').disabled = !world.whale; body.classList.remove('growing'); tell(); rest(); viewer.renderer.setAnimationLoop(draw); window.__READY__ = true; // for tools/photos.sh
  } catch (error) { console.error(error); if (turn === turns) fail('This island could not be drawn. Load the page again, or try another one.'); }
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
function keepUp(ms) {
  if (asked.quality || asked.photo !== null) return;
  if (shown) times.push(ms - shown); shown = ms; const sum = times.reduce((a, b) => a + b, 0); if (times.length < 80 && sum < 2400) return;
  const usual = times.sort((a, b) => a - b)[times.length >> 1]; times = []; late = usual > 27 ? late + (usual > 55 ? 2 : 1) : 0; if (late < 2) return;
  const next = usual > 55 ? 'low' : STEPS[STEPS.indexOf(viewer.quality) + 1]; rest();
  if (viewer.quality !== 'low') viewer.setQuality(next); else if (usual > 36 && coarse > 0.6) viewer.setQuality('low', (coarse *= 0.8));
}
addEventListener('visibilitychange', rest);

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
  clearTimeout(settled); if (viewer.world) settled = setTimeout(() => { if (viewer.mode === 'air' && !growing() && (untouched || shape !== laid.shape)) compose(); }, 150);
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
  for (const type of ['pointerdown', 'wheel']) viewer.renderer.domElement.addEventListener(type, touched, { passive: true });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#seed, dialog') || (e.target.id === 'hour' && /^(Arrow|Page|Home|End)/.test(e.code))) return;
    if (e.code === 'Escape' && viewer.mode !== 'air') viewer.setMode('air'); else if (viewer.mode === 'walk' && !/^Arrow(Left|Right)/.test(e.code)) press(e.code, true); else if (e.code.startsWith('Arrow')) { arrows.add(e.code); touched(); }
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => { arrows.delete(e.code); press(e.code, false); }); addEventListener('blur', () => { arrows.clear(); keys.dispatchEvent(new Event('blur')); });
  createStick($('stick'), press);
  viewer.renderer.domElement.addEventListener('webglcontextlost', () => { lost = true; turns++; fail('The graphics card stopped drawing. Load the page again, or choose an island, to go on.'); $('hour').disabled = true; });
}

try {
  if (asked.photo !== null) body.classList.add('photo');
  shape = shapeOf(stage); tell();
  viewer = createViewer({ parent: stage, keys, hour: asked.hour, onMode, onFrame, quality: asked.quality ?? (!touch ? 'high' : Math.min(innerWidth, innerHeight) < 600 ? 'low' : 'medium') });
  window.__WORLD__ = viewer; onMode('air'); resize(); setHour(asked.hour); listen(); new ResizeObserver(resize).observe(stage);
  grow(asked.recipe, asked.seed);
} catch (error) {
  console.error(error); $('band').inert = true;
  const { recipe } = asked; mark(recipe, SHOWN[recipe]); photo.onload = () => photo.classList.add('ready'); photo.src = photoOf(recipe);
  say(`This is a photo of ${named(recipe)} ${SHOWN[recipe]}. ${/WebGL context|graphics card/.test(error) ? 'Your browser cannot draw the living island: it needs WebGL 2, which may be switched off or incomplete.' : 'The living island could not start. Load the page again.'}`);
}
