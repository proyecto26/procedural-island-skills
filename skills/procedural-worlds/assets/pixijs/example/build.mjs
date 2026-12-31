import { build } from 'esbuild'; import { copyFile, mkdir, writeFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true }); const { metafile } = await build({ entryPoints: ['src/game.js'], bundle: true, format: 'esm', target: 'es2022', outfile: 'dist/game.js', minify: true, metafile: true });
for (const api of ['webgpu', 'webgl']) await copyFile(`node_modules/procedural-islands-pixi/code-${api}.json`, `dist/code-${api}.json`);
await writeFile('dist/index.html', '<!doctype html><meta charset="utf-8"><title>Coins</title><style>body{margin:0;overflow:hidden}</style><script type="module" src="game.js"></script>');
console.log(Object.keys(metafile.inputs).filter((n) => /three/.test(n)).length, 'files of three.js,', metafile.outputs['dist/game.js'].bytes, 'bytes');
