import * as THREE from 'three/webgpu';
import * as P3 from '@pixi/3d';
import * as X3 from '@pixi/3d/extras';
import { Application, Buffer, RendererType, UniformGroup, BufferUsage, BufferImageSource, CubeTexture, Texture } from 'pixi.js';
import { generateWorld } from '@engine/world/generate.js';
import { buildWorld } from '@engine/world/build.js';
import { lampsInSight, PASSES, QUALITY } from '@engine/render/pipeline.js';
import { airUniforms, createAtmosphere, createSky, createSurroundings } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';
import { cloudShade, details, SHARED } from '@engine/render/detail.js';
import { roomLight, roomShade } from '@engine/render/surfaces.js';
import { Fn, max, pow, property, texture3D, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { IslandPass, stand } from './passes.js';
import { createCode } from './code.js';
import { createCube } from './cube.js';
import { createThree } from './reference.js';
const attributeName = (name) => `a${name[0].toUpperCase()}${name.slice(1)}`;
window.THREE = THREE; window.P3 = P3;
// On a tablet or phone nobody reads the console: with `tell`, the page sends what it logs to the server, and then goes on to the next query of `chain`.
const telling = new URLSearchParams(location.search).get('tell'), tell = (extra = {}) => telling && fetch(`/report?name=${telling}.json`, { method: 'POST', body: JSON.stringify({ agent: navigator.userAgent, gpu: Boolean(navigator.gpu), screen: `${innerWidth}x${innerHeight} @${devicePixelRatio}`, log: window.LOG ?? [], ...extra }) }).catch(() => {});
if (telling) { setInterval(tell, 2500); addEventListener('error', (e) => { (window.LOG ??= []).push(`ERROR ${e.message}`); tell(); }); addEventListener('unhandledrejection', (e) => { (window.LOG ??= []).push(`REJECTED ${e.reason?.stack ?? e.reason}`.slice(0, 900)); tell(); }); }
const params = new URLSearchParams(location.search), W = Math.round(1200 * Number(params.get('size') ?? 1)), H = Math.round(W * 0.6), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); };
// PixiJS takes WebGL 2 by itself where WebGPU is missing or not complete, as on many phones. From here on `api` is what it could open.
const app = new Application(); await app.init({ width: W, height: H, preference: params.get('api') ?? 'webgpu', antialias: !params.has('noaa'), backgroundColor: 0x88aacc, preserveDrawingBuffer: true }); app.canvas.id = 'pixi'; document.body.append(app.canvas); app.ticker.stop();
const api = app.renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl';
const atmosphere = createAtmosphere({ hour: Number(params.get('hour') ?? 15.5) }), world = generateWorld(params.get('world') ?? 'village', Number(params.get('seed') ?? 26));
// Three.js, for a picture to compare with and for the code. In the page with PixiJS only both are missing.
const three = await createThree(api), renderer = three?.renderer, CODER = await createCode(api, renderer);
const view = buildWorld(world, { atmosphere }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, W / H, 0.3, 5500), time = 12;
const SPOTS = { street: () => { const h = world.buildings[0], a = h.angle + 0.5; return [[h.x + Math.sin(a) * 15, h.y + 3.2, h.z + Math.cos(a) * 15], [h.x, h.y + 2.2, h.z]]; }, window: () => { const { at, into } = view.rooms[0].door, p = [at.x - into.x * 4.2 + into.z * 2.2, at.y + 1.5, at.z - into.z * 4.2 - into.x * 2.2]; return [p, [at.x + into.x * 3, at.y + 1.1, at.z + into.z * 3]]; }, inside: () => { const { at, into } = view.rooms[0].door; return [[at.x + into.x * 0.9, at.y + 1.6, at.z + into.z * 0.9], [at.x + into.x * 4 + into.z * 1.5, at.y + 1.1, at.z + into.z * 4 - into.x * 1.5]]; }, far: () => { const c = world.center; return [[c.x + 60, c.y + 22, c.z + 45], [c.x, c.y + 5, c.z]]; } };
const [from, to] = SPOTS[params.get('at') ?? 'street'](); from[1] = Math.max(from[1], world.field.heightAt(from[0], from[2]) + 1.8); camera.position.set(...from); camera.lookAt(...to); camera.updateMatrixWorld(); if (api === 'webgpu') { camera.coordinateSystem = THREE.WebGPUCoordinateSystem; camera.updateProjectionMatrix(); } window.V = { world, view, camera, scene, renderer, atmosphere };
view.update(time, camera, 1); if (!params.has('once')) view.update(time + 0.05, camera, 1); SHARED.uClouds.value.set(time * 0.00035, time * 0.00021, 0.42);

const surroundings = createSurroundings(atmosphere);

// 1. The picture that three.js draws.
if (three && !params.has('quick')) await three.reference({ atmosphere, view, world, scene, camera, time, to, size: [W, H], log, params }); else { const s = createSky(atmosphere); s.mesh.position.copy(camera.position); window.SKY = s; }
log('ready for PixiJS', Math.round(performance.now()), 'ms');

