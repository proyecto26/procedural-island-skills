// Materials of the engine as those of PixiJS 3D: a Material3D with the surface of the engine in its shader bits, and a plain one for what throws the shadows of houses.
import * as THREE from 'three/webgpu';
import { alphaMaskBit, FlatMaterial, Material3D } from '@pixi/3d';
import { State } from 'pixi.js';
import { details, SHARED } from '@engine/render/detail.js';
import { bevelOf } from '@engine/render/surfaces.js';
import { LIVE } from '@ports/codes.js';
import { createStore } from '@ports/keep.js';
import { idOf, isPlain, valueOf } from '@ports/objects.js';
import { SOFT } from './edges.js';
import { THIN } from './frame.js';
import { createShade } from './shade.js';
import { attributeOf } from './shapes.js';

const TINT = { instance: { tint: 'vec4<f32>' } }, PART = ['.x', '.xy', '.xyz', ''];
const lower = (list) => list.map((n) => n.toLowerCase());
/** Whether something throws its shadow with the material that all solid parts of houses share. */
export const hasEdges = ({ key, transparent }, { attributes }) => String(key).startsWith('surface:') && !transparent && Boolean(attributes.bevel);

/** `around` is the change of the light from around, and `whole` says whether there is a shadow map of the whole island. */
export function createMaterials({ coder, textures, around, whole, wgsl }) {
  const { ROOM, WHALE, BEHIND, sunBit, roomValues, sunOnWater } = createShade(wgsl, coder, whole), store = createStore(({ material }) => material.destroy()), bits = new Map();
  const vec3 = wgsl ? 'vec3<f32>' : 'vec3', vec4 = wgsl ? 'vec4<f32>' : 'vec4', input = wgsl ? 'input.' : '', stage = (code) => ({ [wgsl ? 'gpu' : 'gl']: code });
  /** PixiJS knows a bit by the object, so there is one for each name. */
  const bitOf = (bit) => { if (!bits.has(bit.name)) bits.set(bit.name, bit); return bits.get(bit.name); };
  const SKY = { cloudsAir: () => SHARED.uClouds.value, aroundNow: () => around.value }, detail = () => textures.of(details().detail);
  const fieldsOf = (it) => Object.fromEntries([...it.used.map((n) => [n, 'f32']), ...Object.entries(it.fields).map(([n, { type }]) => [n, type])]);
  const valuesOf = (it) => Object.fromEntries([...[...LIVE].filter(([, n]) => it.used.includes(n)).map(([node, n]) => [n, () => node.value]), ...Object.entries(it.fields).map(([n, field]) => [n, valueOf(field)])]);
  const mapsOf = (it) => Object.fromEntries(Object.entries(it.maps).map(([n, map]) => [n.toLowerCase(), textures.of(map)]));

  // Just nearer than the far limit. Closer to it, rounding on the graphics card takes parts of the sky beyond it, and they are missing for a moment. `seeDepth` in passes.js takes for sky what is about as far.
  const FAR = { name: 'farAway', ...stage({ vertex: { afterTransform: wgsl ? 'clipPosition.z = clipPosition.w * 0.9999993;' : 'gl_Position.z = gl_Position.w * 0.999999;' } }) };
  // The edge of a leaf is a pixel wide and lies around an alpha of 0.42, as in three.js. In shadows it is cut there. The alpha is only how much of the pixel is covered, so the colour that
  // PixiJS multiplies by it is divided first.
  const leafCut = (name, material, more) => ({ name, requires: [alphaMaskBit], ...stage({ fragment: { material, ...more } }) }), HARD = leafCut('leafHard', 'if ( baseTex.a <= 0.42 ) { discard; }');
  const EDGE = leafCut('leafEdge', `/* ${SOFT} */ { ${wgsl ? 'let' : 'float'} wide = max( fwidth( baseTex.a ), 0.00001 );
    alpha = smoothstep( 0.42 - wide * 0.5, 0.42 + wide * 0.5, baseTex.a ); if ( alpha <= 0.05 ) { discard; } }`, { end: 'finalColor = finalColor / alpha;' });
  const LEAF = { name: 'leafTint', bindings: TINT, ...stage({ fragment: { material: `normal = normalize( ${input}vNormal ); albedo = baseTex.rgb * ${input}vColor.rgb * instance.tint.rgb; specularNormal = normal;` } }) };
  const PLAIN = { name: 'plainTint', bindings: TINT, ...stage({ fragment: { material: 'albedo *= instance.tint.rgb;' } }) };
  // The sum is the one of `shapeOf` in surfaces.js. Copies bring the width of their edges in the place of their colour.
  const EDGES = { name: 'roundEdges', level: 'shape', attributes: { aBevel: 'float32x4' }, bindings: TINT, ...stage({ vertex: { beforeTransform: `{
    ${wgsl ? 'let' : 'vec3'} size = ${vec3}( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );
    position = ${vec4}( position.xyz - ${input}aBevel.xyz * min( ${vec3}( instance.tint.x ), size * 0.3 ) / size, 1.0 ); }` } }) };
  /** PixiJS 3D throws shadows from front faces alone, so half of the leaves threw none. Here sheets do so from both sides and solid things from their backs, which keeps a lit face from shading itself. */
  const castState = (culling) => Object.assign(new State(), { depthTest: true, blend: false, culling, cullMode: culling ? (wgsl ? 'front' : 'back') : 'none' });
  const CAST = { sheet: { shadow: { state: castState(false) } }, solid: { shadow: { state: castState(true) } } }, castOf = (sheet) => CAST[sheet ? 'sheet' : 'solid'];

  /** The part of a surface that moves its corners. A whale is bent before that by PixiJS, so what it was at rest is read first. `instance` are numbers that each copy brings, with their sizes. */
  function shapeBit(name, it, bindings, { instance, bends = false } = {}) {
    if (!it.vertex) return null;
    let code = it.vertex; for (const [word, size] of Object.entries(instance ?? {})) code = code.replace(new RegExp(`${wgsl ? 'input\\.' : '(?<![.\\w])'}${attributeOf(word)}\\b`, 'g'), `instance.${word}${PART[size - 1]}`);
    const vertex = { [bends ? 'storeAccess' : 'beforeTransform']: code }, codes = wgsl ? { header: it.vertexHeader, vertex } : { vertex: { header: it.vertexHeader, ...vertex } };
    return bitOf({ name: `${name}_shape`, level: 'shape', ...(it.early.length && { textures: lower(it.early) }), attributes: instance ? {} : it.attributes, interStage: it.types, bindings, ...stage(codes) });
  }

  function plain(source, copies, sheet) {
    return new Material3D({ baseColor: 0xffffff, roughness: source.roughness, doubleSided: sheet, passes: castOf(sheet), textures: { detail: detail() }, extraBits: [...(copies ? [bitOf(PLAIN)] : []), bitOf(sunBit(false, false))] });
  }
  function leaves(source, name, it) {
    const wind = shapeBit(name, it, { material: fieldsOf(it), ...TINT });
    return new Material3D({
      baseColor: 0xffffff, roughness: 0.78, metallic: 0, vertexColors: true, doubleSided: true, passes: { shadow: { ...CAST.sheet.shadow, extraBits: [HARD] } }, alphaMode: 'mask', alphaCutoff: 0,
      baseColorTexture: textures.of(source.map), textures: { ...mapsOf(it), detail: detail() }, extraBits: [...(wind ? [wind] : []), bitOf(EDGE), bitOf(LEAF), bitOf(sunBit(true, it.early.includes('Detail')))],
    });
  }
  /** What a surface sets besides its colour and its normal. */
  function extraOf({ wet, look, fragmentNode, emissiveNode }) {
    if (wet) return `emissive = OUTCOLOR; albedo = ${vec3}( 0.0 ); fresnelF0 = ${vec3}( 0.0 ); f90 = 0.0;`;
    if (fragmentNode || !look) return '';
    return `roughness = min( max( rough, 0.045 ) + geometricRoughness, 1.0 ); fresnelF0 = mix( ${vec3}( 0.04 ), albedo, metallic ); specularNormal = normal;${emissiveNode ? ' emissive += shine;' : ''}`;
  }
  function coded(source, name, it, { copies, instance, overWater, sheet }) {
    const { key, wet = false, room, transparent = false } = source, unlit = Boolean(source.fragmentNode), perCopy = copies ? TINT : instance && { instance: Object.fromEntries(Object.keys(instance).map((n) => [n, 'vec4<f32>'])) };
    const bindings = { material: fieldsOf(it), ...perCopy }, shape = shapeBit(name, it, bindings, { instance, bends: source.bends }), needs = [...(wet ? [bitOf(BEHIND)] : []), ...(shape ? [shape] : [])];
    const code = (copies ? 'albedo *= instance.tint.rgb;\n' : '') + it.fragment.replace('EXTRA', extraOf(source)).replaceAll('ISFRONT', 'true').replace('SUNLIT', sunOnWater), after = wet && { lobePostLighting: 'finalColor = emissive;' };
    const look = bitOf({
      name, ...(needs.length && { requires: needs }), bindings, textures: lower(it.pictures.filter((n) => !shape || !it.early.includes(n))),
      ...stage(wgsl ? { header: it.header, fragment: { material: code, ...after } } : { fragment: { header: it.header, material: code, ...after } }),
    });
    const light = unlit ? [] : [bitOf(sunBit(Boolean(source.light?.()?.through), it.pictures.includes('Detail'))), ...(key === 'whale' ? [bitOf(WHALE)] : [])];
    const options = {
      baseColor: 0xffffff, vertexColors: Boolean(source.vertexColors), doubleSided: sheet, label: name, textures: { ...(!unlit && { detail: detail() }), ...mapsOf(it) }, ...(transparent && { alphaMode: 'blend' }),
      ...(!transparent && !unlit && { passes: castOf(sheet) }), ...(overWater && { passes: { water: true } }),
      extraBits: [...needs, look, ...(key === 'sky' ? [bitOf(FAR)] : []), ...(String(key).startsWith('cover') ? [THIN] : []), ...(room ? [ROOM] : []), ...light],
    };
    return unlit && !wet ? new FlatMaterial(options) : new Material3D({ ...options, roughness: source.roughness ?? 0.9, metallic: source.metalness ?? 0 });
  }

  const scratch = [];
  /** Keeps a material with the way to bring its values up to date. Only what has changed is sent to the graphics card. */
  function kept(source, material, values = {}) {
    const list = Object.entries(values), it = { material, drawn: false, refresh() {
      const { data } = material; let changed = false;
      for (const [n, get] of list) {
        const v = get(); if (typeof v === 'number') { data[n] = v; continue; }
        const now = data[n], next = Array.isArray(v) ? v : v.toArray(scratch); for (let k = 0; k < now.length; k++) if (now[k] !== Math.fround(next[k])) { now[k] = next[k]; changed = true; }
      }
      if (changed) material.update();
    } };
    it.refresh(); return it;
  }
  function make(source, geometry, { copies = false, known, ...options }) {
    const sheet = source.side !== THREE.FrontSide; if (isPlain(source)) return kept(source, plain(source, copies, sheet), SKY);
    const id = idOf(source, geometry, copies), name = `island_${id.replace(/\W/g, '_')}`, it = coder.surface(id, source, geometry, { live: LIVE, copies, known }, source.userData?.values);
    const material = source.key === 'leaves' ? leaves(source, name, it) : coded(source, name, it, { copies, sheet, ...options });
    return kept(source, material, { ...valuesOf(it), ...(source.room && roomValues(source.room)), ...(!source.fragmentNode && SKY) });
  }
  // What a shadow is made of has no colour, so all solid parts share one material there, not one each: changing the program costs a browser with WebGL more than drawing does.
  const CASTERS = { sheet: {}, solid: {} };

  return {
    ...store,
    /**
     * `copies` says that it is for a batch, `instance` which numbers each copy of petals brings, `known` which names the code has for some textures, and `overWater` that it is drawn with the water.
     * Gives the `material`. Whoever draws it sets `drawn`, for `refresh`.
     */
    of: (source, geometry, options = {}) => store.of(source, () => make(source, geometry, options)),
    /** What throws the shadow of a part of a house. */
    casterOf({ side }) {
      const kind = side !== THREE.FrontSide ? 'sheet' : 'solid', source = CASTERS[kind];
      return store.of(source, () => kept(source, new Material3D({ baseColor: 0xffffff, doubleSided: kind === 'sheet', passes: CAST[kind], extraBits: [bitOf(EDGES)], label: `island_shadow_${kind}` })));
    },
    widthOf: (source) => bevelOf(source.name),
    /** Brings the values of all that is drawn in this picture up to date. */
    refresh() { for (const it of store.values()) if (it.drawn) { it.drawn = false; it.refresh(); } },
  };
}
