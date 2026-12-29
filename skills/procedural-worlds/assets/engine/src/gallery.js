// Three buildings on a plain ground: the place to judge detail before a whole world.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseSeed } from './core/random.js';
import { Kit } from './build/kit.js';
import { buildBuilding } from './build/buildings.js';
import { createRooms } from './build/interior.js';
import { planBuilding } from './build/plans.js';
import { floorAt, insideWall, roomOf } from './build/rooms.js';
import { surface } from './render/surfaces.js';
import { createPipeline } from './render/pipeline.js';
import { createRenderer } from './render/renderer.js';
import { createAtmosphere, createEnvironment, createSky } from './render/sky.js';

const params = new URLSearchParams(location.search), seed = parseSeed(params.get('seed'), 7);
const renderer = await createRenderer({ prefer: ['webgpu', 'webgl'].find((k) => params.has(k)) });
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const atmosphere = createAtmosphere({ hour: Number(params.get('hour') ?? 15.5) });
const pipeline = createPipeline(renderer, { atmosphere, quality: params.get('quality') ?? 'high' });
const scene = new THREE.Scene(), sky = createSky(atmosphere);
scene.environment = createEnvironment(renderer, atmosphere).texture;
scene.environmentIntensity = atmosphere.ambient;
scene.add(sky.mesh);
const sun = new THREE.DirectionalLight(atmosphere.sunColor, atmosphere.strength);
sun.position.copy(atmosphere.sunDirection).multiplyScalar(60);
sun.castShadow = true; sun.shadow.mapSize.setScalar(pipeline.quality.shadow); sun.shadow.normalBias = 0.03; sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 5, far: 130 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#59683c', roughness: 1 }));
ground.receiveShadow = true; scene.add(ground);
const kit = new Kit(), started = performance.now(); kit.open = true;
// ?kind=house shows three of a kind, ?style=chalet a style, and ?inside the ground floor of the one in the middle, or ?inside=1 the storey above it. That one then is the first from its seed on which has such a storey.
const kinds = params.get('kind') ? Array(3).fill(params.get('kind')) : ['tower', 'house', 'town'];
const storey = params.has('inside') ? Number(params.get('inside')) : null, planOf = (i, from) => planBuilding(from, { kind: kinds[i], style: params.get('style') ?? undefined });
const plans = kinds.map((_, i) => { let k = 0; if (i === 1 && storey !== null) while (k < 200 && !roomOf(planOf(i, seed + i + k), storey)) k++; return planOf(i, seed + i + (k % 200)); });
const placed = plans.map((plan, i) => { const b = { x: [-12, 0, 13][i], y: 0, z: 0, angle: 0, reach: 9, plan }; let leaves; kit.at([b.x, 0, 0], [0], () => { leaves = buildBuilding(kit, b.plan); }); return { ...b, ...leaves }; });
const rooms = createRooms(placed, kit), buildings = kit.build(); buildings.add(rooms.group); scene.add(buildings); buildings.updateMatrixWorld(true);
pipeline.setWorld({ root: buildings, radius: 26, lights: kit.lights });
const camera = new THREE.PerspectiveCamera(36, 1, 0.3, 2000), controls = new OrbitControls(camera, renderer.domElement);
camera.position.set(-9, 6, 29); controls.target.set(0, 4.2, 0);
const room = storey !== null && roomOf(placed[1].plan, storey);
if (room) {
  // From the free place nearest to a corner in front, turning about the middle of the room.
  const { main: { w, d }, floor } = room, places = []; for (let x = -w / 2; x < w / 2; x += 0.1) for (let z = -d / 2; z < d / 2; z += 0.1) if (floorAt(placed[1], x, z, undefined, floor) === floor && !insideWall(placed[1], x, z, 0.3, floor)) places.push({ x, z, away: Math.hypot(w / 2 - 0.5 - x, d / 2 - 0.5 - z) });
  const { x, z } = places.reduce((a, p) => (p.away < a.away ? p : a)); camera.position.set(x, floor + 1.62, z); controls.target.set(0, room.floor + 1.2, 0);
  Object.assign(camera, { fov: 62, near: 0.06 }); controls.maxDistance = camera.position.distanceTo(controls.target); renderer.toneMappingExposure *= 1.6; pipeline.uniforms.blur.value = 0;
}
controls.update();
const resize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); pipeline.setSize(innerWidth, innerHeight); };
resize();
// Doors open for a camera that comes from outside.
const move = (seconds) => { controls.update(); sky.update(seconds); rooms.update(seconds, camera, room ? [] : [camera.position]); pipeline.uniforms.focus.value = camera.position.distanceTo(controls.target); };
move(0); await pipeline.prepare(scene, camera).catch(console.error);
addEventListener('resize', resize); resize();
let frames = 0, last = performance.now();
renderer.setAnimationLoop((ms) => {
  move(ms / 1000);
  pipeline.render(scene, camera);
  if (++frames === 60) { window.__STATS__ = { fps: Math.round(60000 / (performance.now() - last)), parts: kit.count, calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }; frames = 0; last = performance.now(); }
});
window.__WORLD__ = { camera, controls, renderer, scene, rooms, placed, buildMs: performance.now() - started, surface };
