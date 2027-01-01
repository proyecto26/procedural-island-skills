// node build.mjs: makes dist/pixi.js, the package for games, from src/ and the engine. Its shaders are in dist/code-<api>.json, written by bake.mjs.
// node build.mjs pages: makes out/page.js, which draws with three.js too, translates the code and compares. In the package nothing of three.js is left but its shapes and its arithmetic.
import { soleOf } from '../sole.mjs'; import { build } from 'esbuild'; import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'; import { resolve } from 'node:path';
const here = import.meta.dirname; export const engine = resolve(here, '../engine/src');
const PLACES = { '@engine': engine, '@ports': resolve(here, '../ports'), '@islands': `${here}/src`, '@bake': `${here}/bake` }, find = (b) => b.onResolve({ filter: /^@(engine|ports|islands|bake)\// }, ({ path }) => ({ path: path.replace(/^@\w+/, (p) => PLACES[p]) }));
export const both = { bundle: true, format: 'esm', sourcemap: false, logLevel: 'error', target: 'es2022', nodePaths: [`${here}/node_modules`] };
export const one = { name: 'one', setup(b) { find(b); b.onResolve({ filter: /^three(\/|$)/ }, ({ path, pluginData }) => (pluginData ? undefined : b.resolve(path, { resolveDir: here, kind: 'import-statement', pluginData: true }))); } };
export const sole = await soleOf(here, find);
const now = process.argv[1] === import.meta.filename ? process.argv[2] ?? 'package' : null, { version } = JSON.parse(await readFile(`${here}/package.json`));
export async function pages() { await mkdir(`${here}/out`, { recursive: true }); await Promise.all([build({ ...both, entryPoints: [`${here}/bake/page.js`], outfile: `${here}/out/page.js`, plugins: [one] }), copyFile(`${here}/bake/index.html`, `${here}/out/index.html`)]); }
/** PixiJS stays outside of the package, as the game brings it. */
export async function pack() {
  const to = `${here}/dist`; await mkdir(to, { recursive: true }); const { metafile } = await build({ ...both, entryPoints: [`${here}/src/pixi.js`], outfile: `${to}/pixi.js`, plugins: [sole], external: ['pixi.js', '@pixi/3d', '@pixi/3d/extras'], minify: true, metafile: true, legalComments: 'none', banner: { js: `// Procedural islands ${version} for PixiJS 3D. MIT. Has shapes and arithmetic of three.js in it, also MIT: see LICENSE.` } });
  const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src|node_modules\/(pixi\.js|@pixi)/.test(n)); if (wrong.length) throw new Error(`does not belong in the package: ${wrong}`);
  const { dependencies: d } = JSON.parse(await readFile(`${here}/package.json`)), own = await readFile(`${here}/LICENSE`, 'utf8'), three = await readFile(`${here}/node_modules/three/LICENSE`, 'utf8'); await writeFile(`${to}/LICENSE`, `${own.trim()}\n\n${'-'.repeat(60)}\n\nthree.js, of which pixi.js has the shapes and the arithmetic:\n\n${three.trim()}\n`);
  await writeFile(`${to}/package.json`, `${JSON.stringify({ name: 'procedural-islands-pixi', version, private: true, license: 'MIT', type: 'module', exports: { '.': './pixi.js', './code-webgpu.json': './code-webgpu.json', './code-webgl.json': './code-webgl.json' }, files: ['pixi.js', 'code-webgpu.json', 'code-webgl.json'], peerDependencies: { '@pixi/3d': d['@pixi/3d'], 'pixi.js': d['pixi.js'] } }, null, 2)}\n`);
  console.log('dist/pixi.js', Object.values(metafile.outputs)[0].bytes, 'bytes from', files.length, 'files');
}
if (now === 'package') await pack(); else if (now === 'pages') await pages();
