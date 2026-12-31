// The test page: one moment of an island, drawn by three.js and by PixiJS 3D. In pixi.html there is PixiJS only.
import * as THREE from 'three/webgpu';
import * as P3 from '@pixi/3d';
import { Application, RendererType } from 'pixi.js';
import { generateWorld } from '@engine/world/generate.js';
import { buildWorld } from '@engine/world/build.js';
import { createAtmosphere } from '@engine/render/sky.js';
import { createCode } from './code.js';
import { roomLight, surface, SURFACES } from '@engine/render/surfaces.js';
import { createIsland } from '../src/island.js';
import { createThree } from './reference.js';
import { stand } from './spots.js';

const params = new URLSearchParams(location.search), text = (name, usual) => params.get(name) ?? usual, number = (name, usual) => Number(params.get(name) ?? usual), asked = text('api', 'webgpu'), quality = text('quality', 'high');
const W = Math.round(1200 * number('size', 1)), H = Math.round(W * 0.6), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); }, pause = () => new Promise(requestAnimationFrame);
const app = new Application(); await app.init({ width: W, height: H, preference: asked, antialias: quality !== 'low', backgroundColor: 0x88aacc, preserveDrawingBuffer: true, useBackBuffer: true }); app.canvas.id = 'pixi'; document.body.append(app.canvas); app.ticker.stop();
const api = app.renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl'; if (params.has('strict') && api !== asked) throw new Error(`PixiJS draws with ${api}, not with ${asked}`);
const atmosphere = createAtmosphere({ hour: number('hour', 15.5) }), world = generateWorld(text('world', 'village'), number('seed', 26)), view = buildWorld(world, { atmosphere });
// Three.js, for a picture to compare with and for the code. In the page with PixiJS only both are missing.
const three = await createThree(api, [W, H]), coder = await createCode(api, three?.renderer, params.has('check'));
const island = createIsland(app, { coder, atmosphere, quality, width: W, height: H }), { camera } = island, spot = stand(text('at', 'street'), { world, view, atmosphere }), seconds = (spot.seconds += number('t', 0));
if (params.has('reach')) spot.reach = number('reach'); if (params.has('wind')) view.wind = number('wind');
camera.position.copy(spot.position); camera.lookAt(spot.target); camera.updateMatrixWorld();
const GRASS = { low: 0.35, medium: 0.7, high: 1 }[quality], lead = number('lead', 0);
// With `door` somebody stands at the first door from the beginning of `lead` on, so it is caught while it opens.
if (params.has('door')) { const { at } = view.rooms[0].door; view.visitors = [new THREE.Vector3(at.x, at.y, at.z)]; }
/** The moments up to the one of the picture, a thirtieth of a second apart. Each engine goes through them in a page of its own. */
function replay(each) { const n = Math.round(lead * 30); for (let i = 0; i < n; i++) each(seconds - (n - i) / 30); }
if (three || !lead) { replay((s) => view.update(s, camera, GRASS)); for (let i = 0; i < 2; i++) view.update(seconds, camera, GRASS); }
Object.assign(window, { THREE, P3, APP: app, V: { world, view, camera, atmosphere, island, spot, density: GRASS } });

if (three && !params.has('quick')) await three.reference({ atmosphere, view, world, camera, quality, ...spot });
if (three && params.get('only') === 'three') { window.DONE = true; throw new Error('three.js only: the end'); }
window.THREEJS = three; window.REF = () => three.reference({ atmosphere, view, world, camera, quality, ...spot });
log('ready for PixiJS', Math.round(performance.now()), 'ms');
const { copies, batches } = island.show(world, view); if (/frozen|spray/.test(params.get('fault'))) { island.update(seconds - lead, { ...spot, passed: 60 }); for (const t of island.things) if (params.get('fault') === 'spray' ? t.o.name === 'spray' : t.o.isSkinnedMesh) t.sync = () => {}; }
if (lead && !three) replay((s) => { island.update(s, { ...spot, passed: 1 / 30 }); app.render(); }); island.update(seconds, { ...spot, passed: 60, everything: params.has('bake') });
// The picture of the whole island for the haze is taken without the whale, so its own shadow comes with the next one.
if (!params.has('bake')) { app.render(); island.update(seconds, { ...spot, passed: 60 }); }
// Another seed may need a surface that this world does without, so all of them are translated, for the street and for rooms.
if (params.has('all')) { const shape = island.things.find(({ o }) => /^box\|/.test(o.name)).o.geometry, room = roomLight(); for (const name of SURFACES) for (const light of [undefined, room]) island.translate(surface(name, false, light), shape); }
if (params.has('scan')) {
  // Other seeds, one after the other, as somebody who presses "Next" has it.
  const from = number('seed', 26), n = number('scan', 20); for (let i = 1; i <= n; i++) { const next = generateWorld(text('world', 'village'), from + i * 37), shown = buildWorld(next, { atmosphere }); shown.wind = 3; try { island.show(next, shown); island.update(seconds + i, { ...spot, passed: 60, everything: true }); } catch (e) { throw new Error(`seed ${next.seed}: ${e.message}`); } island.sweep(); shown.dispose(); if (i % 4 === 0) await pause(); }
  log(`${n} seeds shown`); window.DONE = true; throw new Error('three.js only: the end');
}
log(`${island.things.length} things, ${copies} copies in ${batches} batches, ${JSON.stringify(island.counts)}`);

