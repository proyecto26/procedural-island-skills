// Materials of the engine as those of Babylon.js: a PBRMaterial with the surface of the engine in it, and a plain one for what throws a shadow.
import * as THREE from 'three/webgpu';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { ShadowDepthWrapper } from '@babylonjs/core/Materials/shadowDepthWrapper.js';
import { details, SHARED } from '@engine/render/detail.js';
import { bevelOf } from '@engine/render/surfaces.js';
import { LIVE } from '@ports/codes.js';
import { createStore } from '@ports/keep.js';
import { idOf, isPlain, valueOf } from '@ports/objects.js';
import { createShade } from './shade.js';
import { createMoment, IslandSurface, programOf } from './surface.js';

const { ALPHA_LAYER_ACCUMULATE: BLEND } = Constants, LAMBERT = Constants.MATERIAL_DIFFUSE_MODEL_LAMBERT ?? 2, CounterClockWise = PBRMaterial.CounterClockWiseSideOrientation;
const isPart = ({ key }) => String(key).startsWith('surface:');
/** How wide the round edges of a part of a house are, or 0 for other things. */
const edgeOf = (source, { attributes }) => (isPart(source) && attributes.bevel ? bevelOf(source.name) : 0);
/** Whether copies may throw their shadows together with others of the same shape. */
export const sharesShadow = ({ material, geometry, userData }) => !userData.ranges && !material.positionNode && (isPart(material) ? Boolean(geometry.attributes.bevel) : !material.shape);

/**
 * `seen` tells what a surface sees of the picture: `camera`, `around` with the change of the light from around, `behind` for what is behind water, and, for the shadow map of the whole
 * island, `sun` with its texture and `sees`, the matrix of the one in use. `whole` says whether there is such a map.
 */
