# Using a world in a game

```js
const atmosphere = createAtmosphere({ hour: 15.5 });  // sun, sky and haze; everything below reads it
const world = generateWorld('village', 26);           // plain data, always valid, throws if the recipe cannot work
const view = buildWorld(world, { atmosphere });
scene.add(view.root);
water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale });
pipeline.setWorld({ root: view.root, radius: world.radius * 1.3, lights: view.lights });   // shafts of sun and lamps
// every frame
view.visitors = [player.position];                    // everyone who may pass a door, where they are in this frame
view.update(seconds, camera, density);                // wind, smoke, rooms, and how much grass to draw (0 to 1)
water.update(seconds); pipeline.render(scene, camera, water);   // do not add the water to the scene yourself
// before showing another world
view.dispose();                                       // frees this world, keeps shapes and materials shared by all
// when the game no longer needs any world
water.dispose(); sky.dispose(); pipeline.dispose(); environment.dispose(); disposeShared();
```

`src/main.js` is a complete example: it also makes the `sky`, the `water`, the `environment` and the lights, and its Walk button puts you in the world on foot (`src/walk.js`).

## What the pieces expect

- Leave `view.root` at the origin, without scale. The ground shader, the water and `heightAt` use world coordinates.
- Share one `atmosphere` between `createSky`, `createWater`, `createPipeline`, `createEnvironment` and `buildWorld`.
- The lights of three.js are yours. Set your directional light from `atmosphere.sunDirection`, `sunColor` and `strength`, and set `scene.environmentIntensity` to `atmosphere.ambient`. After `atmosphere.setHour(...)`, set them again and make a new environment: `setHour` in `main.js` does it.
- `createEnvironment` returns a render target: assign its `.texture` to `scene.environment` and call `.dispose()` on the target when finished. Making one takes a moment, so for a day that passes by itself renew it every few seconds, not every frame.
- `createPipeline` takes over the renderer: tone mapping, exposure, pixel ratio and size. It draws to the screen. Call `pipeline.setSize` instead of `renderer.setSize`, and `pipeline.dispose()` when finished.
- `view.update` picks plants, far trees and rooms for one camera. For a second picture of the same world, such as a mirror or a map from above, call it again with that camera and the same `seconds` just before you draw that picture.
- If the game already has post-processing, keep it and leave out `pipeline.js`. Surfaces, plants and water work without it, but there are no lamps at night, no haze and no shafts of sun. Add ambient occlusion: much of the realism comes from it.

## In a worker

`generateWorld` does not load three.js. Methods are lost when data crosses a worker, so restore them:

```js
// worker
postMessage(generateWorld(recipe, seed));
// page
const world = reviveWorld(event.data);
```

## Movement and collisions

- Ground: `world.field.heightAt(x, z)` is exactly the surface that is drawn near the camera, but for the stones of the paths, which rise a few centimetres. From about 40 m on, and on the floor of the deep sea, the ground is drawn a little plainer: a few centimetres off as a rule, about 40 in the worst spots. `slopeAt(x, z)` is rise over run.
- Two questions from `src/world/walk.js` answer nearly everything, and need no three.js. `src/walk.js` is a small walker that uses them.
  - `walkAt(world, x, z, y)` is the height to stand at: the deck of a bridge, the pier, a floor, the stairs or the doorstep of a house, or else the ground. It may be up to 1 m above the feet, and your game says what is too high to step up.
  - `blockedAt(world, x, z, playerRadius, y)` says whether something solid is in the way: a wall, an open door, a railing, furniture, a tree, a rock, a prop, a fence or a lamp.
- `y` is the height of the player's feet before the step. **Without it nobody gets upstairs**: both then answer for the ground floor, where the stairs are closed. With it, stairs need no code of their own:

```js
const parts = Math.ceil(Math.hypot(dx, dz) / 0.2);   // this frame's way, in steps of 20 cm or less
for (let i = 0; i < parts; i++) {
  const x = player.x + dx / parts, z = player.z + dz / parts;
  if (blockedAt(world, x, z, 0.3, player.y)) break;
  const floor = walkAt(world, x, z, player.y);
  if (floor - player.y > 0.4) break;                 // too high to step up. Any way down is allowed
  Object.assign(player, { x, y: floor, z });
}
```

