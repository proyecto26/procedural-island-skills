// whale.mjs [webgpu|webgl] [fault]: the whale is only drawn when the eye or the sun can see it. This looks round from three places, with and without that saving, and both pictures must be the same.
// `fault` takes the whale for much smaller than it is, and must be found.
import { open } from './browser.mjs';
const asked = process.argv.slice(2), api = asked.includes('webgl') ? 'webgl' : 'webgpu', fault = asked.includes('fault'), b = await open(), p = await b.newPage(), wrong = []; p.on('pageerror', (e) => wrong.push(e.message));
await p.goto(`http://localhost:5694/index.html?at=whale&api=${api}&quality=high&strict=1`); await p.waitForFunction(() => window.DONE, null, { timeout: 60000 });
const r = await p.evaluate(async (fault) => {
  const { island, spot, camera, view } = V, t = island.things.find((t) => t.o.isSkinnedMesh), own = t.sync, ball = t.o.boundingSphere, out = { looked: 0, drawn: 0, shadowOnly: 0, hidden: 0, wrong: [] }, g = document.createElement('canvas'); g.width = 300; g.height = 180; const x = g.getContext('2d', { willReadFrequently: true });
  const picture = async (all) => { t.sync = (v) => { if (fault && !all) { const { radius } = ball; ball.radius = -6; own(v, false); ball.radius = radius; } else own(v, all); }; for (let i = 0; i < 2; i++) { await new Promise(requestAnimationFrame); island.update(spot.seconds, { ...spot, passed: 0 }); APP.render(); } x.drawImage(APP.canvas, 0, 0, 300, 180); return x.getImageData(0, 0, 300, 180).data; };
  island.update(spot.seconds, { ...spot, passed: 0 }); const w = view.whale.pose, places = [[14, 3], [30, 9], [70, 25]];
  for (const [away, up] of places) for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; camera.position.set(w.x + away, w.y + up, w.z); camera.rotation.set(0, a, 0, 'YXZ'); if (k % 3 === 1) camera.rotation.x = -0.35; spot.target = { x: camera.position.x - Math.sin(a) * 20, y: 2, z: camera.position.z - Math.cos(a) * 20 }; spot.reach = 30;
    const saved = await picture(false), mesh = t.mesh; out[!mesh.visible ? 'hidden' : mesh.renderPassMask & 2 ? 'drawn' : 'shadowOnly']++; const full = await picture(true); let worst = 0, many = 0; for (let i = 0; i < full.length; i++) { const d = Math.abs(full[i] - saved[i]); if (d > worst) worst = d; if (d > 6) many++; } out.looked++; if (many > 12) out.wrong.push([away, k, worst, many]); }
  t.sync = own; return out; }, fault);
await b.close(); console.log(api, JSON.stringify(r), ...wrong); const bad = r.wrong.length || wrong.length || !r.drawn || !r.hidden; console.log(bad ? 'WRONG' : 'ok'); process.exit(bad ? 1 : 0);
