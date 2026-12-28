# Worlds and recipes

A recipe is one entry in `src/world/recipes.js`. Copy the closest one and change it.

| Field | Meaning |
|---|---|
| `radius` | metres from the centre to the coast, about 60 to 120. When you change it, change the numbers of houses, trees and mountains with the area, and the size of the mountains with the radius. Rocks, bushes, grass and flowers follow by themselves |
| `hills` | height of the rolling land, 1 to 3 |
| `mountains` | `count`, and ranges for `height` and `width`. Keep the width at or above the height, or peaks turn into needles |
| `snow` | height where snow starts. Above the tallest peak for none |
| `village` | how many `house`, `town` and `tower` buildings to try to place |
| `trees` | how many of each species: `oak`, `maple`, `birch`, `cherry`, `willow`, `pine`. Willows only grow beside a river |
| `grass`, `flowers` | tufts per square metre, and flower density from 0 to 1 |
| `river` | optional. Width in metres at the spring and at the sea, such as `[2.4, 4.6]`. Leave it out for a dry island |
| `whale` | optional. `true` if a humpback whale swims around the island |
| `styles` | optional. Looks for each kind, such as `{ house: ['seaside'], town: ['town'] }`. The names are in `styles.js` |
| `ground` | colours: `sand`, `grass`, `meadow`, `soil`, `rock`, `cliff`, `snow` |

Then add `test/<name>.test.js` with `checkSeeds('<name>', <fewest buildings you accept>)`.

## Order of generation

1. `createLand`: coast, hills and ridged mountains, then rain that carves gullies, about one drop for every two points of the grid.
2. `findCenter`: the flattest dry place becomes the square.
3. `carveRiver`: the cheapest way for water from high ground, past the village, to the sea. It cuts the bed, turns steep parts into pools and falls, and fixes the banks, which later may rise to meet a path but never sink. `placeBridges` then picks up to two level crossings.
4. `placeBuildings`: puts one building across each bridge if it fits, picks gentle ground and levels a plot for it.
5. `walk` and `pave`: the cheapest path from the square to each door and to the pier, over the bridges and never through the river, cut to a grade a person can climb. Where it climbs in bends, two stretches stay 4.6 m apart if one lies much higher; closer ones share one slope.
6. `slopeBanks`: beside everything people built, the land climbs or falls gently at first and then more steeply, so a path cut into a hill runs between slopes, not walls.
7. `keepWalkable`: ground beside a path that is still too steep to walk on stops being path. Bridges that no path uses are dropped. Then lamps, `placeProps` (wells, stalls, carts, fences...), trees, rocks, bushes, grass and flowers, each keeping clear of what is already there. `layRoute` finds the way of the whale: a ring around everything shallower than 8.7 m, clear of the pier.
8. `validateWorld`. If it finds a problem, the layout is drawn again from the same seed, up to 12 times.

Everything that moves the ground comes before anything that stands on it. `field.fixed` says who may still move a point: see `FIXED` in `terrain.js`. Check `field.heightAt`, `field.slopeAt`, `field.pathAt`, `field.riverAt`, `field.waterAt` and `blockedAt(world, x, z, gap, undefined, false)` before placing something.

## When a recipe is not enough

Recipes set numbers, colours and looks. Craters, lava, canyons, lakes or a new tree need code: terrain shapes in `createLand`, where a species grows in `TREES`, how it looks in `SPECIES`, ground materials in `ground.js`. Put the switch for them in the recipe. An island with no buildings is fine: set `house`, `town` and `tower` to 0.

## Limits

- The map is one square of 2.75 times the radius with a point every half metre (`STEP` in `terrain.js`). A larger radius means more points, not coarser ground, so time and memory grow with its square: at 120 m the ground has 437,000 points. For a larger world, make several islands.
- Heights are one value per point, so there are no caves or overhangs. Build those with `Kit` or separate meshes.
- One river per world, without branches, and at most two bridges. About one world in twenty has a river but no bridge, because no bank was level enough.
- `validateWorld` checks:
  - data: every list, grid and number is there, has the right type and a plausible size, and buildings can be built, so a damaged save gives a message at once instead of a crash or an endless check;
  - water: the river runs downhill inside its banks, the grid has water where its course runs and nowhere else, bridges and the pier meet the ground, the boat floats, and the whale has deep water under it all the way, on a route without sharp turns;
  - sizes: what a player bumps into is what is drawn, so the `reach` of a building, the `radius` of a plant and the measures of a prop must be those of its plan, species or kind;
  - things: each stands on the ground, and none reaches into a building, a lamp, or the way over a path, a bridge or the pier. The thick limbs of a tree hang above the head of a player. A prop keeps the whole circle of its `radius` out of the walls;
  - buildings: on even ground, clear of water, bridges, the pier and each other, with the door where its path ends;
  - paths: dry, 0.4 m or more from every wall and thing, on through the door, without a step or a wall of earth beside them, and never steeper than `MAX_GRADE` over any 2 m.
- It knows nothing about gameplay: a game with locks, keys or jumps needs its own checks on top.
