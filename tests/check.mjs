// check.mjs [part/parts] [name ...]: the check that has to pass before an engine is offered: PixiJS 3D, or that of ENGINE=babylon or ENGINE=playcanvas. Its picture against that of three.js, each in a page of its own,
// for every case below; then the same with faults on purpose, which it has to find. A case that is missing, late or says anything wrong counts as failed. Needs `npm run serve` in the folder of the port and its pages:
// tests/pixijs/build.mjs makes those with PixiJS alone, and build.mjs of the others theirs.
import { open } from '../skills/procedural-worlds/assets/ports/tools/browser.mjs'; import { compare, tell, within } from '../skills/procedural-worlds/assets/ports/tools/compare.mjs';
import { copyFile, glob, mkdir, readFile, stat, writeFile } from 'node:fs/promises'; import { createHash } from 'node:crypto'; import { resolve } from 'node:path';
const ENGINE = process.env.ENGINE ?? 'pixi', PIXI = ENGINE === 'pixi', { folder, port } = { pixi: { folder: 'pixijs', port: 5694 }, babylon: { folder: 'babylonjs', port: 5695 }, playcanvas: { folder: 'playcanvas', port: 5696 } }[ENGINE];
process.chdir(resolve(import.meta.dirname, '../skills/procedural-worlds/assets', folder)); const out = `${process.cwd()}/out/check`, VIEWS = {
  street: 'at=street', window: 'at=window', inside: 'at=inside', far: 'at=far', shore: 'at=shore', whale: 'at=whale', land: 'at=land', blow: 'at=blow', night: 'at=street&hour=22', dusk: 'at=far&hour=18.6', 'night-inside': 'at=inside&hour=22', wind: 'at=street&wind=3', low: 'at=street&quality=low', medium: 'at=street&quality=medium',
  'low-whale': 'at=whale&quality=low', town: 'at=street&world=town&seed=7', 'town-far': 'at=far&world=town&seed=7', 'town-night': 'at=street&world=town&seed=7&hour=22', alpine: 'at=street&world=alpine&seed=7', 'alpine-far': 'at=far&world=alpine&seed=7', volcanic: 'at=street&world=volcanic&seed=7', 'volcanic-far': 'at=far&world=volcanic&seed=7', 'seed-99': 'at=street&seed=99', 'seed-1234': 'at=far&seed=1234',
  // In motion: each engine first goes through the seconds before the picture, thirty times a second.
  'leap-early': 'at=whale&lead=2&t=-1', 'leap-late': 'at=whale&lead=2&t=0.7', spout: 'at=blow&lead=2&t=0.5', splash: 'at=land&lead=2&t=0.4', door: 'at=window&door=1&lead=0.4', gust: 'at=street&wind=3&lead=2' };
