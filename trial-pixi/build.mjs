// Two pages from the same source: out/page.js draws with three.js too, translates the code and compares; out/pixi.js has PixiJS only and reads
// the code that bake.mjs wrote. There nothing of three.js is left but its shapes and its arithmetic.
import { build } from 'esbuild'; import { writeFile } from 'node:fs/promises';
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
  find(b); const own = (path) => ({ path, namespace: 'sole', sideEffects: false });
  b.onResolve({ filter: /^three\/(webgpu|tsl)$|^three\/addons\/tsl\// }, ({ path }) => own(path)); b.onResolve({ filter: /^nothing$/ }, () => own('nothing')); b.onResolve({ filter: /^\.\/code\.js$/ }, () => ({ path: `${here}/src/code-baked.js` })); b.onResolve({ filter: /^\.\/reference\.js$/ }, () => own('reference'));
  b.onLoad({ filter: /.*/, namespace: 'sole' }, ({ path }) => ({ resolveDir: here, contents: path === 'nothing' ? nothing : path === 'reference' ? 'export const createThree = () => null;'
    : path === 'three/tsl' ? `import { none, value } from 'nothing';\n${TSL.map((n) => `export const ${n} = ${{ uniform: '(v) => value({ value: v })', texture: '(v) => value({ value: v })', uniformArray: '(v) => value({ array: v, value: v })' }[n] ?? 'none'};`).join('\n')}`
      : path === 'three/webgpu' ? `import { none } from 'nothing';\nexport * from '${core}';\nimport { Material, MeshStandardMaterial, MeshBasicMaterial } from '${core}';
const nodes = (Of) => class extends Of { isNodeMaterial = true; colorNode = null; positionNode = null; normalNode = null; fragmentNode = null; vertexNode = null; emissiveNode = null; roughnessNode = null; outputNode = null; };
export const NodeMaterial = nodes(Material), MeshStandardNodeMaterial = nodes(MeshStandardMaterial), MeshBasicNodeMaterial = nodes(MeshBasicMaterial);
export class PhysicalLightingModel {}\n${GPU.filter((n) => !['NodeMaterial', 'MeshStandardNodeMaterial', 'MeshBasicNodeMaterial', 'PhysicalLightingModel'].includes(n)).map((n) => `export const ${n} = none;`).join('\n')}` : `export { none as bloom } from 'nothing';` }));
} };
const pages = process.argv[2] === 'sole' ? [] : [build({ ...both, entryPoints: [`${here}/src/page.js`], outfile: `${here}/out/page.js`, plugins: [one] })];
const [, { metafile }] = [await Promise.all(pages), await build({ ...both, entryPoints: [`${here}/src/page.js`], outfile: `${here}/out/pixi.js`, plugins: [sole], minify: true, metafile: true })];
await writeFile(`${here}/out/pixi.html`, '<!doctype html><meta charset="utf-8"><title>PixiJS 3D trial</title><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#222}canvas{display:block}</style><script type="module" src="pixi.js"></script>\n');
const by = {}; for (const [path, { bytesInOutput: n }] of Object.entries(Object.values(metafile.outputs)[0].inputs)) { const k = path.match(/node_modules\/((?:@\w+\/)?[\w.]+)/)?.[1] ?? 'ours'; by[k] = (by[k] ?? 0) + n; } console.log('pixi.js', JSON.stringify(by));