export function createMaterials(scene, { coder, textures, seen, whole }) {
  const engine = scene.getEngine(), wgsl = engine.isWebGPU, blocks = engine.supportsUniformBuffers, shade = createShade(wgsl, coder);
  // What throws the shadow of one surface goes with it. The few that many share stay.
  const freeCaster = (m) => { m.shadowDepthWrapper?.dispose(); m.dispose(); }, store = createStore(({ material }) => material.dispose()), casters = createStore(freeCaster), common = createStore(freeCaster);
  const programs = new Map(), programFor = (id, ...more) => { if (!programs.has(id)) programs.set(id, programOf(id, wgsl, ...more)); return programs.get(id); };
  const { camera, around } = seen, shared = (name) => [name, () => SHARED[name].value];
  const ALWAYS = {
    islandView: () => camera.matrixWorldInverse, islandLens: () => camera.projectionMatrix, sunSees: () => ({ elements: seen.sees().m }), cloudsAir: () => SHARED.uClouds.value, aroundNow: () => around.value,
    ...Object.fromEntries([...LIVE].map(([node, name]) => [name, () => node.value])), ...Object.fromEntries(['uClouds', 'uThin', 'uInside', 'uWind'].map(shared)),
  };
  const moment = blocks ? createMoment(engine, ALWAYS) : null;
  const valuesOf = (it, more) => ({ ...ALWAYS, ...Object.fromEntries(Object.entries(it?.fields ?? {}).map(([n, field]) => [n, valueOf(field)])), ...more });
  const mapsOf = (it, program) => Object.fromEntries(program.pictures.map((n) => [n, textures.of(it?.maps?.[n] ?? details()[n.toLowerCase()])]));
  const codeOf = (id, source, geometry, options) => coder.surface(id, source, geometry, { live: LIVE, ...options }, source.userData?.values);
  const cutOut = (source) => ({ albedoTexture: textures.of(source.map), transparencyMode: PBRMaterial.PBRMATERIAL_ALPHATEST, useAlphaFromAlbedoTexture: true, alphaCutOff: 0.42 });

  /** What goes into the alpha of the picture: what a thing is, for the lamps. */
  const markOf = ({ key, room }) => (key === 'leaves' ? 'alpha' : String(key).startsWith('cover') ? '0.5' : room ? '2.0 - step(0.5, ROOMOUT)' : '1.0');
  function make(source, geometry, { copies = false, known, id: given }) {
    const { key, wet = false, room } = source, plain = isPlain(source), leaf = key === 'leaves', unlit = Boolean(source.fragmentNode), blend = source.blend ?? (source.transparent || wet ? BLEND : 0);
    const id = given ?? (plain ? `plain|${copies}` : idOf(source, geometry, copies)), it = plain ? null : codeOf(id, source, geometry, { copies, known });
    const through = leaf || source.light?.()?.through, light = unlit ? null : shade(room ? 'room' : key === 'whale' ? 'whale' : through ? 'through' : 'plain');
    const program = programFor(id, it, light, { blocks, tint: copies, leaf, unlit, blend: Boolean(blend), wet, sunny: wet && whole, far: key === 'sky', shine: Boolean(source.emissiveNode), coded: Boolean(source.look), mark: markOf(source) });
    // All that can go wrong is done before there is a material.
    const values = valuesOf(it, room && shade.room(room)), maps = mapsOf(it, program), cut = leaf && cutOut(source), m = new PBRMaterial(`island ${id}`, scene);
    Object.assign(m, {
      albedoColor: Color3.White(), metallic: source.metalness ?? 0, roughness: source.roughness ?? 0.9, backFaceCulling: source.side === THREE.FrontSide, sideOrientation: CounterClockWise, unlit,
      useRadianceOcclusion: false, useHorizonOcclusion: false, useSpecularOverAlpha: false, useRadianceOverAlpha: false, transparencyMode: blend ? PBRMaterial.PBRMATERIAL_ALPHABLEND : PBRMaterial.PBRMATERIAL_OPAQUE,
      // The light from around stays the same texture for good: see daylight.js.
      checkReadyOnlyOnce: true, ...(blend && { alphaMode: blend, forceDepthWrite: wet }), ...cut,
    });
    Object.assign(m.brdf, { useEnergyConservation: false, mixIblRadianceWithIrradiance: false, baseDiffuseModel: LAMBERT, useSphericalHarmonics: false });
    new IslandSurface(m, program, values, maps, { ...seen, moment });
    return { material: m, program, leaf };
  }

  // Round edges, for all parts of houses. The sum is the one of `shapeOf` in surfaces.js. Copies bring the width of their edges in the place of their colour.
  function roundEdges(edge, copies) {
    const vec = wgsl ? 'vec3f' : 'vec3', from = wgsl ? 'vertexInputs.' : '', size = `${vec}(length(finalWorld[0].xyz), length(finalWorld[1].xyz), length(finalWorld[2].xyz))`, wide = `${vec}(${copies ? `${from}aTint.x` : edge})`;
    return { fragment: '', attributes: { aBevel: 'float32x4' }, vertex: `${wgsl ? 'let' : vec} size = ${size}; position = ${wgsl ? 'vec4f' : 'vec4'}(position.xyz - ${from}aBevel.xyz * min(${wide}, size * 0.3) / size, 1.0);` };
  }
  function makeCaster(source, geometry, copies, { sheet, edge, bare, key }) {
    const id = edge || bare ? '' : idOf(source, geometry, copies), it = edge ? roundEdges(edge, copies) : bare ? null : codeOf(id, source, geometry, { copies });
    const program = it?.vertex && programFor(`shadow ${edge ? copies || edge : id}`, it, null, { blocks, tint: copies, unlit: true, dark: true }), maps = program && mapsOf(it, program), cut = source.key === 'leaves' && cutOut(source), m = new PBRMaterial(`island shadow ${id || key}`, scene);
    // As in three.js, solid things throw it with their far sides, so that they do not darken themselves.
    Object.assign(m, { unlit: true, backFaceCulling: !sheet, cullBackFaces: false, sideOrientation: CounterClockWise, ...cut });
    // A shadow reflects nothing. Otherwise Babylon.js would hand it the light from around, in every draw.
    m._getReflectionTexture = () => null;
    if (!program) return m;
    new IslandSurface(m, program, valuesOf(it), maps, { ...seen, moment }); m.shadowDepthWrapper = new ShadowDepthWrapper(m, scene, { standalone: true });
    return m;
  }

  return {
    ...store, moment,
    /** `copies` says that it has thin instances, `known` which names the code has for some textures, and `id` is for what is not known by `idOf`. Gives `material`, `program` and `leaf`. */
    of: (source, geometry, options = {}) => store.of(source, () => make(source, geometry, options)),
    /** What throws a shadow needs no look, but the shape that the surface gives it: round edges, and the wind in leaves and grass. So many share one. */
    casterOf(source, geometry, copies = false) {
      const sheet = source.side !== THREE.FrontSide, edge = edgeOf(source, geometry), bare = !source.shape && !source.positionNode && !edge, key = edge ? `${sheet}:${copies || edge}` : bare ? `${sheet}` : source;
      return (key === source ? casters : common).of(key, () => makeCaster(source, geometry, copies, { sheet, edge, bare, key }));
    },
    edgeOf,
    begin() { store.begin(); casters.begin(); },
    sweep() { store.sweep(); casters.sweep(); },
    dispose() { for (const own of [store, casters, common, moment]) own?.dispose(); },
  };
}
