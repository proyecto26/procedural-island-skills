// Materials of the engine as those of PlayCanvas: a LitMaterial with the surface of the engine in it, and a plain one for what throws a shadow.
import * as THREE from 'three/webgpu';
import { BLENDEQUATION_ADD as SUM, BLENDMODE_ONE as ONE, BLENDMODE_ONE_MINUS_SRC_ALPHA as REST, BLENDMODE_SRC_ALPHA as ALPHA, BLENDMODE_ZERO as NONE, BlendState, CULLFACE_BACK, CULLFACE_FRONT, CULLFACE_NONE } from 'playcanvas';
import { details, SHARED } from '@engine/render/detail.js';
import { bevelOf } from '@engine/render/surfaces.js';
import { LIVE } from '@ports/codes.js';
import { createStore } from '@ports/keep.js';
import { idOf, isPlain, valueOf } from '@ports/objects.js';
import { createShade } from './shade.js';
import { createMoment, programOf, surfaceOf } from './surface.js';

/** How what one can see through is put over the picture: over it, or added to it. */
const OVER = new BlendState(true, SUM, ALPHA, REST, SUM, ONE, REST), ADDED = new BlendState(true, SUM, ALPHA, ONE, SUM, NONE, ONE);
const isPart = ({ key }) => String(key).startsWith('surface:');
/** How wide the round edges of a part of a house are, or 0 for other things. */
const edgeOf = (source, { attributes }) => (isPart(source) && attributes.bevel ? bevelOf(source.name) : 0);
/** Whether copies may throw their shadows together with others of the same shape. */
export const sharesShadow = ({ material, geometry, userData }) => !userData.ranges && !material.positionNode && (isPart(material) ? Boolean(geometry.attributes.bevel) : !material.shape);

