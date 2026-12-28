# Buildings, rooms and props

`planBuilding(seed, { kind, style })` in `plans.js` decides the measurements, without three.js. `buildBuilding(kit, plan)` in `buildings.js` makes the parts. Kinds: `house`, `town`, `tower`. `NEEDS` in `plans.js` lists what the plan of each kind holds and how small and how large it may be: in a smaller house there is no place for a door, a fire and stairs. Anything else in a plan is refused, and `faultOf(plan)` says why.

## Kit

```js
const kit = new Kit();
kit.at([x, y, z], [turnY, tiltX], () => {                 // move the origin; calls nest
  kit.add('box', 'wood', [0, 1, 0], [2, 0.1, 0.3], vary(random, '#6b4a35')); // shape, surface, centre, size, colour, [rx, ry, rz]
});
scene.add(kit.build());                                    // one instanced mesh per shape and surface
```

Shapes: `box` (rounded edges at any size), `shingle`, `gable`, `cylinder`, `cone`, `ball`, `bud` (a ball seen from afar), `barrel`, `sheet` (hanging cloth), `ring`, `cap` (half a pipe, for ridges and lids), `leaf`, and the vessels `jar`, `bowl` and `sack`. Add one to `PROTOS` in `kit.js` as a unit-sized geometry. If it has more than some 40 triangles and is used often, give it a simpler twin in `SIMPLE`, which is drawn in shadows and from far away.

Every box comes out up to 6 mm larger than asked, because two faces in one plane flicker. Where it matters which of two parts is seen, such as a post beside plaster, set that one 1 or 2 cm forward yourself.

Set `kit.floor` to the height of the ground before each building, so that dirt and moss gather at its foot. `kit.light(at, reach)` adds a lamp for the night, and `kit.smoke` and `kit.fires` collect the places where smoke and flames start. Parts added inside `kit.hinge(at, draw)` form a leaf that `kit.swing` turns, as doors do.

## Ready-made parts (`parts.js`)

- `wall`: faces +z with real holes. Openings are `{ kind: 'window' | 'door' | 'blind', x, y, w, h, arch, shutters, flowers }`. A `blind` one is a bricked-up window, for a wall that has shelves behind it. Framed styles get beams and braces.
- `masonry`: staggered stones, cut to fit around `holes`. `gableRoof`: every tile, barge boards, rafters and ridge. `gableEnd`: the triangle under it.
- `coneRoof` for towers, `pentice` for the small roof over a door, `strut` for a beam between two heights.
- `steps`, `chimney` and `stack` (a chimney that starts at the ground), `foliage` for bushes and flower boxes, `ivy`.

A building's front faces +z and stands on y = 0. Its base goes 0.7 m down, which hides uneven ground.

## New style

Add an entry to `STYLES` in `styles.js`; the fields are explained above the list, and `inside` and `breast` are for the rooms. Use three or four close roof colours, never one. See it with `gallery.html?kind=house&style=<name>`. The gallery opens the door for you when the camera comes near.

## New kind

1. In `plans.js`, return its measurements from `planBuilding`. A rectangular plan needs `width` and `depth`, a round one `radius`. List all of them in `NEEDS`: a number with its least and most, anything else with the values to choose from. A plan with a field that is not in the list is refused.
2. If it is not one rectangle or circle, describe its shape in `footprint`, and its entrance in `doorOf`. Placement, paths, plants and validation all read those two.
3. In `buildings.js`, write the builder and add it to `BUILDERS`. The door must be where `doorOf` says.
4. Add it to the list in `gallery.js` and look at it up close.
5. Add it to the list of kinds in `placeBuildings` and to `village` in the recipes.
6. Without more work it is solid, like a tower.

For one that people enter, with a rectangular plan:

1. Give the kind a height in `STOREY` (`plans.js`). That alone makes `roomOf` furnish its floors and put stairs between them, collisions let people in and `interior.js` draw the rooms.
2. Give `openingsOf` the doors and windows of each floor. The front of the ground floor needs exactly one `door`, at `doorOf(plan).x`. Leave out windows that end up behind the fire or a flight of stairs, as the other kinds do. Outside and inside read the same list.
3. In the builder, hand these openings to `wall`, with `room: true` on the ground floor and `room: 'above'` on the others. Windows below then become clear panes, those above do so once the camera is inside, and the door hangs on a hinge. Without such a door `createRooms` stops with an error.
4. In `NEEDS`, ask for at least the 6 x 4.5 m of the smallest building there is now, or furniture will not fit.

The test "every kind of building with a storey can be entered and drawn" then covers it.

## Rooms and furniture

`roomOf(plan, storey)` in `rooms.js` decides, as plain data, the free floor and what stands on it. Storeys count from the ground floor, 0. `interior.js` draws floor, walls, ceiling, curtains, pictures and lamps, `stairs.js` the stairs and their railings, and `furniture.js` the pieces. `useOf` says what a storey is for, such as a bedroom or a study, and `FITTINGS` what stands in each.

`stairsOf` in `plans.js` places the stairs, and `STAIRS` holds their width, the height of a step and the room before the first one. All flights of a building stand over each other and climb the same way, so the opening in every floor is at the same place. If you move them, move what depends on them: the windows that `openingsOf` leaves out, and in `furnish` the floor that `keep` holds free.

For a new piece of furniture:

1. Give it a line in `FURNITURE` (`rooms.js`): width, depth and height, with its back to -z. Those of more than 0.9 m never stand before a window.
2. Say where it goes in `furnish`: `against(kind, side, u)` stands it at a place along a wall, `some(kind, sides)` tries several, `put` places it anywhere. They return false where it does not fit. Pieces that come first get the best places. They stand less than 0.4 m apart or leave 0.74 m to walk between them (`GAP`), so nobody gets stuck. `walkThrough` then walks through the room, and a piece that shuts off a large part of it, the fire or the stairs is taken out again.
3. Draw it in `DRAW` (`furniture.js`), standing on y = 0. It must stay inside its width and depth, which are its collision box. `hand(kit, r)` has short names for wood, cloth, iron and clay in slightly different colours.
4. Look at it with `gallery.html?kind=house&inside`, or `&inside=1` for the floor above, by day and with `&hour=22`.

What only hangs or lies flat, such as rugs, pictures and herbs, belongs in `details` in `interior.js`, which keeps it clear of windows and tall furniture.

## New prop or fence

Props are things people leave around: wells, stalls, carts, gardens, campfires.

1. Give it a line in `PROPS` (`src/world/props.js`): `round(radius, bare)`, or `box(width, depth, bare)` for something long. That is the shape a player cannot enter, and `bare` is how much of it has no grass.
2. In `placeProps`, decide where it goes and call `add(kind, x, z, angle)`. It returns false when the place is wet, uneven, on a path or taken, so try several.
3. Draw it in `DRAW` (`src/build/props.js`), standing on y = 0 with its front to +z. Up to a height of 1.3 m it must stay inside that shape; a test measures it. A third number after `bare` lets it lean with the ground, by that much at most. Without it the thing stands upright.

Fences are lists of points in `world.fences`; `buildFence` draws the `picket`, `rail` and `stone` kinds between them. A new kind also needs half its thickness in `FENCES` (`src/world/props.js`), which players bump into; a test measures the drawing against it.

## What makes a building convincing

- Depth: windows sit 0.1 m inside the wall, sills and beams stick out, upper floors lean over.
- Structure: something visible holds every overhang.
- Wear: plaster falls off, stones differ, tiles are slightly crooked.
- Joins: cover each corner and edge with a beam, stone or trim.
