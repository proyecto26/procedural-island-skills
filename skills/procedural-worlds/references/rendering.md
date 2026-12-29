# Rendering

Everything reads one `atmosphere`, from `createAtmosphere({ hour })` in `sky.js`. No picture is loaded: noise, cracks, waves and leaves are computed once at the start and shared.

## Shaders (`material.js`, `noise.js`)

All shaders are written in TSL, the shading language of three.js: JavaScript functions that put a shader together. Three.js turns them into WGSL for WebGPU and into GLSL for WebGL 2, so one source serves both. `ShaderMaterial` and `onBeforeCompile` do not work with this renderer.

`new WorldMaterial({ key, shape, look, light, ...options })` is a standard material whose shader is written in steps. `shape` moves the corners. `look` changes `diffuseColor` and sets `relief` (a height in metres), `rough` and `shine`. `light` returns another lighting model. Materials with the same `key` share their program, so another look needs another key. The shadows of the clouds pass over all of them.

TSL lets these mistakes pass without a word:

- An expression is worked out where it is first used, not where it is written. If it reads something that gets another value in between, end it with `.toVar()`.
- Inside an `If` that only some pixels enter, a graphics card cannot tell how fine a texture must be read, and WebGPU does not allow `dFdx` or a plain `texture(...)` there. Take them before it and keep the result with `.toVar()`. If that costs too much, call `grainOf(p)` before the `If` and `fbmWith(p, grain, times)` inside it, for `fbm(p.mul(times))`, or add `.level(0)` for a picture without smaller versions. An `If` that asks for uniforms alone is the same for every pixel, and there all is allowed.
- An `Fn` with a layout, such as `{ p: 'vec2', return: 'float' }`, must not read a depth texture. WebGPU then gets the same point everywhere.
- For a value that falls from 1 to 0 between `low` and `high` write `ebb(high, low, x)`. `smoothstep` with its limits the wrong way round is undefined, and some graphics cards return nothing useful.
- Never divide by a distance that can be 0, nor take `pow` or `sqrt` of a number that can be negative. On the edge of a triangle, smoothed pixels get values from slightly outside it.
- `dFdx` and `dFdy` compare neighbouring pixels. With WebGPU some graphics cards, such as Apple's, compare pixels of two triangles along the side that they share. The direction of a face, `cross(dFdx(p), dFdy(p))`, then belongs to neither, and a relief that depends on it gets a row of dark dots there. Flatten it with the second value of `bumped(relief, even)`, as `ground.js` does.

`test/shaders.test.js` has three.js write every shader for both without a graphics card, and fails if a name does not exist or a texture is read as it must not be. Only a browser compiles them. Look at a change both with `?webgpu` and with `?webgl`: something can be wrong in one of them alone.

## Noise (`detail.js`)

`fbm(p)` is layered noise in 0..1, and one unit of `p` is about one blob. `cracks(p, width)` is 1 along the joints between cells. Both read small textures with mipmaps, so they fade out when they get smaller than a pixel. Use them instead of noise computed in the shader, or distant walls shimmer. `SHARED` holds what every shader may read: the time, the night, the clouds and whether the camera is in a house.

## Surfaces (`surfaces.js`)

`surface(name)` returns one shared `WorldMaterial`. Each entry in `DETAIL` is a function that edits the colour `c`, the relief `h` in metres, the roughness `r` and the light it gives off, `shine`. It can read `uv` (metres, lined up between neighbouring parts), `rnd` (fixed for each part), `edge` (metres to the nearest edge) and `above` (metres over the ground, for dirt and splashes).

A new surface needs an entry in `DETAIL`, and optionally in `LOOK` (material settings) and `BEVEL` (edge radius).

## Rooms (`surfaces.js`, `interior.js`)

A room is lit by its own fire, its lamp and the sky in its windows, without lights of three.js: `roomLight()` holds their places, and `surface(name, false, light)` returns a material for that room. Windows give daylight by the angle they fill as seen from each point, so the wall beside one is brighter than the far corner. The outer face of the door counts as street.

Rooms on the ground floor are drawn while the camera is within about 30 m. Their panes are clear up to 15 m and by 24 m look like those of upper floors. What stands in them throws shadows only for a camera inside or within 9 m of the house (`SHADED`); the door always does, or the sun would shine through it. The rooms above are drawn only while the camera is in their house, on the same floor or the next one; from the street their windows are dark by day and some are lit at night. After dark a room seen from the street is drawn brighter than from inside, as the eye would find it; `SHARED.uInside` is 1 for a camera in a house.

