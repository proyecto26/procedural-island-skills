// Builds a port that brings its engine in as a module. build.mjs in its folder says which one that is.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'; import { createRequire } from 'node:module'; import { resolve } from 'node:path';
import { soleOf } from '../../sole.mjs';

/**
 * `here` is the folder of the port, `own` its name there and in `dist`, `called` its name for people, `peer` the package of the engine, and `outside` what of it a game brings along.
 * Gives `pack`, which makes the package for games in dist/, and `pages`, which makes out/page.js, one moment of an island with three.js and with the port, and out/game.js, with the package alone.
 */
export function portOf({ here, own, called, peer, outside = [peer] }) {
  const { build } = createRequire(`${here}/package.json`)('esbuild'), pixi = resolve(here, '../pixijs'), to = `${here}/dist`, out = `${here}/out`, PLACES = { '@engine': resolve(here, '../engine/src'), '@ports': resolve(here, '../ports'), '@islands': `${here}/src`, '@pixijs': pixi };
  const find = (b) => b.onResolve({ filter: /^@(engine|ports|islands|pixijs)\// }, ({ path }) => ({ path: path.replace(/^@\w+/, (p) => PLACES[p]) })), both = { bundle: true, format: 'esm', logLevel: 'error', target: 'es2022', nodePaths: [`${here}/node_modules`] };
  const one = { name: 'one', setup(b) { find(b); b.onResolve({ filter: /^three(\/|$)/ }, ({ path, pluginData }) => (pluginData ? undefined : b.resolve(path, { resolveDir: here, kind: 'import-statement', pluginData: true }))); } };
  // The shaders are those that bake.mjs writes for the port for PixiJS 3D.
  const apis = ['webgpu', 'webgl'].map((api) => `code-${api}.json`), codes = (from, folder) => apis.map((file) => copyFile(`${from}/${file}`, `${folder}/${file}`));
  return {
    both, build, find,
    /** The engine stays outside of the package, as the game brings it. */
    async pack() {
      const { version, devDependencies } = JSON.parse(await readFile(`${here}/package.json`)), file = `${own}.js`; await mkdir(to, { recursive: true });
      const { metafile } = await build({ ...both, entryPoints: [`${here}/src/${file}`], outfile: `${to}/${file}`, plugins: [await soleOf(here, find)], external: outside, minify: true, metafile: true, legalComments: 'none', banner: { js: `// Procedural islands ${version} for ${called}. MIT. Has shapes and arithmetic of three.js in it, also MIT: see LICENSE.` } });
      const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src/.test(n) || n.includes(`node_modules/${peer}/`)); if (wrong.length) throw new Error(`does not belong in the package: ${wrong}`);
      const [mine, three] = await Promise.all([`${here}/LICENSE`, `${here}/node_modules/three/LICENSE`].map((f) => readFile(f, 'utf8'))); await writeFile(`${to}/LICENSE`, `${mine.trim()}\n\n${'-'.repeat(60)}\n\nthree.js, of which ${file} has the shapes and the arithmetic:\n\n${three.trim()}\n`);
      await writeFile(`${to}/package.json`, `${JSON.stringify({ name: `procedural-islands-${own}`, version, private: true, license: 'MIT', type: 'module', exports: { '.': `./${file}`, ...Object.fromEntries(apis.map((f) => [`./${f}`, `./${f}`])) }, files: [file, ...apis], peerDependencies: { [peer]: devDependencies[peer] } }, null, 2)}\n`);
      await Promise.all(codes(`${pixi}/dist`, to)); console.log(`dist/${file}`, Object.values(metafile.outputs)[0].bytes, 'bytes from', files.length, 'files');
    },
    async pages() {
      const dist = { name: 'dist', setup(b) { b.onResolve({ filter: /^@dist\// }, () => ({ path: `${to}/${own}.js` })); } }; await mkdir(out, { recursive: true });
      await Promise.all([build({ ...both, entryPoints: [`${here}/bake/page.js`], outdir: out, splitting: true, plugins: [one] }), build({ ...both, entryPoints: [`${here}/bake/game.js`], outfile: `${out}/game.js`, plugins: [dist] }), ...['index', 'game'].map((n) => copyFile(`${here}/bake/${n}.html`, `${out}/${n}.html`)), ...codes(to, out)]);
    },
    /** For the public page: see tests/site/page.mjs. */
    async site() { return { both, build, plugins: [await soleOf(here, find)] }; },
  };
}
