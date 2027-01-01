# PixiJS 3D version of the islands: state, and how it is to be verified

## Goal

The same generated island drawn natively by PixiJS 3D (`@pixi/3d` 0.2.1, `pixi.js` 8.24), with the same detail as three.js 0.188. People should be able to use the generator in a PixiJS game without shipping three.js's renderer. PixiJS enters the engine selector of the public page only when it equals three.js. After it comes Babylon.js, by the same method.

Rules: native objects, materials, lights and shadows of each engine. Only the pattern of our surfaces and our own passes are ours, joined through the engine's official extension points. three.js's complete shaders are never run in another engine. The three.js picture must not change.

## How it is built

- The engine (`skills/procedural-worlds/assets/engine/src`) makes three.js objects with TSL materials. Materials name their values in `userData.values`.
- `assets/ports` holds what does not depend on a renderer: reading the translated shaders (`codes.js`), the life of an island in a game (`game.js`), light from around, passes, lamps and which objects of the engine are what.
- `src/island.js` puts the island together from parts with one task each: `textures.js`, `shapes.js`, `materials.js` (`Material3D` with the shader bits of `shade.js`), `things.js` (meshes and `BatchedMesh3D`), `daylight.js` (sun, shadows, light from around) and `frame.js` (our passes). `tests/pixijs/app.js` is the app: orbit, walk, whale, hour, wind, islands, quality.
- `src/pixi.js` is what a game gets: `createIslands(app, { recipe, seed, quality, hour, wind, codes })`. `npm run build` writes it to `dist/` with the two files of shaders; `pixi.js` and `@pixi/3d` are peers. `example/` is a small game made with it, built outside this repo.
- `bake/extract.js`, `bake/pass.js`, `bake/code.js` translate our TSL surfaces and passes to WGSL and GLSL, through three.js's node builders. `bake.mjs` writes 86 pieces for each API to `dist/code-<api>.json`: every surface, outdoors and in rooms, whatever the seed. `build.mjs` makes bundles in which three.js's renderer and TSL are replaced by stubs; its core (shapes, matrices) remains.
- Two files reach into PixiJS 3D 0.2.1 and step aside with another version: `src/smallbuffers.js` (a small uniform buffer for each material, as one large one costs 2.5 times the frame with WebGL on a Mac) and `src/edges.js` (alpha to coverage, for the edges of leaves).
- PixiJS chooses WebGPU, or WebGL 2 where there is none; the page reads the API from the renderer that was opened.

## Tools

Each ends with 1 when something is wrong. `npm run serve &` in `assets/pixijs` starts the server they need, and they are run from there.

| Tool | What it proves |
|---|---|
| `../check.mjs [part/parts] [name …]` | The release check: 92 cases from a fixed list. 30 views in both APIs compare the *baked* bundle with three.js, each in a page of its own; 12 faults made on purpose must be found in both; six other seeds of each world must show. A case that is late or missing is a failure. It writes the result with the SHA-256 of the files it tested. |
| `play.mjs`, `life.mjs` | The app as a person uses it; fingers, sizes of the window, quality, and a graphics card that gives up: one new start with WebGL 2, never a second |
| `leaks.mjs` | Ten rounds through the islands: objects and bytes on the graphics card and the heap are what they were after the second |
| `speed.mjs` | Against three.js in short blocks that take turns, without the limit of the screen, and late frames at 60 Hz; also as the day goes on |
| `day.mjs` | That the light goes on evenly while the hour does, without steps that three.js does not have |
| `start.mjs` | From opening the public page to the first picture that shows an island and turns when dragged, against three.js |
| `whale.mjs`, `look-up.mjs` | The whale and the sky in many looks one after the other, where still pictures miss a part that comes and goes |
| `../site/look.mjs`, `../site/play.mjs` | The public page with both engines side by side, and what a visitor does with its switch |
| `game.mjs <folder>` | The small game made with the package |

Limits of a picture, after shrinking by 4: PSNR at least 36 dB; mean colour of 40 regions within 2.5 of 255 on average and none beyond 9; no square of 24 pixels beyond 20. They come from the fault that was hardest to find: beams of sun without shade, a real mistake that the first limits (26 dB, 8, 16) let pass.

## What has been checked (2026-12-30, Mac M2 Max, 1200×720)

- `check.mjs`: 92 of 92, all faults found; 17 cases came late while other work kept the computer busy, and passed when repeated. `play.mjs`, `life.mjs`, `leaks.mjs`, `game.mjs`: ok in both APIs.
- three.js after the changes in the engine: equal in the sea and at night, elsewhere at most 75 pixels of 864,000 by 1 of 255.
- Speed, times what three.js takes, without the limit of the screen (street / far / whale):

| | standing still | as the day goes on |
|---|---|---|
| WebGPU | 0.98 / **1.34** / 1.05 | 0.40 / 0.57 / 0.45 |
| WebGL | 1.24 / **1.55** / 1.14 | 0.85 / 0.88 / 0.51 |

  Measured before the ground cover got a batch of its own, which halves the search through hidden copies in the far view (4.3 to 2.0 ms with WebGL): to be repeated on a quiet computer.
  Open: the far view is over the limit of 1.3 in both, and with WebGL the street, the far view and the whale have more late frames than three.js. While the day goes on, the light from around is made again
  about once a second, and that frame takes 22 to 137 ms.
- What made it slow and is mended: a program of its own for the shadow of every surface (52, now one for each kind of solid part), a search through the whole shader at each change of program, and the light from around made again in every frame.
- Not measured yet: three.js on the Note 9.
- iPad with Safari 27: WebGPU loses the graphics card in many of the openings, cause not known; WebGL 2 is first there, at 16 to 24 frames a second in medium. See IPAD.md.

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

## Answers to the reviews

Second review: a second `createIsland` on one renderer throws; the package has its proof outside the repo; the hour that goes on is part of `speed.mjs`. Slots: all copies have one for good, so no pool can run out.

Third review: 1. *Missing cases, untested bundle*: `check.mjs`. 2. *three.js unchanged*: the pixels that differed with WebGL were ours: the swell had been split from its projection, which rounds differently. It is whole again. 3. *Motion shares the model*: each engine replays the seconds before a picture in its own page, and frozen bones, still spray and a shut door are faults that must be found. 4. *Limits*: tighter, see above. 5. *Speed*, 6. *Memory*, 7. *Touch, quality, size, loss of the device*: `speed.mjs`, `leaks.mjs`, `life.mjs`.
