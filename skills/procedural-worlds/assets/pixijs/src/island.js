// A generated island as live objects of PixiJS 3D: its own meshes, batches, materials, lights, shadows and passes. The engine decides what is where and what moves; this keeps the objects of
// PixiJS in step with it. Add your own to `view3d.root`.
import * as THREE from 'three/webgpu';
import { Mesh3D, View3D } from '@pixi/3d';
import { RendererType } from 'pixi.js';
import { QUALITY } from '@engine/render/pipeline.js';
import { createSky } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';
import { details } from '@engine/render/detail.js';
import { createFinish } from '@ports/finish.js';
import { createKeeper } from '@ports/keep.js';
import { fillWater, GRASS, kindOf, watersOf } from '@ports/objects.js';
import { CAREFUL, noEmptySizes, onlyShadow } from './careful.js';
import { createDaylight } from './daylight.js';
import { softenEdges } from './edges.js';
import { createFrame } from './frame.js';
import { createMaterials } from './materials.js';
import { createShapes } from './shapes.js';
import { giveSmallBuffers } from './smallbuffers.js';
import { createTextures } from './textures.js';
import { createThings } from './things.js';

const SHADOW = { 1024: 'medium', 2048: 'high', 4096: 'ultra' };
/** Renderers that show an island: two at once would share its passes and shadows. */
const busy = new WeakSet();

/**
 * `app` is an Application of PixiJS that has been initialised, and `coder` comes from ports/codes.js. `quality` is 'low', 'medium' or 'high'. `camera` belongs to three.js, as the engine
 * reads it, and may come from the caller: move it, call `update`, and that of PixiJS follows. One island at a time: the engine has one clock.
 */
export function createIsland(app, options) {
  const { renderer } = app; if (busy.has(renderer)) throw new Error('This renderer already shows an island: dispose of it first.');
  const { keep, dispose } = createKeeper(); busy.add(renderer); keep({ dispose: () => busy.delete(renderer) });
  try { return open(app, options, keep, dispose); } catch (error) { dispose(); throw error; }
}

