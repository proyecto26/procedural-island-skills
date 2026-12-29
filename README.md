# Procedural Island Skills

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Detailed 3D worlds from a recipe and a seed.** A skill for coding agents with a three.js engine inside: eroded mountains, rivers with waterfalls and bridges, beaches, villages with wells and market stalls, timber houses and brick shops that you can walk into, stone towers, six kinds of tree, a humpback whale in the sea, and light for every hour of the day. No models and no image files. Works in Claude Code, OpenAI Codex, Cursor, GitHub Copilot CLI and any agent that reads [Agent Skills](https://agentskills.io/).

| Village | Alpine |
|---|---|
| ![Village by the sea](docs/village.jpg) | ![Snowy mountains](docs/alpine.jpg) |
| ![A thatched house by the beach](docs/house.jpg) | ![Brick buildings in the town](docs/town.jpg) |
| ![A timber bridge over the river](docs/bridge.jpg) | ![The village at night](docs/night.jpg) |
| ![A living room with its fire](docs/room.jpg) | ![Stairs to the floor above](docs/stairs.jpg) |
| ![A bedroom upstairs](docs/upstairs.jpg) | ![A shop after dark](docs/shop.jpg) |
| ![A whole island from the air](docs/island.jpg) | ![The whale leaps](docs/whale.jpg) |

## Install

```bash
npx skills add proyecto26/procedural-island-skills
```

Or in Claude Code:

```bash
/plugin marketplace add proyecto26/procedural-island-skills
/plugin install procedural-island-skills
```

Then ask for what you need:

> *"Create a volcanic island with a stone village, and give me three seeds to choose from"*

## Try the engine

```bash
cd skills/procedural-worlds/assets/engine
pnpm install && pnpm dev
```

Press **Walk** to go down into the world. Doors open as you come near, and stairs lead up to every floor. Press **Whale** to swim along with the humpback that circles the island. It breathes, dives with its flukes in the air, and leaps once a minute.

It draws with **WebGPU** in Chrome, Edge and other browsers built on Chromium, where that is faster, and with **WebGL 2** by itself everywhere else: on devices without WebGPU or with only a part of it, in Safari, where WebGL 2 is still the faster one, and in Firefox, whose WebGPU was not tried. Both look the same. Add `?webgpu` or `?webgl` to the address to compare.

Islands are 160 to 190 m across. `radius` in the recipe makes them larger or smaller.

The same recipe and seed always give the same world, to the last bit, in every browser: generation avoids the maths functions that JavaScript engines round differently. A new mix of terrain, buildings, trees and colours is a new entry in [`recipes.js`](skills/procedural-worlds/assets/engine/src/world/recipes.js); four come included. New shapes such as canyons or lava need code, which the skill explains.

## Live wallpaper

[`wallpaper/`](wallpaper) turns the whale and its island into a live wallpaper for macOS, drawn without a browser on [ThreeRT](https://github.com/meshy-dev/ThreeRT). You build it yourself, on a Mac with Apple silicon.

## Limits

- No caves, dungeons, sound or gameplay such as keys, enemies and puzzles. The whale is the only animal.
- Towers, attics and balconies cannot be entered.
- Needs three.js 0.188 and its `WebGPURenderer`. For a game on the classic `WebGLRenderer` there is [engine 0.1.1](https://github.com/proyecto26/procedural-island-skills/tree/7309047/skills/procedural-worlds/assets/engine), with the same worlds.
- Tried on a Mac only: WebGPU in Chrome and Safari, WebGL 2 in Chrome, Safari and Firefox. The automatic tests write every shader but do not draw.
- High quality is heavy: 2.1 to 5.3 million triangles per frame, 5 to 9 ms at 1920 x 1080 on an Apple M2 Max in Chrome. `medium` and `low` are faster, but draw nearly as many triangles. No phone was tested.

## Credits

The level of detail was inspired by [Tidenook](https://tidenook-xlfcimaf26dv.meshy.art/landing-assets/3d-games/tidenook-xlfcimaf26dv/v1/index.html?lang=en), which was studied as a reference. This engine is a separate implementation.

It uses these published methods: Dave Hoskins' [Hash without Sine](https://www.shadertoy.com/view/4djSRW) (MIT), Tommy Ettinger's mulberry32, interleaved gradient noise by Jorge Jimenez, the distance transform of Felzenszwalb and Huttenlocher, and droplet erosion as popularised by Hans Theobald Beyer.

## License

[MIT](LICENSE)
