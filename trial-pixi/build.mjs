import { build } from 'esbuild'; import { createRequire } from 'node:module';
const here = import.meta.dirname, engine = '/Users/jdnichollsc/dev/ai/procedural-island-pixi/skills/procedural-worlds/assets/engine/src';
await build({ entryPoints: ['src/page.js'], bundle: true, format: 'esm', outfile: 'out/page.js', sourcemap: false, logLevel: 'error', target: 'es2022', nodePaths: [`${here}/node_modules`], plugins: [{ name: 'one', setup(b) {
  b.onResolve({ filter: /^@engine\// }, ({ path }) => ({ path: path.replace('@engine', engine) }));
  b.onResolve({ filter: /^three(\/|$)/ }, ({ path, pluginData }) => (pluginData ? undefined : b.resolve(path, { resolveDir: here, kind: 'import-statement', pluginData: true })));
} }] });