## Ground and paths (`ground.js`, `paving.js`)

Sand, turf, rock layers, snow and gravel are mixed per pixel by height and slope. Where noise decides the border between two of them, the join looks natural. On steep faces noise is read from three sides, or it would stretch. `turf()` is shared with the grass blades so they blend into the ground. Paths are separate stones cut to fit each other.

Close to the camera, rock comes out of the soil one whole block at a time (`blocks`), and the bed of a river is made of separate stones (`cobbles`). Only what changes slowly may decide which stones show, or it cuts through them. Snow fills hollows first and ends sharply.

Colours may change sharply, the relief `h` may not. The light follows its slope, so a steep rise shows the tiny steps between the values of a texture as rows of dots. Where a border must be sharp, let the colour change over a few centimetres and the relief over a longer way, as `rocky` and `rise` do.

Boulders are laid along the slope under them and lowered until their sides touch it (`bed` in `plants.js`).

## Plants (`trees.js`, `leaves.js`, `plants.js`)

Trees grow by branching, then carry cards with a picture of a twig, painted by `PICTURES` in `leaves.js`. Leaf normals point out of the crown, which lights it as one soft volume, and leaves let the sun through. To add a species: where it grows in `TREES` (`recipes.js`), how it grows and its colours in `SPECIES` (`trees.js`), and if needed a new picture. `trunk` in `TREES` is the circle a player bumps into. `broadleaf` keeps the trunk inside it up to `HEAD`, where the first limbs leave, and a test measures every species. `limbs` is how far the thick ones reach, so that no tree is planted where the ground beside it climbs up to them.

Grass, flowers and pebbles are drawn in square chunks, with simpler and fewer plants far away. `density` in `view.update` scales their number.

## Sky and time of day (`sky.js`, `horizon.js`)

`HOURS` lists light, sky and lamps by the height of the sun; what lies between two rows is blended. Change a row for another mood. At night the sky gives most of the light and `FINAL` lowers the contrast: moonlit walls must stay readable away from the lamps. The blue is kept out of rooms, or their firelight would look green; the softer contrast holds there too. `atmosphere.setHour(21)` moves the sun, but the lights of three.js belong to you: after it, call `update()` on the environment and set your directional light, as `setHour` in `main.js` does. `createEnvironment` lights the shade from the same colours, plus warm light from the ground.

`cloudy(sky, direction)` draws the clouds, for the sky and for its reflection in the sea. The thin veils above are noise. The cumulus along the horizon come from a panorama that `heapChannels` in `detail.js` paints once: round puffs that carry smaller puffs, on flat bases. It keeps which way their surface leans, not their colour, so the sun or the moon can light them from any side. For more, larger or lower clouds, change the numbers there.

`createHorizon` puts mountains and islets behind the world. Pass `horizon: false` to `buildWorld` to leave them out.

## Image (`pipeline.js`)

In this order: the scene in HDR, the water, occlusion at two scales together with the light that surfaces throw on each other, lamps, haze with shafts of sun, bloom, depth of field, AgX tone mapping and grading. `QUALITY` holds the steps of each. The grading, at the end of `FINAL`, gives the picture its sunny look: more contrast and light, warm highlights and cool shadows, with the brightest tones bent towards white. Change it there for another mood. If a scene looks flat, check in this order: sun height (low sun shows relief), environment light too strong, occlusion missing, haze too thick.

`pipeline.setWorld({ root, radius, center, lights })` is optional. Without it there are no shafts of sun and no lamps. Of `view.lights`, those whose light reaches into the picture are lit, the nearest 8, 16 or 24 of them depending on the quality. They cost no light of three.js and cast no shadows.

While the pipeline draws the scene, the alpha channel says what a surface is: 0.5 for grass and leaves, which lamps light on both sides, 1 for the rest, and 2 for rooms, which the lamps of the street do not reach through the walls. Leave the alpha of your own opaque materials at 1.

The steps that read the picture limit it to values from 0 to 1000. Without that, one broken pixel (infinite or not a number) would turn into a black square, because bloom spreads it.

