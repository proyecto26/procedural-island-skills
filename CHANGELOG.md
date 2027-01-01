# Changelog

## 0.4.0 - 2027-01-01

- Islands in **Babylon.js** games: `assets/babylonjs/dist` is a package with `createIslands(scene, { recipe, seed })`. The same worlds with the same detail, made of meshes, `PBRMaterial`, lights and shadows of Babylon.js, with WebGPU and WebGL 2. The game does not install three.js. See [the guide](skills/procedural-worlds/references/babylonjs.md), with its limits, and the small game in `assets/babylonjs/example`.
- Islands in **PlayCanvas** games: `assets/playcanvas/dist` is a package with `createIslands(app, { recipe, seed })`, made of mesh instances, `LitMaterial`, lights and shadows of PlayCanvas, with WebGPU and WebGL 2. See [the guide](skills/procedural-worlds/references/playcanvas.md), with its limits, and the small game in `assets/playcanvas/example`.
- What the ports need alike is written once, in `assets/ports`: reading the shaders, the life of an island in a game, light from around, passes. `tools.mjs` in the folder of each port serves its pages, takes pictures and compares them, in the place of `shot.mjs`, `compare.mjs` and `serve.mjs`.
- A start that fails, or an island that does not take the place of another, leaves nothing in the scene of the game, in any of the ports. `dispose()` in Babylon.js gives the scene its own environment, camera and frame graph back.
- A wind that rises above 1 for the first time no longer holds up the picture: the petals and leaves it blows about are prepared with the island.
- PixiJS with WebGL 2: a game with 2D of its own over the island, never drawn before, no longer fails to start.
- Less memory: the tiles of the ground share their corners. At high quality the buffers of a village take 66 MB instead of 204 in Babylon.js and 62 instead of 199 in PlayCanvas, and those of a town 83 instead of 277 and 76 instead of 268.
- The demo with three.js shows its first picture some 10% sooner when the browser has the shaders already, on an Apple M2 Max: all fires share one material, and parts of houses no longer carry numbers that nobody reads. Mountains behind the camera are not drawn, and the pipeline works with two pictures less. All looks as before.
- The files with shaders say which form they have. Copy them again together with `pixi.js`: an older one is refused.

## 0.3.0 - 2026-12-31

- Islands in **PixiJS 3D** games: `assets/pixijs/dist` is a package with `createIslands(app, { recipe, seed })`. The same worlds with the same detail, made of meshes, materials, lights and shadows of PixiJS 3D. The game does not install three.js. Walking, doors, rooms, rivers, the whale, wind and every hour of the day are in it. See [the guide](skills/procedural-worlds/references/pixijs.md), with its limits.
- After a change to the engine `npm run build` makes the package again, and `npm run bake` writes its shaders again. `shot.mjs` and `compare.mjs` tell whether both renderers still draw the same.
- Materials of the engine carry names for their values (`userData.values`), so that another renderer can set them. three.js draws as before.
- `view.wind` sets how hard the wind blows. From 2 on gusts run over the meadows, trees toss, and petals and leaves fly. Without it all looks as before.

## 0.2.0 - 2026-12-28

- Draws with WebGPU in Chrome, Edge and other browsers built on Chromium, and with WebGL 2 by itself everywhere else: on devices without WebGPU or with only a part of it, in Safari and in Firefox. The same worlds, and the same look. Add `?webgpu` or `?webgl` to the address of the demo to compare. If the graphics card gives up or refuses a shader, the demo starts again with WebGL 2.
- At high quality a picture takes 10 to 23% less time with WebGPU, and 3 to 14% less with WebGL 2, measured in Chrome on an Apple M2 Max. The processor has more to do than before. At low quality on foot, where it is the limit, a picture takes up to 43% longer with WebGL 2: 4 to 5 ms instead of 3.
- In Chrome the first world is there after 4 to 5 s instead of 7, and the page goes on meanwhile. `pipeline.prepare` compiles the shaders of a world side by side, also those of what is out of sight, so that a whale or the first room does not hold up the game when it appears. Safari takes as long as before.
- What stands in a room throws shadows only for a camera within 9 m of the house.
- No more false dark bands on the far sea.

For a game that uses 0.1:

- It needs three.js 0.188 and its `WebGPURenderer`: `await createRenderer()` makes one. The classic `WebGLRenderer` cannot draw this version; 0.1.1 stays available for it.
- `createEnvironment` returns an object with `texture`, `update()` and `dispose()`, instead of a render target.
- Shaders are written in TSL instead of GLSL. An own entry in `DETAIL`, or a material with `underClouds`, has to be written again.
- `createGround`, `createCover`, `createTrees`, `createRooms`, `createSmoke`, `createFlames` and `createWhale` no longer take a clock. `view.update`, `sky.update` and `water.update` set the one that all share.
- `view.dispose()` takes out what a game has added to `view.root`, and no longer frees it.
- Recipes, seeds, saves and collisions are the same.

## 0.1.1 - 2026-12-28

- No more black squares over the sea. One broken pixel on the edge of a wave was enough, because bloom spread it over the picture.

## 0.1.0 - 2026-12-28

- `procedural-worlds` skill with its three.js engine: four recipes (village, town, alpine, volcanic) for islands of 160 to 190 m, three kinds of building, a world validator and tests.
- Rivers with falls, stone and timber bridges, and water with refraction and reflections.
- Time of day, from noon to a night with moon, lamps and lit windows. Light thrown between surfaces, shafts of sun, clouds with drifting shadows, and mountains on the horizon.
- Six kinds of tree with painted leaves, ferns, reeds, water lilies, flowers and pebbles.
- Every floor of every house and shop is furnished, with fires, lamps, doors that open and stairs to climb. A Walk button to visit them on foot.
- Wells, market stalls, carts, gardens, fences, campfires and other things that people leave around a village, plus smoke from the chimneys.
- Paths of separate stones, laid between banks: beside a path the land climbs gently, never as a wall, and river banks rise to meet it.
- Up close, rock in blocks, soil with stones, snow that fills the hollows, and river beds of cobbles.
- Houses, trees, rocks, paths, water and the ground are drawn in simpler shapes far away, where nobody can tell, and not at all behind the camera.
- A humpback whale that swims around the island, breathes, dives and leaps, with spray, foam and rings on the water. A Whale button to swim along with it.
- For games: `walkAt`, `blockedAt`, `waterAt` and `roomOf` answer with the shapes that are drawn, walls, stairs and furniture included. `whaleAt` and `whaleEvents` tell where the whale is and what it does, the same for every player.
