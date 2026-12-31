import { build } from 'esbuild'; import { copyFile } from 'node:fs/promises';
const here = import.meta.dirname; await build({ entryPoints: [`${here}/main.js`], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: `${here}/../out/repro.js`, logLevel: 'error' }); await copyFile(`${here}/repro.html`, `${here}/../out/repro.html`); console.log('ok');