The first picture of a world needs about 60 shader programs. `render` compiles them one after another, and the page stands still meanwhile. `await pipeline.prepare(scene, camera, water)` does it side by side and lets the page go on. Put a new pass in the list in `prepare` too, or the page stands still while it is compiled.

## Water (`water.js`)

Pass the object from `createWater` to `pipeline.render(scene, camera, water)`. The pipeline draws the scene, copies its colour and distance, and draws the water on top. That lets the water bend what is under it, absorb light by the metres it crosses, and mirror what is on screen. `mirror` in `QUALITY` is the number of steps of a reflection: 0 mirrors only the sky. Reflections cannot show what is off screen. Four rays are averaged for each place; a bright window that only one of them meets counts for little, or the water would sparkle with specks at night.

Without the pipeline, add `water.group` to the scene. It is then see-through and mirrors only the sky.

`setGround({ texture, size, seabed, center, river, whale })` takes the picture from `createGroundMap(heights, n, size)`, which works with any square grid of heights, so the sea does not need the rest of the engine. The picture also holds the distance to the shore, which drives the breakers. Let the floor sink to `seabed` towards the edge of the map: the water hides it by then, while a floor that ends higher up shows as a straight line in the sea. `river` is the geometry from `createRiverGeometry(world)`, or nothing. `whale` is the object from `createWhale`, or nothing.

The river's ripples ride on travel time: `flow.x` is the seconds the water needs from the spring, so the pattern moves at the speed of the current and stretches on falls. White water comes from `flow.z`, how much the river drops there.

What lies far away is mirrored along a smoother surface than the one that is drawn, and drawn out up and down. A ray that followed every ripple would find sand in one place and leaves in the next, and the water would look grainy.

## The whale (`src/world/whale.js`, `src/render/whale.js`, `spray.js`)

- What it does is data: `ROUND`, `BREATHS`, `DIVE` and `LEAP` say when, and `CRUISE`, `TOP` and `DEEP` how deep it swims. Each part of its body follows the part before it, so it bends by itself.
- `OUTLINE` is its body seen from the side and from above, a row for every half metre or so. `MOUTH`, `FLIPPER`, `FLUKES` and `FOLDS` are the rest. Another whale starts with other numbers there. `SKIN` paints it: pale patches, scars, barnacles, a film of water in the air, and webs of light under water.
- `KINDS` in `spray.js` lists what each event throws into the air. Water flies up in fingers (`jets`), tears into froth, strings and drops, and falls back. Where every drop goes follows from the time of the event alone.
- `STIR` says what each event leaves on the sea: foam that dissolves, rings that run outwards, and smooth water behind its flukes. `STIRS` in `water.js` is how many of them can show at once.
- Things that swim or walk about need `mesh.userData.moves = true`. Shafts of sun use one picture of the shadows, and they would stay where they were.

## Less detail far away (`simple.js`)

A triangle smaller than a dot of the picture costs as much to colour as a large one, so from the air a world of fine triangles is dear. Far things are therefore drawn in plainer shapes:

- `withSimple(shape, simple)` puts a plainer version of a shape behind it in the same lists, and `drawSimply(mesh, ranges, far)` picks which one is drawn: the plain one in shadows and beyond `far`. `Kit` does it for `box`, `shingle`, `ball` and `ring`. Paving and the river do it too.
- `byDistance(mesh, ranges, far)` picks for each copy of an instanced mesh by itself. Trees and rocks use it. It needs `update(eye, lens)` in every frame, which `view.update` calls.
- `drawLevels(mesh, levels)` takes any number of versions. The ground has three, `LEVELS` in `ground.js`: farther away, parts that are nearly flat become one piece. The floor of the deep sea is coarse from everywhere.
- The sea leaves out every second ring when the camera is high above it.

Shadows are drawn from the sun, but as fine as they look from the camera of the last picture.

`far` is in metres for a lens of 90 degrees, so zooming in brings the details back. From the air this saves a third of the triangles, and in a still picture the difference cannot be seen without enlarging it.

Large sets of parts and the ground are split into squares of the map, so what lies behind the camera is not drawn. The ground, the mountains on the horizon and the sky have the dearest shaders and come last (`renderOrder` 1 to 3), so they colour only what stays visible. Leave your own solid things at 0.

## Smoke and fire (`smoke.js`)

Smoke rises from `kit.smoke` and flames from `kit.fires`, which `buildWorld` collects while it builds chimneys and campfires. Both are billboards moved in the shader.
