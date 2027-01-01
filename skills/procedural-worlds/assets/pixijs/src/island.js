// A generated island as live objects of PixiJS 3D: its own meshes, batches, materials, lights, shadows and passes. The engine decides what is where and
// what moves; this keeps the objects of PixiJS in step with it. Add your own to `view3d.root`.
import { giveSmallBuffers } from './smallbuffers.js';
import { SOFT, softenEdges } from './edges.js';
import * as THREE from 'three/webgpu';
import * as P3 from '@pixi/3d';
import { BloomEffect } from '@pixi/3d/extras';
import { Buffer, BufferImageSource, BufferUsage, CompressedSource, isWebKit, RendererType, State, Texture, TexturePool } from 'pixi.js';
import { Fn, max, pow, property, texture3D, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { lampsInSight, PASSES, QUALITY } from '@engine/render/pipeline.js';
import { airUniforms, createSky, createSurroundings } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';
import { details, SHARED } from '@engine/render/detail.js';
import { bevelOf } from '@engine/render/surfaces.js';
import { createCube } from './cube.js';
import { IslandPass, stand } from './passes.js';
import { createShade } from './shade.js';

const { BatchedMesh3D, Box, DirectionalLight, FlatMaterial, Geometry3D, Material3D, Matrix4, Mesh3D, Pass3D, RenderPassBit, ShadedRenderPass, Skeleton, Vector3, View3D } = P3;
const SHADOW = { 1024: 'medium', 2048: 'high', 4096: 'ultra' }, GRASS = { low: 0.35, medium: 0.7, high: 1 }, EXPOSURE = 1.3, AFAR = 1e3;
const FORMAT = { 1: 'float32', 2: 'float32x2', 3: 'float32x3', 4: 'float32x4' }, WORDS = { position: 'aPosition', normal: 'aNormal', uv: 'aUV', color: 'aColor', skinIndex: 'aJoints', skinWeight: 'aWeights' };
const attributeName = (name) => WORDS[name] ?? `a${name[0].toUpperCase()}${name.slice(1)}`, everywhere = () => new Box(new Vector3(-AFAR, -AFAR, -AFAR), new Vector3(AFAR, AFAR, AFAR));
/** For shapes whose corners end up somewhere else than they say. PixiJS leaves out what is not in sight by the sphere, which it works out from the box only once. */
const endless = (geometry) => { geometry.bounds3D = everywhere(); geometry.boundsSphere.setFromBox(geometry.bounds3D); return geometry; };
const srgb = (c) => c.clone().convertLinearToSRGB().toArray().map((v) => Math.min(1, v));
/** What a thing is, for the lamps: a picture of its own beside the colour. Half of what three.js has in the alpha. */
const markBit = (name, end) => ({ name, outputs: { mark: 'f32' }, gpu: { fragment: { end } }, gl: { fragment: { end } } });
const MARK = { name: 'mark', format: 'r8unorm', clearValue: [0.5, 0, 0, 0], bits: { opaque: markBit('markPlain', 'if ( outputs.mark == 0.0 ) { outputs.mark = 0.5; }') } }, THIN = markBit('markThin', 'outputs.mark = 0.25;');

/**
 * Draws the water once everything else is there: over copies of colour and depth, and into the depth, so that haze knows where the water is.
 * PixiJS 3D would make nine smaller sizes of the copy of the colour in every picture, for glass that is not clear. Water needs none of them, so it has a copy of its own, and PixiJS leaves out the other unless a game has glass.
 */
class Water extends ShadedRenderPass {
  constructor(ctx, copy) { super({ renderer: ctx.renderer, name: 'water', description: 'Draws water over copies of the scene.', sort: 'distance', level: 'color' }); this.copies = { color: copy, depth: ctx.opaqueDepth }; }
  setup(b) { super.setup(b); b.sample(this.copies.color, b.globalTextureBindings.opaqueColor); b.sample(this.copies.depth, b.globalTextureBindings.opaqueDepth); }
}
/** The copy stays with this pass from one picture to the next. The graph gives its own pictures to other passes in between, and WebGPU refuses to draw into one that is still there to be read. */
class CopyPass extends Pass3D {
  stage = 'afterOpaque'; held = null;
  /** `size` gives the size of the view in real pixels. */
  constructor(size, format) { super(); this.size = size; this.format = format; }
  picture() {
    const [width, height] = this.size().map((n) => Math.max(1, Math.round(n))), { frame } = this.held ?? {}; if (frame?.width === width && frame.height === height) return this.held;
    this.free(); this.held = TexturePool.getOptimalTexture({ width, height, format: this.format }); this.held.source.label = 'behindWater'; return this.held;
  }
  free() { if (this.held) TexturePool.returnTexture(this.held); this.held = null; }
  build(graph, { renderer }) { this.copy = graph.importColor(() => this.picture()); graph.addPass(new P3.CopyOpaquePass({ renderer, opaqueColorHandle: this.copy })); }
}
class WaterPass extends Pass3D { stage = 'afterTransparent'; constructor(copy) { super(); this.from = copy; } build(graph, ctx) { graph.addPass(new Water(ctx, this.from.copy)); } }

/** With WebGL PixiJS 3D 0.2.1 copies the depth from a target that has none until something was drawn to it, for the scene itself draws to another one with the marks. This opens it, and draws nothing. */
class Open extends P3.RenderPass {
  constructor(renderer, graph) { super({ renderer, name: 'open', bit: P3.RenderPassBit.NONE }); this.graph = graph; }
  setup(b) { b.writeColor(this.graph.sceneColor); b.writeDepth(this.graph.sceneDepth); }
  render() {}
}
class OpenPass extends Pass3D { stage = 'afterOpaque'; build(graph, ctx) { graph.addPass(new Open(ctx.renderer, graph)); } }

/**
 * `app` is an Application of PixiJS that has been initialised, and `coder` comes from code.js or code-baked.js. `quality` is 'low', 'medium' or 'high'.
 * `camera` belongs to three.js, as the engine reads it, and may come from the caller: move it, call `update`, and that of PixiJS follows. One island at a time: the engine has one clock.
 */
// Safari 27 loses the graphics card, now and then, when something is submitted while another command buffer has a pass that was not (github.com/pixijs/pixijs/issues/12344; WebKit has mended it for Safari 28).
// PixiJS 3D does just that in every picture when the graphics card leaves out what is out of sight, so there the processor does it. submits.mjs counts such submits.
const CAREFUL = (isWebKit({ from: '27', before: '28' })) || globalThis.CAREFUL === true, CULL = CAREFUL ? 'cpu' : 'gpu';
/** PixiJS also draws the smaller sizes of a texture that it has just made and that is still empty, in the middle of a picture. They are drawn again once it is filled. */
function noEmptySizes({ texture }) {
  const start = texture.initSource, sizes = texture.onUpdateMipmaps; let empty = false; if (Object.hasOwn(texture, 'initSource')) return;
  texture.initSource = function (source) { const before = empty; empty = !source.resource; try { return start.call(this, source); } finally { empty = before; } };
  texture.onUpdateMipmaps = function (...a) { if (!empty) sizes.apply(this, a); };
}
/**
 * Keeps a light that is only there for its shadow map away from every surface. PixiJS 3D 0.2.1 works out each light that reaches a place, with nine looks at its shadow, also when it has no strength: that made
 * the ground, leaves and walls cost twice as much. It sorts lights by the part of the picture that they reach, so this one is handed over as a speck behind the eye. `eye` and `along` are where that is and where it looks.
 * It reaches into the view, so with another version it steps aside.
 */
function onlyShadow(view3d, light, eye, along) {
  const list = view3d._lightDataList, add = list?.add; if (typeof add !== 'function' || !(list.data instanceof Float32Array)) return false;
  list.add = function (it) {
    const o = this.count * 16; add.call(this, it); if (it !== light) return; const { data } = this;
    data[o] = eye.x - along.x * 10; data[o + 1] = eye.y - along.y * 10; data[o + 2] = eye.z - along.z * 10; data[o + 3] = 1; data[o + 7] = 1e-12;
  }; return true;
}
/** Renderers that show an island: two at once would share its passes and shadows. */
const busy = new WeakSet();
export function createIsland(app, options) {
  const { renderer } = app, undo = []; if (busy.has(renderer)) throw new Error('This renderer already shows an island: dispose of it first.'); busy.add(renderer);
  // A start that fails, as for want of a shader, leaves nothing behind, so that a game can try again.
  try { return open(app, options, undo); } catch (error) { for (const back of undo.reverse()) back(); busy.delete(renderer); throw error; }
}
function open(app, { coder, atmosphere, quality = 'high', width, height, plain = false, camera = new THREE.PerspectiveCamera(36, width / height, 0.3, 5500) }, undo) {
  const { renderer } = app, api = renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl', wgsl = api === 'webgpu', Q = QUALITY[quality], node = (v) => uniform(v), stage = (code) => ({ [wgsl ? 'gpu' : 'gl']: code });
  if (wgsl) { camera.coordinateSystem = THREE.WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
  const smallBuffers = giveSmallBuffers(renderer), softEdges = softenEdges(renderer);
  const water = createWater({ atmosphere }), sky = createSky(atmosphere), surroundings = createSurroundings(atmosphere), used = { shapes: new Set(), materials: new Set(), pictures: new Set() }; undo.push(() => { water.dispose(); sky.dispose(); });

  // Pictures.
  const pictures = new Map();
  function texture(map) {
    used.pictures.add(map); if (pictures.has(map)) return pictures.get(map);
    // PixiJS keeps colours multiplied by their alpha. Leaves bring their own smaller versions: averaged ones would let the sun through far crowns and their shadows. Their colours stay as they are and the graphics card
    // makes them linear before it blends texels, as in three.js; `leafTint` reads them.
    const { width: w, height: h, data } = map.image, half = data instanceof Uint16Array, srgb = map.colorSpace === THREE.SRGBColorSpace && map.mipmaps?.length > 1, ready = (from) => { if (half || srgb) return from; const to = from.slice(); for (let i = 0; i < to.length; i += 4) for (let c = 0; c < 3; c++) to[i + c] = to[i + c] * to[i + 3] / 255; return to; }, levels = map.mipmaps?.length > 1 && map.mipmaps.map((l) => ready(l.data));
    const look = { width: w, height: h, format: half ? 'rgba16float' : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', alphaMode: half || srgb ? 'no-premultiply-alpha' : 'premultiplied-alpha', scaleMode: 'linear', mipmapFilter: 'linear', addressMode: map.wrapS === THREE.RepeatWrapping ? 'repeat' : 'clamp-to-edge', maxAnisotropy: levels ? map.anisotropy : 8 };
    const made = new Texture({ source: levels ? new CompressedSource({ ...look, resource: levels }) : new BufferImageSource({ ...look, resource: ready(data), autoGenerateMipmaps: true }) });
    // Sent at once: its smaller sizes are drawn and submitted, and that must not happen while a picture is being drawn (see CAREFUL).
    renderer.texture.initSource(made.source); pictures.set(map, made); return made;
  }

  // Our own light, haze and finish: the passes of the engine, drawn by PixiJS 3D.
  const { sightOf, AO, MIST, BLUR, LIGHT, FINAL } = PASSES, texel = node(new THREE.Vector2()), aoTexel = node(new THREE.Vector2()), lampList = Array.from({ length: Q.lamps }, () => new THREE.Vector4()), burning = uniform(0, 'int');
  const eyes = { inverse: node(camera.projectionMatrixInverse), camera: node(camera.matrixWorld), eye: node(camera.position), scale: node(1), strength: node(1) }, handles = {};
  const at = Object.fromEntries(['Color', 'Depth', 'Open', 'Mist', 'Far', 'Sun', 'Mark'].map((n) => [n, stand(n)])), seen = sightOf(at.Depth, eyes.inverse), air = airUniforms(atmosphere);
  const taken = node(1), lamps = uniformArray(lampList), density = node(0.00075), shafts = node(0.0008), focus = node(20), blur = node(0), exposure = node(EXPOSURE);
  const NAMES = { ...air, ...eyes, texel, aoTexel, burning, lamps, taken, density, shafts, focus, blur, exposure };
  const CODE = Object.fromEntries(Object.entries({
    [`ao:${Q.ao}`]: () => AO(Q.ao, seen, { color: at.Color, texel: aoTexel, scale: eyes.scale }), [`mist:${Q.mist}`]: () => MIST(Q.mist, seen, { camera: eyes.camera, eye: eyes.eye, sun: { taken, reached: (p) => texture3D(at.Sun, p).level(0).r } }),
    across: () => BLUR(at.Color, at.Far, aoTexel.mul(vec2(1, 0))), down: () => BLUR(at.Color, at.Far, aoTexel.mul(vec2(0, 1))),
    [`light:${Q.lamps}`]: () => LIGHT(seen, air, { color: at.Color, depth: at.Depth, open: at.Open, mist: at.Mist, camera: eyes.camera, eye: eyes.eye, texel, lamps, burning, strength: eyes.strength, density, shafts, mark: at.Mark }),
    final: () => Fn(() => { const c = FINAL({ map: at.Color, mist: at.Mist, glow: null, focus, blur, texel, exposure }); return vec4(pow(max(c.rgb, 0), vec3(2.2)), 1); })(),
  }).map(([n, make]) => [n.split(':')[0], coder.pass(`pass:${n}`, make(), {}, NAMES)]));
  class Light3D extends P3.PostEffect {
    requiredOutputs = [MARK];
    constructor() { super({ stage: 'beforeToneMapping' }); }
    build(graph, { renderer: r, input, output }) {
      const half = () => graph.createColor({ resolutionScale: 0.5, format: 'rgba16float' }), Depth = graph.sceneDepth, add = (name, code, from, to) => { graph.addPass(new IslandPass(r, name, CODE[code], from, to)); return to; };
      const far = add('mist', 'mist', { Depth, Detail: texture(details().detail), Sun: 1 }, half()), open = add('ao', 'ao', { Color: input, Depth }, half());
      const soften = (n, map) => add(`${n}_down`, 'down', { Color: add(`${n}_across`, 'across', { Color: map, Far: far }, half()), Far: far }, half());
      handles.mist = Q.mist ? soften('soft_mist', far) : far; add('light', 'light', { Color: input, Depth, Mark: graph.getSceneOutput(MARK), Open: soften('soft_ao', open), Mist: handles.mist }, output);
    }
  }
  class Finish extends P3.PostEffect { constructor() { super({ stage: 'beforeToneMapping' }); } build(graph, { renderer: r, input, output }) { graph.addPass(new IslandPass(r, 'final', CODE.final, { Color: input, Mist: handles.mist }, output)); } }

  if (CAREFUL && wgsl) noEmptySizes(renderer);
  const behindWater = new CopyPass(() => [1 / texel.value.x, 1 / texel.value.y], plain ? undefined : 'rgba16float'); undo.push(() => behindWater.free());
  const view3d = new View3D({ width, height, shadowQuality: SHADOW[Q.shadow], toneMapping: 'none', passes: [...(wgsl ? [] : [new OpenPass()]), behindWater, new WaterPass(behindWater), ...(plain ? [] : [new Light3D(), ...(Q.bloom ? [new BloomEffect({ intensity: 0.12, radius: 0.6 })] : []), new Finish()])] }); app.stage.addChild(view3d); undo.push(() => { view3d.environment?.destroy(true); view3d.removeFromParent(); view3d.destroy(); });
  // One shadow map follows what is looked at. The other holds the whole island, for the shafts of light in the haze and for the sea; it gives no light.
  const sun = new DirectionalLight({ castShadow: true, shadow: { bounds: everywhere(), bias: 0.0001, normalBias: 0.04 } }), wide = Q.mist ? new DirectionalLight({ color: 0, intensity: 0, castShadow: true, shadow: { bounds: everywhere(), bias: 0.0001, normalBias: 0.04, update: 'manual' } }) : null;
  view3d.root.addChild(sun); if (wide) view3d.root.addChild(wide); const ahead = new THREE.Vector3(0, 0, -1), quiet = !wide || onlyShadow(view3d, wide, camera.position, ahead);

  /** The light from all around, as a cube texture that PixiJS 3D filters by itself. It has no strength of its own there, so that is in the picture. */
  const AROUND = coder.pass('around', vec4(surroundings.along(property('vec3', 'PLACE')).rgb, 1), {}, surroundings.values), tint = new THREE.Color(), around = { value: new THREE.Vector3(1, 1, 1) }, whole = new THREE.Vector3(1, 1, 1); let litFor = null, snap = false;
  /** About how strong the light from around is now, for red, green and blue. */
  const strongNow = (to) => { const { top, horizon } = surroundings.update().air; return to.set(top.r, top.g, top.b).multiplyScalar(0.4).add({ x: horizon.r * 0.6, y: horizon.g * 0.6, z: horizon.b * 0.6 }).multiplyScalar(atmosphere.ambient); };
  // PixiJS filters a new cube with 1024 looks for each of its pixels, which takes longer than a picture may. So while the hour goes on slowly, as in a game with days, `around` makes up for how much brighter or
  // darker the sky has become, and the cube is made again only when that is more than OFF, or after LONG hours. The wide shadows follow the sun every STEP hours. A jump gets all of it at once.
  // A clock may stand still for some pictures and go on, as one of 30 steps a second does, so the hour counts as fixed only after REST milliseconds.
  const STEP = 0.1, LONG = 0.5, OFF = 0.08, REST = 1500, apart = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); }; let last = null, moved = 0, since = 0, castFor = null, made = null;
  const turn = (l) => { const { x, y, z } = atmosphere.sunDirection; l.position.set(x * 100, y * 100, z * 100); l.lookAt({ x: 0, y: 0, z: 0 }); };
  const make = () => { litFor = atmosphere.hour; since = 0; made?.cube.destroy(true); const strong = strongNow(new THREE.Vector3()); made = { strong, cube: createCube(renderer, AROUND, (n) => texture(details()[n.toLowerCase()]), { ground: (down) => surroundings.ground(down, tint).toArray(), strength: atmosphere.ambient }) }; };
  const use = () => { const old = view3d.environment; view3d.environment = made.cube; whole.copy(made.strong); made = null; old?.destroy(true); }, cast = () => { castFor = atmosphere.hour; if (wide) { turn(wide); wide.refreshShadows(); snap = true; } };
  function light(atOnce) {
    const { hour } = atmosphere, now = performance.now(), far = apart(hour, litFor); if (hour !== last) moved = now; last = hour; since++; if (litFor === hour && castFor === hour && !made) return;
    const still = now - moved > REST;
    sun.color = srgb(atmosphere.sunColor); sun.intensity = atmosphere.strength; eyes.strength.value = atmosphere.strength; turn(sun); strongNow(around.value).divide(whole);
    if (litFor === null || atOnce || far >= 1) { if (litFor !== hour) make(); if (made) use(); cast(); }
    // One of these in a picture: the colours are drawn, then PixiJS filters them.
    else if (made) use(); else if (since >= 6 && ((still && far) || far >= LONG || around.value.toArray().some((v) => Math.abs(v - 1) > OFF))) make(); else if (apart(hour, castFor) >= (still ? 1e-9 : STEP)) cast();
    strongNow(around.value).divide(whole);
  }

  // Materials.
  const { ROOM, WHALE, sunBit, withClouds } = createShade(api, coder, around), LIVE = new Map(Object.entries({ uTime: 'uClock', uNight: 'uDark' }).map(([k, n]) => [SHARED[k], n])), VALUES = Object.fromEntries([...LIVE].map(([n, name]) => [name, () => n.value]));
  const surfaces = new Map(), bits = new Map(), bitOf = (bit) => { if (!bits.has(bit.name)) bits.set(bit.name, bit); return bits.get(bit.name); };
  /** One name for all that shares its code: what it is, whether it has copies, and which numbers its corners carry. The parts of houses do not read `uv`, which only some of their shapes have. */
  const idOf = (source, geometry, copies) => [[...new Set([source.key, source.name])].filter(Boolean).join('/'), copies ? 'copies' : 'one', ...Object.entries(geometry.attributes).filter(([n]) => n !== 'uv' || !geometry.attributes.floorY).map(([n, a]) => `${n}${a.itemSize}${a.isInstancedBufferAttribute ? 'i' : ''}`).sort()].join('|');
  /** The fields of a material that hold what the surface reads: their types. */
  const fieldsOf = (it) => Object.fromEntries([...it.used.map((n) => [n, 'f32']), ...Object.entries(it.fields).map(([n, { type }]) => [n, type])]);
  /** Remembers how to bring the values of a material up to date. Only what has changed is sent to the graphics card. */
  function kept(source, material, it) {
    const list = [...it.used.map((n) => [n, VALUES[n]]), ...Object.entries(it.fields).map(([n, { node: from, i, get }]) => [n, get ?? (() => (i === undefined ? from.value : (from.array ?? from.value)[i]))])];
    const refresh = () => {
      const { data } = material; let changed = false;
      for (const [n, get] of list) { const v = get(); if (typeof v === 'number') { data[n] = v; continue; } const now = data[n], a = Array.isArray(v) ? v : v.toArray(scratch); for (let k = 0; k < now.length; k++) if (now[k] !== Math.fround(a[k])) { now[k] = a[k]; changed = true; } }
      if (changed) material.update();
    };
    const made = { material, refresh, drawn: -1 }; refresh(); surfaces.set(source, made); return made;
  }
  const scratch = [], face = wgsl ? 'normal = normalize( input.vNormal );' : 'normal = normalize( vNormal );', vec = wgsl ? 'vec3<f32>' : 'vec3', TINT = { instance: { tint: 'vec4<f32>' } }, lower = (list) => list.map((n) => n.toLowerCase());
  const maps = (it) => Object.fromEntries(Object.entries(it.maps).map(([n, map]) => [n.toLowerCase(), texture(map)]));
  /** The part of a surface that moves its corners. A whale is bent before that by PixiJS, so what it was at rest is read first. */
  function shapeBit(name, it, bindings, own = {}) {
    if (!it.vertex) return null; let code = it.vertex, attributes = it.attributes;
    if (own.instance) { attributes = {}; for (const [word, size] of Object.entries(own.instance)) code = code.replace(new RegExp(`${wgsl ? 'input\\.' : '(?<![.\\w])'}${attributeName(word)}\\b`, 'g'), `instance.${word}${['.x', '.xy', '.xyz', ''][size - 1]}`); }
    const vertex = { [own.bends ? 'storeAccess' : 'beforeTransform']: code };
    return bitOf({ name: `${name}_shape`, level: 'shape', ...(it.early.length && { textures: lower(it.early) }), attributes, interStage: it.types, bindings, ...stage(wgsl ? { header: it.vertexHeader, vertex } : { vertex: { header: it.vertexHeader, ...vertex } }) });
  }
  // Just nearer than the far limit. Closer to it, rounding on the graphics card takes parts of the sky beyond it, and they are missing for a moment. `seeDepth` in passes.js takes for sky what is about as far.
  const FAR = { name: 'farAway', ...stage({ vertex: { afterTransform: wgsl ? 'clipPosition.z = clipPosition.w * 0.9999993;' : 'gl_Position.z = gl_Position.w * 0.999999;' } }) };
  // The edge of a leaf is a pixel wide and lies around an alpha of 0.42, as in three.js. In shadows it is cut there. The alpha is only how much of the pixel is covered, so the colour that PixiJS multiplies by it is divided first.
  const leafCut = (name, code, more) => ({ name, requires: [P3.alphaMaskBit], ...stage({ fragment: { material: code, ...more } }) }), HARD = leafCut('leafHard', 'if ( baseTex.a <= 0.42 ) { discard; }');
  const EDGE = leafCut('leafEdge', `/* ${SOFT} */ { ${wgsl ? 'let' : 'float'} wide = max( fwidth( baseTex.a ), 0.00001 ); alpha = smoothstep( 0.42 - wide * 0.5, 0.42 + wide * 0.5, baseTex.a ); if ( alpha <= 0.05 ) { discard; } }`, { end: 'finalColor = finalColor / alpha;' });
  /** PixiJS 3D throws shadows from front faces alone, so half of the leaves threw none. Here sheets do so from both sides and solid things from their backs, which keeps a lit face from shading itself. */
  const castState = (culling) => Object.assign(new State(), { depthTest: true, blend: false, culling, cullMode: culling ? (wgsl ? 'front' : 'back') : 'none' }), CAST = { sheet: { shadow: { state: castState(false) } }, solid: { shadow: { state: castState(true) } } };
  // What a shadow is made of has no colour, so all solid parts share one material there, not one each: changing the program costs a browser with WebGL more than drawing does. Only the width of
  // their round edges differs, and it comes with every copy, in the place of the tint. The sum is the one of `shapeOf` in surfaces.js.
  const CASTERS = { sheet: {}, solid: {} }, casts = ({ key, transparent }, { attributes }) => String(key).startsWith('surface:') && !transparent && Boolean(attributes.bevel);
  function casterOf({ side }) {
    const kind = side !== THREE.FrontSide ? 'sheet' : 'solid', it = CASTERS[kind]; used.materials.add(it); if (surfaces.has(it)) return surfaces.get(it);
    const edge = bitOf({ name: 'roundEdges', level: 'shape', attributes: { aBevel: 'float32x4' }, bindings: TINT, ...stage({ vertex: { beforeTransform: `{ ${wgsl ? 'let size =' : 'vec3 size ='} ${vec}( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) ); position = vec4${wgsl ? '<f32>' : ''}( position.xyz - ${wgsl ? 'input.' : ''}aBevel.xyz * min( ${vec}( instance.tint.x ), size * 0.3 ) / size, 1.0 ); }` } }) });
    return kept(it, new Material3D({ baseColor: 0xffffff, doubleSided: kind === 'sheet', passes: CAST[kind], extraBits: [edge], label: `island_shadow_${kind}` }), { used: [], fields: {} });
  }
  function materialOf(source, geometry, { copies = false, instance, known, extraBits = [], set } = {}) {
    used.materials.add(source); if (surfaces.has(source)) return surfaces.get(source);
    const doubleSided = source.side !== THREE.FrontSide;
    if (!source.look && !source.shape && !source.positionNode && !source.fragmentNode && !source.colorNode) {
      const own = bitOf({ name: 'plainTint', bindings: TINT, ...stage({ fragment: { material: 'albedo *= instance.tint.rgb;' } }) });
      return kept(source, new Material3D({ baseColor: 0xffffff, roughness: source.roughness, doubleSided, passes: CAST[doubleSided ? 'sheet' : 'solid'], textures: { detail: texture(details().detail) }, extraBits: [...(copies ? [own] : []), bitOf(sunBit(false, false))] }), withClouds({ used: [], fields: {} }));
    }
    const id = idOf(source, geometry, copies), name = `island_${id.replace(/\W/g, '_')}`, it = coder.surface(id, source, geometry, { live: LIVE, copies, known }, source.userData?.values);
    if (source.key === 'leaves') {
      const wind = shapeBit(name, it, { material: fieldsOf(it), ...TINT }), leaf = bitOf({ name: 'leafTint', bindings: TINT, ...stage({ fragment: { material: `${face} albedo = baseTex.rgb * ${wgsl ? 'input.' : ''}vColor.rgb * instance.tint.rgb; specularNormal = normal;` } }) });
      return kept(source, new Material3D({ baseColor: 0xffffff, roughness: 0.78, metallic: 0, vertexColors: true, doubleSided: true, passes: { shadow: { ...CAST.sheet.shadow, extraBits: [HARD] } }, alphaMode: 'mask', alphaCutoff: 0, baseColorTexture: texture(source.map), textures: { ...maps(it), detail: texture(details().detail) }, extraBits: [...(wind ? [wind] : []), bitOf(EDGE), leaf, bitOf(sunBit(true, it.early.includes('Detail')))] }), withClouds(it));
    }
    let all = it; if (source.room) all = { ...all, fields: { ...all.fields, ...ROOM.of(source.room) } }; if (!source.fragmentNode) all = withClouds(all);
    const extra = source.wet ? `emissive = OUTCOLOR; albedo = ${vec}( 0.0 ); fresnelF0 = ${vec}( 0.0 ); f90 = 0.0;` : source.fragmentNode || !source.look ? '' : `roughness = min( max( rough, 0.045 ) + geometricRoughness, 1.0 ); fresnelF0 = mix( ${vec}( 0.04 ), albedo, metallic ); specularNormal = normal;${source.emissiveNode ? ' emissive += shine;' : ''}`;
    const bindings = { material: fieldsOf(it), ...(copies ? TINT : instance && { instance: Object.fromEntries(Object.keys(instance).map((n) => [n, 'vec4<f32>'])) }) }, shape = shapeBit(name, it, bindings, { instance, bends: source.bends }), needs = [...extraBits, ...(shape ? [shape] : [])];
    const look = bitOf({ name, ...(needs.length && { requires: needs }), bindings, textures: lower(it.pictures.filter((n) => !shape || !it.early.includes(n))), ...stage({ ...(wgsl ? { header: it.header } : {}), fragment: { ...(wgsl ? {} : { header: it.header }), material: (copies ? 'albedo *= instance.tint.rgb;\n' : '') + it.fragment.replace('EXTRA', extra), ...(source.wet && { lobePostLighting: 'finalColor = emissive;' }) } }) });
    const options = { baseColor: 0xffffff, vertexColors: Boolean(source.vertexColors), ...(source.transparent && { alphaMode: 'blend' }), doubleSided, ...(!source.transparent && !source.fragmentNode && { passes: CAST[doubleSided ? 'sheet' : 'solid'] }), textures: maps(it), extraBits: [...needs, look, ...(source.key === 'sky' ? [bitOf(FAR)] : [])], label: name, ...set };
    if (String(source.key).startsWith('cover')) options.extraBits.push(THIN); if (source.room) options.extraBits.push(ROOM.bit);
    if (!source.fragmentNode) { options.extraBits.push(bitOf(sunBit(Boolean(source.light?.()?.through), it.pictures.includes('Detail')))); options.textures.detail ??= texture(details().detail); if (source.key === 'whale') options.extraBits.push(bitOf(WHALE)); }
    return kept(source, source.fragmentNode && !source.wet ? new FlatMaterial(options) : new Material3D({ ...options, roughness: source.roughness ?? 0.9, metallic: source.metalness ?? 0 }), all);
  }

  // Shapes. PixiJS 3D keeps all shapes whose corners carry the same numbers in one buffer. With WebGL some phones, such as those with a Mali chip, set aside
  // room for that whole buffer for every copy: grass, with 60 000 of them, shared one with the rocks, took 4.7 GB, and Android closed Chrome.
  // With a number more, which nobody reads, shapes with few corners, which have the most copies, get small buffers of their own.
  const FEW = 200, shapes = new Map(), numbers = new WeakMap(); let counted = 0;
  const numberOf = (thing) => { if (!numbers.has(thing)) numbers.set(thing, ++counted); return numbers.get(thing); }, vertices = (data) => new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  /** The part `range` of the index of a shape. Hundreds of meshes share their corners, so a shape is known by those. */
  function shapeOf(g, range = [0, Infinity]) {
    const own = Object.entries(g.attributes).filter(([, a]) => !a.isInstancedBufferAttribute), whole = (g.index ?? g.attributes.position).count, from = range[0], count = Math.min(range[1], whole - from), key = `${own.map(([n, a]) => `${n}${numberOf(a)}`)}:${g.index ? numberOf(g.index) : ''}:${from}:${count}`;
    used.shapes.add(key); if (shapes.has(key)) return shapes.get(key);
    // Only the corners that this part needs.
    const to = new Map(), indices = new Uint32Array(count); for (let i = 0; i < count; i++) { const v = g.index ? g.index.array[from + i] : from + i; if (!to.has(v)) to.set(v, to.size); indices[i] = to.get(v); }
    const attributes = {};
    for (const [name, a] of own) {
      const k = a.itemSize, wide = name === 'color' ? 4 : k, joints = name === 'skinIndex', data = new (joints ? Uint8Array : Float32Array)(to.size * wide); for (const [v, n] of to) for (let c = 0; c < wide; c++) data[n * wide + c] = c < k ? a.array[v * k + c] : 1;
      attributes[attributeName(name)] = { buffer: vertices(data), format: joints ? 'uint8x4' : FORMAT[wide], stride: joints ? 4 : wide * 4, offset: 0 };
    }
    if (to.size < FEW) attributes.aFew = { buffer: vertices(new Float32Array(to.size)), format: 'float32', stride: 4, offset: 0 };
    const box = new THREE.Box3().setFromArray(attributes.aPosition.buffer.data).expandByScalar(0.3), made = new Geometry3D({ attributes, indices, bounds3D: new Box(new Vector3(...box.min), new Vector3(...box.max)) }); shapes.set(key, made); return made;
  }

  // The island: everything here belongs to one world and goes with it.
  let world = null, view = null, things = [], clock = 0; const stats = { copies: 0, batches: 0 };
  const rangesOf = (o) => o.userData.ranges?.(camera) ?? { picture: [o.geometry.drawRange.start, o.geometry.drawRange.count] }, same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  /** Copies of one shape in a batch. Those that throw a shadow are there twice: once for the picture, and once, in a simpler shape, for the shadow alone. */
  function copiesOf(o, batch, shadow, first) {
    const { material: source } = o, size = o.instanceMatrix.count, plain = shadow && casts(source, o.geometry), made = plain ? casterOf(source) : materialOf(source, o.geometry, { copies: true }), width = plain ? bevelOf(source.name) : 0, floor = o.geometry.attributes.floorY?.array, bit = shadow ? RenderPassBit.SHADOW : source.transparent ? RenderPassBit.TRANSPARENT : RenderPassBit.OPAQUE;
    let version = -1, colors = -1, shown = 0, shape = null; const { data, stride, offset } = batch.matrices, moved = new THREE.Matrix4(), still = o.matrixWorld.equals(moved);
    for (let i = 0; i < size; i++) { batch.setMaterialAt(first + i, made.material); batch.setVisibleAt(first + i, false); }
    return { o, first, size, shadow, batch, material: made.material, get shown() { return shown; }, get shape() { return shape; }, sync(visible) {
      const count = visible && (!shadow || o.castShadow) ? o.count : 0; if (!count && !shown && shape) return; if (count) made.drawn = clock;
      const range = rangesOf(o), next = shapeOf(o.geometry, (shadow && range.shadow) || range.picture); if (next !== shape) { for (let i = 0; i < size; i++) { batch.setGeometryAt(first + i, next); if (!shape) batch.setPassesAt(first + i, bit); } shape = next; }
      if (o.instanceMatrix.version !== version) {
        version = o.instanceMatrix.version; const { array } = o.instanceMatrix;
        for (let i = 0; i < size; i++) { const k = offset + (first + i) * stride; if (still) for (let c = 0; c < 16; c++) data[k + c] = array[i * 16 + c]; else moved.fromArray(array, i * 16).premultiply(o.matrixWorld).toArray(data, k); } batch.matrices.update(first, size);
      }
      if ((o.instanceColor?.version ?? 0) !== colors) { colors = o.instanceColor?.version ?? 0; const c = o.instanceColor?.array; for (let i = 0; i < size; i++) if (plain) batch.setInstanceDataAt(first + i, 'tint', width, 0, 0, 0); else batch.setInstanceDataAt(first + i, 'tint', c ? c[i * 3] : 1, c ? c[i * 3 + 1] : 1, c ? c[i * 3 + 2] : 1, floor?.[i] ?? 0); }
      for (; shown < count; shown++) batch.setVisibleAt(first + shown, true); while (shown > count) batch.setVisibleAt(first + --shown, false);
    } };
  }
  function place(mesh, o) { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); o.matrixWorld.decompose(p, q, s); mesh.position.set(p.x, p.y, p.z); mesh.quaternion.set(q.x, q.y, q.z, q.w); mesh.scale.set(s.x, s.y, s.z); }
  // `castShadow` is set once more after the making: a material with a shadow of its own throws it for each of its meshes, until the mesh itself is told not to.
  function meshOf(o, options) {
    const made = materialOf(o.material, o.geometry, options), twice = o.castShadow && rangesOf(o).shadow, add = (geometry, castShadow) => { const m = new Mesh3D({ geometry, material: made.material, castShadow, receiveShadow: true }); m.castShadow = castShadow; place(m, o); view3d.root.addChild(m); return m; };
    const range = rangesOf(o), mesh = add(shapeOf(o.geometry, range.picture), o.castShadow && !twice), shade = twice && add(shapeOf(o.geometry, range.shadow), true); if (shade) shade.disablePass('opaque'); let last = range;
    return { o, mesh, sync(visible) {
      mesh.visible = visible; if (shade) shade.visible = visible && o.castShadow; else mesh.castShadow = o.castShadow; if (!visible) return; made.drawn = clock;
      const now = rangesOf(o); if (!same(now.picture, last.picture)) mesh.geometry = shapeOf(o.geometry, now.picture); if (shade && !same(now.shadow, last.shadow)) shade.geometry = shapeOf(o.geometry, now.shadow); last = now;
    }, destroy() { mesh.destroy(); if (shade) shade.destroy(); } };
  }
  /** The whale: a mesh with a skeleton of PixiJS 3D. Its bones have no parents, and the engine places each. */
  function whaleOf(o) {
    const { bones, boneInverses } = o.skeleton, n = bones.length, skeleton = new Skeleton({ parent: new Int16Array(n).fill(-1), joints: Int16Array.from({ length: n }, (_, i) => i), inverseBindMatrices: Float32Array.from(boneInverses.flatMap((m) => m.elements)) });
    o.material.bends = true; const made = materialOf(o.material, o.geometry), geometry = endless(shapeOf(o.geometry)), mesh = new Mesh3D({ geometry, material: made.material, skeleton, castShadow: true, receiveShadow: true }); view3d.root.addChild(mesh);
    // PixiJS cannot tell where the bones have taken it, so it is asked here whether the eye sees it, and whether the sun does within the sharp shadows. It has more corners than the ground.
    const ball = new THREE.Sphere(), from = new THREE.Vector3(); let seen = true;
    return { o, mesh, skeleton, sync(visible, everything) {
      ball.copy(o.boundingSphere).applyMatrix4(o.matrixWorld); const inSight = everything || sight.intersectsSphere(ball), { x, y, z } = atmosphere.sunDirection, flat = Math.hypot(x, z) || 1, near = lit.radius + ball.radius; from.subVectors(ball.center, lit.center);
      const shades = everything || (Math.abs(from.x * z - from.z * x) / flat < near && Math.abs(from.y * flat - (y * (from.x * x + from.z * z)) / flat) < near);
      mesh.visible = visible && (inSight || shades); if (!mesh.visible) return; if (seen !== inSight) { seen = inSight; if (seen) mesh.enablePass('opaque'); else mesh.disablePass('opaque'); } made.drawn = clock; mesh.castShadow = !snap && shades; bones.forEach(({ position: p, quaternion: q }, i) => skeleton.setLocalTRS(i, p.x, p.y, p.z, q.x, q.y, q.z, q.w)); }, destroy() { mesh.destroy(); skeleton.destroy(); } };
  }
  /** Smoke, flames and spray: every copy has its own four corners, and the surface of the engine places them in the world. */
  function puffsOf(o, wet) {
    const { geometry: g, material: from } = o, n = g.instanceCount, corners = g.attributes.position.count, each = Object.entries(g.attributes), flat = new THREE.BufferGeometry(), index = [];
    const fill = (a, data) => { const k = a.itemSize; for (let i = 0; i < n; i++) for (let c = 0; c < corners; c++) for (let d = 0; d < k; d++) data[(i * corners + c) * k + d] = a.array[(a.isInstancedBufferAttribute ? i : c) * k + d]; return data; };
    for (const [name, a] of each) flat.setAttribute(name, new THREE.BufferAttribute(fill(a, new Float32Array(n * corners * a.itemSize)), a.itemSize)); for (let i = 0; i < n; i++) for (const c of g.index.array) index.push(i * corners + c);
    flat.setIndex(index); flat.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * corners * 3).fill(0.577), 3));
    const source = { name: o.name, key: o.name, side: THREE.DoubleSide, transparent: true, sighted: true, fragmentNode: from.fragmentNode, positionNode: from.userData.shape, userData: { values: from.userData.values } }, made = materialOf(source, flat, wet && { set: { passes: { water: true } } });
    const attributes = Object.fromEntries(Object.entries(flat.attributes).map(([name, a]) => [attributeName(name), { buffer: vertices(a.array), format: FORMAT[a.itemSize], stride: a.itemSize * 4, offset: 0 }])), geometry = new Geometry3D({ attributes, indices: new Uint32Array(index), bounds3D: everywhere(), dynamic: wet });
    made.material.state.blendMode = from.blending === THREE.AdditiveBlending ? 'add' : 'normal'; made.material.state.culling = false; if (wet) made.material.state.depthMask = false;
    const mesh = new Mesh3D({ geometry, material: made.material, castShadow: false, renderOrder: o.renderOrder }); if (wet) mesh.disablePass('transparent'); view3d.root.addChild(mesh); const live = each.filter(([, a]) => a.isInstancedBufferAttribute), versions = live.map(([, a]) => a.version);
    return { o, mesh, sync(visible) {
      mesh.visible = visible; if (!visible) return; made.drawn = clock;
      live.forEach(([name, a], i) => { if (a.version === versions[i]) return; versions[i] = a.version; const { buffer } = geometry.attributes[attributeName(name)]; fill(a, buffer.data); buffer.update(); });
    }, destroy() { mesh.destroy(); geometry.destroy(true); } };
  }
  /** Petals and leaves in the air: as many slots of a batch as there may be, each with its own way. Made when the wind first blows harder. */
  function petalsOf(o) {
    let batch = null, made, shown = 0, count = 0;
    return { o, get shown() { return shown; }, sync(visible) {
      const g = o.geometry, wanted = visible ? g.instanceCount : 0;
      if (wanted && !batch) {
        const own = Object.entries(g.attributes).filter(([, a]) => a.isInstancedBufferAttribute), instance = Object.fromEntries(own.map(([n, a]) => [n, a.itemSize])), plainShape = new THREE.BufferGeometry(); for (const n of ['position', 'normal']) plainShape.setAttribute(n, g.attributes[n]); plainShape.setIndex(g.index);
        made = materialOf(o.material, g, { instance }); const shape = endless(shapeOf(plainShape)), unit = new Matrix4(); count = own[0][1].count;
        batch = new BatchedMesh3D({ size: count, cull: 'off', instanceData: Object.fromEntries(own.map(([n]) => [n, { value: [0, 0, 0, 0], type: 'vec4<f32>' }])) });
        for (let i = 0; i < count; i++) { batch.setGeometryAt(i, shape); batch.setMaterialAt(i, made.material); batch.setMatrixAt(i, unit); for (const [n, a] of own) { const k = i * a.itemSize; batch.setInstanceDataAt(i, n, a.array[k], a.array[k + 1], a.array[k + 2], a.itemSize > 3 ? a.array[k + 3] : 0); } batch.setPassesAt(i, RenderPassBit.OPAQUE); batch.setVisibleAt(i, false); }
        view3d.root.addChild(batch);
      }
      if (!batch) return; batch.visible = wanted > 0; if (wanted) made.drawn = clock; for (; shown < wanted; shown++) batch.setVisibleAt(shown, true); while (shown > wanted) batch.setVisibleAt(--shown, false);
    }, destroy() { batch?.destroy(); } };
  }

  // Sea and river: the code of the engine, in a material of PixiJS 3D and with its shadows.
  const behind = { name: 'waterBehind', ...(wgsl ? { gpu: { header: `
fn pixelsBehind() -> vec2<f32> { return camera.uViewportUVScale * vec2<f32>(textureDimensions(uOpaqueDepthTexture)); }
fn sampleBehindDirect(uv: vec2<f32>) -> vec4<f32> {
  let at = clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)) * camera.uViewportUVScale; let size = vec2<f32>(textureDimensions(uOpaqueDepthTexture));
  let d = textureLoad(uOpaqueDepthTexture, min(vec2<i32>(at * size), vec2<i32>(camera.uViewportUVScale * size) - 1), 0);
  return vec4<f32>(decodeToLinear(textureSampleLevel(uOpaqueColorTexture, uBrdfLutSampler, at, 0.0).rgb), camera.uProjectionMatrix[3].z / (d + camera.uProjectionMatrix[2].z));
}
fn sampleBehind(uv: vec2<f32>) -> vec4<f32> { return sampleBehindDirect(uv); }` } } : { gl: { fragment: { header: `
float rowOf(float y) { return uProjectionMatrix[1].y > 0.0 ? 1.0 - y : y; }
mat4 uprightProjection() { mat4 m = uProjectionMatrix; float up = sign(m[1].y); for (int i = 0; i < 4; i++) m[i].y *= up; return m; }
vec2 pixelsBehind() { return uViewportUVScale * vec2(textureSize(uOpaqueDepthTexture, 0)); }
vec4 sampleBehindDirect(vec2 uv) {
  vec2 at = clamp(vec2(uv.x, rowOf(uv.y)), 0.0, 1.0) * uViewportUVScale, size = vec2(textureSize(uOpaqueDepthTexture, 0));
  float d = texelFetch(uOpaqueDepthTexture, min(ivec2(at * size), ivec2(uViewportUVScale * size) - 1), 0).r * 2.0 - 1.0;
  return vec4(decodeToLinear(textureLod(uOpaqueColorTexture, at, 0.0).rgb), uProjectionMatrix[3].z / (d + uProjectionMatrix[2].z));
}
vec4 sampleBehind(vec2 uv) { return sampleBehindDirect(uv); }` } } }) };
  const picture = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter), open = property('float', 'SUNOPEN');
  function waterOf(o) {
    const g = o.geometry.clone().translate(...o.position.toArray()); if (!g.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 3 }, (_, i) => +(i % 3 === 1)), 3));
    // As with three.js, water has no shadows on it where nobody has the picture that the sun sees of the whole island.
    const which = 1, before = !wide ? 'SUNOPEN = 1.0;\n' : wgsl ? `SUNOPEN = calculateShadow( global.uLightData[ ${which * 4 + 3} ].y, global.uLightData[ ${which * 4 + 3} ].z, input.vPosition, vec3<f32>( 0.0, 1.0, 0.0 ), 1.0 );\n` : `SUNOPEN = calculateShadow( getLight( ${which} ), vPosition, vec3( 0.0, 1.0, 0.0 ), 1.0 );\n`;
    const source = { name: o.name, key: `${o.name}:${Q.mirror}`, side: THREE.DoubleSide, transparent: true, wet: true, fragmentNode: o.material.fragmentNode, positionNode: o.userData.shape, before, userData: { values: o.material.userData.values } };
    const made = materialOf(source, g, { known: new Map([[picture, 'Behind'], [view.groundMap, 'Ground']]), extraBits: [bitOf(behind)], set: { passes: { water: true } } }); made.material.state.depthMask = true;
    let last = rangesOf(o).picture; const mesh = new Mesh3D({ geometry: shapeOf(g, last), material: made.material, castShadow: false, renderOrder: o.renderOrder }); mesh.disablePass('transparent'); view3d.root.addChild(mesh);
    return { o, mesh, sync() { made.drawn = clock; const now = rangesOf(o).picture; if (!same(now, last)) mesh.geometry = shapeOf(g, last = now); }, destroy() { mesh.destroy(); } };
  }
  const dome = materialOf(Object.assign(sky.mesh.material, { key: 'sky' }), sky.mesh.geometry), heaven = new Mesh3D({ geometry: shapeOf(sky.mesh.geometry), material: dome.material, castShadow: false, receiveShadow: false }); heaven.scale.set(400); view3d.root.addChild(heaven);

  function clear() { for (const t of things) t.destroy?.(); things = []; for (const b of batches) b.destroy(); batches = []; rests = []; }
  let batches = [], rests = [];
  /** Shows a world from generateWorld and its objects from buildWorld, in the place of the last one, which the caller disposes of. */
  function show(next, nextView) {
    clear(); world = next; view = nextView; for (const set of Object.values(used)) set.clear();
    water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); water.setBehind(picture, Q.mirror, { open });
    // What the sky, the passes and the light use stays.
    materialOf(sky.mesh.material, sky.mesh.geometry); shapeOf(sky.mesh.geometry); for (const map of Object.values(details())) texture(map);
    const copies = [], root = view.root; root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.material.isNodeMaterial) return;
      if (o.isSkinnedMesh) things.push(whaleOf(o)); else if (o.isInstancedMesh) copies.push(o); else if (o.name === 'drift') things.push(petalsOf(o));
      else if (o.geometry.isInstancedBufferGeometry) { if (o.geometry.instanceCount) things.push(puffsOf(o, false)); } else things.push(meshOf(o));
    });
    if (view.whale) things.push(puffsOf(view.whale.spray, true)); for (const o of water.group.children) if (['sea', 'river'].includes(o.name) && o.visible) things.push(waterOf(o));
    // PixiJS looks at every copy of a batch in every pass, also at the hidden ones. What covers the ground is most of them and none of it shows from afar, so it has a batch of its own, which then rests.
    const covers = (o) => String(o.material.key).startsWith('cover');
    for (const [shadow, pick] of [[false, (o) => !covers(o)], [false, covers], [true, (o) => o.castShadow || o.name.includes('|')]]) {
      const list = copies.filter(pick), size = list.reduce((n, o) => n + o.instanceMatrix.count, 0); if (!size) continue;
      const batch = new BatchedMesh3D({ size, cull: CULL, instanceData: { tint: { value: [1, 1, 1, 0], type: 'vec4<f32>' } } }); batches.push(batch); let first = 0; const from = things.length; for (const o of list) { things.push(copiesOf(o, batch, shadow, first)); first += o.instanceMatrix.count; } const parts = things.slice(from); rests.push(() => { batch.visible = parts.some((t) => t.shown); }); view3d.root.addChild(batch);
    }
    stats.copies = copies.reduce((n, o) => n + o.instanceMatrix.count, 0); stats.batches = batches.length;
    if (wide) { const { radius: r } = world, s = r * 1.3; wide.shadow.bounds = new Box(new Vector3(-s, -12, -s), new Vector3(s, 60, s)); wide.refreshShadows(); snap = true; }
    return stats;
  }
  /** Frees what the last world had and this one does not use. */
  function sweep() {
    for (const [source, { material }] of surfaces) if (!used.materials.has(source)) { material.destroy(); surfaces.delete(source); }
    for (const [key, geometry] of shapes) if (!used.shapes.has(key)) { geometry.destroy(true); shapes.delete(key); }
    for (const [map, made] of pictures) if (!used.pictures.has(map)) { made.destroy(true); pictures.delete(map); }
  }

  const looked = new THREE.Vector3(), all = new Set(), sight = new THREE.Frustum(), sees = new THREE.Matrix4(), lit = new THREE.Sphere();
  /** Whether the engine shows a thing and everything it is in. Asked once for every picture. */
  function mark(o, visible, everything) { const is = everything || (visible && o.visible); if (is) all.add(o); for (const c of o.children) mark(c, is, everything); }
  const island = {
    api, view3d, camera, water, sky, sun, uniforms: { density, shafts, focus, blur, exposure }, quality: Q, stats,
    get things() { return things; }, smallBuffers, softEdges, quiet,
    /** Has the light from around and the shadows that are only taken now and then made again with the next `update`. */
    refresh() { litFor = null; wide?.refreshShadows(); snap = true; },
    /** Only for bake.mjs: has a surface translated that this world does not show. */
    translate(source, geometry) { materialOf(source, geometry, { copies: true }); }, get counts() { return { shapes: shapes.size, materials: surfaces.size, pictures: pictures.size, things: things.length }; }, show, sweep,
    resize(w, h, ratio = 1) { width = w; height = h; view3d.width = w; view3d.height = h; texel.value.set(1 / (w * ratio), 1 / (h * ratio)); aoTexel.value.set(2 / (w * ratio), 2 / (h * ratio)); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    /**
     * Brings everything to a moment, in seconds. `target` is what the camera looks at and `reach` how many metres around it have sharp shadows. `everything` shows also
     * what is hidden, so that all shaders are made before somebody plays.
     */
    update(seconds, { target, reach, indoors = false, passed = 0, walking = false, everything = false } = {}) {
      clock++; camera.updateMatrixWorld(); light(everything); sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
      const { position: p, fov, near, far } = camera, c = view3d.camera; Object.assign(c, { fov, near, far }); c.position.set(p.x, p.y, p.z); camera.getWorldDirection(looked); ahead.copy(looked); looked.add(p); c.lookAt({ x: looked.x, y: looked.y, z: looked.z }); heaven.position.set(p.x, p.y, p.z);
      eyes.scale.value = camera.projectionMatrix.elements[5] / 2; const distance = p.distanceTo(target); focus.value = distance; blur.value = walking ? 0 : Q.blur * THREE.MathUtils.clamp(1.4 - distance / 40, 0, 1);
      // Eyes get used to the dark of a room.
      exposure.value += (EXPOSURE * (indoors ? 1.6 : 1) - exposure.value) * (1 - Math.exp(-passed * 3));
      // PixiJS turns the box towards the sun and adds a tenth. These sides come out as exactly `reach`, so the shadows are as sharp as they can be. The box lies further from the sun, to hold all that they fall on.
      const { x, y, z } = atmosphere.sunDirection, flat = Math.max(0.01, Math.hypot(x, z)), r = reach / 1.1, side = (r * flat * 2) / (Math.abs(x) + Math.abs(z) || 0.01), high = (r * 2 * (1 - Math.abs(y))) / flat;
      sun.shadow.bounds = Box.fromCenterSize(new Vector3(target.x - x * reach * 2, target.y - y * reach * 2, target.z - z * reach * 2), new Vector3(side, high, side));
      burning.value = 0; if (atmosphere.night > 0.05) { const lit = lampsInSight(view.lights, camera, Q.lamps); lit.forEach((l, i) => lampList[i].fromArray(l)); burning.value = lit.length; }
      all.clear(); mark(view.root, true, everything); if (view.whale) mark(view.whale.spray, true, everything); sight.setFromProjectionMatrix(sees.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); lit.center.copy(target); lit.radius = reach;
      for (const t of things) t.sync(all.has(t.o), everything); for (const rest of rests) rest();
      dome.drawn = clock; for (const s of surfaces.values()) if (s.drawn === clock) s.refresh();
      // What swims about is left out of the picture that the sun has of the whole island: that one is only taken now and then.
      snap = false;
    },
    dispose() { clear(); for (const set of Object.values(used)) set.clear(); view3d.environment?.destroy(true); made?.cube.destroy(true); view3d.removeFromParent(); view3d.destroy(); behindWater.free(); sweep(); water.dispose(); sky.dispose(); busy.delete(renderer); },
  };
  island.resize(width, height); return island;
}
