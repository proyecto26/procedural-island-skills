// The public page with Babylon.js: `node ../../../../tests/babylonjs/build.mjs <checkout of gh-pages>`, run from assets/babylonjs, puts babylon.js beside its page.js. All of the page is in it as it is there, except what draws: that comes from site/. The shaders are those of the page with PixiJS.
import { readdir, readFile, writeFile } from 'node:fs/promises'; import { resolve } from 'node:path';
import { both, build, find, here, soleOf } from '../../skills/procedural-worlds/assets/babylonjs/build.mjs';
const tests = import.meta.dirname, root = resolve(process.argv[2]), code = (await readdir(root)).filter((n) => /^v\d+$/.test(n)).sort((a, b) => b.slice(1) - a.slice(1))[0], to = `${root}/${code}`, engine = resolve(here, '../engine/src');
const page = { name: 'page', setup(b) {
  // islands.js has begun with the first island long before this file is there, so both use the same one.
  b.onResolve({ filter: /^\.\/islands\.js$/ }, ({ path }) => ({ path, external: true })); b.onResolve({ filter: /^\.\/(stage|letters)\.js$/ }, ({ path }) => ({ path: `${tests}/site/${path.slice(2)}` }));
  b.onResolve({ filter: /^\.\/engine\// }, ({ path, importer }) => (importer.startsWith(`${to}/`) ? { path: path.replace('./engine', engine) } : undefined));
} };
const { metafile } = await build({ ...both, entryPoints: [`${to}/page.js`], outfile: `${to}/babylon.js`, plugins: [page, await soleOf(here, find)], minify: true, metafile: true, legalComments: 'none', banner: { js: '// The page with Babylon.js instead of three.js, made by tests/babylonjs/build.mjs of the repository. Licenses: babylon.LICENSE.txt.' } });
const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src/.test(n)); if (wrong.length) throw new Error(`does not belong in the page: ${wrong}`);
const texts = []; for (const name of ['@babylonjs/core', 'three']) { const dir = `${here}/node_modules/${name}`, { version, license } = JSON.parse(await readFile(`${dir}/package.json`)), file = (await readdir(dir)).find((n) => /^licen[sc]e/i.test(n)); texts.push(`${name} ${version}\n\n${file ? (await readFile(`${dir}/${file}`, 'utf8')).trim() : license}\n`); }
await writeFile(`${to}/babylon.LICENSE.txt`, texts.join(`\n${'-'.repeat(60)}\n\n`)); console.log(`${code}/babylon.js`, Object.values(metafile.outputs)[0].bytes, 'bytes');
