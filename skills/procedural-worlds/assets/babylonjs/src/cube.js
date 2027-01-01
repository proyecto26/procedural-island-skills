// The light from all around: a cube of Babylon.js into which its effects draw the sky of the engine, and which Babylon.js then filters for rough and for dull surfaces.
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import { EffectRenderer } from '@babylonjs/core/Materials/effectRenderer.js';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering.js';
import { HDRIrradianceFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrIrradianceFiltering.js';
import { effectOf, HALF, RGBA } from './picture.js';

const v = (x, y, z) => new Vector3(x, y, z);
// The sides as HDRFiltering of Babylon.js turns them, so that both agree on where everything is.
const SIDES = [[v(0, 0, -1), v(0, -1, 0), v(1, 0, 0)], [v(0, 0, 1), v(0, -1, 0), v(-1, 0, 0)], [v(1, 0, 0), v(0, 0, 1), v(0, 1, 0)], [v(1, 0, 0), v(0, 0, -1), v(0, -1, 0)], [v(1, 0, 0), v(0, -1, 0), v(0, 0, 1)], [v(-1, 0, 0), v(0, -1, 0), v(0, 0, -1)]];
/** `it` is a pass whose RESULT is the colour along PLACE. */
export function createAround(scene, it, pictures, { size = 64, looks = 1024 } = {}) {
  const engine = scene.getEngine(), wgsl = engine.isWebGPU, v3 = wgsl ? 'vec3f' : 'vec3';
  const vertex = wgsl ? 'attribute position: vec2f;\nvarying vUV: vec2f;\nvarying way: vec3f;\nuniform across: vec3f;\nuniform down: vec3f;\nuniform ahead: vec3f;\n@vertex\nfn main(input: VertexInputs) -> FragmentInputs { vertexOutputs.vUV = vertexInputs.position * 0.5 + 0.5; vertexOutputs.way = uniforms.across * vertexInputs.position.x + uniforms.down * vertexInputs.position.y + uniforms.ahead; vertexOutputs.position = vec4f(vertexInputs.position, 0.0, 1.0); }'
    : 'attribute vec2 position;\nvarying vec2 vUV;\nvarying vec3 way;\nuniform vec3 across;\nuniform vec3 down;\nuniform vec3 ahead;\nvoid main(void) { vUV = position * 0.5 + 0.5; way = across * position.x + down * position.y + ahead; gl_Position = vec4(position, 0.0, 1.0); }';
  // Below the horizon lie land and sea: `surroundings.ground` of the engine, which mixes two colours.
  const given = `PLACE = normalize(${wgsl ? 'fragmentInputs.way' : 'way'});`, end = `if (PLACE.y < 0.0) { RESULT = ${wgsl ? 'vec4f' : 'vec4'}(mix(${wgsl ? 'uniforms.' : ''}level, ${wgsl ? 'uniforms.' : ''}under, smoothstep(0.0, 0.28, -PLACE.y)), 1.0); } RESULT = ${wgsl ? 'vec4f' : 'vec4'}(RESULT.xyz * ${wgsl ? 'uniforms.' : ''}strength, 1.0);`;
  const words = wgsl ? 'varying way: vec3f;\nuniform level: vec3f;\nuniform under: vec3f;\nuniform strength: f32;' : 'varying vec3 way;\nuniform vec3 level;\nuniform vec3 under;\nuniform float strength;';
  const { wrapper, fill } = effectOf(engine, 'islandAround', it, { vertex, varyings: words, given, end, uniforms: ['across', 'down', 'ahead', 'level', 'under', 'strength'] }), renderer = new EffectRenderer(engine);
  return {
    isReady: () => wrapper.isReady(),
    /** Draws the surroundings as they are now. `ground` has the colours of what lies below the horizon. */
    async make({ strength, level, under }) {
      await wrapper.effect.whenCompiledAsync(); const target = engine.createRenderTargetCubeTexture(size, { format: RGBA, type: HALF, generateMipMaps: true, generateDepthBuffer: false, generateStencilBuffer: false, samplingMode: 3, label: 'surroundings' });
      renderer.saveStates(); renderer.setViewport();
      SIDES.forEach(([x, y, z], side) => {
        engine.bindFramebuffer(target, side, undefined, undefined, true); renderer.applyEffectWrapper(wrapper); const { effect } = wrapper; fill(size, size); effect.setVector3('across', x); effect.setVector3('down', y); effect.setVector3('ahead', z);
        effect.setFloat('strength', strength); effect.setFloat3('level', level.r, level.g, level.b); effect.setFloat3('under', under.r, under.g, under.b); for (const [n, t] of Object.entries(pictures)) effect.setTexture(`seen${n}`, t); renderer.draw(); engine.unBindFramebuffer(target, true);
      });
      engine.generateMipMapsForCubemap(target.texture); renderer.restoreStates(); engine.restoreDefaultFramebuffer(); engine.flushFramebuffer();
      const cube = new BaseTexture(scene, target.texture); cube.name = 'surroundings'; cube.isCube = true; cube.gammaSpace = false; cube.coordinatesMode = 3; cube.invertZ = true;
      // Each step is handed to the graphics card at once: what waits for the next frame of the browser would be lost with the canvas of this one.
      const dull = await new HDRIrradianceFiltering(engine, { quality: looks }).prefilter(cube); engine.flushFramebuffer(); await new HDRFiltering(engine, { quality: looks }).prefilter(cube); engine.flushFramebuffer(); dull.gammaSpace = false; cube.irradianceTexture = dull; return cube;
    },
    dispose() { wrapper.dispose(); renderer.dispose(); },
  };
}
