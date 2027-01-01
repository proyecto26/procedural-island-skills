// The light of the day in Babylon.js: the sun with its shadows, and the light from all around.
import * as THREE from 'three/webgpu';
import { property, vec4 } from 'three/tsl';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { createSurroundings } from '@engine/render/sky.js';
import { details } from '@engine/render/detail.js';
import { apart, createAround, LONG, REST } from '@ports/around.js';
import { createCube } from './cube.js';

/** A light whose shadows lie in a box that we give. Babylon.js would add a tenth on every side of it. */
function lightOf(name, scene) {
  return Object.assign(new DirectionalLight(name, new Vector3(0, -1, 0), scene), { autoUpdateExtends: false, shadowOrthoScale: 0, autoCalcShadowZBounds: false });
}

/** One shadow map follows what is looked at. With `whole` another holds the whole island, for the shafts of light in the haze and for the sea; its light shines on nothing. */
export function createSun(scene, atmosphere, whole) {
  const near = lightOf('sun', scene), wide = whole ? lightOf('wide', scene) : null; near.renderPriority = 1000;
  if (wide) Object.assign(wide, { intensity: 0, includedOnlyMeshes: [], excludeWithLayerMask: 0xffffffff });
  const box = (light, { x, y, z }, side, from, to, back) => {
    const { sunDirection: d } = atmosphere; light.direction.set(-d.x, -d.y, -d.z); light.position.set(x + d.x * back, y + d.y * back, z + d.z * back);
    Object.assign(light, { orthoLeft: -side, orthoRight: side, orthoTop: side, orthoBottom: -side, shadowMinZ: from, shadowMaxZ: to });
  };
  return {
    near, wide,
    update(target, reach, radius) {
      const { sunColor: c } = atmosphere, side = radius * 1.3; near.diffuse.set(c.r, c.g, c.b); near.specular.copyFrom(near.diffuse); near.intensity = atmosphere.strength;
      box(near, target, reach, 20, 340, 160); if (wide) box(wide, { x: 0, y: 0, z: 0 }, side, 1, side * 3, side * 1.5);
    },
    dispose() { wide?.dispose(); near.dispose(); },
  };
}

/** The light from all around, which Babylon.js takes as the environment of the scene. */
export function createDaylight(scene, { coder, atmosphere, textures }) {
  const surroundings = createSurroundings(atmosphere), around = createAround(surroundings, atmosphere), pass = coder.pass('around', vec4(surroundings.along(property('vec3', 'PLACE')).rgb, 1), {}, surroundings.values);
  const cube = createCube(scene, pass, Object.fromEntries(pass.pictures.map((n) => [n, textures.of(details()[n.toLowerCase()])])));
  let making = null, madeFor = null, gone = false, last = null, moved = 0;
  const free = (made) => { made?.irradianceTexture?.dispose(); made?.dispose(); };

  /** Babylon.js looks at all materials again when it gets another texture. So the one in use stays and takes over what is in the new one; materials only have to bind it once more. */
  function use(made) {
    const now = scene.environmentTexture; if (now?.name !== 'surroundings') { scene.environmentTexture = made; return; }
    [now._texture, made._texture] = [made._texture, now._texture]; free(made);
    for (const mesh of scene.meshes) for (const part of mesh.subMeshes ?? []) for (const wrapper of part._drawWrappers) if (wrapper) wrapper._forceRebindOnNextCall = true;
  }
  /** It is made beside the pictures, one at a time. */
  async function make() {
    const { hour, ambient: strength } = atmosphere, strong = around.strong(), made = await cube.make({ strength, level: surroundings.ground(0).clone(), under: surroundings.ground(1).clone() });
    if (gone) { free(made); return; }
    use(made); madeFor = hour; around.made(strong);
  }
  return {
    around, make,
    /** Looks whether the light still fits the hour, and gives a promise while it is made again. `atOnce` when it has to be exact. */
    update(atOnce) {
      const { hour } = atmosphere, now = performance.now(); if (hour !== last) { last = hour; moved = now; }
      if (hour === madeFor) { around.even(); return making; }
      around.follow();
      if (!making && (atOnce || apart(hour, madeFor) >= LONG || now - moved > REST || around.off)) making = make().finally(() => { making = null; });
      return making;
    },
    isReady: () => madeFor !== null && !making && cube.isReady(),
    dispose() { gone = true; free(scene.environmentTexture); scene.environmentTexture = null; cube.dispose(); },
  };
}
