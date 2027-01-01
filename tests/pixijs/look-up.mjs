// look-up.mjs [api ...]: the same 1500 looks at the sky on foot, with three.js and with PixiJS. No part may be black in one and bright in the other, as a hole in the sky is. Serve the checkout of gh-pages first; SITE says where.
import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs';
const at = process.env.SITE ?? 'http://localhost:8791/', FINE = Number(process.env.FINE ?? 1), N = 1500, b = await open(); let bad = 0;
async function look(engine, api) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: FINE, reducedMotion: 'reduce' }); await p.goto(`${at}?quality=high&renderer=${api}${engine === 'pixi' ? '&engine=pixi&try' : ''}`); await p.waitForFunction(() => window.__READY__, null, { timeout: 60000 });
  const black = await p.evaluate(async (N) => {
    const v = window.__WORLD__; await v.idle; v.setMode('walk'); v.loop(null); const W = 80, H = 50, x = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true }), all = new Uint8Array(N * W * H); let s = 1; const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
    v.frame(60000); const { camera } = v, from = camera.position.clone(), target = from.clone();
    for (let i = 0; i < N; i++) {
      if (i % 3 === 0) await new Promise(requestAnimationFrame);
      camera.position.set(from.x + next() * 8 - 4, from.y, from.z + next() * 8 - 4); camera.rotation.set(0.35 + next() * 0.9, next() * 6.283, 0, 'YXZ'); camera.updateMatrixWorld(); camera.getWorldDirection(target).multiplyScalar(9).add(camera.position);
      v.stage.update({ seconds: 60, target: target.clone(), distance: 9, reach: 24, passed: 0.016, walking: true, indoors: false }); v.stage.render(); x.drawImage(v.canvas, 0, 0, W, H);
      const { data } = x.getImageData(0, 0, W, H); for (let k = 0; k < W * H; k++) all[i * W * H + k] = (data[k * 4] + data[k * 4 + 1] + data[k * 4 + 2]) / 3;
    } let text = ''; for (let i = 0; i < all.length; i += 30000) text += String.fromCharCode(...all.subarray(i, i + 30000)); return btoa(text);
  }, N); await p.close(); return Buffer.from(black, 'base64');
}
await Promise.all((process.argv.length > 2 ? process.argv.slice(2) : ['webgpu', 'webgl']).map(async (api) => {
  const [three, pixi] = await Promise.all([look('three', api), look('pixi', api)]), D = 4000, off = Array.from({ length: N }, (_, i) => { let n = 0; for (let k = i * D; k < (i + 1) * D; k++) if ((three[k] < 5 && pixi[k] > 90) || (pixi[k] < 5 && three[k] > 90)) n++; return n; }), wrong = off.filter((n) => n > 6).length; if (wrong) bad++;
  console.log(wrong ? 'DIFFERS' : 'same   ', api, `${wrong} of ${N} looks, most ${Math.max(...off)} of 4000 dots`);
})); await b.close(); process.exit(bad ? 1 : 0);
