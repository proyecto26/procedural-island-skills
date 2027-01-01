import { build } from 'esbuild'; import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
await rm('dist', { recursive: true, force: true }); await mkdir('dist', { recursive: true });
// Babylon.js loads the shaders it needs one by one, so they stay files of their own.
const { metafile } = await build({ entryPoints: ['src/game.js'], bundle: true, splitting: true, format: 'esm', target: 'es2022', outdir: 'dist', minify: true, metafile: true });
for (const api of ['webgpu', 'webgl']) await copyFile(`node_modules/procedural-islands-babylon/code-${api}.json`, `dist/code-${api}.json`);
await writeFile('dist/index.html', '<!doctype html><meta charset="utf-8"><title>Coins</title><style>body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh;touch-action:none}b{position:fixed;left:20px;top:16px;font:700 32px system-ui;color:#fff;text-shadow:0 1px 4px #234}</style><canvas></canvas><b>0 / 5</b><script type="module" src="game.js"></script>');
console.log(Object.keys(metafile.inputs).filter((n) => /node_modules\/three/.test(n)).length, 'files of three.js,', metafile.outputs['dist/game.js'].bytes, 'bytes to start with');
