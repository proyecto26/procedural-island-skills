// A small game: five coins lie on an island, and whoever walks over them has them.
import { AppBase, AppOptions, CameraComponentSystem, Color, createGraphicsDevice, Entity, FILLMODE_FILL_WINDOW, LightComponentSystem, RenderComponentSystem, RESOLUTION_AUTO, StandardMaterial } from 'playcanvas';
import { createIslands, suited } from 'procedural-islands-playcanvas';

const canvas = document.querySelector('canvas'), ask = new URLSearchParams(location.search), app = new AppBase(canvas), options = new AppOptions();
options.graphicsDevice = await createGraphicsDevice(canvas, { deviceTypes: ask.get('api') === 'webgl' ? ['webgl2'] : ['webgpu', 'webgl2'], antialias: false });
options.componentSystems = [CameraComponentSystem, LightComponentSystem, RenderComponentSystem];
app.init(options); app.setCanvasFillMode(FILLMODE_FILL_WINDOW); app.setCanvasResolution(RESOLUTION_AUTO); addEventListener('resize', () => app.resizeCanvas());
const islands = await createIslands(app, { recipe: ask.get('recipe') ?? 'village', seed: 26, quality: suited(), codes: { webgpu: 'code-webgpu.json', webgl: 'code-webgl.json' } });

const { center } = islands.world, gold = Object.assign(new StandardMaterial(), { diffuse: new Color(1, 0.78, 0.25), useMetalness: true, metalness: 1, gloss: 0.75 }), coins = []; gold.update();
for (let i = 0; coins.length < 5 && i < 4000; i++) {
  const a = i * 2.4, r = 3 + i * 0.12, x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r, y = islands.heightAt(x, z); if (y < 1 || islands.blockedAt(x, z, 0.6)) continue;
  const coin = new Entity('coin'); coin.addComponent('render', { type: 'cylinder', material: gold }); coin.setLocalScale(0.7, 0.07, 0.7); coin.setPosition(x, y + 0.8, z); coin.setEulerAngles(90, 0, 0); app.root.addChild(coin); coins.push({ x, z, coin });
}
const first = coins[0], score = document.querySelector('b'); islands.walk({ x: first.x + 5, z: first.z + 2 }, first); let have = 0;
app.on('update', (passed) => {
  islands.update(passed); const { position: p } = islands.walker;
  for (const { x, z, coin } of coins) { coin.rotate(0, passed * 115, 0); if (coin.enabled && Math.hypot(x - p.x, z - p.z) < 1) { coin.enabled = false; score.textContent = `${++have} / 5`; } }
});
app.start(); Object.assign(window, { GAME: { islands, coins, app, get have() { return have; } }, READY: true });
