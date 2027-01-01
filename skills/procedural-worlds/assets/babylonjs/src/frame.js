// The picture, as a frame graph of Babylon.js: shadows, the island, the water over it, and then the passes of the engine.
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { FrameGraph } from '@babylonjs/core/FrameGraph/frameGraph.js';
import { backbufferColorTextureHandle } from '@babylonjs/core/FrameGraph/frameGraphTypes.js';
import { FrameGraphClearTextureTask } from '@babylonjs/core/FrameGraph/Tasks/Texture/clearTextureTask.js';
import { FrameGraphObjectRendererTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/objectRendererTask.js';
import { FrameGraphShadowGeneratorTask } from '@babylonjs/core/FrameGraph/Tasks/Rendering/shadowGeneratorTask.js';
import { uniform } from 'three/tsl';
import { details } from '@engine/render/detail.js';
import { glowOf } from '@ports/glow.js';
import { behindOf, HALF, IslandTask, RGBA } from './picture.js';

const HALF_SIZE = { part: 50 }, listOf = () => ({ meshes: [], particleSystems: [] });

/** `passes` are those of ports/finish.js, `sun` and `eye` the lights and the camera of Babylon.js, and `Q` is one of QUALITY in the engine. `keep` takes what has to go again. */
export function createFrame(scene, { passes, camera, eye, sun, textures: pictures, Q, keep }) {
  const { frameGraph: theirs = null } = scene, wgsl = scene.getEngine().isWebGPU, graph = new FrameGraph(scene, false), { textureManager: textures } = graph, samples = Q.samples || 1; keep({ dispose() { scene.frameGraph = theirs; graph.dispose(); } });
  /** What each part of the picture draws. Filled anew for every picture. */
  const lists = { island: listOf(), water: listOf(), shadows: listOf(), whole: listOf() };
  const add = (task, options) => { graph.addTask(Object.assign(task, options)); return task; };
  const target = (name, format, type) => textures.createRenderTargetTexture(name, {
    size: { width: 100, height: 100 }, sizeIsPercentage: true, options: { createMipMaps: false, samples, types: [type], formats: [format], useSRGBBuffers: [false], labels: [name] },
  });
  const shadowOf = (name, light, objectList, mapSize) => add(new FrameGraphShadowGeneratorTask(name, graph), { light, camera: eye, objectList, mapSize, bias: 0, normalBias: 0, filteringQuality: 1 });
  const near = shadowOf('sun shadows', sun.near, lists.shadows, Q.shadow), whole = sun.wide && shadowOf('island shadows', sun.wide, lists.whole, 2048);
  // A task switches off every light of the scene whose shadows it does not draw, and Babylon.js then looks at all materials again, in each picture. This light only says where the sun looks from.
  if (sun.wide) scene.removeLight(sun.wide);

  const clear = add(new FrameGraphClearTextureTask('clear', graph), {
    targetTexture: target('light', RGBA, HALF), depthTexture: target('depth', Constants.TEXTUREFORMAT_DEPTH32_FLOAT, 1), clearColor: true, clearDepth: true, color: new Color4(0, 0, 0, 1),
  });
  const drawn = { camera: eye, shadowGenerators: [near], disableImageProcessing: true, resolveMSAADepth: samples > 1 };
  const island = add(new FrameGraphObjectRendererTask('island', graph, scene), { ...drawn, targetTexture: clear.outputTexture, depthTexture: clear.outputDepthTexture, objectList: lists.island, isMainObjectRenderer: true });
  // Water is drawn over the island, which it bends and mirrors, and everything that follows sees both.
  const behind = add(new IslandTask(graph, 'behind', behindOf(wgsl, uniform(camera.projectionMatrix)), { Color: island.outputTexture, Depth: island.outputDepthTexture }));
  const water = add(new FrameGraphObjectRendererTask('water', graph, scene), {
    ...drawn, targetTexture: island.outputTexture, depthTexture: island.outputDepthTexture, objectList: lists.water, dependencies: new Set([behind.outputTexture]),
  });

  const pass = (name, code, reads, options) => add(new IslandTask(graph, name, passes[code], reads, options)).outputTexture;
  const { outputTexture: Color, outputDepthTexture: Depth } = water, Sun = () => ({ map: whole.shadowGenerator.getShadowMapForRendering(), sees: whole.shadowGenerator.getTransformMatrix() });
  const Far = pass('mist', 'mist', { Depth, Detail: () => pictures.of(details().detail), ...(passes.mist.pictures.includes('Sun') && { Sun }) }, HALF_SIZE), Open = pass('ao', 'ao', { Color, Depth }, HALF_SIZE);
  const soften = (name, map) => pass(`${name} down`, 'down', { Color: pass(`${name} across`, 'across', { Color: map, Far }, HALF_SIZE), Far }, HALF_SIZE);
  const Mist = Q.mist ? soften('mist', Far) : Far, lit = pass('lit', 'light', { Color, Depth, Open: soften('ao', Open), Mist });
  pass('final', 'final', { Color: Q.bloom ? glowOf(wgsl, (name, it, from, { part }) => add(new IslandTask(graph, name, it, from, { part: part * 100 })).outputTexture, lit, { strength: 0.077, radius: 0.6, threshold: 1 }) : lit, Mist }, { to: backbufferColorTextureHandle });
  scene.frameGraph = graph;

  return {
    graph, lists, near, whole, island,
    behind: () => textures.getTextureFromHandle(behind.outputTexture), sun: Sun,
    /** Where the sun looks from: the matrix of the map of the whole island or, without one, of the near one. */
    sees: () => (whole ?? near).shadowGenerator.getTransformMatrix(),
    resize: () => graph.buildAsync(false),
    // Asked of the tasks, and not with `scene.isReady()`: that asks for the programs of the shadows as the camera would want them, and the next picture makes them anew.
    isReady: () => graph.tasks.every((task) => task.isReady()),
  };
}
