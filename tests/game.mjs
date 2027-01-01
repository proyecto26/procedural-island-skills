// ENGINE=babylon|playcanvas game.mjs [webgpu|webgl]: what a game does with a package beyond drawing. A start that fails can be tried again and leaves nothing behind, whatever it fails at;
// asked for several islands it ends with the last; one that goes while it prepares makes room for the next; and what the game had set is there again. Needs `npm run serve` in the
// folder of the port. Ends with 1 if something is wrong. That of PixiJS is in pixijs/.
import { open } from '../skills/procedural-worlds/assets/ports/tools/browser.mjs';

/**
 * How each engine is asked, in the page. `host` is what an island grows in, `counts` all that an island could leave in it, `held` what is on the graphics card, `drawn` the things in sight,
 * `light` gives the game a light from around of its own and tells whether it is still whole, `trip` has the next picture fail until it is called back, and `more` are tests of this engine alone.
 */
const ENGINES = {
  babylon: { port: 5695, page() {
    const { scene, engine, box, RawCubeTexture: Cube } = window, lists = () => [scene.meshes, scene.lights, scene.cameras, scene.materials, scene.textures, scene.skeletons];
    const observers = () => [scene.onBeforeRenderObservable, scene.onNewMeshAddedObservable, scene.onMeshRemovedObservable, engine.onResizeObservable].map((on) => on.observers.filter((o) => !o.unregisterOnNextCall).length);
    return {
      host: scene, draw() { engine.beginFrame(); scene.render(); engine.endFrame(); }, drawn: () => scene.meshes.filter((m) => m.island).length, stays: () => scene.meshes.includes(box),
      counts: () => [...lists().map((list) => list.length), ...observers(), scene.useRightHandedSystem, scene.autoClear, scene.skipPointerMovePicking, scene.getActiveMeshCandidates.name, Boolean(scene.frameGraph), scene.activeCamera?.name, scene.environmentTexture?.name].join(),
      held: () => [engine.getLoadedTexturesCache().length],
      light() { const own = new Cube(scene, Array.from({ length: 6 }, () => new Uint8Array(64).fill(200)), 4); own.name = 'of the game'; scene.environmentTexture = own; return () => scene.environmentTexture === own && Boolean(own.getInternalTexture()?._hardwareTexture); },
      trip() { const watch = scene.onBeforeRenderObservable.add(() => { throw new Error('of the game'); }); return () => scene.onBeforeRenderObservable.remove(watch); }, more: async () => ({}),
    };
  } },
  playcanvas: { port: 5696, page() {
    const { app, device, box, Texture } = window, { scene } = app, layers = () => scene.layers.layerList, listening = (who) => [...who._callbacks.values()].reduce((n, all) => n + all.length, 0), drawn = () => layers().reduce((n, l) => n + l.meshInstances.length, 0);
    return {
      host: app, draw: () => app.render(), drawn, stays: () => box.parent === app.root && layers().some((l) => l.meshInstances.includes(box.render.meshInstances[0])),
      counts: () => [app.root.children.length, new Set(layers()).size, drawn() + layers().reduce((n, l) => n + l.shadowCasters.length, 0), listening(app), listening(scene), listening(device), Boolean(scene.envAtlas), scene.prefilteredCubemaps.length, scene.skyboxIntensity].join(),
      held: () => [device.buffers.size, device.textures.size ?? device.textures.length],
      light() {
        const sides = [128, 64, 32, 16, 8, 4].map((size) => new Texture(device, { cubemap: true, width: size, height: size, mipmaps: false, levels: [Array.from({ length: 6 }, () => new Uint8Array(size * size * 4).fill(200))] }));
        scene.prefilteredCubemaps = sides; return () => sides.every((one, i) => scene.prefilteredCubemaps[i] === one) && Boolean(scene.envAtlas?.device && scene.envAtlas.impl);
      },
      trip() { const watch = scene.on('precull', () => { throw new Error('of the game'); }); return () => watch.off(); },
      async more({ start, good, told, left, out: { left: wrong } }) {
        const out = { left: wrong }, { light } = app.systems; app.systems.light = undefined; out.nolight = await start(good).then(() => 'made', told); app.systems.light = light; left('no lights');
        // The graphics card refuses one, which PlayCanvas itself only tells the console. Also the second time, when PlayCanvas knows it already.
        out.refused = []; for (const [name, part] of [['pass:final', 'body'], ['around', 'body'], ['surface:stone/', 'fragment'], ['sky', 'fragment']]) {
          const codes = Object.fromEntries(Object.entries(good).map(([k, it]) => [k, k.startsWith(name) ? { ...it, [part]: `${it[part]}\nnonsense;` } : it]));
          for (let i = 0; i < 2; i++) out.refused.push(`${name} ${await start(codes).then((made) => { made.dispose(); return 'made'; }, told)}`); left(`refused ${name}`);
        }
        // Who listens in the game may fail just when something is put into the app or taken out of it, and what went wrong first is what one is told.
        for (const [who, what, name] of [[app.root, 'childinsert', 'island camera'], [app.root, 'childinsert', 'sun'], [app.root, 'childinsert', 'island sun'], [scene.layers, 'add', 'island'], [scene.layers, 'add', 'island water']]) {
          const watch = who.on(what, (one) => { if (one.name === name) throw new Error('of the game'); }), said = await start(good, 'alpine', 'high').then((made) => { made.dispose(); return 'made'; }, told); watch.off(); if (said !== 'of the game') out.left.push(`${name}: ${said}`); left(name);
        }
        // It may also throw nothing at all.
        const nothing = app.root.on('childinsert', () => { throw null; }); out.nothing = await start(good).then(() => 'made', (e) => e); nothing.off(); left('nothing');
        const watch = app.root.on('childremove', () => { throw new Error('of the game'); }); out.first = await start(good, 'nowhere').then(() => 'made', told); watch.off(); left('nowhere');
        // Lights in clusters are only given up for an island that has all its shaders.
        scene._clusteredLightingEnabled = true; for (const name of ['pass:final', 'sky', 'drift']) await start(Object.fromEntries(Object.entries(good).filter(([k]) => !k.startsWith(name)))).then(() => {}, told); out.clusters = scene.clusteredLightingEnabled; await start(good).then((made) => made.dispose());
        // The numbers that a game shares with its own shaders stay as they are, whatever they are called.
        const names = [...new Set(Object.values(good).flatMap((it) => Object.keys(it?.fields ?? {})).flatMap((n) => [n, `${n}_0`]))]; for (const n of names) device.scope.resolve(n).setValue(12345);
        const town = await start(good, 'town'); out.wind = device.scope.resolve('islandWind').getValue(); town.update(0.02); app.render(); town.dispose(); out.taken = names.filter((n) => device.scope.resolve(n).getValue() !== 12345); out.names = names.length;
        // A light of the game does not go on holding the cameras of islands that are gone.
        const lampOf = () => { const lamp = new window.Entity('lamp'); lamp.addComponent('light', { type: 'directional', castShadows: true }); app.root.addChild(lamp); return lamp; }, lamp = lampOf(), away = lampOf();
        for (let i = 0; i < 3; i++) { const made = await start(good); made.update(0.02); app.render(); app.root.removeChild(away); made.dispose(); app.root.addChild(away); } out.cameras = lamp.light.light._renderData.length + away.light.light._renderData.length;
        // One whose shadows stand still keeps them, whatever becomes of an island.
        lamp.light.shadowUpdateMode = 0; const { shadowMap } = lamp.light.light; await start({ ...good, 'pass:final': undefined }).then(() => {}, told); (await start(good)).dispose(); out.still = lamp.light.shadowUpdateMode === 0 && lamp.light.light.shadowMap === shadowMap; lamp.destroy(); away.destroy(); left('lamp');
        // The light from around is made again when the hour jumps, and then there is nothing left to make up for.
        const one = await start(good); one.hour = 22; one.update(0.02); app.render(); out.even = [...device.scope.resolve('islandAround').getValue()].map((n) => n.toFixed(3)).join(); one.dispose(); return out;
      },
    };
  } },
};

