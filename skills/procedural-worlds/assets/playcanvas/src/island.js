// A generated island as live objects of PlayCanvas: its own mesh instances, materials, lights, shadows and frame passes. The engine decides what is where and what moves; this keeps the
// objects of PlayCanvas in step with it. Add your own entities to the same app.
import * as THREE from 'three/webgpu';
import { ASPECT_MANUAL, Color, Entity, GraphNode } from 'playcanvas';
import { QUALITY } from '@engine/render/pipeline.js';
import { createSky } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';
import { details } from '@engine/render/detail.js';
import { createFinish } from '@ports/finish.js';
import { createKeeper } from '@ports/keep.js';
import { fillWater, GRASS, watersOf } from '@ports/objects.js';
import { createSight } from '@ports/sight.js';
import { createDaylight, createSun, renewShadows } from './daylight.js';
import { createFrame } from './frame.js';
import { createMaterials } from './materials.js';
import { createShapes } from './shapes.js';
import { createTextures } from './textures.js';
import { createThings } from './things.js';

/**
 * `app` is an app of PlayCanvas, and `coder` comes from ports/codes.js. `quality` is 'low', 'medium' or 'high'. `camera` belongs to three.js, as the engine
 * reads it, and may come from the caller: move it, call `update`, and that of PlayCanvas follows.
 */
export function createIsland(app, options) {
  const { keep, dispose } = createKeeper((thing) => (thing.destroy ? thing.destroy() : thing.dispose()));
  try { return open(app, options, keep, dispose); } catch (error) { return dispose(error); }
}

