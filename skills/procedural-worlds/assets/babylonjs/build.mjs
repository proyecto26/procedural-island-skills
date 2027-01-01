// node build.mjs: makes dist/babylon.js, the package for games, from src/ and the engine, and the pages for tests in out/. `node build.mjs package` and `node build.mjs pages` make one of them.
import { portOf } from '../ports/tools/build.mjs';
export const port = portOf({ here: import.meta.dirname, own: 'babylon', called: 'Babylon.js', peer: '@babylonjs/core', outside: ['@babylonjs/core', '@babylonjs/core/*'] });
if (process.argv[1] === import.meta.filename) { const what = process.argv[2]; if (what !== 'pages') await port.pack(); if (what !== 'package') await port.pages(); }
