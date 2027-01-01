// The test page of a port: one moment of an island, drawn by three.js and by the engine of the port. What it shows is in the address, as check.mjs of the tests writes it: `only=three` leaves out the port, and `quick`
// leaves out three.js.
import * as THREE from 'three/webgpu';
import { generateWorld } from '@engine/world/generate.js';
import { buildWorld } from '@engine/world/build.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { createThree } from '@pixijs/bake/reference.js';
import { stand } from '@pixijs/bake/spots.js';
import { loadCodes } from '../codes.js';
import { GRASS } from '../objects.js';

/**
 * `own` is the name of the port and `start` starts its engine on a canvas: it gives `island`, which makes createIsland of the port, `draw` and `done`, which waits for the graphics card. `settle` is for a port that draws by itself until its
 * shaders are ready. What else it gives can be used in the
 * console.
 */
export async function trial(own, start) {
  const params = new URLSearchParams(location.search), text = (name, usual) => params.get(name) ?? usual, number = (name, usual) => Number(params.get(name) ?? usual), api = text('api', 'webgpu'), quality = text('quality', 'high'), at = text('at', 'street');
  const width = Math.round(1200 * number('size', 1)), height = Math.round(width * 0.6), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); }, pause = () => new Promise(requestAnimationFrame), density = GRASS[quality];
  const atmosphere = createAtmosphere({ hour: number('hour', 15.5) }), world = generateWorld(text('world', 'village'), number('seed', 26)), view = buildWorld(world, { atmosphere }), spot = stand(at, { world, view, atmosphere }), seconds = (spot.seconds += number('t', 0));
  if (params.has('reach')) spot.reach = number('reach'); if (params.has('wind')) view.wind = number('wind');
  // With `door` somebody stands at the first door from the beginning of `lead` on, so it is caught while it opens.
  if (params.has('door')) { const { at: door } = view.rooms[0].door; view.visitors = [new THREE.Vector3(door.x, door.y, door.z)]; }
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.3, 5500), stands = (eye) => { eye.position.copy(spot.position); eye.lookAt(spot.target); eye.updateMatrixWorld(); };
  /** The moments up to the one of the picture, a thirtieth of a second apart. Smoke, spray and doors go on from the one before, so each engine has to go through them in a page of its own. */
  const lead = Math.round(number('lead', 0) * 30), replay = (each) => { for (let i = 0; i < lead; i++) each(seconds - (lead - i) / 30); }; if (lead && !params.has('quick') && text('only') !== 'three') throw new Error('lead needs quick or only=three');

  const three = params.has('quick') ? null : await createThree(api, [width, height]); let again = null;
  if (three) { stands(camera); replay((s) => view.update(s, camera, density)); for (let i = 0; i < 2; i++) view.update(seconds, camera, density); again = await three.reference({ atmosphere, view, world, camera, quality, ...spot }); }
  if (text('only') === 'three') { window.DONE = true; return; }

  const canvas = Object.assign(document.createElement('canvas'), { id: own, width, height }); canvas.style.cssText = `width:${width}px;height:${height}px`; document.body.append(canvas);
  const coder = await loadCodes(api), { island: create, draw, done, settle = (it, update) => it.settle(() => { update(); draw(); }), ...more } = await start({ api, canvas, width, height }), island = await create({ coder, atmosphere, quality, width, height }), moment = (s, passed) => { island.update(s, { ...spot, passed }); draw(); };
  stands(island.camera); Object.assign(window, { draw, THREE, ...more, V: { world, view, camera: island.camera, atmosphere, island, spot } });
  if (params.has('scan')) {
    // Other seeds, one after the other, as somebody who presses "Next" has it.
    const n = number('scan', 20); for (let i = 1; i <= n; i++) { const next = generateWorld(world.recipe, number('seed', 26) + i * 37), shown = buildWorld(next, { atmosphere }); shown.wind = 3; try { island.show(next, shown); island.update(seconds + i, { ...spot, passed: 60, everything: true }); } catch (e) { throw new Error(`seed ${next.seed}: ${e.message}`); } island.sweep(); shown.dispose(); if (i % 4 === 0) await pause(); }
    log(`${n} seeds shown`); window.DONE = true; return;
  }
  // As in a game, all shaders are made first, also those of what only comes into sight later.
  log('shown', JSON.stringify(island.show(world, view))); await settle(island, () => island.update(lead ? seconds - lead / 30 : seconds, { ...spot, passed: 60, everything: true })); replay((s) => moment(s, 1 / 30));
  for (let i = 0; i < 4; i++) { moment(seconds, 60); await pause(); } log('ready', JSON.stringify(island.counts)); draw();
  if (params.has('speed')) {
    // Both engines draw the same moments by turns, each picture from a place of its own, and the clock stops when the graphics card is done.
    const gl = three.renderer.getContext?.(), one = new Uint8Array(4), ends = { three: () => (api === 'webgpu' ? three.renderer.backend.device.queue.onSubmittedWorkDone() : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)), [own]: done };
    const home = spot.position.clone(), n = number('speed', 30) || 30, sums = { three: [], [own]: [] }, draws = { three: (s) => again(s, undefined, density), [own]: (s) => moment(s, 1 / 60) }, eyes = { three: camera, [own]: island.camera }; let t = seconds;
    for (let round = 0; round < 7; round++) for (const who of round % 2 ? [own, 'three'] : ['three', own]) {
      await ends[who](); let script = 0; const from = performance.now(), { position } = eyes[who];
      for (let i = 0; i < n; i++) { t += 1 / 60; position.copy(home); position.x += Math.sin(i / 9) * 0.6; eyes[who].updateMatrixWorld(); const a = performance.now(); draws[who](t); script += performance.now() - a; if (i % 3 === 2) await ends[who](); }
      await ends[who](); if (round) sums[who].push([(performance.now() - from) / n, script / n]); await pause();
    }
    const sorted = (who, k) => sums[who].map((x) => x[k]).sort((a, b) => a - b), r = (x) => x.toFixed(2), [a, b, sa, sb] = [sorted('three', 0), sorted(own, 0), sorted('three', 1), sorted(own, 1)];
    log(`speed ${api} ${at}: three.js ${r(a[3])} ms (script ${r(sa[3])}), ${own} ${r(b[3])} ms (script ${r(sb[3])}), ${r(b[3] / a[3])} times; at best ${r(a[0])} and ${r(b[0])}, ${r(b[0] / a[0])} times`);
  }
  window.DONE = true;
}
