// node build.mjs: makes dist/playcanvas.js, the package for games, from src/ and the engine, and the pages for tests in out/. `node build.mjs package` and `node build.mjs pages` make one of them.
import { portOf } from '../ports/tools/build.mjs';
export const port = portOf({ here: import.meta.dirname, own: 'playcanvas', called: 'PlayCanvas', peer: 'playcanvas' });
if (process.argv[1] === import.meta.filename) { const what = process.argv[2]; if (what !== 'pages') await port.pack(); if (what !== 'package') await port.pages(); }
