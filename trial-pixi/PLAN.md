# PixiJS 3D version of the islands: state, and how it is to be verified

## Goal

The same generated island drawn natively by PixiJS 3D (`@pixi/3d` 0.2.1, `pixi.js` 8.24), with the same detail as three.js 0.188. People should be able to use the generator in a PixiJS game without shipping three.js's renderer. PixiJS enters the engine selector of the public page only when it equals three.js. After it comes Babylon.js, by the same method.

Rules: native objects, materials, lights and shadows of each engine. Only the pattern of our surfaces and our own passes are ours, joined through the engine's official extension points. three.js's complete shaders are never run in another engine. The three.js picture must not change.

## How it is built

- The engine (`skills/procedural-worlds/assets/engine/src`) makes three.js objects with TSL materials. Materials name their values in `userData.values`.
- `src/island.js` mirrors them in PixiJS: meshes, batches (`BatchedMesh3D`), materials (`Material3D` with shader bits, `src/shade.js`), lights, shadows, passes, whale, spray and petals. `src/app.js` is the app: orbit, walk, whale, hour, wind, islands, quality.
- `src/extract.js`, `src/passes.js`, `src/code.js`: translate our TSL surfaces and passes to WGSL and GLSL, through three.js's node builders.
- `bake.mjs` writes the translated code of four islands in three qualities to `out/code-<api>.json` (79 pieces for each API). `build.mjs` makes bundles (`app.html`, `pixi.html`) in which three.js's renderer and TSL are replaced by stubs; its core (shapes, matrices) remains.
- `src/smallbuffers.js`: PixiJS 3D 0.2.1 keeps all materials in one uniform buffer, which costs 2.5 times the frame with WebGL on a Mac. This gives each its own, through internals of that version; with another it steps aside.
- PixiJS chooses WebGPU, or WebGL 2 where there is none; the page reads the API from the renderer that was opened.

## What has been checked so far (2026-12-30, Mac M2 Max, 1200×720)

Limits: PSNR at least 26 dB after shrinking by 4, mean colour of each of 40 regions within 8 on average and none beyond 16, of 255. `compare.mjs` ends with 1 beyond them.

| Check | Result | What it does not show |
|---|---|---|
| Village, WebGPU: street, far, inside, window, shore, whale, land, blow, night, wind 3, low and medium | all within limits, 34 to 51 dB | one seed |
| The same with WebGL, but for low and medium | all within limits, 34 to 43 dB | |
| Town, alpine, volcanic: far and street, by day or at night, both APIs; seeds 99 and 1234 | all within limits, 34 to 43 dB | not inside, not every hour |
| In motion: 60 frames on foot while 8 hours go by, then the picture of a page just opened | six views within limits, 35 to 39 dB | the pictures on the way are not compared |
| Faults on purpose: no shadows, whale, leaves, haze, lamps; wrong hour; 3 s late | all seven found | |
| The app with PixiJS only (`play.mjs`): whale, walk, inside, Escape, night, wind, six changes of island, seed, window size | no error of page or graphics card; WebGPU high and medium, WebGL high and low | loss of the device, touch |
| Six changes of island | shapes, materials, pictures and things do not pile up | memory of the graphics card |
| Engine tests | 429 pass | none runs PixiJS |
| three.js's picture against `main`, six views | WebGPU: at most 75 pixels differ, by 1 of 255. WebGL: shore 8,292 pixels, 232 of them by more than 2; volcanic 1,390 and 9 | not equal byte for byte |
| Time of a frame, PixiJS / three.js | WebGPU street 14.2 / 13.7 ms, far 11.5 / 15.7. WebGL street 16.5 / 15.5, far 17.1 / 13.7 | 40 frames, one computer |
| Memory of the app | 130 MB of objects, 278 MB of buffers | of the page only |
| Android, Galaxy Note 9 | measured before the last changes: 1.1 GB, 5 fps in full, 11 to 23 lighter | must be measured again |
| iPad | nothing yet | waiting for Remote Automation |

## What three.js does today and PixiJS must do too

From `src/main.js`, `src/world/build.js` and the viewer of the public page: orbit, walk (WASD, shift, dragging, touch) with collisions and stairs, doors that open for visitors, rooms that appear by storey, eyes that get used to the dark, the whale (bones, spray, rings on the water, a camera that swims along, a clock that skips to its next breath), wind from 0 to 3 with petals, grass and trees that change with distance, smoke, flames, day and night by a dial, another island without reloading the page, window size, three quality levels, and a new start with WebGL when the graphics device is lost.

Size of the problem, seed 26: 893 to 2,402 meshes, 132,000 to 335,000 copies in all, 58,000 to 212,000 of them in sight at once, 217 to 815 materials.

## Design of the live version

1. **One model, two views of it.** `buildWorld` stays the only place that decides what moves. It keeps three.js *objects* (no renderer) as plain data. `src/island.js` mirrors them: `createIsland(app, { api, quality })` gives `{ view3d, camera, show(world), setHour(h), setQuality(q), update(seconds, { passed, visitors, target, indoors }), resize(w, h), dispose() }`. A game adds its own PixiJS objects to `view3d.root`.
2. **Mirror, each frame, only what changed.**
   - A plain mesh is a `Mesh3D`; `visible`, `castShadow` and the part of its index (level of detail) follow the model.
   - Copies live in `BatchedMesh3D`. Buildings and trees have a slot each for good; grass, flowers and rooms get slots when first in sight, and give them back when the pool is full.
   - `count` and `visible` become `setVisibleAt` (PixiJS rebuilds nothing for it). A level of detail is `setGeometryAt`. Matrices are written when `instanceMatrix.version` changed: door leaves, trees that changed level.
   - Things that cast a shadow have a second slot with the simple shape, in the shadow pass only, as three.js draws them. This also saves triangles, which is what limits the phone.