if (params.has('run')) {
  // Comes here on foot from six metres away while the day goes by, frame after frame. What is left behind must not show: the last picture has to be that of a page just opened.
  const n = number('run', 60), end = camera.position.clone(), way = spot.target.clone().sub(end).normalize(), { hour } = atmosphere;
  for (let i = 0; i < n; i++) { const left = 1 - i / n; atmosphere.setHour(hour - 8 * left); camera.position.copy(end).addScaledVector(way, -6 * left); island.update(seconds - 3 * left, { ...spot, passed: 1 / 20 }); app.render(); if (i % 4 === 0) await pause(); }
  atmosphere.setHour(hour); camera.position.copy(end); for (let i = 0; i < 2; i++) island.update(seconds, { ...spot, passed: 60 });
}

// Faults on purpose, to see that compare.mjs finds them.
const fault = params.get('fault');
if (fault) {
  const { root } = island.view3d, hide = (test) => { for (const t of island.things) if (test(t.o)) { t.sync(false); t.sync = () => {}; } };
  if (fault === 'shadows') island.sun.castShadow = false; if (fault === 'whale') hide((o) => o.isSkinnedMesh); if (fault === 'leaves') hide((o) => /lea|foliage|crown/i.test(`${o.name} ${o.material.name} ${o.material.key ?? ''}`));
  if (fault === 'haze') island.uniforms.density.value = 0; if (fault === 'hour') { atmosphere.setHour(atmosphere.hour + 1.5); island.update(seconds, { ...spot, passed: 60 }); } if (fault === 'lamps') { view.lights.length = 0; island.update(seconds, { ...spot, passed: 60 }); }
  if (fault === 'beams') { const [, wide] = island.view3d.root.children.filter((c) => c.shadow && c.castShadow); wide.castShadow = false; } if (fault === 'thing') hide((o) => /^(bud|leaf)\|leaf/.test(o.name)); if (fault === 'late') island.update(seconds + 3, { ...spot, passed: 60 }); if (!['shadows', 'whale', 'leaves', 'haze', 'hour', 'lamps', 'late', 'thing', 'beams', 'frozen', 'spray'].includes(fault)) throw new Error(`no fault ${fault}`);
}

if (params.has('guest')) {
  // What a person who makes a game would add: things of PixiJS 3D itself, that know nothing about the island.
  const { position: from, target } = spot, d = target.clone().sub(from).setY(0).normalize(), side = new THREE.Vector3(-d.z, 0, d.x), place = (a, s) => { const x = from.x + d.x * a + side.x * s, z = from.z + d.z * a + side.z * s; return { x, y: world.field.heightAt(x, z), z }; }, a = place(9.6, 1.5), t = place(9.9, -0.4);
  island.view3d.root.addChild(new P3.Mesh3D({ geometry: new P3.CapsuleGeometry({ radius: 0.32, height: 1.75 }), material: new P3.Material3D({ baseColor: 0xd9382f, roughness: 0.45 }), position: { ...a, y: a.y + 0.88 } }), new P3.PointLight({ color: 0xff8a30, intensity: 60, range: 9, position: { ...t, y: t.y + 1.3 } }), new P3.Mesh3D({ geometry: new P3.SphereGeometry({ radius: 0.12 }), material: new P3.Material3D({ baseColor: 0xff9040, emissive: { color: 0xff8a30, strength: 6 } }), position: { ...t, y: t.y + 1.3 }, castShadow: false }));
}
if (!params.has('bake')) for (let i = 0; i < 4; i++) { const t0 = performance.now(); app.render(); log('frame', i, Math.round(performance.now() - t0), 'ms'); await pause(); }
if (params.has('fps')) {
  // The clock goes on by a sixtieth of a second with every frame, so that every device draws the same.
  const n = number('frames', 240), times = []; let last = performance.now();
  for (let i = 0; i < n; i++) { if (!params.has('still')) island.update(seconds + i / 60, { ...spot, passed: 1 / 60 }); app.render(); await pause(); const now = performance.now(); times.push(now - last); last = now; }
  const late = times.slice(n / 2).sort((a, b) => a - b), part = (k) => late[Math.min(late.length - 1, Math.floor(late.length * k))].toFixed(1); log('frames: first second', times.slice(0, 60).reduce((a, b) => a + b, 0).toFixed(0), 'ms; later median', part(0.5), 'ms, 95%', part(0.95), 'ms, worst', part(1), 'ms');
}
log('pixi done', Math.round(performance.now()), 'ms'); window.DONE = true;
// In pixi.html, src/watch.html shows the results and may take them to an address in the local network, with a small picture.
if (params.has('fps') && window.takeBack) {
  const small = document.createElement('canvas'); small.width = 400; small.height = 240; app.render(); small.getContext('2d').drawImage(app.canvas, 0, 0, 400, 240);
  window.takeBack([`${api} asked ${asked}, gpu ${Boolean(navigator.gpu)}, ${innerWidth}x${innerHeight} @${devicePixelRatio}`, ...window.LOG.filter((l) => /^(ready|frame|pixi done)/.test(l)).map((l) => l.slice(0, 500))], small.toDataURL('image/jpeg', 0.6).split(',')[1]);
}
