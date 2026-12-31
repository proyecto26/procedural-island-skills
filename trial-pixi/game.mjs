// game.mjs <folder>: plays the small game made with the package, in both APIs: the walker goes to a coin and has it. Ends with 1 if not.
import { createServer } from 'node:http'; import { readFile, writeFile } from 'node:fs/promises'; import { open } from './browser.mjs';
const dir = process.argv[2], TYPE = { html: 'text/html', js: 'text/javascript', json: 'application/json' }, server = createServer(async (q, a) => { const n = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html'; try { if (!/^[\w-]+\.\w+$/.test(n)) throw 0; const f = await readFile(`${dir}/dist/${n}`); a.writeHead(200, { 'content-type': TYPE[n.split('.').pop()] }); a.end(f); } catch { a.writeHead(n === 'favicon.ico' ? 204 : 404); a.end(); } }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r)); const b = await open(), wrong = [];
for (const api of ['webgpu', 'webgl']) {
  const p = await b.newPage({ viewport: { width: 1200, height: 720 } }); p.on('pageerror', (e) => wrong.push(`${api} ${e.stack.slice(0, 400)}`)); p.on('console', (m) => (m.type() === 'error' || /Invalid|no code/.test(m.text())) && wrong.push(`${api} ${m.text().slice(0, 300)}`));
  await p.goto(`http://127.0.0.1:${server.address().port}/?still=1&api=${api}`); await p.waitForFunction(() => window.READY, null, { timeout: 90000 }).catch(() => wrong.push(`${api} not ready`)); if (wrong.length) break;
  // Read from the canvas itself: a picture of the page waits for the browser, which can take long on a busy computer.
  const shot = async (path) => writeFile(path, Buffer.from(await p.evaluate(() => { GAME.app.render(); return GAME.app.canvas.toDataURL('image/png').split(',')[1]; }), 'base64'));
  const go = (s) => p.evaluate((n) => { for (let t = 0; t < n; t += 0.05) GAME.step(0.05); GAME.app.render(); GAME.app.render(); }, s); await go(0.5); await shot(`out/game-${api}-1.png`); const before = await p.evaluate(() => ({ api: GAME.islands.api, have: GAME.have, coins: GAME.coins.length }));
  await p.keyboard.down('KeyW'); await go(2.5); await p.keyboard.up('KeyW'); const have = await p.evaluate(() => GAME.have); await shot(`out/game-${api}-2.png`);
  await p.evaluate(async () => { const { islands } = GAME; islands.walker.leave(); await islands.show('alpine', 7); islands.hour = 21; }); await p.evaluate(() => { const { islands, app } = GAME; islands.update(0.1); app.render(); }); const after = await p.evaluate(() => GAME.islands.world.recipe);
  const second = await p.evaluate(() => GAME.createIslands(GAME.app, { codes: { webgpu: 'code-webgpu.json', webgl: 'code-webgl.json' } }).then(() => 'made', (e) => e.message)); if (second === 'made') wrong.push(`${api} a second island on one renderer was not refused`); else console.log(api, 'a second one:', second);
  if (before.api !== api || before.have !== 0 || before.coins !== 5 || have < 1 || after !== 'alpine') wrong.push(`${api} ${JSON.stringify({ before, have, after })}`); console.log(api, JSON.stringify(before), 'coins after a walk:', have, 'then', after); await p.close();
}
for (const w of wrong) console.log('WRONG', w); await b.close(); server.close(); process.exit(wrong.length ? 1 : 0);
