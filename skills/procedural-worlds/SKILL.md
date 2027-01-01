---
name: procedural-worlds
description: Generate detailed, repeatable 3D worlds and islands in three.js, PixiJS 3D, Babylon.js or PlayCanvas from a recipe and a seed, with eroded mountains, rivers, waterfalls, bridges, beaches, sea, villages, timber houses and brick shops with furnished floors and stairs to climb, stone towers, paths, fences, trees, grass, a swimming whale and lighting for any time of day, using no models or image files. Draws with WebGPU or WebGL 2, whichever suits the device. Use whenever the user wants a procedural island, world, level terrain, village, town, house, building, mountain or landscape in three.js, PixiJS, Babylon.js, PlayCanvas or a browser game, wants worlds that can be recreated from a seed, or says their procedural scene looks too simple, blocky or low-poly and wants more detail or realism.
---

# Procedural worlds

`assets/engine` is a working three.js project. `generateWorld(recipe, seed)` returns the world as plain data and `buildWorld(data, { atmosphere })` draws it. The same recipe, seed and `VERSION` always give the same world.

Start from this engine. Do not write a new one from primitives: a box with a coloured material is what makes procedural scenes look cheap.

## Start

```bash
cp -R <this skill>/assets/engine ./world-engine && cd world-engine
pnpm install && pnpm dev        # index.html: whole worlds, on foot with Walk. gallery.html: three buildings up close
```

`?world=alpine&seed=7&quality=medium&hour=21` picks the world, the seed, the quality (`low`, `medium`, `high`) and the time of day (0 to 24). It draws with WebGPU where that is faster and with WebGL 2 everywhere else; `?webgpu` and `?webgl` ask for one of them. In the gallery, `?kind=house` and `?style=chalet` pick what stands there, and `&inside` starts in a room, `&inside=1` in the one above it.

For a game made with **PixiJS 3D**, use `assets/pixijs/dist` instead, which draws the same worlds with meshes, lights and shadows of PixiJS: [references/pixijs.md](references/pixijs.md). For one made with **Babylon.js**, use `assets/babylonjs/dist`: [references/babylonjs.md](references/babylonjs.md). For **PlayCanvas** it is `assets/playcanvas/dist`: [references/playcanvas.md](references/playcanvas.md). What follows about recipes, buildings and rules is the same for all.

To add it to an existing three.js game, copy `src/` into the project and see [references/integration.md](references/integration.md). It needs three.js 0.188 and its `WebGPURenderer`, which draws with WebGPU or WebGL 2. A game that must stay on the classic `WebGLRenderer` needs engine 0.1.1: that guide says where to find it.

## Which part to change

| The user wants | Change | Read |
|---|---|---|
| Another kind of world, using the existing terrain, buildings and trees | an entry in `src/world/recipes.js` | [worlds.md](references/worlds.md) |
| Another building, bridge or style | `src/build/`, and `footprint` in `plans.js` | [buildings.md](references/buildings.md) |
| Other rooms, stairs, or another piece of furniture | `src/build/rooms.js`, `interior.js`, `stairs.js`, `furniture.js` | [buildings.md](references/buildings.md) |
| Another well, cart, fence or similar thing | `PROPS` in `src/world/props.js`, and `src/build/props.js` | [buildings.md](references/buildings.md) |
| A river, its width, falls or crossings | `river` in the recipe, `src/world/river.js`, `src/world/bridges.js` | [worlds.md](references/worlds.md) |
| Another tree | `TREES` in `recipes.js`, and `SPECIES` in `src/render/trees.js` | [rendering.md](references/rendering.md) |
| The whale: what it does, its shape, its spray | `src/world/whale.js`, `src/render/whale.js`, `src/render/spray.js` | [rendering.md](references/rendering.md) |
| Another time of day, sky or mood | `HOURS` in `src/render/sky.js` | [rendering.md](references/rendering.md) |
| Other materials, ground or water | `src/render/` | [rendering.md](references/rendering.md) |
| Walking, collisions, saves, quality, performance | the game's code | [integration.md](references/integration.md) |
| The island in a PixiJS 3D game | `assets/pixijs` | [pixijs.md](references/pixijs.md) |
| The island in a Babylon.js game | `assets/babylonjs` | [babylonjs.md](references/babylonjs.md) |
| The island in a PlayCanvas game | `assets/playcanvas` | [playcanvas.md](references/playcanvas.md) |

## Rules

1. **Data first.** Decide where things go in `generate.js`, without three.js. Draw them in `build.js`. Collisions, maps and tests then read the same data.
2. **One random stream per system**: `stream(seed, 'fences')`. Never `Math.random()`. A new system with its own stream leaves the rest of the world unchanged.
3. **Portable maths.** Code that decides a world uses `sin`, `cos`, `atan2` and `hypot` from `src/core/math.js`, never `Math.sin` or `**`. Browsers round those differently, and the last digit ends up moving houses. Drawing code may use `Math`.
4. **Raise `VERSION`** when a change alters existing worlds, because saved seeds would show a different place. The tests compare a few worlds with `test/fingerprints.json` and tell you. Run `node test/fingerprints.js --write` after raising it.
5. **Detail is many small parts.** Build with `Kit`: tiles, planks, stones and beams, each with a small change of colour and angle from `vary` and `random.around`. Thousands of parts cost a few draw calls.
6. **No flat colours.** Give every part a surface (`plaster`, `stone`, `wood`...), which adds grain, relief and wear.
7. **Nothing meets at a hard line.** Land slopes up to a path, moss and dirt gather at the foot of a wall, sand fades into grass. Hard joins look like a toy.
8. **Real sizes, in metres.** A door is 2.1 to 2.2 high, a floor 2.75, a roof tile 0.24.

## Check the result

1. `pnpm test`. It validates 40 seeds of every recipe. Add a test file for each new recipe. `generateWorld` already redraws a layout that fails and throws if none works, so a throw means the recipe asks for too much.
2. Take screenshots from far, from the street, from 3 m away and inside a house, upstairs too, by day and at `hour=22`, and look at them. Tests cannot see a floating beam or a flat wall.
3. After a change to a shader, look at it with `?webgpu` and with `?webgl`. The tests write every shader but compile none. For the other engines run `npm run bake` in `assets/pixijs` too, build the three packages, and compare the renderers as [pixijs.md](references/pixijs.md), [babylonjs.md](references/babylonjs.md) and [playcanvas.md](references/playcanvas.md) say.
4. Compare with the reference the user gave, side by side, and name what is still missing. If it is not at the level they asked for, say so.
5. Read `window.__STATS__` for frames per second, draw calls and triangles.
