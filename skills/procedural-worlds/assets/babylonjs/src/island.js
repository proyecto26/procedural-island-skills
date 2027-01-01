// A generated island as live objects of Babylon.js: its own meshes with thin instances, materials, lights, shadows and a frame graph. The engine decides what is where and what moves; this
// keeps the objects of Babylon.js in step with it. Add your own meshes to the same scene.
import * as THREE from 'three/webgpu';
// What Babylon.js adds to its engines and meshes only when asked.
import '@babylonjs/core/Engines/Extensions/engine.multiRender.js';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.multiRender.js';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTargetCube.js';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { QUALITY } from '@engine/render/pipeline.js';
import { createSky } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';
import { details } from '@engine/render/detail.js';
import { createFinish } from '@ports/finish.js';
import { createKeeper } from '@ports/keep.js';
import { fillWater, GRASS, watersOf } from '@ports/objects.js';
import { createDaylight, createSun } from './daylight.js';
import { askFewer } from './fewer.js';
import { createFrame } from './frame.js';
import { createMaterials } from './materials.js';
import { createShapes } from './shapes.js';
import { createTextures } from './textures.js';
import { createThings } from './things.js';

/**
 * `scene` is a scene of Babylon.js that has nothing in it yet, and `coder` comes from ports/codes.js. `quality` is 'low', 'medium' or 'high'. `camera` belongs to three.js, as the engine
 * reads it, and may come from the caller: move it, call `update`, and that of Babylon.js follows.
 */
export async function createIsland(scene, options) {
  const { keep, dispose } = createKeeper();
  try { return await open(scene, options, keep, dispose); } catch (error) { dispose(); throw error; }
}

