import * as THREE from 'three/webgpu';
import { mrt, normalView, output } from 'three/tsl';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SHARED } from '../src/render/detail.js';
import { createPipeline } from '../src/render/pipeline.js';
import { createRenderer } from '../src/render/renderer.js';
import { createAtmosphere, createEnvironment, createSky } from '../src/render/sky.js';
import { createWater } from '../src/render/water.js';
import { buildWorld } from '../src/world/build.js';
import { generateWorld } from '../src/world/generate.js';
import { whaleAt, whaleEvents } from '../src/world/whale.js';
import { blindReads, idle, pretendCanvas, pretendGpu, pretendPage, village } from './helpers.js';

// No graphics card here, so nothing compiles these shaders. But three writes them, and tells when a material asks for something that does not exist.
describe('shaders', () => {
  const said = []; pretendPage();
  beforeEach(() => { said.length = 0; for (const kind of ['error', 'warn']) vi.spyOn(console, kind).mockImplementation((...words) => said.push(words.join(' '))); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  /** All that a game has: a world with the sun, the sky and the sea, seen from in front of a door, where its rooms are drawn too. */
  async function play(world, quality, hour, prefer) {
    const shaders = [], pipelines = []; vi.stubGlobal('navigator', { userAgent: '', gpu: pretendGpu(shaders, pipelines) });
    const renderer = await createRenderer({ canvas: pretendCanvas(shaders), prefer }), atmosphere = createAtmosphere({ hour }), pipeline = createPipeline(renderer, { atmosphere, quality }), scene = new THREE.Scene(), sky = createSky(atmosphere), water = createWater({ atmosphere }), sun = new THREE.DirectionalLight(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5500);
    renderer.shadowMap.enabled = sun.castShadow = true; scene.environment = createEnvironment(renderer, atmosphere).texture; const view = buildWorld(world, { atmosphere }), house = world.buildings.find((b) => b.plan.kind === 'house'); scene.add(sky.mesh, sun, sun.target, view.root);
    water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); pipeline.setWorld({ root: view.root, lights: view.lights }); pipeline.setSize(64, 40);
    const look = (time, from, to) => { camera.position.set(...from); camera.lookAt(...to); camera.updateMatrixWorld(); view.update(time, camera, 1); sky.update(time); water.update(time); };
    look(45.5, [house.x + Math.sin(house.angle) * 9, house.y + 1.7, house.z + Math.cos(house.angle) * 9], [house.x, house.y + 1, house.z]); return { shaders, pipelines, renderer, pipeline, scene, camera, water, view, look };
  }
  /** Much less than that, for what has nothing to do with a world. `own` replaces parts of the device. */
  async function sketch(prefer, own, options) {
    const pipelines = []; vi.stubGlobal('navigator', { userAgent: '', gpu: pretendGpu([], pipelines, own) }); const renderer = await createRenderer({ canvas: pretendCanvas([]), prefer, ...options }), pipeline = createPipeline(renderer, { atmosphere: createAtmosphere() }), solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), ghost = solid.clone(), root = new THREE.Group().add(solid, ghost);
    solid.castShadow = true; pipeline.setWorld({ root }); pipeline.setSize(64, 40); return { pipelines, renderer, pipeline, scene: new THREE.Scene().add(root), camera: new THREE.PerspectiveCamera(), root, ghost };
  }
  const BACKENDS = ['webgpu', 'webgl'];
  for (const prefer of BACKENDS) for (const [recipe, seed, quality, hour] of [['village', 26, 'high', 15.5], ['town', 12, 'medium', 21], ['volcanic', 4, 'low', 7]]) test(`three writes those of a ${recipe} in ${quality} quality for ${prefer} without a complaint`, async () => {
    const { shaders, renderer, pipeline, scene, camera, water } = await play(recipe === 'village' ? village : generateWorld(recipe, seed), quality, hour, prefer); pipeline.render(scene, camera, water);
    expect(said).toEqual([]); expect(renderer.backend.isWebGPUBackend === true).toBe(prefer === 'webgpu'); expect(renderer.info.render.drawCalls).toBeGreaterThan(300); expect(shaders.length).toBeGreaterThan(80); expect(shaders.flatMap(blindReads)).toEqual([]);
  }, 60000);
  for (const prefer of BACKENDS) test(`leaves fly for ${prefer} once the wind is strong, and only then`, async () => {
    const { shaders, pipeline, scene, camera, water, view } = await play(village, 'low', 15.5, prefer), drift = view.root.getObjectByName('drift'); expect([view.wind, drift.visible, SHARED.uWind.value]).toEqual([1, false, 1]);
    view.wind = 3; view.update(46, camera, 1); expect([drift.visible, SHARED.uWind.value]).toEqual([true, 3]); pipeline.render(scene, camera, water); expect(said).toEqual([]); expect(shaders.flatMap(blindReads)).toEqual([]);
  }, 60000);
  test('devices without WebGPU, or with only a part of it, get WebGL 2, and so do Safari and Firefox, unless a game asks for more', async () => {
    let asked = 0; const gpu = (requestAdapter) => ({ requestAdapter: async (options = {}) => { asked++; return requestAdapter(options); } }), part = gpu(({ featureLevel }) => (featureLevel === 'compatibility' ? {} : null));
    const got = async (navigator, prefer) => { asked = 0; vi.stubGlobal('navigator', navigator); const { backend } = await createRenderer({ canvas: pretendCanvas([]), prefer }); return [backend.isWebGLBackend === true, asked]; };
    expect(await got({ vendor: '' })).toEqual([true, 0]); expect(await got({ vendor: 'Google Inc.', gpu: part })).toEqual([true, 1]); expect(await got({ vendor: 'Google Inc.', gpu: part }, 'webgl')).toEqual([true, 0]);
    for (const vendor of ['Apple Computer, Inc.', '']) { expect(await got({ vendor, gpu: part })).toEqual([true, 0]); expect(await got({ vendor, gpu: part }, 'webgpu')).toEqual([true, 1]); }
    // What promises WebGPU may still fail.
    for (const fails of [() => { throw new Error('no'); }, () => ({ features: new Set(), requestDevice: async () => { throw new Error('no'); } })]) expect(await got({ vendor: 'Google Inc.', gpu: gpu(fails) })).toEqual([true, 1]);
    expect(said).toEqual([]);
  });
  test('the device that was looked at is the one that draws, and it goes with the renderer', async () => {
    let gone = 0, wanted; const gpu = pretendGpu([], [], { destroy: () => gone++ }), { device } = gpu, requiredLimits = { maxTextureDimension2D: 16384 };
    vi.stubGlobal('navigator', { vendor: 'Google Inc.', userAgent: '', gpu: { ...gpu, requestAdapter: async () => ({ features: device.features, requestDevice: async (what) => { wanted = what; return device; } }) } });
    const renderer = await createRenderer({ canvas: pretendCanvas([]), requiredLimits }), { backend } = renderer; expect(backend.isWebGPUBackend && backend.device === device && !backend.compatibilityMode).toBe(true); expect(wanted).toEqual({ requiredFeatures: [...device.features], requiredLimits });
    await renderer.dispose(); expect(gone).toBe(1);
    // One that the game shares with others is left alone. And a game may ask for WebGL 2 in the words of three.js.
    const shared = await createRenderer({ canvas: pretendCanvas([]), device: pretendGpu([], [], { destroy: () => gone++, own: true }).device }); expect(shared.backend.device.own).toBe(true); await shared.dispose(); expect(gone).toBe(1);
    expect((await createRenderer({ canvas: pretendCanvas([]), forceWebGL: true })).backend.isWebGLBackend).toBe(true); expect(said).toEqual([]);
  });
  test('a device or a canvas that cannot be used from the start gives WebGL 2, and what fails a little later is told', async () => {
    const lost = Promise.resolve({ reason: 'unknown', message: 'the driver failed' }), told = [], start = async (own, canvas = pretendCanvas([])) => { const gpu = pretendGpu([], [], own); vi.stubGlobal('navigator', { vendor: 'Google Inc.', userAgent: '', gpu }); return createRenderer({ canvas: { ...canvas, getContext: (kind) => canvas.getContext(kind, gpu.device) }, onDeviceLost: ({ message }) => told.push(message) }); };
    expect((await start({ lost })).backend.isWebGLBackend).toBe(true); expect(told).toEqual([]);
    // Something else has drawn on this canvas before.
    let gone = 0; const canvas = pretendCanvas([]), used = { ...canvas, getContext: (kind) => (kind === 'webgpu' ? null : canvas.getContext(kind)) }; expect((await start({ destroy: () => gone++ }, used)).backend.isWebGLBackend).toBe(true); expect(gone).toBe(1);
    vi.stubGlobal('document', { ...document, createElementNS: () => used }); expect((await createRenderer()).backend.isWebGLBackend).toBe(true); expect(said).toEqual([]);
    const late = { ...canvas, getContext: (kind, device) => { device.lost = lost; return canvas.getContext(kind); } }; expect((await start({}, late)).backend.isWebGPUBackend).toBe(true); expect(told).toEqual(['the driver failed']);
  });
  test('nothing more is drawn once the device is lost', async () => {
    let lose, sent = 0, told = 0; const { pipeline, scene, camera } = await sketch('webgpu', { lost: new Promise((done) => { lose = done; }), queue: idle({ submit: () => sent++ }) }, { onDeviceLost: () => told++ });
    pipeline.render(scene, camera); expect(sent).toBeGreaterThan(5); lose({ reason: 'unknown', message: 'the driver failed' }); await new Promise(setTimeout); const before = sent; pipeline.render(scene, camera); expect([sent, told]).toEqual([before, 1]); expect(said.join()).toMatch(/the driver failed/);
  });
  test('a renderer that cannot draw them is refused at once', async () => {
    const usual = await createRenderer({ canvas: pretendCanvas([]), prefer: 'webgl' }); for (const renderer of [{}, { isWebGPURenderer: true, reversedDepthBuffer: true }, { isWebGPURenderer: true, logarithmicDepthBuffer: true }]) expect(() => createPipeline(renderer, { atmosphere: createAtmosphere() })).toThrow(/WebGPURenderer/);
    expect(() => createPipeline(usual, { atmosphere: createAtmosphere() })).not.toThrow();
  });
  test('a world that is gone leaves nothing in the renderer', async () => {
    const { renderer, pipeline, scene, camera, water, view } = await play(village, 'low', 15.5, 'webgl'), all = new Set(); view.root.traverse((o) => all.add(o)); pipeline.render(scene, camera, water); view.dispose();
    // It keeps every mesh that it has drawn, and with one mesh the whole world.
    expect(all.size).toBeGreaterThan(500); expect([...renderer._objects._renderObjects].filter(({ object }) => all.has(object)).map(({ object }) => object.name)).toEqual([]);
  }, 60000);
  test('when a shader fails `prepare` fails too, but not before the others are done', async () => {
    const renderer = await createRenderer({ canvas: pretendCanvas([]), prefer: 'webgl' }), pipeline = createPipeline(renderer, { atmosphere: createAtmosphere() }); let begun = 0, busy = 0;
    renderer.compileAsync = async () => { const bad = !begun++; busy++; await new Promise((done) => setTimeout(done, bad ? 0 : 20)); busy--; if (bad) throw new Error('lost'); };
    await expect(pipeline.prepare(new THREE.Scene(), new THREE.PerspectiveCamera())).rejects.toThrow('lost'); expect(begun).toBeGreaterThan(5); expect(busy).toBe(0);
  });
  test('when a device refuses a shader `prepare` says so, as three only leaves out what needs it', async () => {
    const refused = { message: 'too many of them' };
    for (const own of [{ createRenderPipelineAsync: async () => { throw new Error(refused.message); } }, { popErrorScope: async () => refused }]) { const { pipeline, scene, camera } = await sketch('webgpu', own); await expect(pipeline.prepare(scene, camera)).rejects.toThrow(/refuse/); }
    expect(said.length).toBeGreaterThan(5); expect(said.every((text) => text.includes(refused.message))).toBe(true);
    // What a game has tried before in vain is not its business.
    let bad = true; const { renderer, pipeline, scene, camera } = await sketch('webgpu', { createRenderPipelineAsync: async () => { if (bad) throw new Error(refused.message); return idle(); } }), before = said.length;
    await renderer.compileAsync(new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial())), camera); expect(said.length).toBeGreaterThan(before); bad = false; await pipeline.prepare(scene, camera);
  });
  for (const prefer of BACKENDS) test(`\`prepare\` makes what a picture needs for ${prefer}, and nothing twice`, async () => {
    // A buffer that a game has asked for changes nothing.
    for (const stencil of [false, true]) {
      const [plain, it] = [await sketch(prefer, {}, { stencil }), await sketch(prefer, {}, { stencil })], count = ({ renderer }) => renderer._pipelines.caches.size; plain.pipeline.render(plain.scene, plain.camera); const all = count(plain); expect(all).toBeGreaterThan(15);
      await it.pipeline.prepare(it.scene, it.camera); expect(count(it)).toBe(all); it.pipeline.render(it.scene, it.camera); expect(count(it)).toBe(all); expect(said).toEqual([]);
    }
  });
  test('what is out of sight at first, a whale or a room, does not hold up the game when it appears', async () => {
    const { pipelines, pipeline, scene, camera, water, look } = await play(village, 'high', 15.5, 'webgpu'), draw = () => pipeline.render(scene, camera, water);
    // From far out, with nothing but the sea ahead, while the whale is deep down.
    look(45.5, [900, 5, 0], [2000, 5, 0]); await pipeline.prepare(scene, camera, water); const ready = pipelines.length; for (const { kind, time } of whaleEvents(50, 130)) { const { x, z } = whaleAt(village.whale, time + 0.5); look(time + 0.5, [x + 16, 5, z + 10], [x, 1, z]); draw(); expect(kind).toBeTruthy(); }
    for (const { x, y, z, angle } of village.buildings) for (const up of [1.7, 4.6]) { look(60, [x, y + up, z], [x + Math.sin(angle), y + up, z + Math.cos(angle)]); draw(); }
    // Three makes those of shadows only as it draws them. They are small.
    expect(pipelines.slice(ready).filter((name) => !/Shadow/.test(name))).toEqual([]); expect(said).toEqual([]);
  }, 60000);
  test('a world without a river is made ready too', async () => {
    const world = generateWorld('volcanic', 4); expect(world.river).toBeFalsy(); const { pipeline, scene, camera, water } = await play(world, 'medium', 15.5, 'webgpu'); await pipeline.prepare(scene, camera, water); expect(said).toEqual([]);
  }, 60000);
  test('a game finds its renderer as it was, whatever it has set there, and even if a pass fails', async () => {
    const { renderer, pipeline, scene, camera, root, ghost } = await sketch('webgl'), environment = createEnvironment(renderer, createAtmosphere()), own = { autoClear: false, autoClearColor: false, autoClearDepth: false, autoClearStencil: false, opaque: false, transparent: false }, { render } = renderer; let left;
    Object.assign(renderer, own); renderer.setClearColor('#abcdef', 0.7); renderer.setClearDepth(0); renderer.setMRT(mrt({ output, normal: normalView })); renderer.setRenderObjectFunction(() => { throw new Error('not for these'); }); renderer.setRenderTarget(new THREE.RenderTarget(8, 8, { count: 2 }), 2, 1);
    const settings = () => [...Object.keys(own).concat('depth', 'stencil', 'toneMapping', 'outputColorSpace').map((k) => renderer[k]), renderer.getClearColor(new THREE.Color()).getHexString(), renderer.getClearAlpha(), renderer.getClearDepth(), renderer.getMRT(), renderer.getRenderObjectFunction(), renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel(), ghost.visible, SHARED.uThin.value], before = settings();
    renderer.render = (...what) => { expect([renderer.autoClearDepth, renderer.opaque, renderer.getClearDepth(), renderer.getMRT()]).toEqual([true, true, 1, null]); if (!--left) throw new Error('lost'); return render.apply(renderer, what); };
    for (const work of [() => pipeline.render(scene, camera), () => pipeline.prepare(scene, camera), () => environment.update()]) for (let fail = 1; ; fail++) {
      pipeline.setWorld({ root }); left = fail; const lost = await Promise.resolve().then(work).then(() => false, (error) => { expect(error.message).toBe('lost'); return true; });
      settings().forEach((x, i) => expect(x === before[i], `pass ${fail}, setting ${i}`).toBe(true)); if (!lost) { expect(fail).toBeGreaterThan(8); break; }
    }
  });
});
