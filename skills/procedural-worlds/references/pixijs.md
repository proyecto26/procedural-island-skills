# Islands in a PixiJS 3D game

`assets/pixijs` draws the same worlds with [PixiJS 3D](https://3d.pixijs.download) instead of three.js. The island is made of `Mesh3D`, `BatchedMesh3D`, `Material3D`, `DirectionalLight` and passes of PixiJS, so a game adds its own meshes and lights beside it and they share light, shadows, haze and depth. The game does not install three.js.

It needs `pixi.js` 8.24.0 and `@pixi/3d` 0.2.1, exactly: it reaches into a few private parts of that version. Raise them only together with the checks below.

## Put it in a game

```bash
cp -R <this skill>/assets/pixijs/dist ./islands
npm install pixi.js@8.24.0 @pixi/3d@0.2.1 ./islands
```

`dist` holds `pixi.js` and two files with shaders, `code-webgpu.json` and `code-webgl.json`. Serve both beside the game: only the one that is needed is loaded.

```js
import { Application } from 'pixi.js';
import { createIslands, suited } from 'procedural-islands-pixi';

const { preference, quality } = suited();
const app = new Application();
await app.init({ width: innerWidth, height: innerHeight, preference, antialias: true, useBackBuffer: true });
document.body.append(app.canvas);

const islands = await createIslands(app, {
  recipe: 'village', seed: 26, quality,
  codes: { webgpu: '/code-webgpu.json', webgl: '/code-webgl.json' },
});
islands.root.addChild(player);                 // your own Mesh3D

app.ticker.add(({ deltaMS }) => islands.update(deltaMS / 1000, { visitors: [player.position] }));
```

| | |
|---|---|
| `islands.world` | the plain data of the island: `center`, `radius`, `buildings`, `whale` |
| `islands.root` | where the game puts its meshes and lights. 1 is a metre, y points up |
| `look(eye, to)` | places the camera |
| `walk(at, to)` | walks with W A S D, dragging or two fingers |
| `heightAt(x, z, from)`, `blockedAt(x, z, radius, from)` | the ground, stairs and floors, and what one bumps into |
| `hour`, `wind` | can be set at any time |
| `show(recipe, seed)` | grows another island in the place of this one. What the game added stays |
| `update(passed, { visitors })` | once for each picture. Doors open for `visitors` |
| `resize(w, h)`, `dispose()` | after the canvas changed, and at the end |

`example/` is a small game with five coins to pick up.

Two things are for the game to handle:

- **The graphics card can be lost**, also while the island is being made. Only the game knows what to keep. The example starts the page again with WebGL 2, once.
- **`await createIslands` can fail**, for instance when a file with shaders is missing. Then nothing of it is left, and it can be called again.

## Change the worlds

The engine in `assets/engine/src` is the source for both renderers. After a change there:

```bash
cd <this skill>/assets/pixijs && npm install
npm run build       # recipes, terrain, buildings, props: about a second
npm run bake        # new or changed surfaces, ground, water or sky: writes the shaders again, about a minute, needs Chrome
```

The patterns of the surfaces are written once, in the shader language of three.js. `bake` translates them to WGSL and GLSL and puts them into the materials of PixiJS 3D, by its own extension point for shaders. Light, shadows and reflections are those of PixiJS.

If a game says `no code for ...`, a surface is used in a way that was not baked. Run `bake`.

Then compare both renderers, side by side:

```bash
npm run serve &
node shot.mjs "at=street&api=webgpu&quality=high" street     # out/street-three.png and out/street-pixi.png
node compare.mjs street                                      # fails when they are too far from each other
```

`at` is `far`, `street`, `inside` or `whale`, `api` is `webgpu` or `webgl`.

## Limits

- **Chrome on a computer** is what it was made for and measured on, a Mac with an Apple M2 Max. With WebGPU a picture takes 0.9 to 1.3 times as long as with three.js, and with WebGL 2 1.1 to 1.5 times, as PixiJS then reads the places of all copies from textures. Both keep 60 pictures a second at high quality there, and the first picture comes as soon as with three.js. Edge and Firefox were not tried.
- **Safari 27** loses the graphics card with WebGPU on many starts, so `suited()` takes WebGL 2 there. That gives about 21 pictures a second on an iPad at medium quality, where three.js gives 60.
- **Phones**: neither renderer is fluent on a Galaxy Note 9, at about 9 pictures a second from the air. On an iPhone 18 Pro Max it starts with both APIs, the first time in 3 s with WebGPU and in 20 s with WebGL 2. How fluent it is there was not measured.
- One island for each `Application`.
- The rest is as in [integration.md](integration.md): no caves, sound or gameplay.
