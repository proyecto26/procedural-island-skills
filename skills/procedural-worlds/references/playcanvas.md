# Islands in a PlayCanvas game

`assets/playcanvas` draws the same worlds with the [PlayCanvas engine](https://github.com/playcanvas/engine) instead of three.js. The island is made of `MeshInstance`, `LitMaterial`, directional lights with their shadows, and frame passes of a PlayCanvas camera, so a game adds its own entities to the same app and they share light, shadows, haze and depth. The game does not install three.js.

It needs `playcanvas` 2.25.0, exactly: it reaches into a few private parts of that version. Raise it only together with the checks below. It is for games made in code with the engine. Projects of the PlayCanvas editor were not tried.

## Put it in a game

```bash
cp -R <this skill>/assets/playcanvas/dist ./islands
npm install playcanvas@2.25.0 ./islands
```

`dist` holds `playcanvas.js` and two files with shaders, `code-webgpu.json` and `code-webgl.json`. Copy both to where the game's own files are served from, such as `public/`. Only the one that is needed is loaded.

```js
import { AppBase, AppOptions, CameraComponentSystem, createGraphicsDevice, FILLMODE_FILL_WINDOW, LightComponentSystem, RenderComponentSystem, RESOLUTION_AUTO } from 'playcanvas';
import { createIslands, suited } from 'procedural-islands-playcanvas';

const app = new AppBase(canvas), options = new AppOptions();
options.graphicsDevice = await createGraphicsDevice(canvas, { deviceTypes: ['webgpu', 'webgl2'], antialias: false });
options.componentSystems = [CameraComponentSystem, LightComponentSystem, RenderComponentSystem];
app.init(options);
app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
app.setCanvasResolution(RESOLUTION_AUTO);

let islands = await createIslands(app, {
  recipe: 'village', seed: 26, quality: suited(),
  codes: { webgpu: '/code-webgpu.json', webgl: '/code-webgl.json' },
});
app.root.addChild(player);                    // your own entity, in the same app

app.on('update', (passed) => islands.update(passed, { visitors: [player.getPosition()] }));
app.start();
```

| | |
|---|---|
| `islands.world` | the plain data of the island: `center`, `radius`, `buildings`, `paths`. `null` after `show` failed |
| `islands.whale` | where the whale is now: `x`, `y`, `z`, `heading`. `null` on an island without one |
| `islands.sun`, `islands.camera` | the entities with the light and the camera. The island moves both, and a game needs no camera of its own |
| `look(eye, to)` | places the camera |
| `walk(at, to)` | walks with W A S D, dragging or two fingers |
| `heightAt(x, z, from)`, `blockedAt(x, z, radius, from)` | the ground, stairs and floors, and what one bumps into |
| `hour`, `wind` | can be set at any time |
| `show(recipe, seed)` | grows another island in the place of this one. What the game added stays. A walk ends and the camera moves |
| `update(passed, { visitors })` | once for each picture, in the `update` of the app. Doors open for `visitors`, the places of their feet |
| `dispose()` | at the end. The app, the entities and the sky light of the game stay. `update` does nothing from then on. For another island, have your `update` ask for the new one, as `islands` does above |

`recipe` is `village`, `town`, `alpine` or `volcanic`, and `quality` is `low`, `medium` or `high`. For another quality, dispose of the island and create it again. 1 is a metre, y points up, and what looks ahead looks to -z.

A `StandardMaterial` of the game takes the light of the sun and of the sky. What the game puts into the World layer throws shadows on the island, but not into the haze or onto the sea, unless its `render` component has `castShadows: false`. What one can see through is drawn after the water.

`assets/playcanvas/example` is a small game with five coins to pick up:

```bash
cp -R <this skill>/assets/playcanvas/example ./coins && cp -R <this skill>/assets/playcanvas/dist ./coins/islands
cd coins && npm install && npm start     # http://localhost:8000
```

`await createIslands` can fail, for instance when a file with shaders is missing, when it belongs to another version (copy both again together with `playcanvas.js`), or when the graphics card refuses a shader. Then nothing of the island is left, and it can be called again. While `show` works, parts of the picture are missing, for two to seven seconds: cover it. Asked for several islands meanwhile, it finishes the one it is at and then grows the last.

## Change the worlds

The engine in `assets/engine/src` is the source for all renderers. After a change there:

```bash
cd <this skill>/assets/pixijs && npm install && npm run bake    # new or changed surfaces, ground, water or sky: writes the shaders, needs Chrome
cd ../playcanvas && npm install && npm run build                # the package and the test pages
```

The patterns of the surfaces are written once, in the shader language of three.js. `bake` translates them to WGSL and GLSL, and `src/surface.js` puts them into `LitMaterial` as its shader chunk, the extension point that PlayCanvas has for that. Light, shadows and reflections are those of PlayCanvas.

What it uses of PlayCanvas that is private, to look at with another version: `app.precompileScene` and `device.getPrecompilePendingCount` in `settle` of `src/island.js`, since `app.precompile()` only works once the app runs; `_aabb` of mesh instances in `src/things.js`; `getRenderData` of lights in `src/frame.js` and their `_renderData` in `src/daylight.js`; and the lines of its shader chunks that `src/shade.js` changes, which fails at once if they are not there.

Then compare both renderers, side by side:

```bash
npm run serve &                                              # the next line waits for it
node tools.mjs shot "at=street&api=webgpu&quality=high" street   # out/street-three.png and out/street-playcanvas.png
node tools.mjs compare street                                    # fails when they are too far from each other
node play.mjs "api=webgpu" game                              # the package alone, as a game has it: out/game.png
```

`at` is `far`, `street`, `inside`, `window`, `shore`, `sun` or `whale`, and `api` is `webgpu` or `webgl`.

## Limits

- **Chrome on a Mac with an Apple M2 Max** is what it was made for and measured on. At high quality a picture takes 1.0 to 1.25 times as long as with three.js, 6 to 9 ms. Windows, Edge, Firefox, Safari, phones and tablets were not tried.
- On the first visit the browser has to compile the shaders: 7.5 s until an island stands there (three.js 6.5 s with WebGPU, 9 s with WebGL 2). From the second visit on it is 3 to 4.5 s.
- One island for each page: time, wind and night are shared by all that is on it.
- With WebGL 2 the island turns `scene.clusteredLightingEnabled` off, and PlayCanvas cannot turn it on again in the same app, so keep the lights of the game few. A start that lacks something fails before that; one whose shaders the graphics card refuses fails after it. With WebGPU it stays on.
- The camera of the island is a new one for the lights of the game. A directional light whose shadows stand still (`SHADOWUPDATE_NONE`) needs `shadowBounds`, or one more update, for any new camera of PlayCanvas.
- It sets `scene.envAtlas`, and its camera has `framePasses`. Post effects and `CameraFrame` of a game do not work with that camera. Screens with elements were not tried.
- While the hour goes on, the light from all around is made again only every half hour of the island, or when the sky has changed by 8%. The island makes up for it in between, but the materials of the game do not.
- The rest is as in [integration.md](integration.md): no caves, sound or gameplay.
