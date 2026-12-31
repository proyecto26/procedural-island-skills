// Two pages from the same source: out/page.js draws with three.js too, translates the code and compares; out/pixi.js has PixiJS only and reads
// the code that bake.mjs wrote. There nothing of three.js is left but its shapes and its arithmetic.
import { build } from 'esbuild'; import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
const here = import.meta.dirname, engine = new URL('../skills/procedural-worlds/assets/engine/src', import.meta.url).pathname, core = `${here}/node_modules/three/build/three.core.js`;
const find = (b) => b.onResolve({ filter: /^@engine\// }, ({ path }) => ({ path: path.replace('@engine', engine) }));
const both = { bundle: true, format: 'esm', sourcemap: false, logLevel: 'error', target: 'es2022', nodePaths: [`${here}/node_modules`] };
const one = { name: 'one', setup(b) { find(b); b.onResolve({ filter: /^three(\/|$)/ }, ({ path, pluginData }) => (pluginData ? undefined : b.resolve(path, { resolveDir: here, kind: 'import-statement', pluginData: true }))); } };
// What stands for the shader language: a thing that takes every call and gives itself back, and values that can be set and read.
const nothing = `const again = new Set(['setGroup', 'setName', 'onObjectUpdate', 'onRenderUpdate', 'onFrameUpdate']);
const make = (own) => { const it = new Proxy(Object.assign(() => {}, own), { get(t, k) { if (own && Object.hasOwn(own, k)) return t[k]; if (k === Symbol.toPrimitive) return () => 0; if (k === Symbol.iterator) return () => Array(16).fill(none).values(); if (k === 'then' || k === 'toJSON') return undefined; return own && again.has(k) ? () => it : none; }, apply: () => none, set(t, k, v) { t[k] = v; if (own) own[k] = v; return true; } }); return it; };
export const none = make(), value = make;`;
const names = async (from) => Object.keys(await import(from)).filter((n) => n !== 'default');
const TSL = await names('three/tsl'), CORE = new Set(await names(core)), GPU = (await names('three/webgpu')).filter((n) => !CORE.has(n) && n !== 'TSL');
const sole = { name: 'sole', setup(b) {
  find(b); b.onResolve({ filter: /^three$/ }, () => ({ path: core })); const own = (path) => ({ path, namespace: 'sole', sideEffects: false });
  b.onResolve({ filter: /^three\/(webgpu|tsl)$|^three\/addons\/tsl\// }, ({ path }) => own(path)); b.onResolve({ filter: /^nothing$/ }, () => own('nothing')); b.onResolve({ filter: /^\.\/code\.js$/ }, () => ({ path: `${here}/src/code-baked.js` })); b.onResolve({ filter: /^\.\/reference\.js$/ }, () => own('reference'));
  b.onLoad({ filter: /.*/, namespace: 'sole' }, ({ path }) => ({ resolveDir: here, contents: path === 'nothing' ? nothing : path === 'reference' ? 'export const createThree = () => null;'
    : path === 'three/tsl' ? `import { none, value } from 'nothing';\n${TSL.map((n) => `export const ${n} = ${{ uniform: '(v) => value({ value: v })', texture: '(v) => value({ value: v })', uniformArray: '(v) => value({ array: v, value: v })' }[n] ?? 'none'};`).join('\n')}`
      : path === 'three/webgpu' ? `import { none } from 'nothing';\nexport * from '${core}';\nimport { Material, MeshStandardMaterial, MeshBasicMaterial } from '${core}';
const nodes = (Of) => class extends Of { isNodeMaterial = true; colorNode = null; positionNode = null; normalNode = null; fragmentNode = null; vertexNode = null; emissiveNode = null; roughnessNode = null; outputNode = null; };
export const NodeMaterial = nodes(Material), MeshStandardNodeMaterial = nodes(MeshStandardMaterial), MeshBasicNodeMaterial = nodes(MeshBasicMaterial);
export class PhysicalLightingModel {}\n${GPU.filter((n) => !['NodeMaterial', 'MeshStandardNodeMaterial', 'MeshBasicNodeMaterial', 'PhysicalLightingModel'].includes(n)).map((n) => `export const ${n} = none;`).join('\n')}` : `export { none as bloom } from 'nothing';` }));
} };
const pages = process.argv[2] === 'sole' ? [] : [build({ ...both, entryPoints: [`${here}/src/page.js`], outfile: `${here}/out/page.js`, plugins: [one] })];
const alone = (from, to) => build({ ...both, entryPoints: [`${here}/src/${from}.js`], outfile: `${here}/out/${to}.js`, plugins: [sole], minify: true, metafile: true });
// The package for games: PixiJS stays outside, as the game brings it.
if (process.argv[2] === 'package') {
  const to = `${here}/out/package`; await mkdir(to, { recursive: true }); const { metafile } = await build({ ...both, entryPoints: [`${here}/src/pixi.js`], outfile: `${to}/pixi.js`, plugins: [sole], external: ['pixi.js', '@pixi/3d', '@pixi/3d/extras'], minify: true, metafile: true });
  const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src|node_modules\/(pixi\.js|@pixi)/.test(n)); if (wrong.length) throw new Error(`does not belong in the package: ${wrong}`);
  const { dependencies: d } = JSON.parse(await readFile(`${here}/package.json`)); for (const api of ['webgpu', 'webgl']) await copyFile(`${here}/out/code-${api}.json`, `${to}/code-${api}.json`); await copyFile(`${here}/../LICENSE`, `${to}/LICENSE`);
  await writeFile(`${to}/package.json`, `${JSON.stringify({ name: 'procedural-islands-pixi', version: '0.0.0', private: true, license: 'MIT', type: 'module', exports: { '.': './pixi.js', './code-webgpu.json': './code-webgpu.json', './code-webgl.json': './code-webgl.json' }, files: ['pixi.js', 'code-webgpu.json', 'code-webgl.json'], peerDependencies: { '@pixi/3d': d['@pixi/3d'], 'pixi.js': d['pixi.js'] } }, null, 2)}\n`);
  console.log('package', Object.values(metafile.outputs)[0].bytes, 'bytes from', files.length, 'files'); process.exit(0);
}
// The public page with PixiJS: `node build.mjs site <checkout of gh-pages>` puts pixi.js and the shaders beside its page.js. All of the page is in it as it is there, except what draws: that comes from site/.
if (process.argv[2] === 'site') {
  const { readdir } = await import('node:fs/promises'), root = process.argv[3], code = (await readdir(root)).filter((n) => /^v\d+$/.test(n)).sort((a, b) => b.slice(1) - a.slice(1))[0], to = `${root}/${code}`;
  const page = { name: 'page', setup(b) {
    // islands.js has begun with the first island long before this file is there, so both use the same one.
    b.onResolve({ filter: /^\.\/islands\.js$/ }, ({ path }) => ({ path, external: true })); b.onResolve({ filter: /^\.\/(stage|letters)\.js$/ }, ({ path }) => ({ path: `${here}/site/${path.slice(2)}` }));
    b.onResolve({ filter: /^\.\/engine\// }, ({ path, importer }) => (importer.startsWith(`${to}/`) ? { path: path.replace('./engine', engine) } : undefined));
  } };
  const { metafile } = await build({ ...both, entryPoints: [`${to}/page.js`], outfile: `${to}/pixi.js`, plugins: [page, sole], minify: true, metafile: true, legalComments: 'none', banner: { js: '// The page with PixiJS and PixiJS 3D instead of three.js, made by trial-pixi/build.mjs on the branch feat/pixi. Licenses: pixi.LICENSE.txt.' } });
  const files = Object.keys(metafile.inputs), wrong = files.filter((n) => /three\.(webgpu|tsl|module)|three\/src/.test(n)); if (wrong.length) throw new Error(`does not belong in the page: ${wrong}`);
  for (const api of ['webgpu', 'webgl']) await copyFile(`${here}/out/code-${api}.json`, `${to}/code-${api}.json`);
  // Everything that came along keeps its license.
  const owners = [...new Set(Object.entries(Object.values(metafile.outputs)[0].inputs).filter(([, { bytesInOutput: n }]) => n).map(([f]) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean))].sort(), texts = [];
  for (const dir of owners) { const { name, version, license } = JSON.parse(await readFile(`${dir}/package.json`)), file = (await readdir(dir)).find((n) => /^licen[sc]e/i.test(n)); if (!file) console.log(`no license file: ${name} (${license})`); texts.push(`${name} ${version}\n\n${file ? (await readFile(`${dir}/${file}`, 'utf8')).trim() : license}\n`); }
  await writeFile(`${to}/pixi.LICENSE.txt`, texts.join(`\n${'-'.repeat(60)}\n\n`));
  console.log(`${code}/pixi.js`, Object.values(metafile.outputs)[0].bytes, 'bytes'); process.exit(0);
}
// The lab: the same app with switches in its address, to find which part a browser cannot stand. See repro/lab.mjs.
if (process.argv[2] === 'lab') {
  const { switches } = await import('./repro/lab.mjs'); await build({ ...both, entryPoints: [`${here}/src/app.js`], outfile: `${here}/out/lab.js`, plugins: [switches, sole], minify: true });
  await writeFile(`${here}/out/lab.html`, (await readFile(`${here}/src/app.html`, 'utf8')).replace('app.js', 'lab.js')); console.log('lab ok'); process.exit(0);
}
const [{ metafile }] = await Promise.all([alone('app', 'app'), alone('page', 'pixi'), ...pages]);
for (const [from, to] of [['watch', 'pixi'], ['index', 'index'], ['app', 'app']]) await copyFile(`${here}/src/${from}.html`, `${here}/out/${to}.html`);
const by = {}; for (const [path, { bytesInOutput: n }] of Object.entries(Object.values(metafile.outputs)[0].inputs)) { const k = path.match(/node_modules\/((?:@\w+\/)?[\w.]+)/)?.[1] ?? 'ours'; by[k] = (by[k] ?? 0) + n; } console.log('app.js', JSON.stringify(by));
