# PixiJS 3D version of the islands: state, and how it is to be verified

## Goal

The same generated island drawn natively by PixiJS 3D (`@pixi/3d` 0.2.1, `pixi.js` 8.24), with the same detail as three.js 0.188. People should be able to use the generator in a PixiJS game without shipping three.js's renderer. PixiJS enters the engine selector of the public page only when it equals three.js. After it comes Babylon.js, by the same method.

Rules: native objects, materials, lights and shadows of each engine. Only the pattern of our surfaces and our own passes are ours, joined through the engine's official extension points. three.js's complete shaders are never run in another engine. The three.js picture must not change.

## How it is built

- The engine (`skills/procedural-worlds/assets/engine/src`) makes three.js objects with TSL materials. Materials name their values in `userData.values`.
- `trial-pixi/src/page.js` turns them into Pixi meshes, batches (`BatchedMesh3D`), materials (`Material3D` with shader bits), lights, shadows and passes.
- `src/extract.js`, `src/code.js`: translate our TSL surfaces and passes to WGSL and GLSL, through three.js's node builders.
- `bake.mjs` writes the translated code to `out/code-<api>.json` (67 pieces for each API). `build.mjs` makes a bundle (`pixi.html`) in which three.js's renderer and TSL are replaced by stubs; its core (shapes, matrices) remains.
- PixiJS chooses WebGPU, or WebGL 2 where there is none; the page reads the API from the renderer that was opened.

## What has been checked so far

| Check | Result | Limits |
|---|---|---|
| Engine tests (vitest) | 429 pass | Test the generator and three.js side; none runs PixiJS |
| three.js picture before and after the engine changes | identical, two views | before the last change (a `name` on leaf materials) |
| Pixi beside three.js, WebGPU, Mac | village street day and night, inside at night, far; town, alpine, volcanic far, day and night | judged by eye, no threshold; the alpine camera is inside a mountain |
| WebGL, Mac | village street and far only | other islands not compared |
| Pixi alone against Pixi with live translation | equal but for foliage moved by wind (25 to 46 dB PSNR; without foliage equal) | foliage uses Pixi's clock, so pictures cannot be compared exactly |
| Speed, Mac, 1200×720 | WebGPU 60 fps, WebGL about 57 | one machine, one size |
| Android, Galaxy Note 9 (WebGL) | draws the island; graphics memory 4.7 GB down to about 1.1 GB; 5 fps at full quality, 11 to 23 fps with lighter settings | short runs, noisy; its Chrome offers no WebGPU |
| Safari's engine on the Mac (WebKit, WebGL) | runs to the end, one WebGL error about a missing depth attachment | picture not compared |
| iPad | nothing measured yet | waiting for Remote Automation |

## Not done yet

Moving whale, petals (`drift` is skipped) and spray; walking, collisions, entering houses, the character and its shadow; a quality level for phones; loss of the graphics device; packaging as a library (neutral core and Pixi adapter, version 0.3.0); documentation.

## Plan of verification

1. **iPad.** `safaridriver`, one window: street and far, WebGPU and WebGL. Record errors, API used, time per frame, picture.
2. **Pictures by number.** A fixed list of views: four islands × (street, inside, far) × (day, night) × (WebGPU, WebGL). Stop wind, water and smoke at one moment in both engines. Compare Pixi to three.js by PSNR and by difference of mean colour per region; anything under a threshold is looked at by eye. Pictures kept as references.
3. **Motion.** Whale, petals, spray, walking and entering houses in both engines at the same moments, compared in the same way.
4. **Translation guard.** A test that fails when a surface changes and the baked code was not written again; that each value of the shaders is bound; that every program compiles in WebGPU and WebGL.
5. **Speed and memory.** 60 fps on the Mac and iPad, 30 fps on the Note 9 with the phone level; graphics memory under 1.2 GB on the phone. Median and 95 % of at least 240 frames.
6. **three.js unchanged.** All tests and fingerprints, and equal pictures for four islands before and after.
7. **Package.** Core without a three.js renderer, Pixi adapter with the same options; a small game made with it outside this repo as proof.
8. **Release.** Independent review, then 0.3.0, the selector on the page, and removal of the unlinked trial page (`trial-pixi` on `gh-pages`). To go back: take PixiJS out of the selector; three.js stays the default.

Babylon.js starts after step 8.
