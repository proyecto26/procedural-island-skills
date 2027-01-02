import * as THREE from 'three/webgpu';
import { stream } from '../core/random.js';
import { disposeShapes, Kit, vary } from '../build/kit.js';
import { buildBridge } from '../build/bridges.js';
import { buildBuilding } from '../build/buildings.js';
import { createRooms } from '../build/interior.js';
import { buildFence, buildProp } from '../build/props.js';
import { clock, disposeDetails, SHARED } from '../render/detail.js';
import { createGround } from '../render/ground.js';
import { createHorizon, disposeHorizon } from '../render/horizon.js';
import { createPaving } from '../render/paving.js';
import { disposePictures } from '../render/leaves.js';
import { createDrift } from '../render/drift.js';
import { createCover, createRocks } from '../render/plants.js';
import { createTrees, disposeTrees } from '../render/trees.js';
import { createFlames, createSmoke, disposeFlames } from '../render/smoke.js';
import { createRiverGeometry } from '../render/water.js';
import { createWhale } from '../render/whale.js';
import { disposeSurfaces } from '../render/surfaces.js';

function lamp(kit, r, { x, y, z }) {
  kit.floor = y;
  kit.at([x, y, z], [r.range(0, 6)], () => {
    kit.light([0, 2.8, 0], 8);
    kit.add('cylinder', 'stone', [0, 0.05, 0], [0.42, 0.34, 0.42], '#8d857a'); kit.add('cylinder', 'metal', [0, 1.35, 0], [0.09, 2.5, 0.09], '#2c2f30');
    kit.add('box', 'glow', [0, 2.8, 0], [0.2, 0.3, 0.2], '#ffd9a0'); kit.add('cone', 'metal', [0, 3.07, 0], [0.44, 0.26, 0.44], '#2c2f30'); kit.add('box', 'metal', [0, 2.62, 0], [0.3, 0.05, 0.3], '#2c2f30');
    for (const a of [-1, 1]) for (const b of [-1, 1]) kit.add('box', 'metal', [a * 0.115, 2.8, b * 0.115], [0.022, 0.34, 0.022], '#2c2f30');
  });
}

function dock(kit, r, { x, y, z, angle, length }) {
  kit.at([x, y, z], [angle], () => {
    for (let d = -1.6; d < length; d += 0.27) kit.add('box', 'wood', [r.around(0.03), r.around(0.008), d], [2.2 + r.around(0.08), 0.07, 0.25], vary(r, '#8c7359', 0.18), [0, r.around(0.015), 0]);
    for (const s of [-1, 1]) { kit.add('box', 'wood', [s * 0.85, -0.12, length / 2 - 0.8], [0.14, 0.17, length + 1.4], '#6d5843'); for (let d = 0; d <= length; d += 2.4) kit.add('cylinder', 'wood', [s * 1.1, -1.8, d], [0.24, 5, 0.24], vary(r, '#6b5541')); }
  });
}

/** What never moves within its world. Three works out the place of each object again for every picture, and a town has thousands; this does so only when the world as a whole has moved. */
class Still extends THREE.Group {
  #was = new THREE.Matrix4().makeScale(0, 0, 0);
  updateMatrixWorld() {
    this.updateWorldMatrix(false, false, true); if (this.matrixWorld.equals(this.#was)) return;
    this.#was.copy(this.matrixWorld); super.updateMatrixWorld(true);
  }
}

/** Frees the shapes, materials and pictures that all worlds share. Only after the last world is disposed. */
export function disposeShared() { disposeShapes(); disposeSurfaces(); disposePictures(); disposeTrees(); disposeHorizon(); disposeFlames(); disposeDetails(); }

/**
 * Turns world data into three.js objects. Call `update` every frame and `dispose` before building another.
 * `horizon: false` leaves out the distant mountains, for a game that brings its own, and `rooms: false` the insides of the
 * houses, for a game in which nobody goes in. `visitors` is a list of places { x, y, z }, where people's feet are: doors open for them. `wind` is 1 as usual, 0 when
 * nothing moves, and at 2 or 3 trees and meadows toss and petals fly.
 */
export function buildWorld(world, { atmosphere, horizon = true, rooms = true }) {
  const root = new THREE.Group(), still = new Still(), eye = new THREE.Vector3(), kit = new Kit(), r = stream(world.seed, 'fittings');
  kit.open = rooms; const buildings = world.buildings.map((b) => { let leaves; kit.floor = b.y; kit.at([b.x, b.y, b.z], [b.angle], () => { leaves = buildBuilding(kit, b.plan); }); return { ...b, ...leaves }; });
  for (const l of world.lamps) lamp(kit, r, l);
  if (world.dock) dock(kit, r, world.dock);
  const things = stream(world.seed, 'props'); for (const p of world.props) buildProp(kit, things, p, world.field); for (const f of world.fences) buildFence(kit, things, f);
  const spans = stream(world.seed, 'spans'); for (const b of world.bridges) buildBridge(kit, spans, b);
  const ground = createGround(world), cover = createCover(world), trees = createTrees(world), rocks = createRocks(world), apart = [...trees.parts, ...rocks.parts];
  const far = horizon && createHorizon(atmosphere, world.seed);
  root.add(still); still.add(ground.mesh, createPaving(world), kit.build(), trees.group, rocks.group, cover.group);
  const inside = rooms && createRooms(buildings, kit); if (inside) still.add(inside.group);
  const smoke = createSmoke(kit.smoke, atmosphere); still.add(smoke.mesh, createFlames(kit.fires)); const drift = createDrift(world); still.add(drift.mesh);
  if (far) still.add(far.group);
  const whale = world.whale && createWhale(world.whale, atmosphere); if (whale) { root.add(whale.group); whale.update(0); }
  root.updateMatrixWorld(true);
  const river = world.river && createRiverGeometry(world);
  const view = {
    root, river, whale, groundMap: ground.map, parts: kit.count, lights: kit.lights, visitors: [], wind: 1, rooms: inside ? inside.rooms : [],
    update(time, camera, density) { SHARED.uTime.value = clock(time); SHARED.uWind.value = view.wind; drift.update(view.wind); cover.update(camera, density); camera.getWorldPosition(eye); for (const part of apart) part.update(eye, camera.projectionMatrix.elements[5]); smoke.update(); far && far.update(); if (inside) inside.update(time, camera, view.visitors); else SHARED.uInside.value = 0; whale && whale.update(time); },
    dispose() { root.removeFromParent(); root.clear(); ground.map.dispose(); river?.dispose(); inside && inside.dispose(); whale && whale.dispose();
      // Shapes and surfaces marked `shared` serve every world. The rest belongs to this one, but for what the game has added.
      const owned = new Set(cover.owned);
      // A mesh is freed too, even if its shape and surface are shared: the renderer remembers all that it has drawn, and with one mesh the whole world.
      still.traverse((o) => { if (o.isMesh) owned.add(o); for (const part of [o.geometry, o.material]) if (part && !part.userData.shared) owned.add(part); });
      for (const part of owned) part.dispose();
    },
  };
  return view;
}
