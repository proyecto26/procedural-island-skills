// Takes the package of a port apart from three.js: nothing of it is left but its shapes and its arithmetic. Used by the builds in pixijs/ and in babylonjs/.
import { createRequire } from 'node:module';
// What stands for the shader language: a thing that takes every call and gives itself back, and values that can be set and read.
const nothing = `const again = new Set(['setGroup', 'setName', 'onObjectUpdate', 'onRenderUpdate', 'onFrameUpdate']);
const make = (own) => { const it = new Proxy(Object.assign(() => {}, own), { get(t, k) { if (own && Object.hasOwn(own, k)) return t[k]; if (k === Symbol.toPrimitive) return () => 0; if (k === Symbol.iterator) return () => Array(16).fill(none).values(); if (k === 'then' || k === 'toJSON') return undefined; return own && again.has(k) ? () => it : none; }, apply: () => none, set(t, k, v) { t[k] = v; if (own) own[k] = v; return true; } }); return it; };
export const none = make(), value = make;`;
/** A plugin for esbuild. `here` is the folder of the port, with three.js in its node_modules, and `find` tells where the folders with a name are. */
export async function soleOf(here, find) {
  const core = `${here}/node_modules/three/build/three.core.js`, from = createRequire(`${here}/package.json`), names = async (path) => Object.keys(await import(path)).filter((n) => n !== 'default');
  const TSL = await names(from.resolve('three/tsl')), CORE = new Set(await names(core)), GPU = (await names(from.resolve('three/webgpu'))).filter((n) => !CORE.has(n) && n !== 'TSL');
  return { name: 'sole', setup(b) {
  find(b); b.onResolve({ filter: /^three$/ }, () => ({ path: core })); const own = (path) => ({ path, namespace: 'sole', sideEffects: false });
  b.onResolve({ filter: /^three\/(webgpu|tsl)$|^three\/addons\/tsl\// }, ({ path }) => own(path)); b.onResolve({ filter: /^nothing$/ }, () => own('nothing')); // The test page then reads the shaders that are there, and has no picture of three.js.
  b.onResolve({ filter: /^\.\/(code|reference)\.js$/ }, ({ path }) => own(path.slice(2, -3)));
  b.onLoad({ filter: /.*/, namespace: 'sole' }, ({ path }) => ({ resolveDir: here, contents: path === 'nothing' ? nothing : path === 'reference' ? 'export const createThree = () => null;' : path === 'code' ? `export { loadCodes as createCode } from '${here}/../ports/codes.js';`
    : path === 'three/tsl' ? `import { none, value } from 'nothing';\n${TSL.map((n) => `export const ${n} = ${{ uniform: '(v) => value({ value: v })', texture: '(v) => value({ value: v })', uniformArray: '(v) => value({ array: v, value: v })' }[n] ?? 'none'};`).join('\n')}`
      : path === 'three/webgpu' ? `import { none } from 'nothing';\nexport * from '${core}';\nimport { Material, MeshStandardMaterial, MeshBasicMaterial } from '${core}';
const nodes = (Of) => class extends Of { isNodeMaterial = true; colorNode = null; positionNode = null; normalNode = null; fragmentNode = null; vertexNode = null; emissiveNode = null; roughnessNode = null; outputNode = null; };
export const NodeMaterial = nodes(Material), MeshStandardNodeMaterial = nodes(MeshStandardMaterial), MeshBasicNodeMaterial = nodes(MeshBasicMaterial);
export class PhysicalLightingModel {}\n${GPU.filter((n) => !['NodeMaterial', 'MeshStandardNodeMaterial', 'MeshBasicNodeMaterial', 'PhysicalLightingModel'].includes(n)).map((n) => `export const ${n} = none;`).join('\n')}` : `export { none as bloom } from 'nothing';` }));
} };
}
