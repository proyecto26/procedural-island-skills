// What a game does: the package alone, with a few things of its own.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { createIslands } from '@dist/babylon.js';

const params = new URLSearchParams(location.search), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); };
const canvas = Object.assign(document.createElement('canvas'), { id: 'babylon' }); document.body.append(canvas);
const engine = params.get('api') === 'webgl' ? new Engine(canvas, false) : new WebGPUEngine(canvas); await engine.initAsync?.();
const scene = new Scene(engine), from = performance.now(), islands = await createIslands(scene, { recipe: params.get('world') ?? 'village', seed: params.get('seed') ?? 26, quality: params.get('quality') ?? 'high', hour: Number(params.get('hour') ?? 15.5) }); log('ready after', Math.round(performance.now() - from), 'ms');
// A box and a ball of the game, before the first house.
const house = islands.world.buildings[0], a = house.angle + 0.5, at = (d, side) => { const x = house.x + Math.sin(a) * d + Math.cos(a) * side, z = house.z + Math.cos(a) * d - Math.sin(a) * side; return [x, islands.heightAt(x, z) + 0.6, z]; };
const box = CreateBox('box', { size: 1.2 }, scene), ball = CreateSphere('ball', { diameter: 1.2 }, scene); box.position.set(...at(9, -1.2)); ball.position.set(...at(9, 1.2)); box.receiveShadows = ball.receiveShadows = true;
box.material = Object.assign(new PBRMaterial('red', scene), { albedoColor: new Color3(0.8, 0.05, 0.03), metallic: 0, roughness: 0.5 }); ball.material = Object.assign(new StandardMaterial('blue', scene), { diffuseColor: new Color3(0.1, 0.3, 0.9) });
const [x, y, z] = at(15, 0); islands.look({ x, y: y + 2.4, z }, { x: house.x, y: house.y + 2, z: house.z });
Object.assign(window, { islands, engine, scene, box, ball, createIslands, RawCubeTexture });
if (!params.has('still')) engine.runRenderLoop(() => { const passed = Math.min(engine.getDeltaTime() / 1000, 0.1); box.rotation.y += passed; islands.update(passed); scene.render(); }); addEventListener('resize', () => engine.resize()); window.DONE = true;