3. **Whale.** A `Mesh3D` with PixiJS 3D's own `Skeleton`: 20 joints without parents, set each frame from the bones of the model. Its surface needs the attribute `about` and the place and normal at rest.
4. **Spray, smoke, flames, petals.** Copies with their own numbers in `instanceData`, one batch per kind. Spray is drawn after the water. Petals are lit and cast no shadow.
5. **One clock.** Surfaces read our `SHARED.uTime` through a material field, never PixiJS's `global.uTime`. A test sets the time; the same time gives the same picture.
6. **Values.** A material uploads a field only if it changed since the last frame.
7. **Light.** Sun direction, colour, strength and the box of its shadow follow the hour and what is looked at (24 m walking, else 0.9 × distance, 16 m to 1.25 × radius). The cube of surrounding light is made again when the hour changes, at most once per frame, and the old one is destroyed.
8. **Exposure** becomes a value of the last pass (×1.6 indoors, eased).
9. **Quality.** The numbers in `QUALITY` serve both engines. Passes whose code depends on them are baked per level. For phones: `low`, with fewer shadows and less grass; never fewer buildings, materials or lights.
10. **Another island** destroys meshes, batches, geometries, materials and textures that belong to the old one. Shared shapes stay.
11. **Loss of the device**: the page starts again with WebGL, once, as with three.js.
12. **App.** `src/app.js` has the same controls as `main.js` and shares `walk.js` and the orbit maths with it; its page has recipe, seed, hour, wind, walk, whale.

## Proof that it works

Tools fail on their own: every tool exits with an error for a page error, GPU validation error, `FAIL`/`RENDER` line, timeout, missing or one-coloured canvas, another API than the one asked for, or a missing baked code. A page broken on purpose in each of these ways must make them fail.

References: three.js pictures from `main` at `db8d61e`, built once from a separate checkout into a folder kept outside the scratch space, with the commit, seed, camera and time written beside each.

- **Pictures.** Four islands × (street, inside, far, shore) × (15:30, 22:00) × (WebGPU, WebGL), clock at 12 s. The place of each camera is checked to be outside of terrain and houses. After shrinking both pictures by 4: PSNR at least 26 dB, mean colour of each of 40 regions within 8/255, none beyond 16/255. The limits are first tried on faults made on purpose: no shadows, no whale, no lamps, no haze, wrong hour, foliage missing. Each must fail; if one passes, the limits are tightened before any result counts.
- **Motion.** Steps of 1/60 s in both engines from the same start, without a real clock. A leap of the whale (before, in the air, landing), a breath, a walk through a door and up the stairs, petals at wind 3, the hour from noon to night. Asserted besides the pictures: the event took place, places of whale and walker equal between engines within 1 mm, door angle, number of petals and drops above zero and equal, exposure.
- **Mirror.** After every scenario: number, visibility, level and matrix of each slot equal to the model.
- **Translation.** Baking again gives the same file; every material of four islands has its code; each program is built and drawn in both APIs; the bundle contains no three.js renderer or TSL, checked from the bundler's list of files.
- **Speed.** A recorded path (street, room, far, whale), 120 frames to warm up, 600 measured, three runs, worst run counts. Mac and iPad: median 16.7 ms and 95 % under 20 ms at medium. Note 9 (WebGL): median 33 ms and 95 % under 45 ms at low.
- **Memory.** Peak of Chrome's graphics process on the Note 9 under 1.2 GB; a missing sample is an error. Ten changes of island: the counts of buffers, textures and programs return to those after the second, and the JavaScript heap after collection grows less than 5 %.
- **three.js unchanged.** 429 tests, and pictures of four islands equal byte for byte before and after any change in the engine.
- **Devices.** Required: Mac and iPad with WebGPU and WebGL, Note 9 with WebGL.

## Order of work

1. Tools that fail, clock, references. 2. Mirror and app: orbit, hour, islands, walk, doors. 3. Whale and spray, then petals. 4. Quality levels, resize, loss of the device. 5. Pictures, motion, speed, memory; repairs. 6. Package (core without renderer, PixiJS adapter), a small game outside the repo as proof, documentation. 7. Independent review; then 0.3.0, the selector on the page, and removal of `trial-pixi` from `gh-pages`. Until step 7 nothing reaches `main` or the selector; three.js stays the default, and going back means taking PixiJS out of the selector.

Babylon.js starts after step 7.

## Answers to the second review

1. *State for the mirror.* The model tells it: `userData.ranges(camera)` for levels of detail, `version` of matrices and colours, `material.userData.values`.
2. *Spray.* Not a batch: one dynamic `Mesh3D`, drawn in the pass of the water.
3. *Package.* Two entry points: `core` (generator, model, walking; three.js's core only) and `pixi` (`createIsland`, with `@pixi/3d` and `pixi.js` as peers). The code of the shaders is an asset that the host names by URL. The proof is a small game outside the repo that installs the packed file; its bundle must not hold three.js's renderer. **Still to do.**
4. *Qualities.* Mirror, lamps and passes are baked for each.
5. *Ownership.* One island at a time, for the engine has one clock. `show` replaces it and frees the last one; `dispose` frees all. A second `createIsland` before `dispose` must throw. **The last is still to do.**
6. *Translation.* Versions of three.js and `@pixi/3d` are pinned exactly; unknown patterns make baking fail.
7. *Hour that goes on.* Its own speed test. **Still to do.**
8. *Place of the camera.* Outside: above ground and in no house. Inside: within the room.
9. *Camera.* That of `createIsland` (three.js's) is the one to move; PixiJS's follows. *Slots:* all copies have one for good, so no pool can run out. *Wind:* `view.wind`. *Whale:* `view.whale.pose`.