const engine = process.env.ENGINE ?? 'playcanvas', { port, page: inPage } = ENGINES[engine], apis = process.argv[2] ? [process.argv[2]] : ['webgpu', 'webgl'], browser = await open(), wrong = [];

async function play({ host, draw, drawn, stays, counts, held, light, trip, more }) {
  const { createIslands } = window, { api } = window.islands, good = await (await fetch(`code-${api}.json`)).json(), out = { api, left: [] }, told = (e) => e.message.slice(0, 60), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const without = (begins) => Object.fromEntries(Object.entries(good).filter(([name]) => !name.startsWith(begins))), start = (code, recipe = 'alpine', quality = 'low') => createIslands(host, { recipe, seed: 7, quality, codes: { [api]: code } });
  // Asked for more while one is prepared: the one it is at, and then the last.
  const first = window.islands.show('village', 9).then((w) => w.recipe, told); await wait(50);
  out.many = (await Promise.all([first, ...[['volcanic', 5], ['town', 3], ['alpine', 7]].map(([name, seed]) => window.islands.show(name, seed).then((w) => w.recipe, told))])).join();
  // Who goes on asking for pictures afterwards meets no error.
  out.stays = stays(); window.islands.dispose(); window.islands.dispose(); window.islands.update(0.02); await wait(300);
  const whole = light(), before = counts(), left = (name) => { if (counts() !== before) out.left.push(`${name}: ${before} became ${counts()}`); if (!whole()) out.left.push(`${name}: the light of the game is gone`); };
  // Once, so that the engine has what it keeps for itself.
  (await start(good)).dispose(); await wait(300); left('one'); const empty = held(); out.failed = {};
  const fails = async (name, code, recipe, back = () => {}) => { out.failed[name] = await start(code, recipe).then((made) => { made.dispose(); return 'made'; }, told); back(); await wait(300); left(name); };
  // The last ones are only missed when half of an island is there, and the petals only fly in a hard wind.
  for (const [name, recipe] of [['pass:final'], ['around'], ['clouds'], ['surface:stone/'], ['sky'], ['whale', 'town'], ['spray', 'town'], ['river'], ['drift']]) await fails(name, without(name), recipe);
  for (const name of ['pass:across', 'pass:final']) await fails(`${name} broken`, { ...good, [name]: { ...good[name], body: null } });
  await fails('a picture', good, 'alpine', trip());
  await fails('old', { ...good, format: 1 }); await fails('no file', 'no-such-file.json');
  Object.assign(out, await more({ start, good, told, left, out })); out.grows = held().map((n, i) => n - empty[i]);
  // Another island fails in the place of one that is there, which leaves none, and the next is fine. Of these only the town has rooms of brick.
  window.islands = await start(without('surface:brick:room/')); const full = drawn(), refused = await window.islands.show('town', 7).then(() => 'made', told);
  // In between there is only the sky, and the game goes on.
  out.between = [drawn() < 12, full > 100, window.islands.world].join(); for (let i = 0; i < 3; i++) { window.islands.update(0.02); draw(); await wait(20); }
  out.replaced = [refused, await window.islands.show('alpine', 9).then((w) => w.recipe, told)].join(); window.islands.dispose(); await wait(300); left('replaced');
  // Goes while it prepares, and another starts.
  window.islands = await start(good); const going = window.islands.show('town', 3).then(() => 'made', told); await wait(50); window.islands.dispose(); out.gone = await going; await wait(300); left('gone');
  window.islands = await createIslands(host, { recipe: 'alpine', seed: 7, hour: 15.5, codes: { [api]: good } }); window.islands.update(0.1); draw(); out.again = window.islands.world.recipe; out.box = stays(); return out;
}