async function open(scene, { coder, atmosphere, quality = 'high', width, height, camera: given = null }, keep, dispose) {
  const engine = scene.getEngine(), wgsl = engine.isWebGPU, Q = QUALITY[quality], camera = given ?? new THREE.PerspectiveCamera(36, width / height, 0.3, 5500);
  if (wgsl) { camera.coordinateSystem = THREE.WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
  const { useRightHandedSystem, autoClear, skipPointerMovePicking } = scene; keep({ dispose: () => Object.assign(scene, { useRightHandedSystem, autoClear, skipPointerMovePicking }) });
  Object.assign(scene, { useRightHandedSystem: true, autoClear: false, skipPointerMovePicking: true });
  const water = keep(createWater({ atmosphere })), sky = keep(createSky(atmosphere)), eye = keep(new FreeCamera('island', new Vector3(0, 0, 0), scene)); eye.fovMode = 0;
  const textures = keep(createTextures(scene)), finish = createFinish(coder, { camera, atmosphere, Q }), sun = keep(createSun(scene, atmosphere, Boolean(Q.mist)));
  const frame = keep(createFrame(scene, { passes: finish.passes, camera, eye, sun, textures, Q })), daylight = keep(createDaylight(scene, { coder, atmosphere, textures }));
  const seen = { camera, around: daylight.around, behind: frame.behind, sun: frame.sun, sees: frame.sees };
  const shapes = keep(createShapes(scene)), materials = keep(createMaterials(scene, { coder, textures, seen, whole: Boolean(frame.whole) })), owners = [textures, shapes, materials];
  const maker = createThings(scene, { camera, shapes, materials, samples: Q.samples, mirror: Q.mirror });
  sky.mesh.material.key = 'sky'; const skyOf = () => [shapes.of(sky.mesh.geometry), materials.of(sky.mesh.material, sky.mesh.geometry).material];
  const dome = shapes.mesh('sky', ...skyOf(), [0, Infinity]); dome.scaling.setAll(400); keep({ dispose: () => dome.dispose(true, false) });
  // After Babylon.js has begun the picture, as the place of the sun belongs to it.
  const writes = scene.onBeforeRenderObservable.add(() => materials.moment?.write()); keep({ dispose: () => scene.onBeforeRenderObservable.remove(writes) });
  const fewer = keep(askFewer(scene, [frame.near, frame.whole].filter(Boolean).map((task) => task.shadowGenerator)));

  let world = null, view = null, things = [], throwers = []; const stats = { copies: 0, meshes: 0 };
  function empty() { maker.clear(); things = []; throwers = []; }
  keep({ dispose: empty });
  /** By program, material and shape: what is the same as for the mesh before is not handed to the graphics card again. */
  const order = ({ material } = {}) => (material ? (material.pluginManager?.getPlugin('IslandSurface')?.program.number ?? 0) * 1e6 + material.uniqueId : 0);
  /** Takes the last world away. What the sky, the passes and the light use stays. */
  function begin() { empty(); for (const owner of owners) owner.begin(); skyOf(); for (const map of Object.values(details())) textures.of(map); }
  /** Shows a world from generateWorld and its objects from buildWorld, in the place of the last one, which the caller disposes of. */
  function show(next, nextView) {
    begin(); world = next; view = nextView;
    fillWater(water, world, view, Q.mirror); view.root.updateMatrixWorld(true);
    view.root.traverse((o) => { const thing = maker.of(o); if (thing) things.push(thing); });
    if (view.whale) things.push(maker.spray(view.whale.spray)); for (const o of watersOf(water)) things.push(maker.water(o, view));
    things.sort((a, b) => order(a.mesh) - order(b.mesh));
    throwers = [...things.filter((thing) => thing.dark), ...maker.shared.values()].sort((a, b) => order(a.dark ?? a.mesh) - order(b.dark ?? b.mesh));
    stats.copies = things.reduce((n, { o }) => n + (o.isInstancedMesh ? o.instanceMatrix.count : 0), 0); stats.meshes = things.length; settled = false; return stats;
  }
  /** Frees what the last world had and this one does not use. */
  function sweep() { fewer.forget(); for (const owner of owners) owner.sweep(); }

  // What the engine shows is what is visible and in nothing that is not.
  const SHOWN = Symbol('shown'); let turn = 0; const isShown = (o) => o[SHOWN] === turn;
  function mark(o, everything) { if (!everything && !o.visible) return; o[SHOWN] = turn; for (let i = 0; i < o.children.length; i++) mark(o.children[i], everything); }

  // The picture that the sun has of the whole island is only taken again when the sun has moved, or when all shaders are ready: what had none yet is missing in those before. It takes
  // three pictures until Babylon.js has used the new one.
  let stale = 3, settled = false; const takenFrom = new THREE.Vector3(), isReady = () => daylight.isReady() && frame.isReady();
  function takeWhole() {
    const { whole } = frame; if (!whole) return false;
    if (takenFrom.dot(atmosphere.sunDirection) < 0.99995 || !settled) { takenFrom.copy(atmosphere.sunDirection); stale = 3; }
    whole.disabled = stale-- <= 0; return !whole.disabled;
  }

  const looked = new THREE.Vector3(), sight = new THREE.Frustum(), looking = new THREE.Matrix4(), away = new THREE.Vector3(), aside = new THREE.Vector3(), aloft = new THREE.Vector3();
  /** Has the camera of Babylon.js, and the sky around it, follow that of the engine. */
  function follow() {
    const { position: p, fov, near, far } = camera; eye.position.set(p.x, p.y, p.z); camera.getWorldDirection(looked).add(p);
    // Looking just along x, `setTarget` would push the camera aside.
    eye.setTarget(new Vector3(looked.x, looked.y, looked.z === p.z ? p.z + 1e-9 : looked.z)); eye.fov = THREE.MathUtils.degToRad(fov); eye.minZ = near; eye.maxZ = far; dome.position.copyFrom(eye.position);
    sight.setFromProjectionMatrix(looking.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }
  /** Brings every thing to this moment, and says which are in sight and which throw a shadow into the box around `target`. */
  function sort(target, reach, everything, wholly) {
    const d = atmosphere.sunDirection; aside.set(d.z, 0, -d.x).normalize(); aloft.crossVectors(d, aside);
    const lies = (ball) => { if (wholly) return true; away.subVectors(ball.center, target); const edge = reach + ball.radius; return Math.abs(away.dot(aside)) < edge && Math.abs(away.dot(aloft)) < edge; };
    for (const shadow of maker.shared.values()) { shadow.sync(isShown); shadow.shades = shadow.seen && lies(shadow.ball); }
    for (const thing of things) {
      const { o } = thing; thing.sync(isShown(o), everything ? 1 : 0); if (everything || !o.frustumCulled || !(thing.seen || thing.shades)) continue;
      if (!thing.ball || thing.moves) { const own = o.isInstancedMesh || o.isSkinnedMesh ? o : o.geometry; if (!own.boundingSphere) continue; (thing.ball ??= new THREE.Sphere()).copy(own.boundingSphere).applyMatrix4(o.matrixWorld); }
      const { ball } = thing; thing.seen &&= sight.intersectsSphere(ball); thing.shades &&= lies(ball); if (thing.seen) thing.far = Math.max(0, ball.center.distanceTo(camera.position) - ball.radius);
    }
  }
  /**
   * What is drawn, and in which order. Only what is seen goes into the lists: Babylon.js asks every mesh of a list several things, also those it then leaves out.
   * What the caller has put into the scene is drawn with the rest and throws shadows too, unless its `metadata` has `castsShadow: false`.
   */
  function list(takes) {
    const { island, water: wet, shadows, whole } = frame.lists, { others } = fewer, seenNow = things.filter((thing) => thing.seen), dry = seenNow.filter((thing) => !thing.wet);
    // What is near first, so that little is painted that something else then hides; the sky last.
    island.meshes = [...others, ...dry.sort((a, b) => (a.far ?? 0) - (b.far ?? 0)).map((thing) => thing.mesh), dome]; wet.meshes = seenNow.filter((thing) => thing.wet).map((thing) => thing.mesh);
    const mine = throwers.filter((thing) => thing.shades), theirs = others.filter((m) => m.metadata?.castsShadow !== false), darkOf = (thing) => thing.dark ?? thing.mesh; shadows.meshes = [...theirs, ...mine.map(darkOf)];
    // Without what swims about.
    if (takes) whole.meshes = [...theirs, ...mine.filter((thing) => !thing.moves).map(darkOf)];
  }

  const island = {
    scene, graph: frame.graph, camera, eye, water, sky, sun: sun.near, wide: sun.wide, stats, quality: Q, uniforms: finish.uniforms, tasks: { near: frame.near, all: frame.whole, things3d: frame.island },
    get things() { return things; }, get counts() { return { shapes: shapes.count(), materials: materials.count(), pictures: textures.count(), things: things.length }; },
    show, sweep, isReady,
    /** Shows no world, as after one that could not be shown: what the game has put into the scene is still drawn. */
    clear() { begin(); sweep(); list(true); },
    /** In real pixels. Whoever gave a camera keeps its shape. */
    resize(w, h) { fewer.forget(); finish.resize(w, h); if (!given) { camera.aspect = w / h; camera.updateProjectionMatrix(); } return frame.resize(); },
    /**
     * Brings everything to a moment, in seconds. Gives a promise when the hour has changed, which is done when the light from around is that of the new hour. `target` is what the camera
     * looks at and `reach` how many metres around it have sharp shadows. `everything` shows also what is hidden, so that all shaders are made before somebody plays.
     */
    update(seconds, { target, reach, indoors = false, passed = 0, walking = false, everything = false } = {}) {
      camera.updateMatrixWorld(); const lit = daylight.update(everything); sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
      follow(); finish.update(target, view.lights, { indoors, passed, walking }); sun.update(target, reach, world.radius);
      turn++; mark(view.root, everything); if (view.whale) mark(view.whale.spray, everything);
      const takes = takeWhole(); sort(target, reach, everything, everything || takes); list(takes); return lit;
    },
    /**
     * Calls `draw` until all shaders are made and a whole picture is on the screen. `check` may throw to stop it. Babylon.js would have WebGPU put its programs together one after the
     * other, at the first draw of each: the first visit then takes three times as long.
     */
    async settle(draw, check = () => {}) {
      const late = performance.now() + 120000, before = engine.asynchronousPipelineCreation, waits = () => wgsl && engine._cacheRenderPipeline.numAwaitedPipelines > 0, rest = async () => {
        await new Promise((r) => setTimeout(r, 16)); check(); if (performance.now() > late) throw new Error('The shaders were not ready within two minutes.');
      };
      if (wgsl) engine.asynchronousPipelineCreation = true;
      try {
        // Nothing is drawn while programs are made, which would only slow them down. A mesh that had to wait is drawn again two pictures later.
        for (let whole = 0; whole < (wgsl ? 3 : 1);) { draw(); await rest(); const waited = waits(); while (waits()) await rest(); whole = waited || !isReady() ? 0 : whole + 1; }
      } finally { if (wgsl) engine.asynchronousPipelineCreation = before; }
      settled = true; stale = 3;
      // The game would stand still while the graphics card is busy with the first one.
      draw(); await engine._device?.queue.onSubmittedWorkDone(); check();
    },
    dispose,
  };
  // Before there is a mesh: a material made without the light from around would be made again with it. Both are waited for, also when one fails, so that nothing goes on after that.
  const begun = await Promise.allSettled([island.resize(width, height), daylight.make()]), failed = begun.find(({ status }) => status === 'rejected'); if (failed) throw failed.reason; return island;
}