function open(app, { coder, atmosphere, quality = 'high', width, height, camera: given = null }, keep, dispose) {
  const { graphicsDevice: device, scene } = app, Q = QUALITY[quality], samples = Q.samples || 1, camera = given ?? new THREE.PerspectiveCamera(36, width / height, 0.3, 5500);
  if (device.isWebGPU) { camera.coordinateSystem = THREE.WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
  for (const name of ['camera', 'light']) if (!app.systems[name]) throw new Error(`The app needs the component system of PlayCanvas for each ${name}.`);
  // Last of all, when the camera and the lights of the island are gone.
  keep({ dispose: () => renewShadows(app) });
  const water = keep(createWater({ atmosphere })), sky = keep(createSky(atmosphere)), viewer = keep(new Entity('island camera', app));
  viewer.addComponent('camera', { clearColor: new Color(0, 0, 0, 1), aspectRatioMode: ASPECT_MANUAL, frustumCulling: true }); app.root.addChild(viewer); const eye = viewer.camera;
  const textures = keep(createTextures(device)), finish = createFinish(coder, { camera, atmosphere, Q }), sun = createSun(app, atmosphere, Boolean(Q.mist), Q.shadow, keep);
  const frame = createFrame(app, { passes: finish.passes, camera, eye, sun, textures, Q, keep }), daylight = createDaylight(app, { coder, atmosphere, textures, keep }), { lists } = frame;
  const shapes = keep(createShapes(device)), materials = keep(createMaterials(device, { coder, textures, seen: { camera, around: daylight.around, sees: frame.sees }, whole: Boolean(sun.wide), samples })), owners = [textures, shapes, materials];
  const maker = createThings(device, { camera, shapes, materials, mirror: Q.mirror, first: sun.first });
  sky.mesh.material.key = 'sky'; const skyOf = () => [shapes.of(sky.mesh.geometry), materials.of(sky.mesh.material, sky.mesh.geometry)];
  // The sky comes last, where nothing hides it.
  const dome = shapes.mesh('sky', ...skyOf(), [0, Infinity], new GraphNode('sky')); dome.node.setLocalScale(400, 400, 400); dome.drawOrder = 1e6; lists.island.addMeshInstances([dome], true); keep({ dispose: () => { lists.island.removeMeshInstances([dome], true); shapes.free(dome); } });
  // Nothing of it is ever drawn. It only says where the shadows of the whole island begin.
  const start = Object.assign(shapes.mesh('start', ...skyOf(), [0, 0], new GraphNode('start')), { castShadows: true, _aabb: sun.firstOfAll, _updateAabb: false }); start.setInstancing(true); keep({ dispose: () => shapes.free(start) });

  let world = null, view = null, things = [], throwers = []; const stats = { copies: 0, meshes: 0 };
  function empty() {
    for (const list of Object.values(lists)) list.clearMeshInstances(); lists.island.addMeshInstances([dome], true); maker.clear(); things = []; throwers = [];
  }
  keep({ dispose: empty });
  const enter = ({ mesh, wet }) => { if (mesh) (wet ? lists.water : lists.island).addMeshInstances([mesh], true); };
  /** Takes the last world away. What the sky, the passes and the light use stays. */
  function begin() { empty(); for (const owner of owners) owner.begin(); skyOf(); for (const map of Object.values(details())) textures.of(map); }
  /** Shows a world from generateWorld and its objects from buildWorld, in the place of the last one, which the caller disposes of. */
  function show(next, nextView) {
    begin(); world = next; view = nextView;
    fillWater(water, world, view, Q.mirror); view.root.updateMatrixWorld(true);
    view.root.traverse((o) => { const thing = maker.of(o, enter); if (thing) things.push(thing); });
    if (view.whale) things.push(maker.spray(view.whale.spray)); for (const o of watersOf(water)) things.push(maker.water(o, view));
    throwers = [...things.filter((thing) => thing.dark), ...maker.shared.values()]; for (const thing of things) enter(thing);
    // The map of the whole island is seldom taken again, so it only has what stays where it is: not the whale, and nothing of the game. Doors are in it as they were when it was taken.
    lists.island.addShadowCasters(throwers.map(({ dark }) => dark)); lists.whole.addShadowCasters([start, ...throwers.filter((thing) => !thing.moves).map(({ dark }) => dark)]);
    stats.copies = things.reduce((n, { o }) => n + (o.isInstancedMesh ? o.instanceMatrix.count : 0), 0); stats.meshes = things.length; settled = false; return stats;
  }
  /** Frees what the last world had and this one does not use. */
  function sweep() { for (const owner of owners) owner.sweep(); }

  // The picture that the sun has of the whole island is only taken again when the sun has moved, or when all shaders are ready: what had none yet is missing in those before.
  let stale = true, settled = false; const takenFrom = new THREE.Vector3();
  function takeWhole() {
    if (!sun.wide) return false; const takes = stale || !settled || takenFrom.dot(atmosphere.sunDirection) < 0.99995;
    if (takes) takenFrom.copy(atmosphere.sunDirection); stale = false; return takes;
  }

  // PlayCanvas takes the box of the shadows as wide as its corners reach, which is up to half as far again.
  const sight = createSight({ camera, atmosphere, spare: 1.5 });
  /** Has the camera of PlayCanvas, and the sky around it, follow that of the engine. */
  function follow() {
    const { position: p, quaternion: q, fov, near, far, aspect } = camera; viewer.setPosition(p.x, p.y, p.z); viewer.setRotation(q.x, q.y, q.z, q.w); dome.node.setLocalPosition(p.x, p.y, p.z);
    Object.assign(eye, { fov, nearClip: near, farClip: far, aspectRatio: aspect });
  }
  /** What is drawn, and in which order: what is near first, so that little is painted that something else then hides. What one can see through goes by the order of the engine. */
  function list() {
    for (const { mesh, seen, far, o } of things) if (mesh) { mesh.visible = seen; mesh.drawOrder = mesh.material.transparent ? o.renderOrder : far; }
    for (const { dark, shades } of throwers) dark.visible = shades;
  }

  const island = {
    app, camera, eye, viewer, water, sky, sun: sun.near, wide: sun.wide, stats, quality: Q, uniforms: finish.uniforms, frame,
    get things() { return things; }, get counts() { return { shapes: shapes.count(), materials: materials.count(), pictures: textures.count(), things: things.length }; },
    show, sweep, isReady: () => daylight.isReady(),
    /** Shows no world, as after one that could not be shown: what the game has put into the app is still drawn. */
    clear() { begin(); sweep(); },
    /** In real pixels. Whoever gave a camera keeps its shape. */
    resize(w, h) { finish.resize(w, h); if (!given) { camera.aspect = w / h; camera.updateProjectionMatrix(); } },
    /**
     * Brings everything to a moment, in seconds. `target` is what the camera looks at and `reach` how many metres around it have sharp shadows. `everything` shows also what is hidden, so
     * that all shaders are made before somebody plays.
     */
    update(seconds, { target, reach, indoors = false, passed = 0, walking = false, everything = false } = {}) {
      camera.updateMatrixWorld(); daylight.update(everything); sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
      const takes = takeWhole(); follow(); finish.update(target, view.lights, { indoors, passed, walking }); sun.update(target, reach, world.radius, takes);
      sight.sort(view, things, maker.shared.values(), { target, reach, everything, wholly: everything || takes }); list();
    },
    /** Draws until all shaders are made and a whole picture is on the screen. `update` brings the island to the moment of each picture, and `check` may throw to stop it. */
    async settle(update, check = () => {}, calm = () => {}) {
      const late = performance.now() + 120000, rest = async () => { await new Promise((r) => setTimeout(r, 16)); check(); if (performance.now() > late) throw new Error('The shaders were not ready within two minutes.'); };
      const ready = async () => { let waits = 0; while (device.getPrecompilePendingCount() > 0) { waits++; await rest(); device.precompileFrameEnd(); } return !waits; }, draw = () => { update(); app.render(); };
      // PlayCanvas only tells the console when the graphics card refuses a shader, and goes on without what it was for.
      const refuse = (why) => { if (why) throw new Error(`The graphics card refused a shader: ${why}`); };
      const heeded = async (work) => { device.wgpu?.pushErrorScope('validation'); let wrong; try { work(); } finally { wrong = device.wgpu?.popErrorScope(); } refuse((await wrong)?.message); };
      // With WebGL 2 the shaders of the island know the sun and the lights of a game one by one. PlayCanvas can not turn this on again, so it stays off in this app, and is only turned off
      // after the first `update`, when nothing can be missing any more. With WebGPU it ignores this.
      // All shaders are asked for at once, which the browser makes beside each other. One that is first met while drawing holds up everything until it is there. The light from around is
      // already drawn here.
      await heeded(() => { update(); if (!device.isWebGPU && scene.clusteredLightingEnabled) { scene.clusteredLightingEnabled = false; renewShadows(app); } app.precompileScene({ frustumCulling: true }); device.precompileFrameEnd(); }); await ready(); await heeded(draw);
      for (let whole = 0; whole < 2;) { draw(); await rest(); whole = await ready() ? whole + 1 : 0; }
      const broken = [daylight.shader, ...frame.passes.map((pass) => pass.made?.shader), ...materials.shaders()].find((shader) => shader?.failed); refuse(broken?.name); settled = true; stale = true; calm();
      // The game would stand still while the graphics card is busy with the first one.
      draw(); await device.wgpu?.queue.onSubmittedWorkDone(); check();
    },
    dispose: () => dispose(),
  };
  // The shaders get the numbers of this moment twice: once it is known what is in sight, for the shadows, which are drawn first, and before the picture, as only the shadows settle from
  // where the sun sees them.
  const hand = () => { materials.moment(); frame.refresh(); };
  for (const before of [scene.on('cull:end', hand), scene.on('prerender', (component) => { if (component === eye) hand(); })]) keep({ dispose: () => before.off() });
  island.resize(width, height); return island;
}