// 2. The same island in objects of PixiJS 3D.
const { Material3D, FlatMaterial, Geometry3D, Mesh3D, BatchedMesh3D, View3D, DirectionalLight, RenderPassBit, Matrix4, Box, Vector3 } = P3;
const { ShadedRenderPass, Pass3D } = P3;
const texture = (map) => map.isPixi ??= (() => { let { data } = map.image; const { width, height } = map.image, half = data instanceof Uint16Array; if (!half) { data = data.slice(); for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * data[i + 3] / 255; } return new Texture({ source: new BufferImageSource({ resource: data, width, height, format: half ? 'rgba16float' : map.colorSpace === THREE.SRGBColorSpace ? 'rgba8unorm' : 'rgba8unorm', alphaMode: half ? 'no-premultiply-alpha' : 'premultiplied-alpha', autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear', addressMode: map.wrapS === THREE.RepeatWrapping ? 'repeat' : 'clamp-to-edge', maxAnisotropy: 8 }) }); })();
// Our own light, haze and finish: the passes of the engine, drawn by PixiJS 3D.
const { sightOf, AO, MIST, BLUR, LIGHT, FINAL } = PASSES, Q = QUALITY.high, node = (v) => uniform(v);
const texel = node(new THREE.Vector2(1 / W, 1 / H)), aoTexel = node(new THREE.Vector2(2 / W, 2 / H)), lampList = Array.from({ length: Q.lamps }, () => new THREE.Vector4()), burning = uniform(0, 'int');
const eyes = { inverse: node(camera.projectionMatrixInverse), camera: node(camera.matrixWorld), eye: node(camera.position), scale: node(camera.projectionMatrix.elements[5] / 2), strength: node(atmosphere.strength) }, handles = {};
const at = Object.fromEntries(['Color', 'Depth', 'Open', 'Mist', 'Far', 'Sun', 'Mark'].map((n) => [n, stand(n)])), seen = sightOf(at.Depth, eyes.inverse), air = airUniforms(atmosphere), taken = node(1), lamps = uniformArray(lampList), density = node(0.00075), shafts = node(0.0008), focus = node(20), blur = node(0);
const NAMES = { ...air, ...eyes, texel, aoTexel, burning, lamps, taken, density, shafts, focus, blur };
const CODE = {
  ao: AO(Q.ao, seen, { color: at.Color, texel: aoTexel, scale: eyes.scale }), mist: MIST(Q.mist, seen, { camera: eyes.camera, eye: eyes.eye, sun: { taken, reached: (p) => texture3D(at.Sun, p).level(0).r } }),
  across: BLUR(at.Color, at.Far, aoTexel.mul(vec2(1, 0))), down: BLUR(at.Color, at.Far, aoTexel.mul(vec2(0, 1))),
  light: LIGHT(seen, air, { color: at.Color, depth: at.Depth, open: at.Open, mist: at.Mist, camera: eyes.camera, eye: eyes.eye, texel, lamps, burning, strength: eyes.strength, density, shafts, mark: at.Mark }),
  final: Fn(() => { const c = FINAL({ map: at.Color, mist: at.Mist, glow: null, focus, blur, texel }); return vec4(pow(max(c.rgb, 0), vec3(2.2)), 1); })(),
};
if (renderer) renderer.toneMappingExposure = 1.3; for (const n in CODE) { CODE[n] = CODER.pass(`pass:${n}`, CODE[n], {}, NAMES); (window.BITS ??= {})[`pass_${n}`] = { raw: CODE[n].raw, body: CODE[n].body, code: CODE[n].code, fields: Object.fromEntries(Object.entries(CODE[n].fields).map(([k, f]) => [k, [f.type, f.node.name, f.node.value?.toArray?.() ?? f.node.value, f.node.constructor.name]])) }; }
if (atmosphere.night > 0.05) { const lit = lampsInSight(view.lights, camera, Q.lamps); lit.forEach((l, i) => lampList[i].fromArray(l)); burning.value = lit.length; }
// What a thing is, for the lamps: PixiJS 3D keeps it in a picture of its own beside the colour. Half of what three.js has in the alpha.
const markBit = (name, end) => ({ name, outputs: { mark: 'f32' }, gpu: { fragment: { end } }, gl: { fragment: { end } } });
const MARK = { name: 'mark', format: 'r8unorm', clearValue: [0.5, 0, 0, 0], bits: { opaque: markBit('markPlain', 'if ( outputs.mark == 0.0 ) { outputs.mark = 0.5; }') } }, THIN = markBit('markThin', 'outputs.mark = 0.25;');
class Light3D extends P3.PostEffect {
  requiredOutputs = [MARK];
  constructor() { super({ stage: 'beforeToneMapping' }); }
  build(graph, { renderer: r, input, output }) {
    const half = () => graph.createColor({ resolutionScale: 0.5, format: 'rgba16float' }), Depth = graph.sceneDepth, add = (name, code, from, to) => { graph.addPass(new IslandPass(r, name, CODE[code], from, to)); return to; };
    const far = add('mist', 'mist', { Depth, Detail: texture(details().detail), Sun: true }, half()), open = add('ao', 'ao', { Color: input, Depth }, half());
    const soften = (n, map) => add(`${n}_down`, 'down', { Color: add(`${n}_across`, 'across', { Color: map, Far: far }, half()), Far: far }, half());
    handles.mist = soften('soft_mist', far); add('light', 'light', { Color: input, Depth, Mark: graph.getSceneOutput(MARK), Open: soften('soft_ao', open), Mist: handles.mist }, output);
  }
}
class Finish extends P3.PostEffect { constructor() { super({ stage: 'beforeToneMapping' }); } build(graph, { renderer: r, input, output }) { graph.addPass(new IslandPass(r, 'final', CODE.final, { Color: input, Mist: handles.mist }, output)); } }
/** Draws the water once everything else is there: over the copies of colour and depth that PixiJS 3D keeps, and into the depth, so that haze knows where the water is. */
class Water extends ShadedRenderPass {
  constructor(ctx) { super({ renderer: ctx.renderer, name: 'water', description: 'Draws water over copies of the scene.', sort: 'distance', level: 'color' }); this.copies = ctx; }
  setup(b) { super.setup(b); b.sample(this.copies.opaqueColor, b.globalTextureBindings.opaqueColor); b.sample(this.copies.opaqueDepth, b.globalTextureBindings.opaqueDepth); }
}
class WaterPass extends Pass3D { stage = 'afterTransparent'; build(graph, ctx) { graph.addPass(new Water(ctx)); } }
const { BloomEffect } = X3;
const srgb = (c) => [...c.clone().convertLinearToSRGB().toArray()].map((v) => Math.min(1, v));
/** The light from all around, as a cube texture of PixiJS that it filters by itself. PixiJS 3D has no strength for it, so that is in the picture. */
const AROUND = CODER.pass('around', vec4(surroundings.along(property('vec3', 'PLACE')).rgb, 1), {}, surroundings.values), tint = new THREE.Color();
const nativeEnvironment = () => createCube(app.renderer, AROUND, (n) => texture(details()[n.toLowerCase()]), { ground: (down) => surroundings.ground(down, tint).toArray(), strength: atmosphere.ambient });
const view3d = new View3D({ width: W, height: H, shadowQuality: params.get('shadow') ?? 'ultra', toneMapping: 'none', passes: params.has('nopass') ? [new WaterPass()] : [new WaterPass(), new Light3D(), new BloomEffect({ intensity: 0.12, radius: 0.6 }), new Finish()], environment: nativeEnvironment() }); app.stage.addChild(view3d);
view3d.camera.fov = 36; view3d.camera.near = 0.3; view3d.camera.far = 5500; view3d.camera.position.set(...from); view3d.camera.lookAt({ x: to[0], y: to[1], z: to[2] });
const sun = new DirectionalLight({ color: srgb(atmosphere.sunColor), intensity: atmosphere.strength, castShadow: !params.has('noshadow'), shadow: params.has('cascades') ? { cascades: 3, maxDistance: 160, ...(params.has('rate') && { update: params.get('rate').split('-').map(Number) }) } : { bounds: Box.fromCenterSize(new Vector3(...to), Number(params.get('box') ?? 120)), bias: Number(params.get('bias') ?? 0.0001), normalBias: Number(params.get('lift') ?? 0.04) } }); sun.position.set(...atmosphere.sunDirection.toArray().map((v) => v * 100)); sun.lookAt({ x: 0, y: 0, z: 0 }); view3d.root.addChild(sun);

const LIVE = new Map([[SHARED.uTime, 'TIME'], [SHARED.uNight, 'uNight']]), VALUES = { uNight: () => SHARED.uNight.value };
const surfaces = new Map(), fresh = [];
/** One name for all that shares its code: what it is, whether it has copies, and which numbers its corners carry. */
const idOf = (source, geometry, copies) => [[...new Set([source.key, source.name])].filter(Boolean).join('/'), copies ? 'copies' : 'one', ...Object.entries(geometry.attributes).map(([n, a]) => `${n}${a.itemSize}${a.isInstancedBufferAttribute ? 'i' : ''}`).sort()].join('|');
const codeOf = (source, geometry, options) => CODER.surface(idOf(source, geometry, options.copies), source, geometry, options, source.userData?.values);
/** The fields of a material that hold what the surface reads: their types, and how to bring them up to date. */
const fieldsOf = (it) => Object.fromEntries([...it.used.map((n) => [n, 'f32']), ...Object.entries(it.fields).map(([n, { type }]) => [n, type])]);
function keepFresh(material, it) {
  const refresh = () => { for (const n of it.used) material.data[n] = VALUES[n](); for (const [n, { node, i, get }] of Object.entries(it.fields)) { const v = get ? get() : i === undefined ? node.value : (node.array ?? node.value)[i]; material.data[n] = typeof v === 'number' || Array.isArray(v) ? v : v.toArray(); } }; refresh(); fresh.push(refresh);
} window.BITS ??= {};
// The clouds dim the sun, and it shines through leaves and blades: what WorldLight does in three.js.
const CLOUD = CODER.pass('clouds', vec4(cloudShade(property('vec3', 'PLACE'))));
// A room is lit by its windows, its fire and its lamp: what RoomLight does in three.js, from the same code.
const ROOM = (() => {
  const s = roomShade(property('vec3', 'PLACE'), property('vec3', 'FACING')), room = roomLight(), same = (node) => Object.keys(room).find((k) => room[k].value === (node.array ?? node.value)), parts = { Day: CODER.pass('room:day', vec4(s.day, s.out), { room }, room, same), Glow: CODER.pass('room:glow', vec4(s.glow, 0), { room }, room, same) };
  const wgsl = api === 'webgpu', key = (node) => Object.keys(room).find((k) => room[k].value === (node.array ?? node.value)), fields = {}, globals = [], fill = [], seen = new Set(), codes = [];
  const word = (text) => { for (const n of Object.keys(fields).map((f) => f.split('_')[0])) text = text.replace(new RegExp(`\\b(?:fx\\.)?${n}\\b`, 'g'), `R_${n}`); return text; };
  for (const part of Object.values(parts)) for (const [n, { type, size, node }] of Object.entries(part.fields)) {
    if (seen.has(n)) continue; seen.add(n); const k = key(node), t = wgsl ? type : { f32: 'float', 'vec4<f32>': 'vec4' }[type];
    if (size) { const names = Array.from({ length: size }, (_, i) => { fields[`${n}_${i}`] = { type: 'vec4<f32>', k, i }; return `material.${n}_${i}`; }); globals.push(wgsl ? `var<private> R_${n} : array<vec4<f32>, ${size}>;` : `vec4 R_${n}[${size}];`); // One by one: the compiler of some phones takes no list of vectors at once.
      fill.push(wgsl ? `R_${n} = array<vec4<f32>, ${size}>( ${names} );` : names.map((v, i) => `R_${n}[${i}] = ${v};`).join(' ')); }
    else { fields[n] = { type, k, node }; globals.push(wgsl ? `var<private> R_${n} : ${t};` : `${t} R_${n};`); fill.push(`R_${n} = material.${n};`); }
  }
  for (const part of Object.values(parts)) for (const f of part.code.split(/\n(?=(?:fn|float|vec[234]) \w+ ?\()/)) { const name = f.match(/^(?:fn|float|vec[234]) (\w+)/)?.[1]; if (name && !seen.has(name)) { seen.add(name); codes.push(f); } }
  const fn = (name, part) => { const lines = part.body.split('\n'), at = lines.findIndex((l) => /^\s/.test(l) && l.trim()); lines.splice(at, 0, 'PLACE = place; FACING = facing;'); return `${wgsl ? `fn room${name}( place: vec3<f32>, facing: vec3<f32> ) -> vec4<f32>` : `vec4 room${name}( vec3 place, vec3 facing )`} {\n${lines.join('\n')}\nreturn RESULT;\n}`; };
  globals.push(wgsl ? 'var<private> R_out : f32;' : 'float R_out;');
  const header = word(`${globals.join('\n')}\n${codes.join('\n')}\n${fn('Day', parts.Day)}\n${fn('Glow', parts.Glow)}`), v3 = wgsl ? 'vec3<f32>' : 'vec3', at = wgsl ? 'input.vPosition' : 'vPosition', let4 = wgsl ? 'let' : 'vec4', let3 = wgsl ? 'let' : 'vec3';
  const fragment = { end: 'outputs.mark = 1.0 - 0.5 * step( 0.5, R_out );', lobePreLighting: fill.join(' '), lobePostLighting: `{ ${let4} shade = roomDay( ${at}, normal ); ${let3} up = normalize( mix( normal * 0.35 + ${v3}( 0.0, 1.0, 0.0 ), normal, shade.w ) );
      finalColor = ( ambient + ( sampleEnvironment( up, 1.0 ) - sampleEnvironment( normal, 1.0 ) ) * albedo * ( 1.0 - metallic ) ) * occlusion * shade.xyz + directLight + emissive + albedo * ( 1.0 - metallic ) * roomGlow( ${at}, normal ).xyz; R_out = shade.w; }` };
  const types = Object.fromEntries(Object.entries(fields).map(([n, { type }]) => [n, type])), bit = { name: 'roomLight', outputs: { mark: 'f32' }, bindings: { material: types }, ...(wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } }) };
  // The values of the room of a material, or those that all rooms share: the hour, the time, and how used the eyes are to the dark.
  const four = (v) => (typeof v === 'number' ? v : [...v.toArray(), 0, 0].slice(0, Math.max(4, v.toArray().length)));
  const of = (lit) => Object.fromEntries(Object.entries(fields).map(([n, { type, k, i, node }]) => [n, { type, get: k ? () => four(i === undefined ? lit[k].value : lit[k].value[i]) : () => node.value }]));
  return { bit, of, raw: parts };
})(); window.BITS.room = { bit: ROOM.bit };
function sunBit(through, seesDetail) {
  const wgsl = api === 'webgpu', v3 = wgsl ? 'vec3<f32>' : 'vec3', let3 = wgsl ? 'let' : 'vec3', let1 = wgsl ? 'let' : 'float', at = wgsl ? 'input.vPosition' : 'vPosition', data = wgsl ? 'global.uLightData' : 'uLightData', body = CLOUD.body.replace(/(?:fx\.)?\bu\d+\b/g, 'clouds').replaceAll('seeDetail(', 'sampleDetailDirect(');
  const header = `${wgsl ? '' : 'vec4 sampleDetailDirect( vec2 uv );'}\n${CLOUD.code}\n${wgsl ? 'fn cloudAt( place: vec3<f32>, clouds: vec3<f32> ) -> f32' : 'float cloudAt( vec3 place, vec3 clouds )'} {\n${body.replace(/(\n(?![^\n]*;)|$)/, '\n$1').replace(/(\n\s*(?!var |vec|float|int|bool|mat))/, '\nPLACE = place;$1')}\nreturn RESULT.x;\n}`;
  const fragment = { lobePreLighting: `${let1} cloud = cloudAt( ${at}, material.cloudsAir );`, lobePerLight: `if ( light.${wgsl ? 'kind' : 'type'} == LIGHT_DIRECTIONAL ) { directLight -= ( diffuseWeight * albedoOverPI + specular ) * radiance * nDotL * shadow * ( 1.0 - cloud ); }`,
    ...(through && { lobePostLighting: `{ ${let3} away = ${data}[ 2 ].xyz; ${let1} facing = max( dot( normal, -away ), 0.0 ); ${let1} lit = cloud * calculateShadow( ${wgsl ? `${data}[ 3 ].y, ${data}[ 3 ].z` : 'getLight( 0 )'}, ${at}, normal, max( facing, 0.5 ) );
      finalColor += ${data}[ 1 ].xyz * lit * albedo * ${v3}( 1.10, 1.0, 0.42 ) * INV_PI * ( max( dot( normal, away ), 0.0 ) * 0.45 + pow( max( dot( viewDir, away ), 0.0 ), 3.0 ) * 1.5 ); }` }) };
  return { name: `sunlight${through ? '_through' : ''}${seesDetail ? '' : '_own'}`, bindings: { material: { cloudsAir: 'vec3<f32>' } }, ...(!seesDetail && { textures: ['detail'] }), ...(wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } }) };
}
const withClouds = (it) => Object.assign(it, { fields: { ...it.fields, cloudsAir: { type: 'vec3<f32>', node: SHARED.uClouds } } });
async function nativeMaterial(source, geometry, copies) {
  if (surfaces.has(source)) return surfaces.get(source);
  let material;
  const wgsl = api === 'webgpu', lang = wgsl ? 'gpu' : 'gl', both = (code) => ({ [lang]: code });
  if (!source.look && !source.shape && !source.positionNode && !source.fragmentNode) {
    const tint = { name: 'plainTint', bindings: { instance: { tint: 'vec4<f32>' } }, ...both({ fragment: { material: 'albedo *= instance.tint.rgb;' } }) };
    material = new Material3D({ baseColor: 0xffffff, roughness: source.roughness, doubleSided: source.side !== THREE.FrontSide, textures: { detail: texture(details().detail) }, extraBits: [...(copies ? [tint] : []), sunBit(false, false)] }); keepFresh(material, withClouds({ used: [], fields: {} }));
  } else if (source.key === 'leaves') {
    const it = await codeOf(source, geometry, { live: LIVE, copies }), wind = { name: `wind_${surfaces.size}`, level: 'shape', bindings: { material: fieldsOf(it), instance: { tint: 'vec4<f32>' } }, ...both(wgsl ? { header: it.vertexHeader, vertex: { beforeTransform: it.vertex } } : { vertex: { header: it.vertexHeader, beforeTransform: it.vertex } }) };
    window.BITS[wind.name] = { shape: wind, raw: it.raw };
    const tint = { name: 'leafTint', bindings: { instance: { tint: 'vec4<f32>' } }, ...both({ fragment: { material: (wgsl ? 'normal = normalize( input.vNormal );' : 'normal = normalize( vNormal );') + ' albedo *= instance.tint.rgb; f90 = 0.1; specularNormal = normal;' } }) };
    material = new Material3D({ baseColor: 0xffffff, roughness: 0.78, metallic: 0, vertexColors: true, doubleSided: true, alphaMode: 'mask', alphaCutoff: 0.42, baseColorTexture: texture(source.map), textures: { ...Object.fromEntries(Object.entries(it.maps).map(([n, map]) => [n.toLowerCase(), texture(map)])), detail: texture(details().detail) }, extraBits: [wind, tint, sunBit(true, it.early.includes('Detail'))] }); keepFresh(material, withClouds(it));
  } else {
    const it = await codeOf(source, geometry, { live: LIVE, copies }), extra = source.fragmentNode || !source.look ? '' : `roughness = clamp( rough, 0.045, 1.0 ); f90 = clamp( 1.0 - roughness, 0.05, 1.0 ); fresnelF0 = mix( ${wgsl ? 'vec3<f32>' : 'vec3'}( 0.04 ), albedo, metallic ); specularNormal = normal;${source.emissiveNode ? ' emissive += shine;' : ''}`;
    const fields = fieldsOf(it), name = `island_${String(source.key ?? source.name).replace(/\W/g, '_')}`, inst = copies ? { instance: { tint: 'vec4<f32>' } } : {};
    const shape = it.vertex && { name: `${name}_shape`, level: 'shape', ...(it.early.length && { textures: it.early.map((n) => n.toLowerCase()) }), attributes: it.attributes, interStage: it.types, bindings: { material: fields, ...inst }, ...both(wgsl ? { header: it.vertexHeader, vertex: { beforeTransform: it.vertex } } : { vertex: { header: it.vertexHeader, beforeTransform: it.vertex } }) };
    const look = { name, ...(shape && { requires: [shape] }), bindings: { material: fields, ...inst }, textures: it.pictures.filter((n) => !shape || !it.early.includes(n)).map((n) => n.toLowerCase()), ...both({ ...(wgsl ? { header: it.header } : {}), fragment: { ...(wgsl ? {} : { header: it.header }), material: (copies ? 'albedo *= instance.tint.rgb;\n' : '') + it.fragment.replace('EXTRA', extra) } }) };
    window.BITS[name] = { shape, look, raw: it.raw };
    const textures = Object.fromEntries(Object.entries(it.maps).map(([n, map]) => [n.toLowerCase(), texture(map)])), options = { baseColor: 0xffffff, vertexColors: Boolean(source.vertexColors), ...(source.transparent && { alphaMode: 'blend' }), doubleSided: source.side !== THREE.FrontSide, textures, extraBits: [...(shape ? [shape] : []), look, ...(source.key === 'sky' ? [{ name: 'farAway', ...both({ vertex: { afterTransform: wgsl ? 'clipPosition.z = clipPosition.w * 0.9999999;' : 'gl_Position.z = gl_Position.w * 0.9999998;' } }) }] : [])], label: name };
    if (String(source.key).startsWith('cover')) options.extraBits.push(THIN);
    if (source.room) { options.extraBits.push(ROOM.bit); Object.assign(it.fields, ROOM.of(source.room)); }
    if (!source.fragmentNode) { options.extraBits.push(sunBit(Boolean(source.light?.()?.through), it.pictures.includes('Detail'))); textures.detail ??= texture(details().detail); withClouds(it); }
    material = source.fragmentNode ? new FlatMaterial(options) : new Material3D({ ...options, roughness: source.roughness ?? 0.9, metallic: source.metalness ?? 0 });
    keepFresh(material, it);
  }
  surfaces.set(source, material); return material;
}
/** Smoke and flames: every copy has its own four corners, and the surface of the engine places them in the world. */
async function puffs(o) {
  const { geometry: g, material: from } = o, n = g.instanceCount, own = {}, corners = g.attributes.position.count, index = [];
  for (const [name, a] of Object.entries(g.attributes)) { const k = a.itemSize, data = new Float32Array(n * corners * k); for (let i = 0; i < n; i++) for (let c = 0; c < corners; c++) for (let d = 0; d < k; d++) data[(i * corners + c) * k + d] = a.array[(a.isInstancedBufferAttribute ? i : c) * k + d]; own[name] = new THREE.BufferAttribute(data, k); }
  for (let i = 0; i < n; i++) for (const c of g.index.array) index.push(i * corners + c);
  const flat = new THREE.BufferGeometry(); Object.assign(flat.attributes, own); flat.setIndex(index); flat.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * corners * 3).fill(0.577), 3));
  const source = Object.assign({}, { name: o.name, key: o.name, side: THREE.DoubleSide, transparent: true, sighted: true, fragmentNode: from.fragmentNode, positionNode: from.userData.shape, userData: { values: from.userData.values }, blend: from.blending === THREE.AdditiveBlending ? 'add' : 'normal' });
  const material = await nativeMaterial(source, flat, false), geometry = nativeGeometry(flat, [0, index.length]); material.state.blendMode = source.blend; material.state.culling = false;
  Object.assign(geometry, { bounds3D: new Box(new Vector3(-1e3, -1e3, -1e3), new Vector3(1e3, 1e3, 1e3)) }); view3d.root.addChild(new Mesh3D({ geometry, material, castShadow: false })); counts.batches++;
}
const FORMAT = { 1: 'float32', 2: 'float32x2', 3: 'float32x3', 4: 'float32x4' }, WORDS = { position: 'aPosition', normal: 'aNormal', uv: 'aUV', bevel: 'aBevel', path: 'aPath', stream: 'aStream', color: 'aColor', paint: 'aPaint' }, buffers = new Map(), shapesOf = new Map();
// PixiJS 3D keeps all shapes whose corners carry the same numbers in one buffer. With WebGL some phones, such as those with a Mali chip, set aside
// room for that whole buffer for every copy: grass, with 60 000 of them, shared one with the rocks, took 4.7 GB, and Android closed Chrome.
// With a number more, which nobody reads, shapes with few corners, which have the most copies, get small buffers of their own.
const FEW = Number(params.get('few') ?? 200);
function nativeGeometry(g, range) {
  const key = `${g.uuid}:${range}`; if (shapesOf.has(key)) return shapesOf.get(key);
  // Only the corners that this part of the index needs.
  const index = g.index ? g.index.array.slice(range[0], range[0] + range[1]) : Uint32Array.from({ length: range[1] }, (_, i) => i + range[0]), to = new Map(), own = new Uint32Array(index.length); index.forEach((v, i) => { if (!to.has(v)) to.set(v, to.size); own[i] = to.get(v); });
  const attributes = {}; for (const [name, a] of Object.entries(g.attributes)) { if (a.isInstancedBufferAttribute || a.itemSize > 4) continue; const word = WORDS[name] ?? attributeName(name); const k = a.itemSize, wide = name === 'color' ? 4 : k, data = new Float32Array(to.size * wide); for (const [v, n] of to) for (let c = 0; c < wide; c++) data[n * wide + c] = c < k ? a.array[v * k + c] : 1; attributes[word] = ({ buffer: new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), format: FORMAT[wide], stride: wide * 4, offset: 0 }); }
  if (to.size < FEW) attributes.aFew = { buffer: new Buffer({ data: new Float32Array(to.size), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), format: 'float32', stride: 4, offset: 0 };
  const box = new THREE.Box3().setFromArray(attributes.aPosition.buffer.data).expandByScalar(0.3), made = new Geometry3D({ attributes, indices: own, bounds3D: new Box(new Vector3(...box.min), new Vector3(...box.max)) }); shapesOf.set(key, made); return made;
}
const reach = Number(params.get('reach') ?? 60), only = params.get('only')?.split(','), counts = { batches: 0, copies: 0, skipped: {} }, m = new Matrix4();
const together = []; counts.placed = 0; const meshes = []; view.root.updateMatrixWorld(true); view.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
for (const o of meshes) {
  const { material: source } = o, kind = source.key ?? source.type; if (only && !only.some((n) => `${o.name}|${kind}`.includes(n))) continue; if (params.get('skip')?.split(',').some((n) => `${o.name}|${kind}`.includes(n))) continue;
  if (o.geometry.isInstancedBufferGeometry && source.userData.shape && o.visible) { await puffs(o); continue; }
  if ((source.fragmentNode && (source.transparent || (o.isInstancedMesh && o.name !== 'horizon'))) || source.isSpriteNodeMaterial || !source.isNodeMaterial || !o.geometry.attributes.normal) { counts.skipped[`${o.name || o.parent?.name}:${kind}`] = (counts.skipped[`${o.name || o.parent?.name}:${kind}`] ?? 0) + 1; continue; }
  let seen = true; for (let q = o; q; q = q.parent) seen &&= q.visible;
  // For the file with the code everything counts, also what is hidden just now.
  if (params.has('bake')) { try { await nativeMaterial(source, o.geometry, Boolean(o.isInstancedMesh)); } catch (e) { log('FAIL', o.name, kind, e.message); } continue; }
  if (!seen || (o.isInstancedMesh && !o.count)) continue;
  if (/^cover|fallen|ferns|rocks/.test(kind + o.name) || source.look) { if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere(); const s = (o.isInstancedMesh ? o : o.geometry).boundingSphere; if (o.isInstancedMesh && s && s.center.clone().applyMatrix4(o.matrixWorld).distanceTo(camera.position) - s.radius > reach) continue; }
  try {
    o.onBeforeRender(renderer, scene, camera, o.geometry, source);
    const t0 = performance.now();
    const material = await nativeMaterial(source, o.geometry, Boolean(o.isInstancedMesh)), { start, count } = o.geometry.drawRange, whole = (o.geometry.index ?? o.geometry.attributes.position).count, geometry = nativeGeometry(o.geometry, [start, Math.min(count, whole - start)]); counts.making = (counts.making ?? 0) + performance.now() - t0; counts.materials = surfaces.size;
    { const tris = (o.geometry.index ?? o.geometry.attributes.position).count / 3 * (o.isInstancedMesh ? o.count : 1), k = `${o.castShadow ? 'cast' : 'plain'}:${String(kind).split(':')[0]}:${String(kind).split(':')[1] ?? o.name}`; (counts.tris ??= {})[k] = Math.round(((counts.tris[k] ?? 0) + tris) / 100) * 100; }
    if (o.isInstancedMesh) { if (/^cover/.test(kind) && params.has('part')) o.count = Math.ceil(o.count * Number(params.get('part'))); together.push({ o, source, geometry, material }); counts.copies += o.count;
    } else { view3d.root.addChild(new Mesh3D({ geometry, material, castShadow: o.castShadow, receiveShadow: true })); counts.batches++; }
  } catch (e) { log('FAIL', o.name, kind, e.message); }
}
// Every copy of every part goes into a few batches of PixiJS 3D, each of which holds many shapes and materials: a batch costs time, a copy hardly any.
{ const SIZE = Number(params.get('batch') ?? 60000), world4 = new THREE.Matrix4(); let batch = null, at = 0, room = 0;
  for (const { o, source, geometry, material } of together) {
    const floor = o.geometry.attributes.floorY?.array, c = o.instanceColor?.array;
    for (let i = 0; i < o.count; i++) {
      if (at === room) { room = Math.min(SIZE, counts.copies - counts.placed); batch = new BatchedMesh3D({ size: room, cull: params.get('cull') ?? 'gpu', instanceData: { tint: { value: [1, 1, 1, 0], type: 'vec4<f32>' } } }); at = 0; view3d.root.addChild(batch); counts.batches++; }
      world4.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld); batch.setGeometryAt(at, geometry); batch.setMaterialAt(at, material); batch.setMatrixAt(at, toPixi(world4)); batch.setInstanceDataAt(at, 'tint', c ? c[i * 3] : 1, c ? c[i * 3 + 1] : 1, c ? c[i * 3 + 2] : 1, floor?.[i] ?? 0);
      batch.setPassesAt(at, source.transparent ? RenderPassBit.TRANSPARENT : RenderPassBit.OPAQUE | (o.castShadow ? RenderPassBit.SHADOW : 0)); at++; counts.placed++;
    }
  }
}
function toPixi(a) { const r = new Matrix4(); if (r.fromArray) r.fromArray(a.elements); else if (r.elements) r.elements.set(a.elements); else r.copyFrom(a.elements); return r; }
if (!only || only.includes('sky')) try { const s = window.SKY.mesh, mat = await nativeMaterial(Object.assign(s.material, { key: 'sky' }), s.geometry, false); const dome = new Mesh3D({ geometry: nativeGeometry(s.geometry, [0, (s.geometry.index ?? s.geometry.attributes.position).count]), material: mat, castShadow: false, receiveShadow: false }); dome.position.set(...from); dome.scale.set(400); view3d.root.addChild(dome); } catch (e) { log('FAIL sky', e.message); }
{ const t = Object.entries(counts.tris ?? {}).sort((a, b) => b[1] - a[1]), sum = (w) => t.filter(([k]) => k.startsWith(w)).reduce((n, [, v]) => n + v, 0); log('triangles: cast', sum('cast'), 'plain', sum('plain')); for (let i = 0; i < 14 && i < t.length; i += 7) log('most', t.slice(i, i + 7).map(([k, v]) => `${k}=${v}`).join(' ')); delete counts.tris; }
log(JSON.stringify(counts), Math.round(performance.now()), 'ms');
// 3. Sea and river: the code of the engine, in a material of PixiJS 3D and with its shadows.
if (!only || only.includes('water')) {
  const wgsl = api === 'webgpu', water = createWater({ atmosphere }), picture = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter), open = property('float', 'SUNOPEN');
  water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); water.setBehind(picture, 20, { open }); water.update(time);
  const behind = { name: 'waterBehind', ...(wgsl ? { gpu: { header: `
fn sampleBehindDirect(uv: vec2<f32>) -> vec4<f32> {
  let at = clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)) * camera.uViewportUVScale; let size = vec2<f32>(textureDimensions(uOpaqueDepthTexture));
  let d = textureLoad(uOpaqueDepthTexture, min(vec2<i32>(at * size), vec2<i32>(camera.uViewportUVScale * size) - 1), 0);
  return vec4<f32>(decodeToLinear(textureSampleLevel(uOpaqueColorTexture, uBrdfLutSampler, at, 0.0).rgb), camera.uProjectionMatrix[3].z / (d + camera.uProjectionMatrix[2].z));
}
fn sampleBehind(uv: vec2<f32>) -> vec4<f32> { return sampleBehindDirect(uv); }` } } : { gl: { fragment: { header: `
vec4 sampleBehindDirect(vec2 uv) {
  vec2 at = clamp(vec2(uv.x, 1.0 - uv.y), 0.0, 1.0) * uViewportUVScale, size = vec2(textureSize(uOpaqueDepthTexture, 0));
  float d = texelFetch(uOpaqueDepthTexture, min(ivec2(at * size), ivec2(uViewportUVScale * size) - 1), 0).r * 2.0 - 1.0;
  return vec4(decodeToLinear(textureLod(uOpaqueColorTexture, at, 0.0).rgb), uProjectionMatrix[3].z / (d + uProjectionMatrix[2].z));
}
vec4 sampleBehind(vec2 uv) { return sampleBehindDirect(uv); }` } } }) };
  for (const o of water.group.children) if (['sea', 'river'].includes(o.name) && o.visible) try {
    const g = o.geometry.clone().translate(...o.position.toArray()); if (!g.attributes.normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 3 }, (_, i) => +(i % 3 === 1)), 3));
    const before = wgsl ? 'SUNOPEN = calculateShadow( global.uLightData[ 3 ].y, global.uLightData[ 3 ].z, input.vPosition, vec3<f32>( 0.0, 1.0, 0.0 ), 1.0 );\n' : 'SUNOPEN = calculateShadow( getLight( 0 ), vPosition, vec3( 0.0, 1.0, 0.0 ), 1.0 );\n';
    const source = { name: o.name, side: o.material.side, transparent: true, fragmentNode: o.material.fragmentNode, positionNode: o.userData.shape, userData: { values: o.material.userData.values }, before }, it = await codeOf(source, g, { live: LIVE, copies: false, known: new Map([[picture, 'Behind'], [view.groundMap, 'Ground']]) });
    const fields = fieldsOf(it);
    const both = (code) => ({ [wgsl ? 'gpu' : 'gl']: code }), vec = wgsl ? 'vec3<f32>' : 'vec3', shape = it.vertex && { name: `${o.name}_shape`, level: 'shape', ...(it.early.length && { textures: it.early.map((n) => n.toLowerCase()) }), attributes: it.attributes, interStage: it.types, bindings: { material: fields }, ...both(wgsl ? { header: it.vertexHeader, vertex: { beforeTransform: it.vertex } } : { vertex: { header: it.vertexHeader, beforeTransform: it.vertex } }) };
    const material4 = it.fragment.replace('EXTRA', `emissive = OUTCOLOR; albedo = ${vec}( 0.0 ); fresnelF0 = ${vec}( 0.0 ); f90 = 0.0;`);
    const look = { name: `${o.name}_look`, requires: [behind, ...(shape ? [shape] : [])], bindings: { material: fields }, textures: it.pictures.filter((n) => !shape || !it.early.includes(n)).map((n) => n.toLowerCase()), ...both({ ...(wgsl ? { header: it.header } : {}), fragment: { ...(wgsl ? {} : { header: it.header }), material: material4, lobePostLighting: 'finalColor = emissive;' } }) };
    window.BITS[o.name] = { shape, look, raw: it.raw };
    const material = new Material3D({ baseColor: 0xffffff, alphaMode: 'blend', textures: Object.fromEntries(Object.entries(it.maps).map(([n, map]) => [n.toLowerCase(), texture(map)])), extraBits: [behind, ...(shape ? [shape] : []), look], passes: { water: true }, label: o.name, doubleSided: true }); material.state.depthMask = true;
    keepFresh(material, it);
    const { start, count } = g.drawRange, mesh = new Mesh3D({ geometry: nativeGeometry(g, [start, Math.min(count, g.index.count - start)]), material, castShadow: false }); mesh.disablePass('transparent'); mesh.renderOrder = o.renderOrder; view3d.root.addChild(mesh);
  } catch (e) { log('FAIL', o.name, e.stack.slice(0, 700)); }
}
if (params.has('guest')) {
  // What a person who makes a game would add: things of PixiJS 3D itself, that know nothing about the island.
  const d = new THREE.Vector3(...to).sub(camera.position).setY(0).normalize(), side = new THREE.Vector3(-d.z, 0, d.x), place = (a, s) => { const x = from[0] + d.x * a + side.x * s, z = from[2] + d.z * a + side.z * s; return { x, y: world.field.heightAt(x, z), z }; }, a = place(9.6, 1.5), t = place(9.9, -0.4);
  view3d.root.addChild(new Mesh3D({ geometry: new P3.CapsuleGeometry({ radius: 0.32, height: 1.75 }), material: new Material3D({ baseColor: 0xd9382f, roughness: 0.45 }), position: { ...a, y: a.y + 0.88 } }), new P3.PointLight({ color: 0xff8a30, intensity: 60, range: 9, position: { ...t, y: t.y + 1.3 } }), new Mesh3D({ geometry: new P3.SphereGeometry({ radius: 0.12 }), material: new Material3D({ baseColor: 0xff9040, emissive: { color: 0xff8a30, strength: 6 } }), position: { ...t, y: t.y + 1.3 }, castShadow: false }));
}
if (!params.has('bake')) try { for (let i = 0; i < 4; i++) { const t0 = performance.now(); app.render(); log('frame', i, Math.round(performance.now() - t0), 'ms'); await new Promise((r) => setTimeout(r, 60)); } } catch (e) { log('RENDER', e.stack.slice(0, 1500)); }
if (params.has('fps')) { const n = Number(params.get('frames') ?? 240), times = []; let last = performance.now(); for (let i = 0; i < n; i++) { if (!params.has('still')) for (const f of fresh) f(); app.render(); await new Promise(requestAnimationFrame); const now = performance.now(); times.push(now - last); last = now; } const late = times.slice(n / 2).sort((a, b) => a - b); log('frames: first second', times.slice(0, 60).reduce((a, b) => a + b, 0).toFixed(0), 'ms; later median', late[Math.floor(late.length * 0.5)].toFixed(1), 'ms, 95%', late[Math.floor(late.length * 0.95)].toFixed(1), 'ms, worst', late[late.length - 1].toFixed(1), 'ms; slow at', times.map((t, k) => (t > 40 ? `${k}:${t.toFixed(0)}` : '')).filter(Boolean).join(' ')); }
window.APP = app; window.view3d = view3d; window.DONE = true;
if (telling) { await tell({ done: true }); const shot = await new Promise((r) => app.canvas.toBlob(r, 'image/jpeg', 0.85)); if (shot) await fetch(`/report?name=${telling}.jpg`, { method: 'POST', body: shot }).catch(() => {}); const [next, ...rest] = (params.get('chain') ?? '').split(';').filter(Boolean); if (next) setTimeout(() => location.replace(`?${next}${rest.length ? `&chain=${encodeURIComponent(rest.join(';'))}` : ''}`), 1500); } log('pixi done', Math.round(performance.now()), 'ms');
// On a page served from elsewhere: the results are written below the picture and, with back=<address in the local network>, the same tab takes them
// there (numbers and a small picture, in the address). Only private addresses are followed.
if (params.has('fps')) {
  const lines = [`${api} asked ${params.get('api') ?? 'webgpu'}, gpu ${Boolean(navigator.gpu)}, ${innerWidth}x${innerHeight} @${devicePixelRatio}`, ...(window.LOG ?? []).filter((l) => /^(ready|frame|pixi done|ERROR|REJECTED)/.test(l))].map((l) => l.slice(0, 500));
  const pre = document.createElement('pre'); pre.style.color = '#fff'; pre.style.whiteSpace = 'pre-wrap'; pre.textContent = lines.join('\n'); document.body.append(pre);
  const back = params.get('back') ?? ''; if (/^192\.168\.\d{1,3}\.\d{1,3}:\d{4,5}$/.test(back)) {
    const small = document.createElement('canvas'); small.width = 400; small.height = 240; app.render(); small.getContext('2d').drawImage(app.canvas, 0, 0, 400, 240);
    setTimeout(() => location.replace(`http://${back}/result?${new URLSearchParams({ key: params.get('key') ?? '', name: params.get('name') ?? 'x', lines: lines.join('\n'), agent: navigator.userAgent, picture: small.toDataURL('image/jpeg', 0.6).split(',')[1] })}`), 1500);
  }
}