- In a jump, `walkAt` with the height of the feet says where the player comes down. Give `blockedAt` that floor instead of the feet, and stop the jump at the ceiling, `b.y + room.floor + room.height`. Feet more than 1.8 m above a floor count for the storey above it.
- Keep the steps as short as that. The steepest stairs climb 0.36 m in 20 cm, and a fast player with longer steps would stop there or pass through a fence. Steep land and deep water do not block: compare `slopeAt` and `waterAt` with your own limits.
- The rails of bridges and of the pier have no collision: `deckAt(bridge, x, z)` and `pierAt(world.dock, x, z)` are null beside the deck. Something under a bridge, such as a boat, needs `heightAt`.
- Water: `world.field.waterAt(x, z)` is the height of the river or the sea over a place, or null on dry land. It is the surface that is drawn, without its waves, to within 1 cm, and 7 cm where a river fades into the sea. A river far away is drawn plainer, like the ground. The river's course is `world.river.points`.
- A `THREE.Raycaster` hits the full shape of the ground and the river, however far the camera is, but for the floor of the deep sea, which has only its plainer shape. Ask `heightAt` there.
- For a physics engine: `footprint(plan)` gives the shape of a building, and `roomOf(plan, storey)` what is solid on each floor: `floors` are the boxes of its furniture, `rails` the railings and the handrail on the wall, and `stairs` the flight, a ramp from `from` to `to` that climbs `rise` metres. All are in the building's own axes for `toWorld`, and the floor is at `b.y + room.floor`. Trees, rocks and bushes are circles with a `radius`; some rocks stand in the river. The circle of a tree is its trunk. Thick limbs hang 1.85 m or more above whatever one can stand on under them, on a slope or beside a bridge too; leaves and thin twigs stop nobody. Props with a `width` and a `depth` are boxes turned by `angle`, the rest circles. Fences are lists of points; `FENCES` in `src/world/props.js` has half the thickness of each kind, 0.1 or 0.24 m.
- Paths, doorsteps and doorways are free of all of these and of walls, 0.4 m to each side of their middle line. The path to a door leaves a gap in the fence.

## Houses that people enter

- Every floor of a `house` or `town` building is furnished and can be reached by its stairs. Towers, attics and balconies are closed.
- Doors open for whoever is in `view.visitors` and shut behind them. Put everyone in it who passes doors, enemies too, before `view.update`: `{ x, y, z }` of their feet, so that a door stays shut under somebody who walks upstairs. A door is wide open once they are 1.65 m away, however fast they come, so nobody runs through a closed one. It can be seen from any distance: a room whose door is open is drawn. `blockedAt` always takes doors as open, and stops a player at the leaf where it then stands.
- Rooms are drawn for the camera's place in the world, so it may hang on the player or on a boom. Upper rooms appear only while the camera itself is in the house: keep a boom inside the walls while the player is.
- `roomOf(building.plan, storey)` says what is in a room and where, for quests, loot or enemies: `furniture` lists each piece with its `kind`. Storeys count from the ground floor, 0, to `plan.floors - 1`. Every room has a fire, and a walker with a radius from 0.2 to 0.32 m gets from the street to each of them and back. The same goes for every place in a room that `blockedAt` calls free, so enemies and loot can go there, at the height that `walkAt` gives. The few places that furniture shuts off, `cutOff`, count as blocked.
- `roomAt(building, { x, y, z })` is the storey that a place is in, or null outside. Ask it for the height of a head, not of the feet.
- `walker.enter(world, { x, y, z }, lookAt)` can start on any floor, at the height `y` of that floor.
- Plans are frozen once their room is known. To change a house, give it a new plan and measure it again before `buildWorld`: `b.plan = { ...b.plan, floors: 1 }; b.reach = reachOf(b.plan);`. Then ask `validateWorld` what no longer fits. It gives the reason if the plan cannot be built. Another `width` or `depth` moves the walls, so it may also name the door, the end of the path, or things that now stand in a wall: move or remove those too.
- For a game in which nobody goes in, pass `rooms: false` to `buildWorld`: windows are dark and doors stay shut. Then call `blockedAt(world, x, z, radius, y, false)`: whole houses are solid.
- Eyes get used to the dark. `main.js` raises `renderer.toneMappingExposure` 1.6 times, over about a second, while the player is indoors.

