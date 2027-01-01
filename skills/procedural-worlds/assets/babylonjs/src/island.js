// A generated island as live objects of Babylon.js: its own meshes with thin instances, materials, lights, shadows and a frame graph. The engine decides what is where
// and what moves; this keeps the objects of Babylon.js in step with it. Add your own meshes to the same scene.
import * as THREE from 'three/webgpu';
// What Babylon.js adds to its engines and meshes only when asked.
import '@babylonjs/core/Engines/Extensions/engine.multiRender.js';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.multiRender.js';
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.renderTargetCube.js';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Buffer, VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { FrameGraph } from '@babylonjs/core/FrameGraph/frameGraph.js';
import { backbufferColorTextureHandle } from '@babylonjs/core/FrameGraph/frameGraphTypes.js';
import { FrameGraphClearTextureTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/clearTextureTask.js';
import { FrameGraphObjectRendererTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/objectRendererTask.js';
import { FrameGraphShadowGeneratorTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/shadowGeneratorTask.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Geometry } from '@babylonjs/core/Meshes/geometry.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { bevelOf } from '@engine/render/surfaces.js';
import { Bone } from '@babylonjs/core/Bones/bone.js';
import { SmartArray } from '@babylonjs/core/Misc/smartArray.js';
import { ShadowDepthWrapper } from '@babylonjs/core/Materials/shadowDepthWrapper.js';
import { Skeleton } from '@babylonjs/core/Bones/skeleton.js';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Fn, property, texture3D, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import { lampsInSight, PASSES, QUALITY } from '@engine/render/pipeline.js';
import { airUniforms, createSky, createSurroundings } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';
import { details, SHARED } from '@engine/render/detail.js';
import { createAround } from './cube.js';
import { behindOf, glowOf, HALF, IslandTask, RGBA } from './picture.js';
import { stand } from './stand.js';
import { createShade } from './shade.js';
import { createMoment, IslandSurface, programOf } from './surface.js';

const GRASS = { low: 0.35, medium: 0.7, high: 1 }, EXPOSURE = 1.3, LAMBERT = Constants.MATERIAL_DIFFUSE_MODEL_LAMBERT ?? 2, KINDS = { position: 'position', normal: 'normal', uv: 'uv', color: 'color', skinIndex: 'matricesIndices', skinWeight: 'matricesWeights' };
const kindOf = (name) => KINDS[name] ?? `a${name[0].toUpperCase()}${name.slice(1)}`, same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

/**
 * `scene` is a scene of Babylon.js that has nothing in it yet, and `coder` comes from code.js or code-baked.js. `quality` is 'low', 'medium' or 'high'. `camera` belongs to three.js, as
 * the engine reads it, and may come from the caller: move it, call `update`, and that of Babylon.js follows. `plain` leaves out our own light, haze and finish.
 */
export async function createIsland(scene, { coder, atmosphere, quality = 'high', width, height, plain = false, camera: given = null }) {
  const camera = given ?? new THREE.PerspectiveCamera(36, width / height, 0.3, 5500);
  const engine = scene.getEngine(), wgsl = engine.isWebGPU, Q = QUALITY[quality], node = (v) => uniform(v), samples = Q.samples || 1;
  if (wgsl) { camera.coordinateSystem = THREE.WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
  scene.useRightHandedSystem = true; scene.autoClear = false; scene.skipPointerMovePicking = true;
  const water = createWater({ atmosphere }), sky = createSky(atmosphere), surroundings = createSurroundings(atmosphere), used = { shapes: new Set(), materials: new Set(), pictures: new Set() };
  const eye = new FreeCamera('island', new Vector3(0, 0, 0), scene); eye.fovMode = 0;

  // Pictures of the engine as textures of Babylon.js. Leaves bring their own smaller sizes.
  const pictures = new Map();
  function texture(map) {
    used.pictures.add(map); if (pictures.has(map)) return pictures.get(map);
    const { width: w, height: h, data } = map.image, half = data instanceof Uint16Array, srgb = map.colorSpace === THREE.SRGBColorSpace, levels = map.mipmaps?.length > 1 ? map.mipmaps : null, type = half ? HALF : 0;
    const made = new RawTexture(levels ? null : data, w, h, RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE, type, 0, srgb, false, levels ? levels.length : undefined);
    // With WebGL `updateMipLevel` writes every level at the size of the first, and the browser turns it down.
    if (levels) levels.forEach((l, i) => (wgsl || !i ? made.updateMipLevel(l.data, i) : engine._uploadArrayBufferViewToTexture(made.getInternalTexture(), l.data, 0, i))); made.name = map.name || 'island'; made.gammaSpace = false; made.hasAlpha = Boolean(levels);
    made.wrapU = made.wrapV = map.wrapS === THREE.RepeatWrapping ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE; made.anisotropicFilteringLevel = levels ? map.anisotropy : 8; pictures.set(map, made); return made;
  }

  // Lights: one shadow map follows what is looked at. The other holds the whole island, for the shafts of light in the haze and for the sea; its light gives none.
  // Babylon.js adds a tenth on every side of the box that it takes the shadows of, unless it is told not to.
  const lightOf = (name) => { const l = new DirectionalLight(name, new Vector3(0, -1, 0), scene); l.autoUpdateExtends = false; l.shadowOrthoScale = 0; l.autoCalcShadowZBounds = false; return l; };
  const sun = lightOf('sun'), wide = Q.mist ? lightOf('wide') : null; sun.renderPriority = 1000; if (wide) { wide.intensity = 0; wide.includedOnlyMeshes = []; wide.excludeWithLayerMask = 0xffffffff; wide.setEnabled(true); }
  const box = (l, { x, y, z }, side, near, far, back) => { const { sunDirection: d } = atmosphere; l.direction.set(-d.x, -d.y, -d.z); l.position.set(x + d.x * back, y + d.y * back, z + d.z * back); l.orthoLeft = -side; l.orthoRight = side; l.orthoTop = side; l.orthoBottom = -side; l.shadowMinZ = near; l.shadowMaxZ = far; };

  // Our own light, haze and finish.
  const { sightOf, AO, MIST, BLUR, LIGHT, FINAL } = PASSES, texel = node(new THREE.Vector2()), aoTexel = node(new THREE.Vector2()), lampList = Array.from({ length: Q.lamps }, () => new THREE.Vector4()), burning = uniform(0, 'int');
  const eyes = { inverse: node(camera.projectionMatrixInverse), camera: node(camera.matrixWorld), eye: node(camera.position), scale: node(1), strength: node(1), projection: node(camera.projectionMatrix) };
  const at = Object.fromEntries(['Color', 'Depth', 'Open', 'Mist', 'Far', 'Sun', 'Mark'].map((n) => [n, stand(n)])), seen = sightOf(at.Depth, eyes.inverse), air = airUniforms(atmosphere);
  const taken = node(0), lamps = uniformArray(lampList), density = node(0.00075), shafts = node(0.0008), focus = node(20), blur = node(0), exposure = node(EXPOSURE);
  const NAMES = { ...air, ...eyes, texel, aoTexel, burning, lamps, taken, density, shafts, focus, blur, exposure };
  const CODE = Object.fromEntries(Object.entries({
    [`ao:${Q.ao}`]: () => AO(Q.ao, seen, { color: at.Color, texel: aoTexel, scale: eyes.scale }), [`mist:${Q.mist}`]: () => MIST(Q.mist, seen, { camera: eyes.camera, eye: eyes.eye, sun: { taken, reached: (p) => texture3D(at.Sun, p).level(0).r } }),
    across: () => BLUR(at.Color, at.Far, aoTexel.mul(vec2(1, 0))), down: () => BLUR(at.Color, at.Far, aoTexel.mul(vec2(0, 1))),
    [`light:${Q.lamps}`]: () => LIGHT(seen, air, { color: at.Color, depth: at.Depth, open: at.Open, mist: at.Mist, camera: eyes.camera, eye: eyes.eye, texel, lamps, burning, strength: eyes.strength, density, shafts, mark: at.Mark }),
    final: () => Fn(() => FINAL({ map: at.Color, mist: at.Mist, glow: null, focus, blur, texel, exposure }))(),
  }).map(([n, make]) => [n.split(':')[0], coder.pass(`pass:${n}`, make(), {}, NAMES)]));

  const graph = new FrameGraph(scene, false), { textureManager: textures } = graph, shown = { picture: { meshes: [], particleSystems: [] }, water: { meshes: [], particleSystems: [] }, shade: { meshes: [], particleSystems: [] }, wide: { meshes: [], particleSystems: [] } };
  const target = (name, format, type) => textures.createRenderTargetTexture(name, { size: { width: 100, height: 100 }, sizeIsPercentage: true, options: { createMipMaps: false, samples, types: [type], formats: [format], useSRGBBuffers: [false], labels: [name] } });
  const shadowOf = (name, light, list, size) => { const t = new FrameGraphShadowGeneratorTask(name, graph); t.light = light; t.camera = eye; t.objectList = list; t.mapSize = size; t.bias = 0; t.normalBias = 0; t.filteringQuality = 1; graph.addTask(t); return t; };
  const near = shadowOf('sun shadows', sun, shown.shade, Q.shadow), all = wide && shadowOf('island shadows', wide, shown.wide, 2048);
  // A task switches off every light of the scene whose shadows it does not draw, and Babylon.js then looks at all materials again, in each picture. This light shines on nothing: it only says where the sun looks from.
  if (wide) scene.removeLight(wide);
  const color = target('light', RGBA, HALF), depth = target('depth', Constants.TEXTUREFORMAT_DEPTH32_FLOAT, 1);
  const clear = new FrameGraphClearTextureTask('clear', graph); Object.assign(clear, { targetTexture: color, depthTexture: depth, clearColor: true, clearDepth: true, color: new Color4(0, 0, 0, 1) }); graph.addTask(clear);
  const things3d = new FrameGraphObjectRendererTask('island', graph, scene); Object.assign(things3d, { targetTexture: clear.outputTexture, depthTexture: clear.outputDepthTexture, objectList: shown.picture, camera: eye, shadowGenerators: [near], disableImageProcessing: true, isMainObjectRenderer: true, resolveMSAADepth: samples > 1 }); graph.addTask(things3d);
  // Water is drawn over the island, which it bends and mirrors, and everything that follows sees both.
  const behind = new IslandTask(graph, 'behind', behindOf(wgsl, eyes.projection), { Color: things3d.outputTexture, Depth: things3d.outputDepthTexture }); graph.addTask(behind);
  const sea = new FrameGraphObjectRendererTask('water', graph, scene); Object.assign(sea, { targetTexture: things3d.outputTexture, depthTexture: things3d.outputDepthTexture, objectList: shown.water, camera: eye, shadowGenerators: [near], disableImageProcessing: true, resolveMSAADepth: samples > 1, dependencies: new Set([behind.outputTexture]) }); graph.addTask(sea);
  const { outputTexture: Color, outputDepthTexture: Depth } = sea, add = (name, code, reads, options) => { const t = new IslandTask(graph, name, CODE[code], reads, options); graph.addTask(t); return t.outputTexture; }, halfSize = { part: 50 };
  const Detail = () => texture(details().detail), Sun = () => ({ map: all.shadowGenerator.getShadowMapForRendering(), sees: all.shadowGenerator.getTransformMatrix() });
  // The engine hands over light, and the canvas wants it as screens have it.
  const TO_SCREEN = `RESULT = ${wgsl ? 'vec4f' : 'vec4'}(pow(max(RESULT.xyz, ${wgsl ? 'vec3f' : 'vec3'}(0.0)), ${wgsl ? 'vec3f' : 'vec3'}(1.0 / 2.2)), 1.0);`; const screen = { to: backbufferColorTextureHandle };
  const Far = add('mist', 'mist', { Depth, Detail, ...(CODE.mist.pictures.includes('Sun') && { Sun }) }, halfSize), Open = add('ao', 'ao', { Color, Depth }, halfSize), soften = (n, map) => add(`${n} down`, 'down', { Color: add(`${n} across`, 'across', { Color: map, Far }, halfSize), Far }, halfSize);
  const Mist = Q.mist ? soften('mist', Far) : Far, lit = add('lit', 'light', { Color, Depth, Open: soften('ao', Open), Mist });
  add('final', 'final', { Color: Q.bloom ? glowOf(graph, lit, { strength: 0.077, radius: 0.6, threshold: 1 }) : lit, Mist }, { ...screen, end: TO_SCREEN }); scene.frameGraph = graph;

  // The light from all around.
  const AROUND = coder.pass('around', vec4(surroundings.along(property('vec3', 'PLACE')).rgb, 1), {}, surroundings.values), cube = createAround(scene, AROUND, Object.fromEntries(AROUND.pictures.map((n) => [n, texture(details()[n.toLowerCase()])]))), around = { value: new THREE.Vector3(1, 1, 1) };
  // The light from around is made beside the pictures, one at a time, and put in the place of the old one when it is done. The texture stays the same: with another, Babylon.js would look at all materials again. They only have to bind it once more.
  // As in the port for PixiJS, `around` makes up for how much brighter or darker the sky has become while the hour goes on slowly. It is made again when that is more than OFF, after LONG hours, or when the hour stands still for REST milliseconds.
  const LONG = 0.5, OFF = 0.08, REST = 1500, apart = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); }, whole = new THREE.Vector3(1, 1, 1); let making = null, madeFor = null, gone = false, last = null, moved = 0;
  /** About how strong the light from around is now, for red, green and blue. */
  const strongNow = (to) => { const { top, horizon } = surroundings.update().air; return to.set(top.r, top.g, top.b).multiplyScalar(0.4).add({ x: horizon.r * 0.6, y: horizon.g * 0.6, z: horizon.b * 0.6 }).multiplyScalar(atmosphere.ambient); };
  async function surround() {
    const { hour } = atmosphere, strong = strongNow(new THREE.Vector3()), made = await cube.make({ strength: atmosphere.ambient, level: surroundings.ground(0).clone(), under: surroundings.ground(1).clone() }), now = scene.environmentTexture; if (gone) { made.irradianceTexture.dispose(); made.dispose(); return; }
    if (now?.name !== 'surroundings') scene.environmentTexture = made; else { const old = now._texture; now._texture = made._texture; made._texture = old; made.irradianceTexture?.dispose(); made.dispose(); for (const m of scene.meshes) for (const part of m.subMeshes ?? []) for (const w of part._drawWrappers) if (w) w._forceRebindOnNextCall = true; }
    madeFor = hour; whole.copy(strong);
  }
  /** Looks whether the light from around still fits the hour. `atOnce` when it has to be exact. */
  function light(atOnce) {
    const { hour } = atmosphere, now = performance.now(); if (hour !== last) { last = hour; moved = now; } if (hour === madeFor) { around.value.set(1, 1, 1); return making; }
    strongNow(around.value).divide(whole); const far = apart(hour, madeFor);
    if (!making && (atOnce || far >= LONG || now - moved > REST || around.value.toArray().some((v) => Math.abs(v - 1) > OFF))) making = surround().finally(() => { making = null; }); return making;
  }

  // Materials.
  const shade = createShade(wgsl, coder), LIVE = new Map(Object.entries({ uTime: 'uClock', uNight: 'uDark' }).map(([k, n]) => [SHARED[k], n])), VALUES = { islandView: () => camera.matrixWorldInverse, islandLens: () => camera.projectionMatrix, sunSees: () => ({ elements: (all ?? near).shadowGenerator.getTransformMatrix().m }), ...Object.fromEntries([...LIVE].map(([n, name]) => [name, () => n.value])), cloudsAir: () => SHARED.uClouds.value, aroundNow: () => around.value, ...Object.fromEntries(['uClouds', 'uThin', 'uInside', 'uWind'].map((n) => [n, () => SHARED[n].value])) }, blocks = engine.supportsUniformBuffers, moment = blocks ? createMoment(engine, VALUES) : null, surfaces = new Map(), seen3d = { moment, behind: () => textures.getTextureFromHandle(behind.outputTexture), sun: Sun };
  // After Babylon.js has begun the picture, as the place of the sun belongs to it.
  const writes = scene.onBeforeRenderObservable.add(() => moment?.write());
  /** One name for all that shares its code, as in the port for PixiJS: what it is, whether it has copies, and which numbers its corners carry. */
  const idOf = (source, geometry, copies) => [[...new Set([source.key, source.name])].filter(Boolean).join('/'), copies ? 'copies' : 'one', ...Object.entries(geometry.attributes).filter(([n]) => n !== 'uv' || !geometry.attributes.floorY).map(([n, a]) => `${n}${a.itemSize}${a.isInstancedBufferAttribute ? 'i' : ''}`).sort()].join('|');
  const covered = (mesh) => { mesh.onBeforeRenderObservable.add(() => engine.setAlphaToCoverage(samples > 1)); mesh.onAfterRenderObservable.add(() => engine.setAlphaToCoverage(false)); };
  function materialOf(source, geometry, { copies = false, known, id: given } = {}) {
    used.materials.add(source); if (surfaces.has(source)) return surfaces.get(source);
    const bare = !source.look && !source.shape && !source.positionNode && !source.fragmentNode && !source.colorNode, leaf = source.key === 'leaves', unlit = Boolean(source.fragmentNode), { wet = false } = source, blend = source.blend ?? (source.transparent ? Constants.ALPHA_LAYER_ACCUMULATE : 0), sunny = wet && Boolean(all), id = given ?? (bare ? `plain|${copies}` : idOf(source, geometry, copies));
    const it = bare ? null : coder.surface(id, source, geometry, { live: LIVE, copies, known }, source.userData?.values), m = new PBRMaterial(`island ${id}`, scene);
    Object.assign(m, { albedoColor: Color3.White(), metallic: source.metalness ?? 0, roughness: source.roughness ?? 0.9, backFaceCulling: source.side === THREE.FrontSide, sideOrientation: PBRMaterial.CounterClockWiseSideOrientation, useRadianceOcclusion: false, useHorizonOcclusion: false, useSpecularOverAlpha: false, useRadianceOverAlpha: false, unlit });
    Object.assign(m.brdf, { useEnergyConservation: false, mixIblRadianceWithIrradiance: false, baseDiffuseModel: LAMBERT, useSphericalHarmonics: false });
    if (leaf) Object.assign(m, { albedoTexture: texture(source.map), transparencyMode: PBRMaterial.PBRMATERIAL_ALPHATEST, useAlphaFromAlbedoTexture: true, alphaCutOff: 0.42 }); else m.transparencyMode = blend ? PBRMaterial.PBRMATERIAL_ALPHABLEND : PBRMaterial.PBRMATERIAL_OPAQUE;
    if (blend) { m.alphaMode = blend; m.forceDepthWrite = wet; }
    const through = leaf || Boolean(source.light?.()?.through), program = programOf(id, wgsl, it, unlit ? null : shade(source.room ? 'room' : source.key === 'whale' ? 'whale' : through ? 'through' : 'plain'), { blocks, tint: copies, leaf, unlit, blend: Boolean(blend), wet, sunny, far: source.key === 'sky', shine: Boolean(source.emissiveNode), coded: Boolean(source.look), mark: leaf ? 'alpha' : String(source.key).startsWith('cover') ? '0.5' : source.room ? '2.0 - step(0.5, ROOMOUT)' : '1.0' });
    m.checkReadyOnlyOnce = true; const values = { ...VALUES }; for (const [n, { node: from, i, get }] of Object.entries(it?.fields ?? {})) values[n] = get ?? (() => (i === undefined ? from.value : (from.array ?? from.value)[i]));
    if (source.room) Object.assign(values, shade.room(source.room));
    const maps = Object.fromEntries(program.pictures.map((n) => [n, texture(it?.maps?.[n] ?? details()[n.toLowerCase()])]));
    const made = { material: m, plugin: new IslandSurface(m, program, values, maps, seen3d), leaf }; surfaces.set(source, made); return made;
  }

  // What throws a shadow needs no look, but the shape that the surface gives it: round edges, and the wind in leaves and grass. Babylon.js takes it over with a ShadowDepthWrapper.
  // As in three.js, solid things throw it with their far sides, so that they do not darken themselves.
  const casters = new Map();
  function casterOf(source, geometry, copies = false) {
    const sheet = source.side !== THREE.FrontSide, leaf = source.key === 'leaves', edge = String(source.key).startsWith('surface:') && geometry.attributes.bevel ? bevelOf(source.name) : 0, bare = !source.shape && !source.positionNode && !edge, id = edge || bare ? '' : idOf(source, geometry, copies), key = edge ? `${sheet}:${copies || edge}` : bare ? `${sheet}` : source; if (casters.has(key)) return casters.get(key);
    const m = new PBRMaterial(`island shadow ${key === source ? id : key}`, scene); Object.assign(m, { unlit: true, backFaceCulling: !sheet, cullBackFaces: false, sideOrientation: PBRMaterial.CounterClockWiseSideOrientation });
    // A shadow reflects nothing. Otherwise Babylon.js would hand it the light from around, in every draw.
    m._getReflectionTexture = () => null;
    if (leaf) Object.assign(m, { albedoTexture: texture(source.map), transparencyMode: PBRMaterial.PBRMATERIAL_ALPHATEST, useAlphaFromAlbedoTexture: true, alphaCutOff: 0.42 });
    // The sum for an edge is the one of `shapeOf` in surfaces.js.
    const vec = wgsl ? 'vec3f' : 'vec3', it = edge ? { fragment: '', attributes: { aBevel: 'float32x4' }, vertex: `${wgsl ? 'let' : vec} size = ${vec}(length(finalWorld[0].xyz), length(finalWorld[1].xyz), length(finalWorld[2].xyz)); position = ${wgsl ? 'vec4f' : 'vec4'}(position.xyz - ${wgsl ? 'vertexInputs.' : ''}aBevel.xyz * min(${vec}(${copies ? `${wgsl ? 'vertexInputs.' : ''}aTint.x` : edge}), size * 0.3) / size, 1.0);` } : bare ? null : coder.surface(id, source, geometry, { live: LIVE, copies }, source.userData?.values);
    if (it?.vertex) {
      const program = programOf(`shadow ${edge ? copies || edge : id}`, wgsl, it, null, { blocks, tint: copies, unlit: true, dark: true }), values = { ...VALUES }; for (const [n, { node: from, i, get }] of Object.entries(it.fields ?? {})) values[n] = get ?? (() => (i === undefined ? from.value : (from.array ?? from.value)[i]));
      new IslandSurface(m, program, values, Object.fromEntries(program.pictures.map((n) => [n, texture(it.maps?.[n] ?? details()[n.toLowerCase()])])), seen3d); m.shadowDepthWrapper = new ShadowDepthWrapper(m, scene, { standalone: true });
    }
    casters.set(key, m); return m;
  }

  // Shapes. Hundreds of meshes of the engine share their corners, so the buffers of Babylon.js are shared too, and each mesh draws its own part of the index.
  const shapes = new Map(), numbers = new WeakMap(); let counted = 0; const numberOf = (thing) => { if (!numbers.has(thing)) numbers.set(thing, ++counted); return numbers.get(thing); };
  function shapeOf(g) {
    const own = Object.entries(g.attributes).filter(([, a]) => !a.isInstancedBufferAttribute), key = `${own.map(([n, a]) => `${n}${numberOf(a)}`)}:${g.index ? numberOf(g.index) : ''}`; used.shapes.add(key); if (shapes.has(key)) return shapes.get(key);
    const corners = g.attributes.position.count, index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: corners }, (_, i) => i), buffers = {};
    for (const [name, a] of own) { let { array } = a, size = a.itemSize; if (name === 'color' && size === 3) { array = new Float32Array(corners * 4).fill(1); for (let i = 0; i < corners; i++) for (let c = 0; c < 3; c++) array[i * 4 + c] = a.array[i * 3 + c]; size = 4; } buffers[kindOf(name)] = { buffer: new Buffer(engine, array instanceof Float32Array ? array : Float32Array.from(array), false, size), size }; }
    if (buffers.uv) buffers.aUv = { ...buffers.uv, shared: true };
    const made = { corners, count: index.length, buffers, index: engine.createIndexBuffer(index, false, 'island'), dispose() { for (const { buffer, shared } of Object.values(buffers)) if (!shared) buffer.dispose(); engine._releaseBuffer(this.index); } }; shapes.set(key, made); return made;
  }
  const cornersOf = ({ buffers }) => Object.entries(buffers).map(([kind, { buffer, size }]) => new VertexBuffer(engine, buffer, kind, { updatable: false, stride: size, size, type: VertexBuffer.FLOAT }));
  /** Gives a mesh another shape in the place of its own, as plants have when one comes nearer. Its copies and its program stay, which `setVerticesBuffer` would not see to. */
  function reshape(mesh, shape) {
    const { geometry: g, subMeshes: [s] } = mesh, { _vertexBuffers: kinds } = g; for (const b of cornersOf(shape)) { kinds[b.getKind()]?.dispose(); kinds[b.getKind()] = b; }
    shape.index.references++; engine._releaseBuffer(g._indexBuffer); g._indexBuffer = shape.index; g._totalVertices = s.verticesCount = shape.corners; g._totalIndices = shape.count; g._invalidateVertexBuffers(); g._disposeVertexArrayObjects();
  }
  /** A mesh of Babylon.js with a shape of the engine, which it does not own. */
  function bare(name, shape, material, [from, count]) {
    const mesh = new Mesh(name, scene), geometry = new Geometry(`${name} ${++counted}`, scene); for (const b of cornersOf(shape)) geometry.setVerticesBuffer(b, shape.corners);
    shape.index.references++; geometry.setIndexBuffer(shape.index, shape.corners, shape.count, true); mesh.doNotSyncBoundingInfo = true; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; geometry.applyToMesh(mesh); mesh.releaseSubMeshes(); new SubMesh(0, 0, shape.corners, from, Math.min(count, shape.count - from), mesh, mesh, false); mesh.material = material; mesh.island = true; return mesh;
  }

  // The island: everything here belongs to one world and goes with it.
  let world = null, view = null, things = [], shades = new Map(); const stats = { copies: 0, meshes: 0 };
  const rangesOf = (o) => o.userData.ranges?.(camera) ?? { picture: [o.geometry.drawRange.start, o.geometry.drawRange.count] }, part = (mesh, [from, count], whole) => { const [s] = mesh.subMeshes; s.indexStart = from; s.indexCount = Math.min(count, whole - from); };
  /** Something of the engine in the picture, and once more, in a simpler shape, in the shadows if it throws one. */
  function thingOf(o) {
    const copies = o.isInstancedMesh, whole = copies ? o : o.geometry; if (!whole.boundingSphere) whole.computeBoundingSphere(); const made = materialOf(o.material, o.geometry, { copies }), shape = shapeOf(o.geometry), range = rangesOf(o), casts = o.castShadow || (copies && o.name.includes('|')), shared = casts && copies && !o.userData.ranges && !o.material.positionNode && (String(o.material.key).startsWith('surface:') ? Boolean(o.geometry.attributes.bevel) : !o.material.shape), meshes = [bare(o.name || 'thing', shape, made.material, range.picture), ...(casts && !shared ? [bare(`${o.name} shadow`, shape, casterOf(o.material, o.geometry, copies), range.shadow ?? range.picture)] : [])], [mesh, dark] = meshes, place = Matrix.FromArray(o.matrixWorld.elements);
    for (const m of meshes) m.freezeWorldMatrix(place); mesh.receiveShadows = o.receiveShadow; if (made.leaf) covered(mesh);
    if (shared) { const key = `${o.material.side !== THREE.FrontSide} ${Boolean(o.geometry.attributes.bevel)} ${numberOf(shape)} ${range.picture}`; if (!shades.has(key)) shades.set(key, shadeOf(key, shape, range.picture, o)); shades.get(key).members.push(o); }
    let drawn = o.geometry, now3d = shape, version = copies ? o.instanceMatrix.version : 0, colors = o.instanceColor?.version ?? 0, last = range, tint = null; const size = copies ? o.instanceMatrix.count : 0, floor = o.geometry.attributes.floorY?.array;
    const paint = () => { const c = o.instanceColor?.array; for (let i = 0; i < size; i++) { tint[i * 4] = c ? c[i * 3] : 1; tint[i * 4 + 1] = c ? c[i * 3 + 1] : 1; tint[i * 4 + 2] = c ? c[i * 3 + 2] : 1; tint[i * 4 + 3] = floor?.[i] ?? 0; } };
    if (copies) { tint = new Float32Array(size * 4); paint(); for (const m of meshes) { m.thinInstanceSetBuffer('matrix', o.instanceMatrix.array, 16, false); m.thinInstanceSetBuffer('aTint', tint, 4, false); } }
    return { o, mesh, dark, meshes, sync(visible) {
      const count = copies ? o.count : 1, on = visible && count > 0; this.seen = on; this.shades = Boolean(dark) && on && o.castShadow; if (!on) return;
      if (copies) {
        if (o.instanceMatrix.version !== version) { version = o.instanceMatrix.version; for (const m of meshes) { m.thinInstanceCount = size; m.thinInstanceBufferUpdated('matrix'); } } if ((o.instanceColor?.version ?? 0) !== colors) { colors = o.instanceColor.version; paint(); for (const m of meshes) m.thinInstanceBufferUpdated('aTint'); }
        for (const m of meshes) if (m.thinInstanceCount !== count) m.thinInstanceCount = count;
      }
      const now = rangesOf(o), other = o.geometry !== drawn; if (other) { drawn = o.geometry; now3d = shapeOf(drawn); for (const m of meshes) reshape(m, now3d); }
      if (other || !same(now.picture, last.picture)) part(mesh, now.picture, now3d.count); if (dark && (other || !same(now.shadow ?? now.picture, last.shadow ?? last.picture))) part(dark, now.shadow ?? now.picture, now3d.count); last = now;
    }, dispose() { for (const m of meshes) m.dispose(true, false); } };
  }
  /**
   * Walls, beams, tiles and stones of one shape throw their shadows together, whatever they look like: that halves what the sun has to draw. Each copy brings the width of its round edges
   * in the place of its colour. Put together again whenever a door moves or a room comes into sight.
   */
  function shadeOf(key, shape, range, first) {
    const mesh = bare(`shadow ${key}`, shape, casterOf(first.material, first.geometry, true), range), members = [], box = new THREE.Sphere(), one = new THREE.Sphere(), moved = new THREE.Matrix4(); let places = null, edges = null; const state = [];
    return { mesh, members, ball: box, seen: false, sync(seen) {
      let same = state.length > 0; for (let i = 0; i < members.length; i++) { const o = members[i], shows = seen.has(o) && o.castShadow, n = shows ? o.count : 0, v = shows ? o.instanceMatrix.version : 0; if (state[i * 2] !== n || state[i * 2 + 1] !== v) { same = false; state[i * 2] = n; state[i * 2 + 1] = v; } } if (same) return;
      if (!places) { const size = members.reduce((n, o) => n + o.instanceMatrix.count, 0); places = new Float32Array(size * 16); edges = new Float32Array(size * 4); mesh.thinInstanceSetBuffer('matrix', places, 16, false); mesh.thinInstanceSetBuffer('aTint', edges, 4, false); }
      let n = 0; box.makeEmpty(); for (const o of members) {
        if (!seen.has(o) || !o.castShadow || !o.count) continue; const edge = o.geometry.attributes.bevel ? bevelOf(o.material.name) : 0; if (!o.boundingSphere) o.computeBoundingSphere(); box.union(one.copy(o.boundingSphere).applyMatrix4(o.matrixWorld));
        for (let i = 0; i < o.count; i++, n++) { moved.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld).toArray(places, n * 16); edges[n * 4] = edge; }
      }
      this.seen = n > 0; if (!n) return; mesh.thinInstanceCount = n; mesh.thinInstanceBufferUpdated('matrix'); mesh.thinInstanceBufferUpdated('aTint');
    } };
  }
  /** The whale: a mesh with a skeleton of Babylon.js. Its bones have no parents, and the engine places each. */
  function whaleOf(o) {
    const { bones, boneInverses } = o.skeleton, skeleton = new Skeleton('whale', 'whale', scene), own = bones.map((_, i) => new Bone(`whale ${i}`, skeleton, null, null, null, Matrix.FromArray(boneInverses[i].elements).invert())), made = materialOf(o.material, o.geometry), shape = shapeOf(o.geometry), meshes = [bare('whale', shape, made.material, [0, Infinity]), bare('whale shadow', shape, casterOf(o.material, o.geometry), [0, Infinity])], [mesh, dark] = meshes, one = new THREE.Vector3(1, 1, 1), at4 = new THREE.Matrix4(), to = new Matrix();
    for (const m of meshes) { m.skeleton = skeleton; m.numBoneInfluencers = 4; } mesh.receiveShadows = true;
    return { o, mesh, dark, meshes, moves: true, sync(visible) { this.seen = this.shades = visible; if (visible) bones.forEach(({ position, quaternion }, i) => { Matrix.FromArrayToRef(at4.compose(position, quaternion, one).elements, 0, to); own[i].updateMatrix(to, false, true); }); }, dispose() { for (const m of meshes) m.dispose(true, false); skeleton.dispose(); } };
  }
  /** Smoke, flames, spray, and petals in the air: one shape many times, each with its own numbers. The surface of the engine places them in the world. */
  function manyOf(o, { wet = false, petals = false } = {}) {
    const { geometry: g, material: from } = o, each = Object.entries(g.attributes), live = each.filter(([, a]) => a.isInstancedBufferAttribute), corners = new THREE.BufferGeometry(), size = live[0][1].count; corners.setIndex(g.index); for (const [n, a] of each) if (!a.isInstancedBufferAttribute) corners.setAttribute(n, a);
    if (!corners.attributes.normal) corners.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.577), 3));
    const source = petals ? from : { name: o.name, key: o.name, side: THREE.DoubleSide, blend: from.blending === THREE.AdditiveBlending ? Constants.ALPHA_ADD : Constants.ALPHA_LAYER_ACCUMULATE, fragmentNode: from.fragmentNode, positionNode: from.userData.shape, userData: { values: from.userData.values } };
    const id = petals ? undefined : [o.name, 'one', ...Object.entries({ ...Object.fromEntries(each), normal: { itemSize: 3 } }).map(([n, a]) => `${n}${a.itemSize}`).sort()].join('|'), made = materialOf(source, g, { id }), mesh = bare(o.name, shapeOf(corners), made.material, [0, Infinity]), places = new Float32Array(size * 16), versions = live.map(([, a]) => a.version); for (let i = 0; i < size * 16; i += 5) { places[i] = 1; if (i % 16 === 15) i -= 4; }
    mesh.alphaIndex = o.renderOrder; mesh.receiveShadows = petals; mesh.thinInstanceSetBuffer('matrix', places, 16, true); for (const [n, a] of live) mesh.thinInstanceSetBuffer(kindOf(n), a.array, a.itemSize, false);
    return { o, mesh, meshes: [mesh], wet, sync(visible) { const n = visible ? g.instanceCount : 0; this.seen = n > 0; if (!n) return; live.forEach(([name, a], i) => { if (a.version !== versions[i]) { versions[i] = a.version; mesh.thinInstanceBufferUpdated(kindOf(name)); } }); if (mesh.thinInstanceCount !== n) mesh.thinInstanceCount = n; }, dispose() { mesh.dispose(true, false); } };
  }
  /** Petals and leaves in the air have no shape before the wind first blows harder. */
  const petalsOf = (o) => { let made = null; return { o, get meshes() { return made?.meshes ?? []; }, get mesh() { return made?.mesh; }, sync(visible) { if (!made && visible && o.geometry.attributes.position && o.geometry.instanceCount) made = manyOf(o, { petals: true }); made?.sync(visible); }, get seen() { return Boolean(made?.seen); }, set seen(is) { if (made) made.seen = is; }, dispose() { made?.dispose(); } }; };
  // Sea and river: the code of the engine in a material of Babylon.js, with its shadows.
  const picture = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter), open = property('float', 'SUNOPEN');
  function waterOf(o) {
    const g = o.geometry.clone().translate(...o.position.toArray()); if (!g.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 3 }, (_, i) => +(i % 3 === 1)), 3));
    const source = { name: o.name, key: `${o.name}:${Q.mirror}`, side: THREE.DoubleSide, blend: Constants.ALPHA_LAYER_ACCUMULATE, wet: true, fragmentNode: o.material.fragmentNode, positionNode: o.userData.shape, userData: { values: o.material.userData.values } }, made = materialOf(source, g, { known: new Map([[picture, 'Behind'], [view.groundMap, 'Ground']]) }), shape = shapeOf(g), range = () => rangesOf(o).picture, mesh = bare(o.name, shape, made.material, range()); mesh.alphaIndex = o.renderOrder;
    return { o, mesh, meshes: [mesh], wet: true, seen: true, sync() { this.seen = true; part(mesh, range(), shape.count); }, dispose() { mesh.dispose(true, false); } };
  }
  Object.assign(sky.mesh.material, { key: 'sky' }); const dome = bare('sky', shapeOf(sky.mesh.geometry), materialOf(sky.mesh.material, sky.mesh.geometry).material, [0, Infinity]); dome.scaling.setAll(400);

  function empty() { for (const t of things) t.dispose(); things = []; for (const { mesh } of shades.values()) mesh.dispose(true, false); shades = new Map(); }
  /** Shows a world from generateWorld and its objects from buildWorld, in the place of the last one, which the caller disposes of. */
  let darkFirst = [];
  function show(next, nextView) {
    empty(); world = next; view = nextView; for (const set of Object.values(used)) set.clear();
    materialOf(sky.mesh.material, sky.mesh.geometry); shapeOf(sky.mesh.geometry); for (const map of Object.values(details())) texture(map);
    water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); water.setBehind(picture, Q.mirror, { open }); view.root.updateMatrixWorld(true);
    view.root.traverse((o) => { if (!o.isMesh || !o.material.isNodeMaterial) return; if (o.isSkinnedMesh) things.push(whaleOf(o)); else if (o.name === 'drift') things.push(petalsOf(o)); else if (o.geometry.isInstancedBufferGeometry) { if (o.geometry.instanceCount) things.push(manyOf(o)); } else things.push(thingOf(o)); });
    if (view.whale) things.push(manyOf(view.whale.spray, { wet: true })); for (const o of water.group.children) if (['sea', 'river'].includes(o.name) && o.visible) things.push(waterOf(o));
    // By program, material and shape: what is the same as for the mesh before is not handed to the graphics card again.
    const order = (m) => (m ? (m.material.pluginManager?.getPlugin('IslandSurface')?.program.number ?? 0) * 1e6 + m.material.uniqueId : 0); things.sort((a, b) => order(a.mesh) - order(b.mesh)); darkFirst = [...things.filter((t) => t.dark), ...shades.values()].sort((a, b) => order(a.dark ?? a.mesh) - order(b.dark ?? b.mesh));
    stats.copies = things.reduce((n, { o }) => n + (o.isInstancedMesh ? o.instanceMatrix.count : 0), 0); stats.meshes = things.length; stale = 3; settled = false; return stats;
  }
  /** Frees what the last world had and this one does not use. */
  function sweep() {
    sure.clear();
    for (const [source, { material }] of surfaces) if (!used.materials.has(source)) { material.dispose(); surfaces.delete(source); }
    for (const [key, m] of casters) if (typeof key === 'object' && !used.materials.has(key)) { m.shadowDepthWrapper?.dispose(); m.dispose(); casters.delete(key); }
    for (const [key, shape] of shapes) if (!used.shapes.has(key)) { shape.dispose(); shapes.delete(key); }
    for (const [map, made] of pictures) if (!used.pictures.has(map)) { made.dispose(); pictures.delete(map); }
  }
  const looked = new THREE.Vector3(), SEEN = Symbol('seen'), seenNow = { now: 0, has: (o) => o[SEEN] === seenNow.now };
  /** Marks what the engine shows, which is what is visible and in nothing that is not. */
  function mark(o, everything) { if (!everything && !o.visible) return; o[SEEN] = seenNow.now; const { children } = o; for (let i = 0; i < children.length; i++) mark(children[i], everything); }
  // In every picture Babylon.js asks each mesh of the scene whether it is ready and where it is. Nothing of that changes for what stands still on an island, so it only gets to see the rest. `others` are the meshes of the game.
  const ours = (m) => m === dome || m.island === true, living = new SmartArray(256), usual = scene.getActiveMeshCandidates; let others = [], counted3d = -1; const recount = () => { counted3d = -1; }, seenBy = [scene.onNewMeshAddedObservable, scene.onMeshRemovedObservable].map((o) => [o, o.add(recount)]);
  const count = () => { if (counted3d === scene.meshes.length) return; counted3d = scene.meshes.length; others = scene.meshes.filter((m) => !ours(m)); living.reset(); for (const m of scene.meshes) if (!m.island || !m.isWorldMatrixFrozen) living.push(m); };
  scene.getActiveMeshCandidates = () => { count(); return living; };
  // It also asks for each shadow, in each picture, whether its shader is ready. For what the island has, once is enough.
  const sure = new Map();
  for (const t of [near, all]) if (t) { const { shadowGenerator: g } = t, asks = g.isReady.bind(g); g.isReady = (part, copies, clear) => { if (sure.get(part) === g) { g._opacityTexture = null; return true; } const is = asks(part, copies, clear); if (is && part.getMesh().island) sure.set(part, g); return is; }; }
  let stale = 3, settled = false; const takenFrom = new THREE.Vector3(), sight = new THREE.Frustum(), looking = new THREE.Matrix4(), away = new THREE.Vector3(), aside = new THREE.Vector3(), aloft = new THREE.Vector3();
  // Asked of the tasks, and not with `scene.isReady()`: that asks for the programs of the shadows as the camera would want them, and the next picture makes them anew.
  const ready = () => madeFor !== null && !making && cube.isReady() && graph.tasks.every((t) => t.isReady());
  const island = {
    scene, graph, camera, eye, water, sky, sun, wide, stats, quality: Q, uniforms: { density, shafts, focus, blur, exposure }, tasks: { near, all, things3d }, show, sweep,
    get things() { return things; }, get counts() { return { shapes: shapes.size, materials: surfaces.size, pictures: pictures.size, things: things.length }; },
    resize(w, h) { sure.clear(); width = w; height = h; texel.value.set(1 / w, 1 / h); aoTexel.value.set(2 / w, 2 / h); /* whoever gave a camera keeps its shape */ if (!given) { camera.aspect = w / h; camera.updateProjectionMatrix(); } return graph.buildAsync(false); },
    /** Brings everything to a moment, in seconds. Gives a promise when the hour has changed, which is done when the light from around is that of the new hour. `target` is what the camera looks at and `reach` how many metres around it have sharp shadows. */
    update(seconds, { target: aim, reach, indoors = false, passed = 0, walking = false, everything = false } = {}) {
      camera.updateMatrixWorld(); const settled3d = light(everything);
      sun.diffuse.set(atmosphere.sunColor.r, atmosphere.sunColor.g, atmosphere.sunColor.b); sun.specular.copyFrom(sun.diffuse); sun.intensity = eyes.strength.value = atmosphere.strength;
      sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
      const { position: p, fov, near: n, far: f } = camera; eye.position.set(p.x, p.y, p.z); camera.getWorldDirection(looked).add(p); /* looking just along x, `setTarget` would push the camera aside */ eye.setTarget(new Vector3(looked.x, looked.y, looked.z === p.z ? p.z + 1e-9 : looked.z)); eye.fov = THREE.MathUtils.degToRad(fov); eye.minZ = n; eye.maxZ = f; dome.position.copyFrom(eye.position);
      eyes.scale.value = camera.projectionMatrix.elements[5] / 2; const distance = p.distanceTo(aim); focus.value = distance; blur.value = walking ? 0 : Q.blur * THREE.MathUtils.clamp(1.4 - distance / 40, 0, 1); exposure.value += (EXPOSURE * (indoors ? 1.6 : 1) - exposure.value) * (1 - Math.exp(-passed * 3));
      box(sun, aim, reach, 20, 340, 160); if (wide) { const s = world.radius * 1.3; box(wide, { x: 0, y: 0, z: 0 }, s, 1, s * 3, s * 1.5); taken.value = 1; }
      burning.value = 0; if (atmosphere.night > 0.05) { const near = lampsInSight(view.lights, camera, Q.lamps); near.forEach((l, i) => lampList[i].fromArray(l)); burning.value = near.length; }
      seenNow.now++; mark(view.root, everything); if (view.whale) mark(view.whale.spray, everything); const retaken = Boolean(all) && (takenFrom.dot(atmosphere.sunDirection) < 0.99995 || (!settled && !(settled = ready()))); if (retaken) { takenFrom.copy(atmosphere.sunDirection); stale = 3; } if (all) all.disabled = stale-- <= 0;
      sight.setFromProjectionMatrix(looking.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const toSun = atmosphere.sunDirection, wholly = everything || (all && !all.disabled);
      aside.set(toSun.z, 0, -toSun.x).normalize(); aloft.crossVectors(toSun, aside);
      // Whether something lies in the box that the sun's shadows are taken in.
      const lies = (ball) => { if (wholly) return true; away.subVectors(ball.center, aim); const edge = reach + ball.radius; return Math.abs(away.dot(aside)) < edge && Math.abs(away.dot(aloft)) < edge; };
      for (const s of shades.values()) s.sync(seenNow);
      for (const t of things) {
        const { o } = t; t.sync(seenNow.has(o)); if (everything || !o.frustumCulled || !(t.seen || t.shades)) continue;
        if (!t.ball || t.moves) { const own = o.isInstancedMesh || o.isSkinnedMesh ? o : o.geometry; if (!own.boundingSphere) continue; (t.ball ??= new THREE.Sphere()).copy(own.boundingSphere).applyMatrix4(o.matrixWorld); } const { ball } = t;
        t.seen &&= sight.intersectsSphere(ball); if (t.seen) t.far = Math.max(0, ball.center.distanceTo(p) - ball.radius); t.shades &&= lies(ball);
      }
      // What the caller has put into the scene is drawn with the rest and throws shadows too, unless its `metadata` has `castsShadow: false`.
      // Only what is seen goes into the lists: Babylon.js asks every mesh of a list several things, also those it then leaves out.
      count(); const { picture, water: wet, shade } = shown; picture.meshes = [...others]; wet.meshes = []; shade.meshes = others.filter((m) => m.metadata?.castsShadow !== false);
      // What is near first, so that little is painted that something else then hides; the sky last.
      const before = []; for (const t of things) if (t.seen) (t.wet ? wet.meshes : before).push(t.wet ? t.mesh : t); before.sort((a, b) => (a.far ?? 0) - (b.far ?? 0)); for (const t of before) picture.meshes.push(t.mesh); picture.meshes.push(dome); for (const t of darkFirst) if (t.dark ? t.shades : t.seen && lies(t.ball)) shade.meshes.push(t.dark ?? t.mesh);
      // The picture that the sun has of the whole island is only taken again when the sun has moved, and without what swims about.
      if (all && !all.disabled) { const swims = new Set(things.filter((t) => t.moves).map((t) => t.dark)); shown.wide.meshes = shade.meshes.filter((m) => !swims.has(m)); }
      return settled3d;
    },
    isReady: ready,
    /** Calls `draw` until all shaders are made and a whole picture is on the screen. `check` may throw to stop it. Babylon.js would have WebGPU put its programs together one after the other, at the first draw of each: the first visit then takes three times as long. */
    async settle(draw, check = () => {}) {
      const late = performance.now() + 120000, before = engine.asynchronousPipelineCreation, awaited = () => wgsl && engine._cacheRenderPipeline.numAwaitedPipelines > 0, rest = async () => { await new Promise((r) => setTimeout(r, 16)); check(); if (performance.now() > late) throw new Error('The shaders were not ready within two minutes.'); };
      if (wgsl) engine.asynchronousPipelineCreation = true;
      // Nothing is drawn while programs are made, which would only slow them down. A mesh that had to wait is drawn again two pictures later.
      try { for (let whole = 0; whole < (wgsl ? 3 : 1);) { draw(); await rest(); const waits = awaited(); while (awaited()) await rest(); whole = waits || !ready() ? 0 : whole + 1; } } finally { if (wgsl) engine.asynchronousPipelineCreation = before; }
      // The game would stand still while the graphics card is busy with the first one.
      draw(); await engine._device?.queue.onSubmittedWorkDone(); check();
    },
    dispose() { gone = true; scene.onBeforeRenderObservable.remove(writes); for (const [o, one3d] of seenBy) o.remove(one3d); scene.getActiveMeshCandidates = usual; empty(); graph.dispose(); moment?.dispose(); wide?.dispose(); sun.dispose(); eye.dispose(); for (const t of [scene.environmentTexture?.irradianceTexture, scene.environmentTexture]) t?.dispose(); scene.environmentTexture = null; scene.frameGraph = null; cube.dispose(); dome.dispose(true); for (const { material } of surfaces.values()) material.dispose(); for (const m of casters.values()) { m.shadowDepthWrapper?.dispose(); m.dispose(); } for (const s of shapes.values()) s.dispose(); for (const t of pictures.values()) t.dispose(); water.dispose(); sky.dispose(); },
  };
  // Before there is a mesh: a material made without the light from around would be made again with it.
  await Promise.all([island.resize(width, height), surround()]); return island;
}
