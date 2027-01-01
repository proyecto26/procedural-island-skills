// The light from all around: the sky of the engine in a picture of PlayCanvas, which PlayCanvas then filters for rough and for dull surfaces into its atlas.
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, drawQuadWithShader, EnvLighting, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA16F, RenderTarget, Texture, TEXTUREPROJECTION_EQUIRECT } from 'playcanvas';
import { shaderOf } from './picture.js';

/** `it` is a pass whose RESULT is the colour along PLACE, and `keep` takes what has to go again. */
export function createCube(device, it, pictures, keep, { size = 128, looks = 1024 } = {}) {
  const wgsl = device.isWebGPU, v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4', held = (n) => (wgsl ? `uniform.${n}` : n), set = (name) => (wgsl ? `let ${name}` : `float ${name}`);
  const picture = (name, width, height, mipmaps) => new Texture(device, { name, width, height, format: PIXELFORMAT_RGBA16F, projection: TEXTUREPROJECTION_EQUIRECT, mipmaps, minFilter: mipmaps ? FILTER_LINEAR_MIPMAP_LINEAR : FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: mipmaps ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE });
  const source = keep(picture('surroundings', size * 2, size, true)), atlas = keep(picture('light from around', 512, 512, false)), target = keep(new RenderTarget({ colorBuffer: source, depth: false }));
  // Where PlayCanvas looks for what lies in a direction: see `toSphericalUv` in its shaders. Below the horizon lie land and sea: `surroundings.ground` of the engine, which mixes two colours.
  const { shader, fill } = shaderOf(device, 'surroundings', it, {
    numbers: { islandLevel: 'vec3<f32>', islandUnder: 'vec3<f32>', islandStrength: 'f32' },
    given: `{ ${set('turn')} = (PIXEL.x / TARGET.x - 0.5) * 6.283185307; ${set('rise')} = (PIXEL.y / TARGET.y - 0.5) * ${wgsl ? '-' : ''}3.141592654; PLACE = normalize(${v3}(-sin(turn) * cos(rise), sin(rise), cos(turn) * cos(rise))); }`,
    end: `if (PLACE.y < 0.0) { RESULT = ${v4}(mix(${held('islandLevel')}, ${held('islandUnder')}, smoothstep(0.0, 0.28, -PLACE.y)), 1.0); } RESULT = ${v4}(RESULT.xyz * ${held('islandStrength')}, 1.0);`,
  }), give = (name, value) => device.scope.resolve(name).setValue(value);
  return {
    atlas, shader,
    /** Draws the surroundings as they are now. `level` and `under` are the colours of what lies below the horizon. */
    make({ strength, level, under }) {
      fill(size * 2, size); give('islandStrength', strength); give('islandLevel', level.toArray()); give('islandUnder', under.toArray()); for (const [n, texture] of Object.entries(pictures)) give(`islandSeen${n}`, texture);
      drawQuadWithShader(device, target, shader); EnvLighting.generateAtlas(source, { target: atlas, numReflectionSamples: looks, numAmbientSamples: looks * 2 });
    },
  };
}
