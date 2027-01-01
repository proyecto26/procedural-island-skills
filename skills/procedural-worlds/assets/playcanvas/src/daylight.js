// The light of the day in PlayCanvas: the sun with its shadows, and the light from all around.
import * as THREE from 'three/webgpu';
import { property, vec4 } from 'three/tsl';
import { BoundingBox, Color, Entity, math, SHADOW_PCF3_32F, SHADOWUPDATE_NONE, SHADOWUPDATE_REALTIME, SHADOWUPDATE_THISFRAME, Vec3 } from 'playcanvas';
import { createSurroundings } from '@engine/render/sky.js';
import { details } from '@engine/render/detail.js';
import { apart, createAround, LONG, REST } from '@ports/around.js';
import { createCube } from './cube.js';

/** The sun is looked up a little way out from the surface, as three.js does with its normalBias of 0.04. */
function lightOf(app, name, shadowResolution, keep) {
  const entity = keep(new Entity(name, app)); entity.addComponent('light', { type: 'directional', castShadows: true, shadowType: SHADOW_PCF3_32F, shadowResolution, shadowDistance: 1e6, shadowBias: 0, normalOffsetBias: 0.04, numCascades: 1 });
  app.root.addChild(entity); return Object.assign(entity, { box: new BoundingBox() });
}

/** All lights of an app, also those that the game has taken out of its tree for a while. */
const lightsOf = (app) => Object.values(app.systems.light.store).map(({ entity }) => entity.light);
/** Gives each lamp shadows of its own instead of a place in the one picture of all clusters. What was drawn before would go on with that picture otherwise. A sun has always had its own. */
export function leaveClusters(app) {
  app.scene.clusteredLightingEnabled = false;
  for (const light of lightsOf(app)) if (light.castShadows && light.type !== 'directional') { light.castShadows = false; light.castShadows = true; if (light.shadowUpdateMode === SHADOWUPDATE_NONE) light.shadowUpdateMode = SHADOWUPDATE_THISFRAME; }
}
/** PlayCanvas keeps in each light what that had for every camera, also when the camera is gone. */
export function forgetCamera(app, camera) { for (const { light } of lightsOf(app)) light._renderData = light._renderData.filter((one) => one.camera !== camera); }

