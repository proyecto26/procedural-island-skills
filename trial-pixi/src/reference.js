// The island as three.js draws it, to compare with.
import * as THREE from 'three/webgpu';
import { createRenderer } from '@engine/render/renderer.js';
import { createPipeline } from '@engine/render/pipeline.js';
import { createEnvironment, createSky } from '@engine/render/sky.js';
import { createWater } from '@engine/render/water.js';

export async function createThree(api) {
  const renderer = await createRenderer({ prefer: api, antialias: true }); renderer.shadowMap.enabled = true; renderer.domElement.id = 'three'; document.body.append(renderer.domElement);
  return { renderer, reference: (all) => reference(renderer, all) };
}
async function reference(renderer, { atmosphere, view, world, scene, camera, time, to, size, log, params }) {
  const pipeline = createPipeline(renderer, { atmosphere, quality: 'high' }), sky = createSky(atmosphere), water = createWater({ atmosphere }), sun = new THREE.DirectionalLight(atmosphere.sunColor, atmosphere.strength);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(4096); sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 20, far: 340 });
  sun.target.position.set(...to); sun.position.copy(sun.target.position).addScaledVector(atmosphere.sunDirection, 170); scene.add(sky.mesh, sun, sun.target, view.root);
  scene.environment = createEnvironment(renderer, atmosphere).texture; scene.environmentIntensity = atmosphere.ambient;
  water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale }); pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });
  pipeline.uniforms.blur.value = 0; pipeline.setSize(...size); water.update(time); sky.mesh.position.copy(camera.position); for (let i = 0; i < 3; i++) { pipeline.render(scene, camera, water); await new Promise(requestAnimationFrame); }
  if (params.has('fps')) { const n = 120, t0 = performance.now(); for (let i = 0; i < n; i++) { pipeline.render(scene, camera, water); await new Promise(requestAnimationFrame); } log('three frames', n, 'mean', ((performance.now() - t0) / n).toFixed(1), 'ms'); }
  window.SKY = sky; scene.remove(view.root);
}
