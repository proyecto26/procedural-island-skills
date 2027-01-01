# Islands in a Babylon.js game

`assets/babylonjs` draws the same worlds with [Babylon.js](https://www.babylonjs.com) instead of three.js. The island is made of `Mesh` with thin instances, `PBRMaterial`, `DirectionalLight`, shadow generators and a frame graph of Babylon.js, so a game adds its own meshes to the same scene and they share light, shadows, haze and depth. The game does not install three.js.

It needs `@babylonjs/core` 9.40.0, exactly: it reaches into a few private parts of that version. Raise it only together with the checks below.

## Put it in a game

```bash
cp -R <this skill>/assets/babylonjs/dist ./islands
npm install @babylonjs/core@9.40.0 ./islands
```

`dist` holds `babylon.js` and two files with shaders, `code-webgpu.json` and `code-webgl.json`. Copy both to where the game's own files are served from, such as `public/`. Only the one that is needed is loaded.

```js
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { createIslands, suited } from 'procedural-islands-babylon';

const engine = await WebGPUEngine.IsSupportedAsync ? new WebGPUEngine(canvas) : new Engine(canvas, false);
await engine.initAsync?.();
const scene = new Scene(engine);

const islands = await createIslands(scene, {
  recipe: 'village', seed: 26, quality: suited(),
  codes: { webgpu: '/code-webgpu.json', webgl: '/code-webgl.json' },
});
player.receiveShadows = true;                 // your own mesh, in the same scene

engine.runRenderLoop(() => {
  islands.update(engine.getDeltaTime() / 1000, { visitors: [player.position] });
  scene.render();
});
```

| | |
|---|---|
| `islands.world` | the plain data of the island: `center`, `radius`, `buildings`, `paths`. `null` after `show` failed |
| `islands.whale` | where the whale is now: `x`, `y`, `z`, `heading`. `null` on an island without one |
| `islands.sun`, `islands.camera` | the light and the camera of Babylon.js. The island moves both |
| `look(eye, to)` | places the camera |
| `walk(at, to)` | walks with W A S D, dragging or two fingers |
| `heightAt(x, z, from)`, `blockedAt(x, z, radius, from)` | the ground, stairs and floors, and what one bumps into |
| `hour`, `wind` | can be set at any time |
| `show(recipe, seed)` | grows another island in the place of this one. What the game added stays. A walk ends and the camera moves |
| `update(passed, { visitors })` | once for each picture, before `scene.render()`. Doors open for `visitors`, the places of their feet |
| `dispose()` | at the end. The scene and the meshes of the game stay. After the canvas changed, `engine.resize()` is enough |

`recipe` is `village`, `town`, `alpine` or `volcanic`, and `quality` is `low`, `medium` or `high`. For another quality, dispose of the island and create it again.

The scene becomes right-handed, as in three.js: 1 is a metre, y points up, and what looks ahead looks to -z. Set up your own meshes after `createIslands`, or set `scene.useRightHandedSystem = true` before. `dispose()` puts that setting back as it was. Give them a `PBRMaterial`: a `StandardMaterial` takes no light from the sky, so its shaded side stays black. They throw shadows on the island, but not into the haze or onto the sea; a mesh with `metadata: { castsShadow: false }` does not.

`assets/babylonjs/example` is a small game with five coins to pick up:

```bash
cp -R <this skill>/assets/babylonjs/example ./coins && cp -R <this skill>/assets/babylonjs/dist ./coins/islands
cd coins && npm install && npm start     # http://localhost:8000
```

`await createIslands` can fail, for instance when a file with shaders is missing. Then nothing of the island is left, and it can be called again. While `show` works, parts of the picture are missing, for two to seven seconds: cover it. Asked for several islands meanwhile, it finishes the one it is at and then grows the last.

## Change the worlds

The engine in `assets/engine/src` is the source for all renderers. After a change there:

```bash
cd <this skill>/assets/pixijs && npm install && npm run bake    # new or changed surfaces, ground, water or sky: writes the shaders, needs Chrome
cd ../babylonjs && npm install && npm run build                 # the package and the test pages
```

The patterns of the surfaces are written once, in the shader language of three.js. `bake` translates them to WGSL and GLSL, and `src/surface.js` puts them into `PBRMaterial` with a plugin for materials, the extension point that Babylon.js has for that. Light, shadows and reflections are those of Babylon.js.

Then compare both renderers, side by side:

```bash
npm run serve &                                              # the next line waits for it
node tools.mjs shot "at=street&api=webgpu&quality=high" street   # out/street-three.png and out/street-babylon.png
node tools.mjs compare street                                    # fails when they are too far from each other
node play.mjs "api=webgpu" game                              # the package alone, as a game has it: out/game.png
```

`at` is `far`, `street`, `inside`, `window`, `shore`, `sun` or `whale`, and `api` is `webgpu` or `webgl`. Check WebGL with `&blocks` as well: Babylon.js uses uniform blocks there on Windows but not in Chrome on a Mac.

## Limits

- **Chrome on a Mac with an Apple M2 Max** is what it was made for and measured on. At high quality and 1920 x 1152 a picture takes 1.0 to 1.25 times as long as with three.js, 7 to 11 ms. In a small window the work for each thing weighs more: at 1200 x 720 it is 1.1 to 1.5 times. Windows, Edge, Firefox, Safari, phones and tablets were not tried.
- On the first visit the browser has to compile the shaders: 11 s until an island stands there with WebGPU (three.js 8 s), 7 s with WebGL 2. From the second visit on it is 3 to 4.5 s.
- Babylon.js tells the graphics card more for each thing it draws than three.js does. So keep your own meshes few and use instances.
- One island for each page: time, wind and night are shared by all that is on it.
- The island sets `scene.frameGraph` and `scene.environmentTexture`. Post-processes that a game attaches to a camera are not drawn.
- While the hour goes on, the light from all around is made again only every half hour of the island, or when the sky has changed by 8%. The island makes up for it in between, but the materials of the game do not.
- The rest is as in [integration.md](integration.md): no caves, sound or gameplay.