/** One shadow map follows what is looked at. With `whole` another holds the whole island, for the shafts of light in the haze and for the sea; its light shines on nothing. `keep` takes what has to go again. */
export function createSun(app, atmosphere, whole, mapSize, keep) {
  const near = lightOf(app, 'sun', mapSize, keep), wide = whole ? lightOf(app, 'island sun', 2048, keep) : null, colour = new Color(), turn = new THREE.Quaternion(), basis = new THREE.Matrix4(), aside = new THREE.Vector3(), aloft = new THREE.Vector3(), to = new THREE.Vector3(), back = new THREE.Vector3(), { light } = near, AXES = ['x', 'y', 'z'];
  const startOf = () => new BoundingBox(new Vec3(), new Vec3(0.01, 0.01, 0.01)), first = startOf(), firstOfAll = startOf();
  /**
   * PlayCanvas takes a box in the world, and looks at it from the sun. So this one is as wide as `side` wants it from there, begins `before` metres in front of its middle and ends at least
   * `behind` after it. It is a line along one axis of the world, the one on which it is shortest as the sun sees it: a cube would begin far too early. `start` is where the things in it say they lie.
   */
  function box(entity, { x, y, z }, side, before, behind, start) {
    const { sunDirection: d } = atmosphere, { center, halfExtents } = entity.box; entity.setPosition(0, 0, 0); entity.setRotation(turn.x, turn.y, turn.z, turn.w);
    const wideOn = (k) => Math.max(Math.abs(aside[k]), Math.abs(aloft[k]), 1e-6), deepOn = (k) => (side * Math.abs(d[k])) / wideOn(k), axis = AXES.reduce((a, b) => (deepOn(b) < deepOn(a) ? b : a)), deep = deepOn(axis), on = Math.max(behind, deep * 2 - before) - deep;
    halfExtents.set(0, 0, 0); halfExtents[axis] = side / wideOn(axis); center.set(x - d.x * on, y - d.y * on, z - d.z * on); entity.light.shadowBounds = entity.box; start.center.set(x + d.x * before, y + d.y * before, z + d.z * before);
  }
  return {
    near, wide,
    /**
     * Where the shadows of each map begin, towards the sun. PlayCanvas begins a map at the first thing in it that throws a shadow, and every thing says that it lies at `first`: then it begins
     * where that of three.js does, and what is nearer to the sun has no shadow. For the map of the whole island something has to lie at `firstOfAll`.
     */
    first, firstOfAll,
    update(target, reach, radius, takes) {
      const { sunColor: c, sunDirection: d, strength } = atmosphere, side = radius * 1.3, most = Math.max(c.r, c.g, c.b, 1e-6);
      // Turned around its own direction as three.js turns it, so that the shadows have their steps in the same places.
      aside.set(d.z, 0, -d.x).normalize(); aloft.crossVectors(d, aside); turn.setFromRotationMatrix(basis.makeBasis(aside, to.copy(d), back.copy(aloft).negate()));
      // PlayCanvas makes the colour linear itself, and its dull surfaces throw back π times more than those of three.js. A strength below 1 it bends like a colour.
      colour.set(math.clamp(c.r / most, 0, 1), math.clamp(c.g / most, 0, 1), math.clamp(c.b / most, 0, 1)).gamma(); const strong = (strength * most) / Math.PI; light.color = colour; light.intensity = strong >= 1 ? strong : strong ** (1 / 2.2);
      box(near, target, reach, 140, 180, first); if (wide) { box(wide, { x: 0, y: 0, z: 0 }, side, side * 1.5, side * 1.5, firstOfAll); wide.light.shadowUpdateMode = takes ? SHADOWUPDATE_REALTIME : SHADOWUPDATE_NONE; }
    },
  };
}

/** The light from all around, which PlayCanvas takes as the atlas of the scene. */
export function createDaylight(app, { coder, atmosphere, textures, keep }) {
  const { scene, graphicsDevice: device } = app, surroundings = createSurroundings(atmosphere), around = createAround(surroundings, atmosphere), pass = coder.pass('around', vec4(surroundings.along(property('vec3', 'PLACE')).rgb, 1), {}, surroundings.values);
  const cube = createCube(device, pass, Object.fromEntries(pass.pictures.map((n) => [n, textures.of(details()[n.toLowerCase()])])), keep), { envAtlas, prefilteredCubemaps, skyboxIntensity } = scene; const level = new THREE.Color(), under = new THREE.Color(); let madeFor = null, last = null, moved = 0;
  // With six cubemaps PlayCanvas has made the atlas by itself and takes it away as soon as there is another, so it has to make it again from those.
  keep({ dispose() { if (madeFor === null) return; scene.envAtlas = null; Object.assign(scene, prefilteredCubemaps.length ? { prefilteredCubemaps } : { envAtlas }, { skyboxIntensity }); } });
  function make() {
    const { hour, ambient: strength } = atmosphere, strong = around.strong(); cube.make({ strength, level: surroundings.ground(0, level), under: surroundings.ground(1, under) }); scene.envAtlas = cube.atlas; scene.skyboxIntensity = 1; madeFor = hour; around.made(strong);
  }
  return {
    around, shader: cube.shader,
    /** Makes the light, the first time and whenever it does not fit the hour any more and it is time. `atOnce` when it has to be exact. */
    update(atOnce) {
      const { hour } = atmosphere, now = performance.now(); if (hour !== last) { last = hour; moved = now; }
      if (hour === madeFor) { around.even(); return; }
      around.follow(); if (madeFor === null || atOnce || apart(hour, madeFor) >= LONG || now - moved > REST || around.off) make();
    },
    isReady: () => madeFor !== null,
  };
}
