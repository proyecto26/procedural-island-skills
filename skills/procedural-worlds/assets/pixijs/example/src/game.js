// A small game: five coins lie on an island, and whoever walks over them has them.
import { Application, Text } from 'pixi.js';
import { BatchedMesh3D, CubeGeometry, CylinderGeometry, Material3D, Matrix4, Mesh3D, RenderPassBit } from '@pixi/3d';
import { createIslands, suited } from 'procedural-islands-pixi';

const app = new Application(), ask = new URLSearchParams(location.search), { preference, quality } = suited();
await app.init({ width: innerWidth, height: innerHeight, preference: ask.get('api') ?? preference, antialias: true, useBackBuffer: true });
document.body.append(app.canvas); app.ticker.stop();
// The graphics card can be lost at any time, also while shaders are made, and that is for the game to handle, as only the game knows what to keep. Here the page starts again with WebGL 2, once.
app.renderer.gpu?.device.lost.then(() => { if (ask.get('api') !== 'webgl') { ask.set('api', 'webgl'); location.search = ask; } });
const islands = await createIslands(app, { recipe: ask.get('recipe') ?? 'village', seed: 26, quality, codes: { webgpu: 'code-webgpu.json', webgl: 'code-webgl.json' } });

const { center } = islands.world, gold = new Material3D({ baseColor: 0xffc93c, metallic: 1, roughness: 0.25 }), round = new CylinderGeometry({ radiusTop: 0.35, radiusBottom: 0.35, height: 0.07 }), coins = [];
for (let i = 0; coins.length < 5 && i < 4000; i++) {
  const a = i * 2.4, r = 3 + i * 0.12, x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r, y = islands.heightAt(x, z); if (y < 1 || islands.blockedAt(x, z, 0.6)) continue;
  const mesh = new Mesh3D({ geometry: round, material: gold, position: { x, y: y + 0.8, z }, castShadow: true }); mesh.rotation?.set?.(Math.PI / 2, 0, 0); islands.root.addChild(mesh); coins.push({ x, z, mesh });
}
const score = new Text({ text: '0 / 5', style: { fill: 0xffffff, fontSize: 32, fontWeight: '700', stroke: { color: 0x223344, width: 5 } } }); score.position.set(20, 16); app.stage.addChild(score);

const first = coins[0]; islands.walk({ x: first.x + 5, z: first.z + 2 }, first); let have = 0;
function step(passed) {
  islands.update(passed); const { position: p } = islands.walker;
  for (const c of coins) if (c.mesh.visible && Math.hypot(c.x - p.x, c.z - p.z) < 1) { c.mesh.visible = false; score.text = `${++have} / 5`; }
}
// For game.mjs: a batch of the game itself, with a plain material, that stands still in front of the eye. It has to stay in sight while another island is made.
const cube = new CubeGeometry(); let own = null;
function batch() {
  own?.destroy(); own = new BatchedMesh3D({ size: 9 }); const red = new Material3D({ baseColor: 0xff0000, roughness: 0.9 });
  for (let i = 0; i < 9; i++) { own.setGeometryAt(i, cube); own.setMaterialAt(i, red); own.setPassesAt(i, RenderPassBit.OPAQUE | RenderPassBit.SHADOW); own.setMatrixAt(i, new Matrix4().makeTranslation((i % 3) * 2 - 2, Math.floor(i / 3) * 2 - 2, 0)); } islands.root.addChild(own);
}
Object.assign(window, { GAME: { batch, quality, get own() { return own; }, createIslands, app, islands, coins, step, get have() { return have; } } });
if (!ask.has('still')) { let last = performance.now(); app.ticker.add(() => { const now = performance.now(); step(Math.min((now - last) / 1000, 0.1)); last = now; }); app.ticker.start(); }
window.READY = true;
