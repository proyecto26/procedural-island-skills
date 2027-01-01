// node build.mjs: makes dist/playcanvas.js, the package for games, from src/ and the engine. Its shaders are those that bake.mjs writes for the port for PixiJS 3D.
// node build.mjs pages: makes out/page.js, which draws one moment of an island with three.js and with PlayCanvas, and out/game.js, which draws with the package alone.
import { build } from 'esbuild'; import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'; import { resolve } from 'node:path';
import { soleOf } from '../sole.mjs';
export const here = import.meta.dirname, pixi = resolve(here, '../pixijs'), to = `${here}/dist`, PLACES = { '@engine': resolve(here, '../engine/src'), '@ports': resolve(here, '../ports'), '@islands': `${here}/src`, '@pixijs': pixi };
const find = (b) => b.onResolve({ filter: /^@(engine|ports|islands|pixijs)\// }, ({ path }) => ({ path: path.replace(/^@\w+/, (p) => PLACES[p]) })), both = { bundle: true, format: 'esm', logLevel: 'error', target: 'es2022', nodePaths: [`${here}/node_modules`] }, now = process.argv[1] === import.meta.filename ? process.argv[2] ?? 'all' : null;
const one = { name: 'one', setup(b) { find(b); b.onResolve({ filter: /^three(\/|$)/ }, ({ path, pluginData }) => (pluginData ? undefined : b.resolve(path, { resolveDir: here, kind: 'import-statement', pluginData: true }))); } };
const codes = (folder) => ['webgpu', 'webgl'].map((a) => copyFile(`${pixi}/dist/code-${a}.json`, `${folder}/code-${a}.json`));
/** PlayCanvas stays outside of the package, as the game brings it. */
async function pack() {
  const { version, devDependencies: d } = JSON.parse(await readFile(`${here}/package.json`)); await mkdir(to, { recursive: true });
  const { metafile } = await build({ ...both, entryPoints: [`${here}/src/playcanvas.js`], outfile: `${to}/playcanvas.js`, plugins: [await soleOf(here, find)], external: ['playcanvas'], minify: true, metafile: true, legalComments: 'none', banner: { js: `// Procedural islands ${version} for PlayCanvas. MIT. Has shapes and arithmetic of three.js in it, also MIT: see LICENSE.` } });
  const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src|node_modules\/playcanvas/.test(n)); if (wrong.length) throw new Error(`does not belong in the package: ${wrong}`);
  const own = await readFile(`${here}/LICENSE`, 'utf8'), three = await readFile(`${here}/node_modules/three/LICENSE`, 'utf8'); await writeFile(`${to}/LICENSE`, `${own.trim()}\n\n${'-'.repeat(60)}\n\nthree.js, of which playcanvas.js has the shapes and the arithmetic:\n\n${three.trim()}\n`);
  await writeFile(`${to}/package.json`, `${JSON.stringify({ name: 'procedural-islands-playcanvas', version, private: true, license: 'MIT', type: 'module', exports: { '.': './playcanvas.js', './code-webgpu.json': './code-webgpu.json', './code-webgl.json': './code-webgl.json' }, files: ['playcanvas.js', 'code-webgpu.json', 'code-webgl.json'], peerDependencies: { playcanvas: d.playcanvas } }, null, 2)}\n`);
  await Promise.all(codes(to)); console.log('dist/playcanvas.js', Object.values(metafile.outputs)[0].bytes, 'bytes from', files.length, 'files');
}
async function pages() {
  await mkdir(`${here}/out`, { recursive: true });
  await Promise.all([build({ ...both, entryPoints: [`${here}/bake/page.js`], outdir: `${here}/out`, splitting: true, plugins: [one] }), build({ ...both, entryPoints: [`${here}/bake/game.js`], outfile: `${here}/out/game.js`, plugins: [{ name: 'dist', setup(b) { b.onResolve({ filter: /^@dist\// }, () => ({ path: `${to}/playcanvas.js` })); } }] }), ...['index', 'game'].map((n) => copyFile(`${here}/bake/${n}.html`, `${here}/out/${n}.html`)), ...codes(`${here}/out`)]);
}
/** For tests/playcanvas/build.mjs. */
export { both, build, find, soleOf };
if (now && now !== 'pages') await pack(); if (now && now !== 'package') await pages();
