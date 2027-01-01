// Pages for the tests, run from assets/pixijs: out/page.js draws with both engines, out/pixi.js is the same page with PixiJS alone, and out/app.js a whole app. The last two read the shaders of dist/, as a game does.
import { build } from '../../skills/procedural-worlds/assets/pixijs/node_modules/esbuild/lib/main.js'; import { copyFile, mkdir } from 'node:fs/promises';
import { both, engine, pages, sole } from '../../skills/procedural-worlds/assets/pixijs/build.mjs';
import { resolve } from 'node:path'; import { pageWith } from '../site/page.mjs';
const tests = import.meta.dirname, here = resolve(tests, '../../skills/procedural-worlds/assets/pixijs');
// The public page with PixiJS: `node ../../../../tests/pixijs/build.mjs site <checkout of gh-pages>` puts pixi.js beside its page.js, and the shaders that all ports read.
if (process.argv[2] === 'site') {
  const to = await pageWith({ root: process.argv[3], tests, file: 'pixi', name: 'PixiJS and PixiJS 3D', engine, own: { both, build, plugins: [sole] } });
  for (const api of ['webgpu', 'webgl']) await copyFile(`${here}/dist/code-${api}.json`, `${to}/code-${api}.json`); process.exit(0);
}
await mkdir(`${here}/out`, { recursive: true }); const alone = (from, to) => build({ ...both, entryPoints: [from], outfile: `${here}/out/${to}.js`, plugins: [sole], minify: true, metafile: true });
const [{ metafile }] = await Promise.all([alone(`${tests}/app.js`, 'app'), alone(`${here}/bake/page.js`, 'pixi'), pages()]);
for (const [from, to] of [['watch', 'pixi'], ['app', 'app']]) await copyFile(`${tests}/${from}.html`, `${here}/out/${to}.html`); for (const api of ['webgpu', 'webgl']) await copyFile(`${here}/dist/code-${api}.json`, `${here}/out/code-${api}.json`);
const by = {}; for (const [path, { bytesInOutput: n }] of Object.entries(Object.values(metafile.outputs)[0].inputs)) { const k = path.match(/node_modules\/((?:@\w+\/)?[\w.]+)/)?.[1] ?? 'ours'; by[k] = (by[k] ?? 0) + n; } console.log('app.js', JSON.stringify(by));