/** What three.js draws, and what the port is told instead. Those with `fault` are made inside of the one for PixiJS 3D; the limits that find them are the same for all. */
const FAULTS = { shadows: ['street', 'fault=shadows'], whale: ['whale', 'fault=whale'], leaves: ['street', 'fault=leaves'], haze: ['far', 'fault=haze'], hour: ['street', 'hour=16.5'], lamps: ['night', 'fault=lamps'], late: ['whale', 't=0.15'], frozen: ['leap-late', 'fault=frozen'], spray: ['splash', 'fault=spray'], door: ['door', 'door='], thing: ['street', 'fault=thing'], beams: ['alpine', 'fault=beams'] };
/** Worlds of which many seeds are shown with the baked code, one after the other: a surface that nobody translated would stop it. */
const SEEDS = ['village', 'town', 'alpine', 'volcanic'];
const args = process.argv.slice(2), [part, parts] = /^\d+\/\d+$/.test(args[0]) ? args.shift().split('/').map(Number) : [1, 1];
const all = ['webgpu', 'webgl'].flatMap((api) => [...Object.entries(VIEWS).map(([n, q]) => ({ name: `${api}-${n}`, api, three: q, own: q })), ...Object.entries(FAULTS).filter(([, [, more]]) => PIXI || !/fault/.test(more)).map(([n, [view, more]]) => ({ name: `${api}-fault-${n}`, api, three: VIEWS[view], own: `${VIEWS[view]}&${more}`, fault: true })), ...SEEDS.map((w) => ({ name: `${api}-seeds-${w}`, api, own: `at=far&world=${w}&scan=6`, seeds: true }))]);
for (const a of args) if (!all.some((c) => c.name.includes(a))) { console.log(`no case ${a}`); process.exit(1); }
const cases = all.filter((c, i) => i % parts === part - 1 && (!args.length || args.some((a) => c.name.includes(a)))); if (!cases.length) { console.log('nothing to check'); process.exit(1); }
await mkdir(out, { recursive: true }); const b = await open(), BAD = /Invalid|validation|GL_INVALID|error|FAIL|refused|Device lost|no code for/i, QUIET = /GL Driver Message|favicon/;
// Pictures of three.js are kept for as long as nothing changes that they depend on.
const engine = `${process.cwd()}/../engine/src`, from = createHash('sha256'), sources = [...['reference', 'spots'].map((n) => `${process.cwd()}/../pixijs/bake/${n}.js`), `${process.cwd()}/bake/page.js`, `${process.cwd()}/../ports/tools/page.js`, `${process.cwd()}/package.json`]; for await (const f of glob('**/*.js', { cwd: engine })) sources.push(`${engine}/${f}`);
for (const f of sources.sort()) from.update(await readFile(f)); const version = from.digest('hex').slice(0, 12), making = new Map(); await mkdir(`${out}/three`, { recursive: true });
/** No more than five pages at a time, or the computer is so busy that the pages are late. */
let free = Number(process.env.PAGES ?? 5); const waiting = [], turn = async (work) => { if (free) free--; else await new Promise((r) => waiting.push(r)); try { return await work(); } finally { if (waiting.length) waiting.shift()(); else free++; } };
async function reference(c) {
  const kept = `${out}/three/${version}-${createHash('sha256').update(`${c.api}&${c.three}`).digest('hex').slice(0, 16)}.png`;
  if (!making.has(kept)) making.set(kept, stat(kept).catch(() => turn(() => shoot('three', c, kept)))); await making.get(kept); await copyFile(kept, `${out}/${c.name}-three.png`);
}
async function shoot(kind, { api, name, [kind]: query }, picture) {
  const p = await b.newPage({ viewport: { width: 1200, height: 1440 } }), wrong = []; let broken; const stop = new Promise((r) => { broken = r; });
  p.on('pageerror', (e) => { if (e.message === 'three.js only: the end') return; wrong.push(e.message); broken(); }); p.on('requestfailed', (r) => wrong.push(`not loaded ${r.url()}`)); p.on('console', (m) => { const t = m.text(); if (!QUIET.test(t) && (m.type() === 'error' || BAD.test(t))) wrong.push(t.slice(0, 300)); });
  // Whatever is said last counts.
  const q = new URLSearchParams(); for (const [k, v] of new URLSearchParams(query)) if (k === 'door' && !v) q.delete(k); else q.set(k, k === 't' && kind === 'own' && q.has('t') ? Number(q.get('t')) + Number(v) : v);
  try {
    await p.goto(`http://localhost:${port}/${kind === 'own' && PIXI ? 'pixi' : 'index'}.html?strict=1&api=${api}&${q}&${kind === 'three' ? 'only=three' : 'quick'}`, { waitUntil: 'commit' }); await Promise.race([stop, p.waitForFunction(() => window.DONE, null, { timeout: 60000 })]);
    if (picture && !wrong.length) await p.locator(`#${kind === 'own' ? ENGINE : kind}`).screenshot({ path: picture }); if (kind === 'own' && PIXI && api === 'webgl' && !wrong.length && !await p.evaluate(() => window.V.island.smallBuffers)) wrong.push('the small buffers are not in use');
    if (kind === 'own' && PIXI && !wrong.length && !await p.evaluate(() => window.V.island.softEdges)) wrong.push('leaves have no soft edges');
  } catch (e) { wrong.push(e.message.slice(0, 200)); }
  await p.close(); if (wrong.length) throw new Error([...new Set(wrong)].slice(0, 3).join(' | '));
}
const results = [], queue = [...cases]; await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) {
  const c = queue.shift(); let r, ok, said; if (c.seeds) try { await turn(() => shoot('own', c)); ok = true; said = '6 seeds'; } catch (e) { ok = false; said = e.message; } else try { await Promise.all([reference(c), turn(() => shoot('own', c, `${out}/${c.name}-${ENGINE}.png`))]); r = await compare(`${out}/${c.name}-three.png`, `${out}/${c.name}-${ENGINE}.png`); ok = within(r) !== Boolean(c.fault); said = tell(r); } catch (e) { ok = false; said = e.message; }
  results.push({ name: c.name, ok, said, ...r }); console.log(ok ? (c.fault ? 'found' : 'same ') : c.fault ? 'MISSED' : 'DIFFERS', c.name.padEnd(24), said);
} })); await Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]);
const files = {}; for (const f of [...(PIXI ? ['pixi.js', 'app.js'] : ['page.js']), 'code-webgpu.json', 'code-webgl.json']) files[f] = createHash('sha256').update(await readFile(`${process.cwd()}/out/${f}`)).digest('hex');
await writeFile(`${out}/result-${part}-${parts}.json`, JSON.stringify({ asked: args, files, results }, null, 1)); const bad = results.filter((r) => !r.ok).length + cases.length - results.length; console.log(`${cases.length} cases, ${bad} bad`); process.exit(bad ? 1 : 0);