## The whale

- `whaleAt(world.whale, seconds)` in `src/world/whale.js` is where the whale is at a moment: `x, y, z` for the middle of its body, `heading`, `pitch` and `roll`, 13 `joints` from its snout to its flukes, and `back`, the height of the middle of its back. `topOf(pose)` is the height of its highest part, flukes and flippers included, to within 25 cm near the surface. For a photo quest or a lookout ask for 0.5 or more: then something of it is surely above the waves. It gets there in nearly every breath, and in every dive and leap. Neither needs three.js or a memory of what was before, so a server and every player with the same clock see the same whale.
- `whaleEvents(from, to)` lists what it does between two moments: `blow`, `flukes`, `dive`, `leap` and `land`, each with its `time`. Call it once a frame with the last and the new time to start sounds, a rumble or a photo quest. No event is lost or told twice.
- `view.update(seconds, camera, density)` moves the whale that is drawn, with everything else that moves. Give it the clock that you give to `whaleAt`. Seconds since 1970, as a server has them, work too. Wind and waves run on for 10 hours or more before they skip once.
- `placeOn(pose, d, x, y)` is a place on its body, `d` metres behind the snout, `x` to its left and `y` up: to hang a harpoon, a rider or a camera on it.
- It has no collision and does not see boats. Its route, `world.whale.route`, keeps 7 m or more from the pier, in water at least 8.7 m deep.
- Pass `view.whale` to `water.setGround`, or there is no spray, foam or ring on the water. A recipe without `whale: true` gives null for `world.whale` and `view.whale`.

## Saving

Save `{ recipe, seed, version: VERSION }` and the player's progress separately. If `VERSION` changed, tell the player or keep the old generator. `fingerprint(world)` gives a checksum to compare the worlds of two players, or of a player and a server.

## Cost

Time for a whole frame, waiting for the GPU, on an Apple M2 Max with Chrome, other programs open, and a screen of 1280 x 720 at pixel ratio 2. Medians of the four recipes for `high`, of a village and a town for the others:

| Quality | Pixels drawn | Milliseconds |
|---|---|---|
| `high` | 1920 x 1080 | 12 to 17, on foot 9 to 13 |
| `medium` | 1600 x 900 | 10 to 13, on foot 8 to 10 |
| `low` | 1280 x 720 | 7 to 10, on foot 6 to 9 |

After dark the lamps add up to 2 ms.

A frame at 60 per second has 16.7 ms. Slower machines need a lower quality: measure your own game on the slowest device you support. `window.__STATS__` in the example gives frames per second, draw calls and triangles.

A frame is 2.2 to 5.2 million triangles in 250 to 720 calls, counting shadows. `low` draws nearly as many as `high`, because most belong to buildings and trees. If triangles are the limit, use a recipe with fewer of both, or bring nearer the distances from which plainer shapes are drawn ("Less detail far away" in [rendering.md](rendering.md)). Each room is about 80,000 triangles in 40 meshes. That of the ground floor is drawn while the camera is within some 30 m or its door is open, those above only while the camera is in the house.

In Chrome, generating takes 0.6 to 1.1 s and building 0.7 to 1 s. Some seeds need several attempts: of 240 test worlds, made eight at a time, the slowest took 5.7 s. Do both behind a loading screen, or generate in a worker.

For a fast game or a phone, start with `quality=low`, which removes bloom, blur, shafts of sun and reflections of the shore, shrinks shadows and draws 35% of the grass. When the world shares the GPU with other effects, lower these first: pixel ratio, reflections (`mirror`), haze (`mist`), occlusion (`ao`), grass.
