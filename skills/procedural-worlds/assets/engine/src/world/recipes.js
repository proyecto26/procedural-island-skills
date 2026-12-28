/**
 * World types as data. Copy an entry, change its numbers and you have a new kind of world.
 *   radius     metres from the centre to the coast      mountains  how many, how tall and how wide
 *   snow       height where snow starts                 village    houses, town buildings and towers
 *   river      optional, its width in metres at the spring and at the sea: [2.4, 4.6]
 *   whale      optional, true if one swims around the island
 *   styles     optional, the looks of each kind: { house: ['seaside'] }, from STYLES in styles.js
 *   trees      how many of each species                 ground     colours of the terrain
 */
/** How high the head of a player is, in metres. Up to there a trunk stays inside its circle; thick limbs hang above it. */
export const HEAD = 1.85;
/**
 * Where each species grows; SPECIES in trees.js says how it looks, and a new one needs an entry in both.
 *   gap    metres between trees             trunk  radius a player bumps into, at scale 1     size   smallest and largest scale
 *   from, to  metres above the sea          slope  steepest ground, up per metre              grove  -1 grows anywhere, 0.3 only in dense groups
 *   limbs  optional, how far from the trunk thick limbs reach, in metres at scale 1: no bank or bridge may come near them
 *   near, far  optional, metres from the middle of the village                                bank   optional, only this close to the river
 */
export const TREES = {
  oak: { gap: 5, trunk: 0.4, limbs: 3, size: [0.8, 1.35], from: 2, to: 12, slope: 0.5, grove: -0.25 },
  maple: { gap: 4.6, trunk: 0.36, limbs: 2.5, size: [0.75, 1.15], from: 2, to: 13, slope: 0.5, grove: 0.02 },
  birch: { gap: 2.8, trunk: 0.22, size: [0.75, 1.2], from: 2, to: 16, slope: 0.6, grove: 0.08 },
  cherry: { gap: 4.2, trunk: 0.35, limbs: 1.5, size: [0.8, 1.15], from: 2, to: 10, slope: 0.4, grove: -1, far: 38 },
  willow: { gap: 5.5, trunk: 0.42, limbs: 3, size: [0.8, 1.15], from: 1.4, to: 9, slope: 0.6, grove: -1, bank: 4.5 },
  pine: { gap: 3, trunk: 0.3, size: [0.7, 1.4], from: 2.6, to: 60, slope: 0.95, grove: -0.2, near: 16 },
};
/** The radius a player bumps into, of a rock and a bush at scale 1. */
export const SOLID = { rock: 0.95, bush: 0.9 };
const GROUND = { sand: '#d9c08c', grass: '#46682a', meadow: '#74833a', soil: '#67553d', rock: '#7d766c', cliff: '#5d564e', snow: '#eef3f8' };
export const RECIPES = {
  village: { radius: 81, hills: 2.4, mountains: { count: 2, height: [26, 36], width: [35, 45] }, snow: 31, river: [2.6, 5.2], whale: true, village: { house: 9, town: 0, tower: 2 }, trees: { oak: 64, maple: 15, birch: 44, cherry: 20, willow: 10, pine: 128 }, grass: 13, flowers: 1, ground: GROUND },
  town: { radius: 96, hills: 1.6, mountains: { count: 1, height: [31, 41], width: [38, 46] }, snow: 48, river: [3.2, 6], whale: true, village: { house: 6, town: 9, tower: 2 }, trees: { oak: 78, maple: 27, birch: 40, cherry: 16, willow: 12, pine: 62 }, grass: 11, flowers: 0.6, ground: GROUND },
  alpine: { radius: 94, hills: 3.2, mountains: { count: 4, height: [38, 55], width: [43, 58] }, snow: 15, river: [2.8, 5.4], whale: true, village: { house: 6, town: 0, tower: 2 }, trees: { birch: 44, pine: 300 }, grass: 9, flowers: 0.4, ground: { ...GROUND, grass: '#4a6238', meadow: '#74804a', rock: '#797670', cliff: '#575551', sand: '#b5aa94' } },
  volcanic: { radius: 88, hills: 2.6, mountains: { count: 1, height: [43, 53], width: [55, 63] }, snow: 90, whale: true, village: { house: 8, town: 0, tower: 3 }, trees: { oak: 17, maple: 14, pine: 68 }, grass: 5, flowers: 0.3, ground: { ...GROUND, sand: '#4b4744', grass: '#5a6b2c', soil: '#53483f', rock: '#4c4743', cliff: '#322e2d' } },
};
