// The public page with Babylon.js: `node ../../../../tests/babylonjs/build.mjs <checkout of gh-pages>`, run from assets/babylonjs, puts babylon.js beside its page.js. The shaders are those of the page with PixiJS.
import { port } from '../../skills/procedural-worlds/assets/babylonjs/build.mjs'; import { pageWith } from '../site/page.mjs';
await pageWith({ root: process.argv[2], tests: import.meta.dirname, file: 'babylon', name: 'Babylon.js', own: await port.site() });
