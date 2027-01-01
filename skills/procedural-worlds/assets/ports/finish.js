// What happens to the picture once the things are drawn: haze, shade in corners, light between surfaces, lamps, and the finish. These are the passes of the engine, with the numbers they
// read. How they are drawn, and into which pictures, is for each port to say.
import * as THREE from 'three/webgpu';
import { Fn, texture3D, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import { lampsInSight, PASSES } from '@engine/render/pipeline.js';
import { airUniforms } from '@engine/render/sky.js';

const EXPOSURE = 1.3;
/** A picture that stands for one that the port has: its name is what the code calls it. */
const stand = (name) => Object.assign(
  name === 'Sun' ? new THREE.Data3DTexture(new Uint8Array(32), 2, 2, 2) : new THREE.DataTexture(new Uint8Array(4), 1, 1),
  { name, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true },
);

/** `Q` is one of QUALITY in the engine. */
export function createFinish(coder, { camera, atmosphere, Q }) {
  const { sightOf, AO, MIST, BLUR, LIGHT, FINAL } = PASSES, node = (v) => uniform(v);
  const texel = node(new THREE.Vector2()), aoTexel = node(new THREE.Vector2()), lampList = Array.from({ length: Q.lamps }, () => new THREE.Vector4()), lamps = uniformArray(lampList), burning = uniform(0, 'int');
  const eyes = { inverse: node(camera.projectionMatrixInverse), camera: node(camera.matrixWorld), eye: node(camera.position), scale: node(1), strength: node(1) };
  const taken = node(1), density = node(0.00075), shafts = node(0.0008), focus = node(20), blur = node(0), exposure = node(EXPOSURE);
  const at = Object.fromEntries(['Color', 'Depth', 'Open', 'Mist', 'Far', 'Sun', 'Mark'].map((n) => [n, stand(n)])), seen = sightOf(at.Depth, eyes.inverse), air = airUniforms(atmosphere);
  const names = { ...air, ...eyes, texel, aoTexel, burning, lamps, taken, density, shafts, focus, blur, exposure };
  const make = (id, pass) => coder.pass(`pass:${id}`, pass, {}, names);
  return {
    /** The translated passes, by their names. */
    passes: {
      ao: make(`ao:${Q.ao}`, AO(Q.ao, seen, { color: at.Color, texel: aoTexel, scale: eyes.scale })),
      mist: make(`mist:${Q.mist}`, MIST(Q.mist, seen, { camera: eyes.camera, eye: eyes.eye, sun: { taken, reached: (p) => texture3D(at.Sun, p).level(0).r } })),
      across: make('across', BLUR(at.Color, at.Far, aoTexel.mul(vec2(1, 0)))),
      down: make('down', BLUR(at.Color, at.Far, aoTexel.mul(vec2(0, 1)))),
      light: make(`light:${Q.lamps}`, LIGHT(seen, air, { color: at.Color, depth: at.Depth, open: at.Open, mist: at.Mist, camera: eyes.camera, eye: eyes.eye, texel, lamps, burning, strength: eyes.strength, density, shafts, mark: at.Mark })),
      final: make('final', Fn(() => { return vec4(FINAL({ map: at.Color, mist: at.Mist, glow: null, focus, blur, texel, exposure }).rgb, 1); })()),
    },
    /** Those that a caller may turn. */
    uniforms: { density, shafts, focus, blur, exposure },
    /** The size of the picture, in real pixels. */
    size: { get width() { return 1 / texel.value.x; }, get height() { return 1 / texel.value.y; } },
    resize(width, height) { texel.value.set(1 / width, 1 / height); aoTexel.value.set(2 / width, 2 / height); },
    /** Brings the numbers to this picture. `lights` are those of the world. */
    update(target, lights, { indoors, passed, walking }) {
      const distance = camera.position.distanceTo(target);
      eyes.scale.value = camera.projectionMatrix.elements[5] / 2; eyes.strength.value = atmosphere.strength;
      focus.value = distance; blur.value = walking ? 0 : Q.blur * THREE.MathUtils.clamp(1.4 - distance / 40, 0, 1);
      // Eyes get used to the dark of a room.
      exposure.value += (EXPOSURE * (indoors ? 1.6 : 1) - exposure.value) * (1 - Math.exp(-passed * 3));
      const near = atmosphere.night > 0.05 ? lampsInSight(lights, camera, Q.lamps) : [];
      near.forEach((lamp, i) => lampList[i].fromArray(lamp)); burning.value = near.length;
    },
  };
}
