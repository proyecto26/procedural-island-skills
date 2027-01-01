// A small game: five coins lie on an island, and whoever walks over them has them.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import { createIslands, suited } from 'procedural-islands-babylon';

const canvas = document.querySelector('canvas'), ask = new URLSearchParams(location.search), webgpu = ask.get('api') !== 'webgl' && await WebGPUEngine.IsSupportedAsync;
const engine = webgpu ? new WebGPUEngine(canvas) : new Engine(canvas, false); await engine.initAsync?.();
const scene = new Scene(engine), islands = await createIslands(scene, { recipe: ask.get('recipe') ?? 'village', seed: 26, quality: suited(), codes: { webgpu: 'code-webgpu.json', webgl: 'code-webgl.json' } });

const { center } = islands.world, gold = Object.assign(new PBRMaterial('gold', scene), { albedoColor: new Color3(1, 0.58, 0.05), metallic: 1, roughness: 0.25 }), coins = [];
for (let i = 0; coins.length < 5 && i < 4000; i++) {
  const a = i * 2.4, r = 3 + i * 0.12, x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r, y = islands.heightAt(x, z); if (y < 1 || islands.blockedAt(x, z, 0.6)) continue;
  const mesh = CreateCylinder('coin', { diameter: 0.7, height: 0.07, tessellation: 32 }, scene); mesh.material = gold; mesh.receiveShadows = true; mesh.position.set(x, y + 0.8, z); mesh.rotation.x = Math.PI / 2; coins.push({ x, z, mesh });
}
const first = coins[0], score = document.querySelector('b'); islands.walk({ x: first.x + 5, z: first.z + 2 }, first); let have = 0;
function step(passed) {
  islands.update(passed); const { position: p } = islands.walker;
  for (const c of coins) { c.mesh.rotation.y += passed * 2; if (c.mesh.isEnabled() && Math.hypot(c.x - p.x, c.z - p.z) < 1) { c.mesh.setEnabled(false); score.textContent = `${++have} / 5`; } }
}
engine.runRenderLoop(() => { step(Math.min(engine.getDeltaTime() / 1000, 0.1)); scene.render(); }); addEventListener('resize', () => engine.resize());
Object.assign(window, { GAME: { islands, coins, scene, engine, get have() { return have; } }, READY: true });