function open(app, { coder, atmosphere, quality = 'high', width, height, camera = new THREE.PerspectiveCamera(36, width / height, 0.3, 5500) }, keep, dispose) {
  const { renderer } = app, wgsl = renderer.type === RendererType.WEBGPU, Q = QUALITY[quality], whole = Boolean(Q.mist);
  if (wgsl) { camera.coordinateSystem = THREE.WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
  const smallBuffers = giveSmallBuffers(renderer), softEdges = softenEdges(renderer); if (CAREFUL && wgsl) noEmptySizes(renderer);
  const water = keep(createWater({ atmosphere })), sky = keep(createSky(atmosphere)), textures = keep(createTextures(renderer)), shapes = keep(createShapes());
  const finish = createFinish(coder, { camera, atmosphere, Q }), frame = keep(createFrame({ finish, textures, Q, wgsl }));
  const view3d = app.stage.addChild(new View3D({ width, height, shadowQuality: SHADOW[Q.shadow], toneMapping: 'none', passes: frame.passes })); keep({ dispose() { view3d.removeFromParent(); view3d.destroy(); } });
  const daylight = keep(createDaylight(renderer, { coder, atmosphere, textures, view3d, whole })), materials = keep(createMaterials({ coder, textures, around: daylight.around, whole, wgsl })), owners = [textures, shapes, materials];
  const ahead = new THREE.Vector3(0, 0, -1), sight = new THREE.Frustum(), near = new THREE.Sphere(); if (whole) onlyShadow(view3d, daylight.wide, camera.position, ahead);
  const maker = createThings(view3d, { camera, shapes, materials, atmosphere, sight, near, taking: () => daylight.taking, cull: CAREFUL ? 'cpu' : 'gpu', mirror: Q.mirror });
  sky.mesh.material.key = 'sky'; const skyOf = () => [shapes.of(sky.mesh.geometry), materials.of(sky.mesh.material, sky.mesh.geometry)];
  const [domeShape, heaven] = skyOf(), dome = view3d.root.addChild(new Mesh3D({ geometry: domeShape, material: heaven.material, castShadow: false, receiveShadow: false })); dome.scale.set(400);

  let world = null, view = null, things = [], batches = []; const stats = { copies: 0, batches: 0 };
  function empty() { maker.clear(); things = []; batches = []; }
  keep({ dispose: empty });
  /** Takes the last world away. What the sky, the passes and the light use stays. */
  function begin() { empty(); for (const owner of owners) owner.begin(); skyOf(); for (const map of Object.values(details())) textures.of(map); }
  /** Shows a world from generateWorld and its objects from buildWorld, in the place of the last one, which the caller disposes of. */
  function show(next, nextView) {
    begin(); world = next; view = nextView;
    fillWater(water, world, view, Q.mirror); view.root.updateMatrixWorld(true); const copies = [];
    view.root.traverse((o) => { if (kindOf(o) === 'copies') copies.push(o); else { const thing = maker.of(o); if (thing) things.push(thing); } });
    if (view.whale) things.push(maker.spray(view.whale.spray)); for (const o of watersOf(water)) things.push(maker.water(o, view));
    batches = maker.batchesOf(copies); for (const { parts } of batches) things.push(...parts);
    stats.copies = copies.reduce((n, o) => n + o.instanceMatrix.count, 0); stats.batches = batches.length; daylight.fit(world); return stats;
  }
  /** Frees what the last world had and this one does not use. */
  function sweep() { for (const owner of owners) owner.sweep(); }

  const looked = new THREE.Vector3(), looking = new THREE.Matrix4(), shown = new Set();
  /** Notes what the engine shows: what is visible and in nothing that is not. */
  function mark(o, visible, everything) { const is = everything || (visible && o.visible); if (is) shown.add(o); for (const c of o.children) mark(c, is, everything); }
  /** Has the camera of PixiJS, and the sky around it, follow that of the engine. */
  function follow() {
    const { position: p, fov, near: from, far } = camera, eye = view3d.camera; Object.assign(eye, { fov, near: from, far }); eye.position.set(p.x, p.y, p.z); dome.position.set(p.x, p.y, p.z);
    camera.getWorldDirection(ahead); looked.addVectors(p, ahead); eye.lookAt({ x: looked.x, y: looked.y, z: looked.z });
    sight.setFromProjectionMatrix(looking.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  }

  const island = {
    view3d, camera, water, sky, sun: daylight.sun, uniforms: finish.uniforms, quality: Q, stats, smallBuffers, softEdges,
    get things() { return things; }, get counts() { return { shapes: shapes.count(), materials: materials.count(), pictures: textures.count(), things: things.length }; },
    show, sweep,
    /** Shows no world, as after one that could not be shown. */
    clear() { begin(); sweep(); },
    /** Has the light from around and the shadows that are only taken now and then made again with the next `update`. */
    refresh: () => daylight.refresh(),
    /** Only for bake.mjs: has a surface translated that this world does not show. */
    translate(source, geometry) { materials.of(source, geometry, { copies: true }); },
    /** `ratio` is how many real pixels there are to one of CSS. */
    resize(w, h, ratio = 1) { view3d.width = w; view3d.height = h; finish.resize(w * ratio, h * ratio); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    /**
     * Brings everything to a moment, in seconds. `target` is what the camera looks at and `reach` how many metres around it have sharp shadows. `everything` shows also what is hidden, so
     * that all shaders are made before somebody plays.
     */
    update(seconds, { target, reach, indoors = false, passed = 0, walking = false, everything = false } = {}) {
      camera.updateMatrixWorld(); daylight.update(everything); sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
      follow(); finish.update(target, view.lights, { indoors, passed, walking }); daylight.aim(target, reach); near.center.copy(target); near.radius = reach;
      shown.clear(); mark(view.root, true, everything); if (view.whale) mark(view.whale.spray, true, everything);
      for (const thing of things) thing.sync(shown.has(thing.o), everything); for (const batch of batches) batch.rest();
      heaven.drawn = true; materials.refresh(); daylight.taken();
    },
    dispose,
  };
  island.resize(width, height); return island;
}
