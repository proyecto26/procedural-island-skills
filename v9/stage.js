// The part of the viewer that draws, with three.js. The one for PixiJS does the same: trial-pixi/site/stage.js on the branch feat/pixi. All that is the same for both is in viewer.js.
import * as THREE from 'three/webgpu';
import { createPipeline, QUALITY } from './engine/render/pipeline.js';
import { createRenderer } from './engine/render/renderer.js';
import { createEnvironment, createSky } from './engine/render/sky.js';
import { createWater } from './engine/render/water.js';

export const engine = 'three';
/** By quality: the share of the grass that is drawn. */
const GRASS = { low: 0.35, medium: 0.7, high: 1 };

/** `prefer` asks for 'webgpu' or 'webgl'. Left out, it is whichever is faster here. `onStop` is called when the graphics card gives up, with `api: 'WebGPU'` or `'WebGL'`: this stage then never draws again. */
export async function createStage({ parent, camera, atmosphere, prefer, onStop }) {
  const renderer = await createRenderer({ prefer, onDeviceLost: onStop }).catch((cause) => { throw new Error('No graphics card can be used', { cause }); }), { gl } = renderer.backend;
  // Light is worked out in pictures that hold more than a screen can show. WebGPU can always draw into them, WebGL 2 not with every graphics card.
  if (gl && !['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some((name) => gl.getExtension(name))) throw new Error('This graphics card cannot draw into half-float pictures');
  renderer.shadowMap.enabled = true; parent.prepend(renderer.domElement);
  const scene = new THREE.Scene(), sky = createSky(atmosphere), water = createWater({ atmosphere });
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.normalBias = 0.04; scene.add(sky.mesh, sun, sun.target);
  let pipeline, exposure, environment, view = null, quality;
  return {
    renderer, scene, canvas: renderer.domElement, webgpu: renderer.backend.isWebGPUBackend === true,
    /** The most pixels for one of CSS in this quality. */
    get finest() { return QUALITY[quality].pixelRatio; },
    loop(each) { renderer.setAnimationLoop(each); },
    setQuality(name) { quality = name; pipeline?.dispose(); pipeline = createPipeline(renderer, { atmosphere, quality }); exposure = renderer.toneMappingExposure; sun.shadow.mapSize.setScalar(pipeline.quality.shadow); },
    setSize(width, height, ratio) { renderer.setPixelRatio(ratio); pipeline.setSize(width, height); },
    /** Everything reads the atmosphere, except the lights of three.js, which are set here. */
    light() {
      environment = environment?.update() ?? createEnvironment(renderer, atmosphere);
      scene.environment = environment.texture; scene.environmentIntensity = atmosphere.ambient;
      sun.color.copy(atmosphere.sunColor); sun.intensity = atmosphere.strength;
    },
    /** Shows a world and what buildWorld made of it, in the place of the last one. */
    show(world, next) { view = next; scene.add(view.root); water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); this.renew(world); },
    /** The same world again, after a change of the quality. */
    renew(world) { pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights }); },
    /** Has the graphics card make the shaders of all that is in the scene, in sight or not, side by side, and draws the first picture. */
    prepare() { return pipeline.prepare(scene, camera, water); },
    /** Puts everything where it is at a moment. */
    update({ seconds, target, distance, reach, passed, walking, indoors }) {
      // Eyes get used to the dark of a room.
      renderer.toneMappingExposure += (exposure * (indoors ? 1.6 : 1) - renderer.toneMappingExposure) * (1 - Math.exp(-passed * 3));
      // One shadow map, fitted to what the camera is looking at.
      const eye = sun.shadow.camera; sun.target.position.copy(target); sun.position.copy(target).addScaledVector(atmosphere.sunDirection, 160);
      if (eye.right !== reach) { Object.assign(eye, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 340 }); eye.updateProjectionMatrix(); }
      sky.update(seconds); water.update(seconds); view.update(seconds, camera, GRASS[quality]);
      pipeline.uniforms.focus.value = distance; pipeline.uniforms.blur.value = walking ? 0 : pipeline.quality.blur * THREE.MathUtils.clamp(1.4 - distance / 40, 0, 1);
    },
    render() { pipeline.render(scene, camera, water); },
  };
}
