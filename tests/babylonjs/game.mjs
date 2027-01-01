// game.mjs [webgpu|webgl]: what a game does with the package for Babylon.js beyond drawing: a start that fails can be tried again in the same scene and leaves nothing behind, asked for
// several islands it ends with the last, and one that goes while it prepares makes room for the next. Needs `npm run serve` in assets/babylonjs. Ends with 1 if something is wrong.
import { open } from '../../skills/procedural-worlds/assets/ports/tools/browser.mjs';
const apis = process.argv[2] ? [process.argv[2]] : ['webgpu', 'webgl'], browser = await open(), wrong = [];

const play = () => (async () => {
  const { createIslands, scene, engine, box } = window, api = islands.api, good = await (await fetch(`code-${api}.json`)).json(), out = {}, told = (e) => e.message.slice(0, 60);
  const counts = () => [scene.meshes, scene.lights, scene.cameras, scene.materials, scene.textures, scene.skeletons].map((list) => list.length).join(), watched = () => [scene.onBeforeRenderObservable, scene.onNewMeshAddedObservable, scene.onMeshRemovedObservable, engine.onResizeObservable].map((on) => on.observers.filter((o) => !o.unregisterOnNextCall).length).join();
  const without = (start) => Object.fromEntries(Object.entries(good).filter(([name]) => !name.startsWith(start))), start = (code, recipe = 'alpine') => createIslands(scene, { recipe, seed: 7, quality: 'low', codes: { [api]: code } });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), finds = scene.getActiveMeshCandidates, ways = () => [scene.useRightHandedSystem, scene.autoClear, scene.skipPointerMovePicking].join();
  // Asked for more while one is prepared: the one it is at, and then the last.
  const first = islands.show('village', 9).then((w) => w.recipe, told); await wait(50);
  out.many = (await Promise.all([first, ...[['volcanic', 5], ['town', 3], ['alpine', 7]].map(([name, seed]) => islands.show(name, seed).then((w) => w.recipe, told))])).join();
  out.stays = scene.meshes.includes(box); islands.dispose(); islands.dispose(); await wait(300);
  const before = counts(), eyes = watched(); out.restored = scene.getActiveMeshCandidates !== finds; out.failed = {};
  // The last ones are only missed when half of an island is there.
  out.ways = ways(); for (const [name, recipe] of [['pass:final'], ['around'], ['clouds'], ['surface:stone/'], ['sky'], ['whale', 'town'], ['spray', 'town'], ['river']]) {
    out.failed[name] = await start(without(name), recipe).then(() => 'made', told); await wait(300);
    if (counts() !== before) out.left = `${name}: ${before} became ${counts()}`; if (watched() !== eyes) out.left = `${name}: observers ${eyes} became ${watched()}`; if (scene.frameGraph || scene.environmentTexture) out.left = `${name}: frame graph or light`; if (ways() !== out.ways) out.left = `${name}: the scene is ${ways()}`;
  }
  // Another island fails in the place of one that is there, which leaves none, and the next is fine. Of these only the town has rooms of brick.
  window.islands = await start(without('surface:brick:room/')); const whole = scene.materials.length, refused = await islands.show('town', 7).then(() => 'made', told);
  // In between there is only the sky, and the game goes on.
  const mine = () => scene.meshes.filter((m) => m.island).length; out.between = [mine(), scene.materials.length < whole / 2, islands.world].join(); for (let i = 0; i < 3; i++) { islands.update(0.02); engine.beginFrame(); scene.render(); engine.endFrame(); await wait(20); }
  out.replaced = [refused, await islands.show('alpine', 9).then((w) => w.recipe, told)].join(); islands.dispose(); await wait(300);
  if (counts() !== before) out.left = `replaced: ${before} became ${counts()}`;
  out.old = await start({ ...good, format: 1 }).then(() => 'made', told); out.nofile = await start('no-such-file.json').then(() => 'made', told);
  // Goes while it prepares, and another starts.
  window.islands = await start(good); const going = islands.show('town', 3).then(() => 'made', told); await wait(50); islands.dispose(); out.gone = await going; await wait(300);
  if (counts() !== before) out.left = `gone: ${before} became ${counts()}`;
  window.islands = await createIslands(scene, { recipe: 'alpine', seed: 7, hour: 15.5, codes: { [api]: good } }); islands.update(0.1); scene.render(); out.again = islands.world.recipe; out.box = scene.meshes.includes(box); return out;
})();

await Promise.all(apis.map(async (api) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }); page.on('pageerror', (e) => wrong.push(`${api} ${e.stack.slice(0, 300)}`)); page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) wrong.push(`${api} ${m.text().slice(0, 300)}`); });
  await page.goto(`http://localhost:5695/game.html?still=1&api=${api}&quality=low`); await page.waitForFunction(() => window.DONE, null, { timeout: 60000 }).catch(() => wrong.push(`${api} not ready`));
  const late = new Promise((r) => setTimeout(() => r({ late: true }), 90000)), got = await Promise.race([page.evaluate(play), late]).catch((e) => ({ broke: e.message.slice(0, 300) })); console.log(api, JSON.stringify(got));
  const failed = Object.entries(got.failed ?? { none: 'made' }).filter(([, said]) => said === 'made');
  if (got.many !== 'village,alpine,alpine,alpine' || !got.stays || !got.box || !got.restored || got.ways !== 'false,true,false' || !/brick.*,alpine$/.test(got.replaced) || got.between !== '1,true,' || !/another version/.test(got.old) || got.left || failed.length || got.nofile === 'made' || !/disposed of/.test(got.gone) || got.again !== 'alpine') wrong.push(`${api} see above`);
}));
for (const w of new Set(wrong)) console.log('WRONG', w); await browser.close(); process.exit(wrong.length ? 1 : 0);
