// The picture, as frame passes of a camera of PlayCanvas: shadows, the island, the water over it, and then the passes of the engine.
import { GAMMA_NONE, Layer, RenderPassForward, SORTMODE_MANUAL, TONEMAP_NONE } from 'playcanvas';
import { uniform } from 'three/tsl';
import { details } from '@engine/render/detail.js';
import { glowOf } from '@ports/glow.js';
import { behindOf, depthOf, IslandPass, targetOf } from './picture.js';

/** `passes` are those of ports/finish.js, `sun` the lights, `eye` the camera component, and `Q` is one of QUALITY in the engine. `keep` takes what has to go again. */
export function createFrame(app, { passes, camera, eye, sun, textures: pictures, Q, keep }) {
  const { graphicsDevice: device, scene } = app, { layers } = scene, samples = Q.samples || 1, made = [], gone = (dispose) => keep({ dispose });
  const layerOf = (name) => new Layer({ name, opaqueSortMode: SORTMODE_MANUAL, transparentSortMode: SORTMODE_MANUAL });
  /** What each part of the picture draws. Filled anew for every picture. What the game adds to the layers of PlayCanvas is drawn with the island. The last one only throws shadows. */
  const lists = { island: layerOf('island'), water: layerOf('island water'), whole: layerOf('island shadows') }, own = Object.values(lists), theirs = eye.layers.map((id) => layers.getLayerById(id)).filter(Boolean);
  for (const layer of own) { gone(() => layers.remove(layer)); layers.push(layer); } eye.layers = [...eye.layers, ...own.map(({ id }) => id)];
  const ids = [...theirs, lists.island, lists.water].map(({ id }) => id); sun.near.light.layers = ids; if (sun.wide) sun.wide.light.layers = [lists.whole.id];

  const Depth = keep(depthOf(device, samples)), light = targetOf(device, 'light', { depth: Depth, samples }), Color = keep(light.colorBuffer); keep(light);
  /** One after the other, in this order. */
  const then = (pass) => { made.push(pass); return keep(pass); };
  const things = (name, steps) => {
    const pass = new RenderPassForward(device, scene, eye); Object.assign(pass, { name, gammaCorrection: GAMMA_NONE, toneMapping: TONEMAP_NONE }); pass.init(light, {}); pass.setStoreColor(true); pass.depthStencilOps.resolveDepth = true;
    for (const step of steps) pass.addLayer(...step); return then(pass);
  };
  const add = (name, it, reads, options) => then(new IslandPass(device, name, it, reads, options)).picture, pass = (name, code, reads, part = 1) => add(name, passes[code], reads, { part });
  // What the game draws that one can see through comes last, over the water.
  things('island', [[lists.island, false], ...theirs.map((layer) => [layer, false]), [lists.island, true]]);
  // Water is drawn over the island, which it bends and mirrors, and everything that follows sees both.
  const Behind = add('behind', behindOf(device.isWebGPU, uniform(camera.projectionMatrix)), { Color, Depth });
  things('water', [[lists.water, false, false], [lists.water, true, false], ...theirs.map((layer) => [layer, true, false])]);

  const wide = sun.wide?.light.light, islandSeenSun = device.scope.resolve('islandSeenSun'), islandSunSees = device.scope.resolve('islandSunSees'), shadow = ({ light: { light: one } }) => one.getRenderData(null, 0).shadowMatrix;
  const Far = pass('mist', 'mist', { Depth, Detail: () => pictures.of(details().detail), ...(passes.mist.pictures.includes('Sun') && { Sun: () => { islandSunSees.setValue(shadow(sun.wide).data); return wide.shadowMap.texture; } }) }, 0.5), Open = pass('ao', 'ao', { Color, Depth }, 0.5);
  const soften = (name, map) => pass(`${name} down`, 'down', { Color: pass(`${name} across`, 'across', { Color: map, Far }, 0.5), Far }, 0.5);
  const Mist = Q.mist ? soften('mist', Far) : Far, lit = pass('lit', 'light', { Color, Depth, Open: soften('ao', Open), Mist });
  then(new IslandPass(device, 'final', passes.final, { Color: Q.bloom ? glowOf(device.isWebGPU, add, lit, { strength: 0.077, radius: 0.6, threshold: 1 }) : lit, Mist }, { target: null }));
  eye.framePasses = made; gone(() => { eye.framePasses = []; });

  return {
    lists, theirs, passes: made,
    /** Where the sun looks from: the matrix of the map of the whole island or, without one, of the near one. */
    sees: () => shadow(sun.wide ?? sun.near),
    /** Hands the water what is behind it, and the shadows of the whole island. */
    refresh() { device.scope.resolve('islandBehind').setValue(Behind); if (wide?.shadowMap) islandSeenSun.setValue(wide.shadowMap.texture); },
  };
}
