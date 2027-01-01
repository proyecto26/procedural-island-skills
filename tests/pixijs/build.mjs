// Pages for the tests, run from assets/pixijs: out/page.js draws with both engines, out/pixi.js is the same page with PixiJS alone, and out/app.js a whole app. The last two read the shaders of dist/, as a game does.
import { build } from '../../skills/procedural-worlds/assets/pixijs/node_modules/esbuild/lib/main.js'; import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { both, engine, pages, sole } from '../../skills/procedural-worlds/assets/pixijs/build.mjs';
import { resolve } from 'node:path';
const tests = import.meta.dirname, here = resolve(tests, '../../skills/procedural-worlds/assets/pixijs');
// The public page with PixiJS: `node ../../../../tests/pixijs/build.mjs site <checkout of gh-pages>` puts pixi.js and the shaders beside its page.js. All of the page is in it as it is there, except what draws: that comes from site/.
if (process.argv[2] === 'site') {
  const { readdir } = await import('node:fs/promises'), root = process.argv[3], code = (await readdir(root)).filter((n) => /^v\d+$/.test(n)).sort((a, b) => b.slice(1) - a.slice(1))[0], to = `${root}/${code}`;
  const page = { name: 'page', setup(b) {
    // islands.js has begun with the first island long before this file is there, so both use the same one.
    b.onResolve({ filter: /^\.\/islands\.js$/ }, ({ path }) => ({ path, external: true })); b.onResolve({ filter: /^\.\/(stage|letters)\.js$/ }, ({ path }) => ({ path: `${tests}/site/${path.slice(2)}` }));
    b.onResolve({ filter: /^\.\/engine\// }, ({ path, importer }) => (importer.startsWith(`${to}/`) ? { path: path.replace('./engine', engine) } : undefined));
  } };
  const { metafile } = await build({ ...both, entryPoints: [`${to}/page.js`], outfile: `${to}/pixi.js`, plugins: [page, sole], minify: true, metafile: true, legalComments: 'none', banner: { js: '// The page with PixiJS and PixiJS 3D instead of three.js, made by tests/pixijs/build.mjs of the repository. Licenses: pixi.LICENSE.txt.' } });
  const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src/.test(n)); if (wrong.length) throw new Error(`does not belong in the page: ${wrong}`);
  for (const api of ['webgpu', 'webgl']) await copyFile(`${here}/dist/code-${api}.json`, `${to}/code-${api}.json`);
  // Everything that came along keeps its license.
  const owners = [...new Set(Object.entries(Object.values(metafile.outputs)[0].inputs).filter(([, { bytesInOutput: n }]) => n).map(([f]) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean))].sort(), texts = [];
  for (const dir of owners) { const { name, version, license } = JSON.parse(await readFile(`${dir}/package.json`)), file = (await readdir(dir)).find((n) => /^licen[sc]e/i.test(n)); if (!file) console.log(`no license file: ${name} (${license})`); texts.push(`${name} ${version}\n\n${file ? (await readFile(`${dir}/${file}`, 'utf8')).trim() : license}\n`); }
  await writeFile(`${to}/pixi.LICENSE.txt`, texts.join(`\n${'-'.repeat(60)}\n\n`));
  console.log(`${code}/pixi.js`, Object.values(metafile.outputs)[0].bytes, 'bytes'); process.exit(0);
}
await mkdir(`${here}/out`, { recursive: true }); const alone = (from, to) => build({ ...both, entryPoints: [from], outfile: `${here}/out/${to}.js`, plugins: [sole], minify: true, metafile: true });
const [{ metafile }] = await Promise.all([alone(`${tests}/app.js`, 'app'), alone(`${here}/bake/page.js`, 'pixi'), pages()]);
for (const [from, to] of [['watch', 'pixi'], ['app', 'app']]) await copyFile(`${tests}/${from}.html`, `${here}/out/${to}.html`); for (const api of ['webgpu', 'webgl']) await copyFile(`${here}/dist/code-${api}.json`, `${here}/out/code-${api}.json`);
const by = {}; for (const [path, { bytesInOutput: n }] of Object.entries(Object.values(metafile.outputs)[0].inputs)) { const k = path.match(/node_modules\/((?:@\w+\/)?[\w.]+)/)?.[1] ?? 'ours'; by[k] = (by[k] ?? 0) + n; } console.log('app.js', JSON.stringify(by));
