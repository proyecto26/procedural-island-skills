# Procedural islands: the page

This branch is the page at **https://proyecto26.com/procedural-island-skills/**, where anyone can visit the islands of Procedural Island Skills. The skill and its engine live on the [`main`](https://github.com/proyecto26/procedural-island-skills) branch.

There is no build step. GitHub Pages serves the files as they are here:

| Files | What they do |
|---|---|
| `index.html` | The page. It loads `page.js`, or `pixi.js`, `babylon.js` or `playcanvas.js` if the address has `engine=pixi`, `engine=babylon` or `engine=playcanvas` |
| `v` and a number, such as `v2/` | Its code. Every version has a folder of its own, and the one before stays: see [Change it](#change-it) |
| `pictures/` | Photos to look at while an island grows, and the card for shared links |
| `fonts/` | The typeface [Grenze](https://github.com/Omnibus-Type/Grenze) |
| All other code at the root | For browsers that still have the page from before December 29, 2026. `page.js` there gets them the present one. Nothing else uses these files, so they can go some weeks later |

In the folder with the code:

| Files | What they do |
|---|---|
| `style.css` | The looks of the page |
| `page.js` | What the controls do, and how one island gives way to the next |
| `viewer.js` | Shows an island and moves the camera: from the air, on foot or beside the whale |
| `stage.js`, `letters.js` | What draws the island and its name with three.js |
| `pixi.js`, `code-webgpu.json`, `code-webgl.json` | The same page with PixiJS and PixiJS 3D instead of three.js, and the shaders for it. Made from the files here: see [Change it](#change-it) |
| `babylon.js`, `playcanvas.js` | The same page with Babylon.js and with PlayCanvas, with the same two files of shaders. Made in the same way |
| `cover.js` | The name of the island that stands in the sea behind it |
| `islands.js`, `worker.js` | Make islands beside the page, so that it does not stand still meanwhile. The first one is begun before three.js has arrived |
| `stick.js` | The thumb-stick for touch screens |
| `skill.js` | The window that tells how to get the skill |
| `engine/` | A copy of the engine from `main`. Do not change it here |
| `three/` | [three.js](https://threejs.org) 0.188.0, made smaller by `tools/update.mjs` |

## Run it on your computer

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. From another device, over plain http, the page draws with WebGL 2: browsers offer WebGPU only on https and on localhost. Safari 27 also runs scripts far slower over plain http, so there an island takes over half a minute.

## Addresses

`?world=alpine&seed=17&hour=21.5` opens that island at that hour. `world` is `village`, `town`, `alpine` or `volcanic`, and `seed` a whole number up to 4294967295. Add `quality=high`, `medium` or `low` to choose it yourself. Without it, the page starts with what suits the device and draws plainer pictures if they come too slowly.

The page draws with WebGPU in Chrome, Edge and browsers like them, in Safari and on iPads and iPhones, and with WebGL 2 in Firefox and wherever WebGPU is missing. Add `renderer=webgpu` or `renderer=webgl` to choose. If WebGPU fails on the way, the page starts again with `renderer=webgl` on the same island. The label under the buttons at the top tells which one is at work, and is a switch on devices that have both.

Three.js draws the page. Add `engine=pixi` to have it drawn by PixiJS, `engine=babylon` for Babylon.js or `engine=playcanvas` for PlayCanvas. Chrome and browsers built like it on computers show a switch for that, and so do all browsers on iPhones and iPads, and Safari. Elsewhere three.js draws, also for a link with another engine: on Android phones PixiJS is too slow and the others were not tried, and Firefox was not tried with any of them. To test such a device all the same, add `try` as well: `?engine=pixi&try`. On devices of Apple the other engines start with WebGL 2, as PixiJS often loses the graphics card with WebGPU there.

If another engine fails, the page starts again on the same island: first once more with the same engine, as Safari may refuse the graphics card to a page that follows another one, and then with three.js. After WebGPU it goes on with `renderer=webgl`.

The address only holds what somebody chose. Links from before, with `pixi`, `webgpu` or `webgl` alone, still work, and are written the new way when the page opens.

## Change it

- **After a new version of the engine:** `node tools/update.mjs` copies it from `main` with the three.js that it needs. It needs [pnpm](https://pnpm.io). Then take new photos.
- **After a change to the page itself:** `node tools/update.mjs --page`.
- **When islands look different:** `bash tools/photos.sh 8000` takes new photos from the page on your computer. It needs [agent-browser](https://www.npmjs.com/package/agent-browser) and `cwebp`, and runs on macOS.

- **After either of them:** `node ../../../../tests/pixijs/build.mjs site <this folder>` in [`skills/procedural-worlds/assets/pixijs/`](https://github.com/proyecto26/procedural-island-skills/tree/main/skills/procedural-worlds/assets/pixijs) on the branch `main` makes `pixi.js` again, `node ../../../../tests/babylonjs/build.mjs <this folder>` in `skills/procedural-worlds/assets/babylonjs/` makes `babylon.js`, and `node ../../../../tests/playcanvas/build.mjs <this folder>` in `skills/procedural-worlds/assets/playcanvas/` makes `playcanvas.js`. Without them, those engines would go on with the page as it was before.

The first two also renew the list of files in `index.html`, and give the folder with the code its next number if the present one is already out. That is needed: browsers keep files for ten minutes, and Safari goes on with the scripts in its memory even when somebody loads the page again. Under the same addresses they would run old and new files together.

A page that is open during an update, or a tab that a phone brings back days later, still asks for files of its own version. So the update keeps the folder of the version before, and removes older ones. If those are asked for, the page loads itself again (`renew` in `index.html`).

## License

[MIT](LICENSE), like the skill. three.js is MIT too (its license is in `three/`), PixiJS and PlayCanvas as well (`pixi.LICENSE.txt` and `playcanvas.LICENSE.txt` beside their files), Babylon.js is under the Apache License 2.0 (`babylon.LICENSE.txt` beside `babylon.js`), and Grenze is under the SIL Open Font License ([license](fonts/OFL.txt)).
