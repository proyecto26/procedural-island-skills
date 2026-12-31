// A BatchedMesh3D of boxes and a sun, nothing else. The address chooses: cull=gpu|cpu|off, aa=1|0, boxes, shapes, materials, shaders=1 (every material gets a program of its own), fresh=<number> (a program that no cache has), flat=1 (without light), shadow=1, bloom=1, api.
import { BatchedMesh3D, CubeGeometry, DirectionalLight, FlatMaterial, Material3D, Matrix4, RenderPassBit, SphereGeometry, View3D } from '@pixi/3d';
import { BloomEffect } from '@pixi/3d/extras';
import { Application } from 'pixi.js';

const ask = new URLSearchParams(location.search), on = (name, usual) => (ask.get(name) ?? usual) === '1';
const cull = ask.get('cull') ?? 'gpu', count = Number(ask.get('boxes') ?? 400), say = document.querySelector('#say');
const state = (window.STATE = { pictures: 0, lost: null, ready: false, errors: [] });
addEventListener('error', (e) => state.errors.push(String(e.message))); addEventListener('unhandledrejection', (e) => state.errors.push(String(e.reason)));

const app = new Application();
await app.init({ preference: ask.get('api') ?? 'webgpu', background: '#1a1a2e', resizeTo: window, antialias: on('aa', '1'), resolution: devicePixelRatio, autoDensity: true });
document.body.append(app.canvas);
const device = app.renderer.gpu?.device, start = performance.now();
if (device) { const make = device.createRenderPipeline; state.pipelines = 0; device.createRenderPipeline = (it) => { state.pipelines++; return make.call(device, it); }; }
state.api = device ? 'webgpu' : 'webgl'; state.size = `${app.canvas.width}x${app.canvas.height}`;
device?.lost.then((why) => { state.lost = { after: Math.round(performance.now() - start), pictures: state.pictures, reason: why.reason, message: why.message }; });
device?.addEventListener('uncapturederror', (e) => state.errors.push(e.error.message));

const view3d = new View3D({ autoResize: true, passes: on('bloom', '0') ? [new BloomEffect()] : [] });
app.stage.addChild(view3d);
const sun = new DirectionalLight({ intensity: 3 }); sun.castShadow = on('shadow', '0'); sun.position.set(-3, 5, 2);
const shade = (i) => ({ fragment: { material: `albedo *= ${(0.5 + i / 1000 + Number(ask.get('fresh') ?? 0) / 1e6).toFixed(7)};` } }), own = (i) => ({ name: `own${i}`, gpu: shade(i), gl: shade(i) });
const batch = new BatchedMesh3D({ size: count, cull }), kinds = Number(ask.get('shapes') ?? 1), looks = Number(ask.get('materials') ?? 1),
  shapes = Array.from({ length: kinds }, (_, i) => (i ? new SphereGeometry({ radius: 0.6, widthSegments: 6 + (i % 40), heightSegments: 4 + (i % 25) }) : new CubeGeometry())),
  materials = Array.from({ length: looks }, (_, i) => new (on('flat', '0') ? FlatMaterial : Material3D)({ baseColor: 0xdd4444 + i * 1571, extraBits: on('shaders', '0') ? [own(i)] : [] })), side = Math.ceil(Math.sqrt(count));
for (let i = 0; i < count; i++) {
  const group = Math.floor((i * kinds * looks) / count); // Copies of one shape and material lie together, so each pair is one draw.
  batch.setGeometryAt(i, shapes[group % kinds]); batch.setMaterialAt(i, materials[Math.floor(group / kinds)]); batch.setPassesAt(i, RenderPassBit.OPAQUE | RenderPassBit.SHADOW);
  batch.setMatrixAt(i, new Matrix4().makeTranslation((i % side - side / 2) * 2, 0, (Math.floor(i / side) - side / 2) * 2));
}
view3d.root.addChild(batch, sun); sun.lookAt(batch.position);
view3d.camera.position.set(0, 8, side + 6); view3d.camera.lookAt(batch.position);
app.ticker.add(() => {
  batch.rotation.y += 0.004; state.pictures++; state.ready = true; const now = performance.now(); state.longest = Math.round(Math.max(state.longest ?? 0, now - (state.at ?? now))); state.at = now;
  say.textContent = `${state.api}, cull ${cull}, antialias ${on('aa', '1')}, ${state.size}: ${state.lost ? `DEVICE LOST after ${state.lost.after} ms (${state.lost.reason})` : `${state.pictures} pictures`}`;
});