/** `seen` tells what a surface sees: `camera`, `around` with the change of the light from around, and `sees`, the matrix of the shadow map in use. `whole` says whether there is one of the whole island. */
export function createMaterials(device, { coder, textures, seen, whole, samples }) {
  const wgsl = device.isWebGPU, shade = createShade(device, coder), free = ({ material }) => material.destroy();
  // What throws the shadow of one surface goes with it. The few that many share stay.
  const store = createStore(free), casters = createStore(free), common = createStore(free), programs = new Map(), programFor = (id, ...more) => { if (!programs.has(id)) programs.set(id, programOf(wgsl, ...more)); return programs.get(id); };
  const { camera, around } = seen, shared = (name) => [name, () => SHARED[name].value];
  const ALWAYS = {
    islandEye: () => camera.position, islandView: () => camera.matrixWorldInverse, islandLens: () => camera.projectionMatrix, sunSees: () => ({ elements: seen.sees().data }), cloudsAir: () => SHARED.uClouds.value, aroundNow: () => around.value,
    ...Object.fromEntries([...LIVE].map(([node, name]) => [name, () => node.value])), ...Object.fromEntries(['uClouds', 'uThin', 'uInside', 'uWind'].map(shared)),
  };
  const moment = createMoment(device, ALWAYS);
  const valuesOf = (it, more) => ({ ...ALWAYS, ...Object.fromEntries(Object.entries(it?.fields ?? {}).map(([n, field]) => [n, valueOf(field)])), ...more });
  const mapsOf = (it, program, source) => ({ ...Object.fromEntries(program.pictures.map((n) => [n, textures.of(it?.maps?.[n] ?? details()[n.toLowerCase()])])), ...(program.leaf && { Leaf: textures.of(source.map) }) });
  const codeOf = (id, source, geometry, options) => coder.surface(id, source, geometry, { live: LIVE, ...options }, source.userData?.values);

  /** What goes into the alpha of the picture: what a thing is, for the lamps. */
  const markOf = ({ key, room }) => (key === 'leaves' ? 'alpha' : String(key).startsWith('cover') ? '0.5' : room ? '2.0 - step(0.5, ROOMOUT)' : '1.0');
  function make(source, geometry, { copies = false, placed = false, known, id: given }) {
    const { key, wet = false, room } = source, plain = isPlain(source), leaf = key === 'leaves', unlit = Boolean(source.fragmentNode), blend = source.blend ?? (source.transparent || wet ? 'over' : null), coloured = Boolean(geometry.attributes.color) && !unlit;
    const id = given ?? (plain ? `plain|${copies}|${coloured}` : idOf(source, geometry, copies)), it = plain ? null : codeOf(id, source, geometry, { copies, known });
    const through = leaf || source.light?.()?.through, light = unlit ? null : shade(room ? 'room' : key === 'whale' ? 'whale' : through ? 'through' : 'plain');
    const program = programFor(id, it, light, { tint: copies, placed, leaf, coloured, blend: Boolean(blend), wet, sunny: wet && whole, far: key === 'sky', shine: Boolean(source.emissiveNode), coded: Boolean(source.look), mark: markOf(source) });
    const made = surfaceOf(wgsl, `island ${id}`, program, valuesOf(it, { islandRoughness: () => source.roughness ?? 0.9, islandMetalness: () => source.metalness ?? 0, ...(room && shade.room(room)) }), mapsOf(it, program, source));
    Object.assign(made.material, { cull: source.side === THREE.FrontSide ? CULLFACE_BACK : CULLFACE_NONE, depthWrite: !blend || wet, alphaToCoverage: leaf && samples > 1, ...(blend && { blendState: blend === 'added' ? ADDED : OVER }) });
    made.material.update(); return { ...made, program };
  }

  // Round edges, for all parts of houses. The sum is the one of `shapeOf` in surfaces.js. Copies bring the width of their edges in the place of their colour.
  function roundEdges(edge, copies) {
    const vec = wgsl ? 'vec3f' : 'vec3', from = wgsl ? 'input.' : '', size = ['0', '1', '2'].map((i) => `length(modelMatrix[${i}].xyz)`).join(', ');
    return { fragment: '', attributes: { aBevel: 'float32x4' }, vertex: `${wgsl ? 'let' : vec} size = ${vec}(${size}); position = ${wgsl ? 'vec4f' : 'vec4'}(position.xyz - ${from}aBevel.xyz * min(${vec}(${copies ? `${from}aTint.x` : edge}), size * 0.3) / size, 1.0);` };
  }
  function makeCaster(source, geometry, copies, { sheet, edge, bare, key }) {
    const id = edge || bare ? '' : idOf(source, geometry, copies), it = edge ? roundEdges(edge, copies) : bare ? null : codeOf(id, source, geometry, { copies }), leaf = source.key === 'leaves';
    const program = programFor(`shadow ${edge ? copies || edge : id}`, it, null, { tint: Boolean(edge) && copies, leaf, dark: true }), made = surfaceOf(wgsl, `island shadow ${id || key}`, program, valuesOf(it), mapsOf(it, program, source));
    // As in three.js, solid things throw it with their far sides, so that they do not darken themselves.
    made.material.cull = sheet ? CULLFACE_NONE : CULLFACE_FRONT; made.material.update(); return made;
  }

  return {
    ...store, moment,
    /** `copies` says that it has many places, `placed` that it has numbers of its own instead, `known` which names the code has for some textures, and `id` is for what is not known by `idOf`. */
    of: (source, geometry, options = {}) => store.of(source, () => make(source, geometry, options)).material,
    /** What throws a shadow needs no look, but the shape that the surface gives it: round edges, and the wind in leaves and grass. So many share one. */
    casterOf(source, geometry, copies = false) {
      const sheet = source.side !== THREE.FrontSide, edge = edgeOf(source, geometry), bare = !source.shape && !source.positionNode && !edge, key = edge ? `${sheet}:${copies || edge}` : bare ? `${sheet}` : source;
      return (key === source ? casters : common).of(key, () => makeCaster(source, geometry, copies, { sheet, edge, bare, key })).material;
    },
    edgeOf,
    /** Hands over the numbers of this moment, before a picture is drawn. */
    refresh() { moment(); for (const all of [store, casters]) for (const { refresh } of all.values()) refresh(); },
    begin() { store.begin(); casters.begin(); },
    sweep() { store.sweep(); casters.sweep(); },
    dispose() { for (const own of [store, casters, common]) own.dispose(); },
  };
}
