// The island as three.js draws it, to compare with: what main.js of the engine does for one moment.
import * as THREE from 'three/webgpu';
import { createRenderer } from '@engine/render/renderer.js';
import { createPipeline } from '@engine/render/pipeline.js';
import { createEnvironment, createSky } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';

export async function createThree(api, size) {
  const renderer = await createRenderer({ prefer: api, antialias: true }); renderer.shadowMap.enabled = true; renderer.domElement.id = 'three'; document.body.append(renderer.domElement);
  const got = renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl'; if (got !== api) throw new Error(`three.js draws with ${got}, not with ${api}`);
  return { renderer, async reference({ atmosphere, view, world, camera, quality, seconds, target, reach, indoors, walking }) {
    const scene = new THREE.Scene(), pipeline = createPipeline(renderer, { atmosphere, quality }), sky = createSky(atmosphere), water = createWater({ atmosphere }), sun = new THREE.DirectionalLight(atmosphere.sunColor, atmosphere.strength), distance = camera.position.distanceTo(target);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(pipeline.quality.shadow); sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 340 });
    sun.target.position.copy(target); sun.position.copy(target).addScaledVector(atmosphere.sunDirection, 160); scene.add(sky.mesh, sun, sun.target, view.root);
    const around = createEnvironment(renderer, atmosphere); scene.environment = around.texture; scene.environmentIntensity = atmosphere.ambient; if (indoors) renderer.toneMappingExposure *= 1.6;
    water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });
    pipeline.uniforms.focus.value = distance; pipeline.uniforms.blur.value = walking ? 0 : pipeline.quality.blur * THREE.MathUtils.clamp(1.4 - distance / 40, 0, 1);
    pipeline.setSize(...size); sky.update(seconds); water.update(seconds); sky.mesh.position.copy(camera.position); for (let i = 0; i < 3; i++) { pipeline.render(scene, camera, water); await new Promise(requestAnimationFrame); }
    // Once more right before the end: the canvas can only be copied until the browser has shown it.
    pipeline.render(scene, camera, water); scene.remove(view.root);
    // Draws one more frame, for speed.mjs, at another hour if there is one.
    return Object.assign((now, hour, density = 1) => { if (hour !== undefined) { atmosphere.setHour(hour); scene.environment = around.update().texture; scene.environmentIntensity = atmosphere.ambient; sun.color.copy(atmosphere.sunColor); sun.intensity = atmosphere.strength; sun.position.copy(target).addScaledVector(atmosphere.sunDirection, 160); } scene.add(view.root); sky.update(now); water.update(now); view.update(now, camera, density); pipeline.render(scene, camera, water); scene.remove(view.root); }, { quality: pipeline.quality });
  } };
}
