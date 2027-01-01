// The public page with PlayCanvas: `node ../../../../tests/playcanvas/build.mjs <checkout of gh-pages>`, run from assets/playcanvas, puts playcanvas.js beside its page.js. The shaders are those of the page with PixiJS.
import { port } from '../../skills/procedural-worlds/assets/playcanvas/build.mjs'; import { pageWith } from '../site/page.mjs';
await pageWith({ root: process.argv[2], tests: import.meta.dirname, file: 'playcanvas', name: 'PlayCanvas', own: await port.site() });