await Promise.all(apis.map(async (api) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }), is = (what, ok) => { if (!ok) wrong.push(`${api} ${what}`); };
  // What is refused on purpose the engines also tell the console.
  page.on('pageerror', (e) => wrong.push(`${api} ${e.stack.slice(0, 300)}`)); page.on('console', (m) => { if (m.type() === 'error' && !/404|nonsense/.test(m.text())) wrong.push(`${api} ${m.text().slice(0, 300)}`); });
  await page.goto(`http://localhost:${port}/game.html?still=1&api=${api}&quality=low`); await page.waitForFunction(() => window.DONE, null, { timeout: 60000 }).catch(() => is('is not ready', false));
  const late = new Promise((r) => setTimeout(() => r({ late: true }), 240000)), got = await Promise.race([page.evaluate(`(${play})((${inPage.toString().replace(/^page/, 'function page')})())`), late]).catch((e) => ({ broke: e.message.slice(0, 400) })); console.log(api, JSON.stringify(got));
  if (got.late || got.broke) { is(got.broke ?? 'takes too long', false); return; }
  is(`it draws with ${got.api}`, got.api === api); is('several islands', got.many === 'village,alpine,alpine,alpine'); is('the things of the game', got.stays && got.box); for (const left of got.left) is(left, false);
  for (const [name, said] of Object.entries(got.failed)) is(`${name} did not fail`, said !== 'made'); is('an old file', /another version/.test(got.failed.old)); is('a failing picture', got.failed['a picture'] === 'of the game');
  is('another in its place', /brick.*,alpine$/.test(got.replaced) && got.between === 'true,true,'); is('gone meanwhile', /disposed of/.test(got.gone)); is('once more', got.again === 'alpine'); is(`grows by ${got.grows}`, got.grows.every((n) => n <= 0));
  if (engine === 'playcanvas') { is('no lights', /component system/.test(got.nolight)); for (const said of got.refused) is(said, /refused a shader/.test(said)); is(`told ${got.first}`, /No recipe/.test(got.first)); is('lights in clusters', got.clusters); is(`a light holds ${got.cameras}`, got.cameras === 0); is('shadows that stand still', got.still); is(`told ${got.nothing}`, got.nothing === null); is(`takes ${got.taken}`, got.names > 50 && !got.taken.length); is(`wind ${got.wind}`, got.wind === 1); is(`around ${got.even}`, got.even === '1.000,1.000,1.000'); }
  if (engine !== 'playcanvas') return;
  // With WebGL 2 the lights leave their clusters for an island, and one that was drawn before needs a shadow map of its own, with six sides.
  for (const lamp of ['here', 'away']) {
    await page.goto(`http://localhost:${port}/game.html?still=1&api=${api}&quality=low&lamp=${lamp}`); await page.waitForFunction(() => window.DONE, null, { timeout: 60000 }).catch(() => is(`is not ready with a lamp ${lamp}`, false));
    const [sides, stays] = await page.evaluate(() => { const { app, islands, lamp, still, box } = window; app.root.addChild(lamp); lamp.setPosition(box.getPosition().x, box.getPosition().y + 2, box.getPosition().z); for (let i = 0; i < 3; i++) { islands.update(0.02); app.render(); } return [new Set(lamp.light.light.shadowMap.renderTargets).size, Boolean(still.was) && still.was === still.light.light.shadowMap && still.light.shadowUpdateMode === 0]; });
    is(`a lamp ${lamp} has ${sides} sides`, api === 'webgpu' || sides === 6); is('a sun that stands still', stays);
  }
}));
for (const w of new Set(wrong)) console.log('WRONG', w); await browser.close(); process.exit(wrong.length ? 1 : 0);
