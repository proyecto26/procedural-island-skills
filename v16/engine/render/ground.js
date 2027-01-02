import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, cross, dFdx, dFdy, diffuseColor, dot, exp, float, floor, Fn, fract, fwidth, If, length, Loop, max, min, mix, normalGeometry, normalize, positionGeometry, pow, property, sin, smoothstep, sqrt, step, sub, texture, vec2, vec3 } from 'three/tsl';
import { details, fbm, fbm2, shared, SHARED } from './detail.js';
import { bumped, pixel, relief, rough, WorldMaterial } from './material.js';
import { ebb, islandHash, islandNoise } from './noise.js';
import { drawLevels } from './simple.js';
import { createGroundMap } from './water.js';

/** Colour of the turf at a place. Grass blades use it too, so they melt into the ground. */
export const turf = (p, grass, meadow) => mix(grass, meadow, smoothstep(0.48, 0.74, fbm(p.mul(0.09)).mul(0.65).add(fbm(p.mul(0.37).add(5)).mul(0.35)))).mul(fbm(p.mul(1.3)).mul(0.44).add(0.78));

/** Stones about one unit wide that fill a plane. x: 0 in the gaps, 1 on top of a stone. y, z: two random numbers, the same all over one stone. */
const cobbles = Fn(([p]) => {
  const cell = floor(p).toVar(), own = cell.toVar(), first = float(9).toVar(), second = float(9).toVar();
  Loop(3, 3, ({ i, j }) => {
    const id = cell.add(vec2(float(i), float(j))).sub(1).toVar(), away = id.add(0.14).add(vec2(islandHash(id), islandHash(id.add(41))).mul(0.72)).sub(p).toVar(), d = dot(away, away).toVar();
    If(d.lessThan(first), () => { second.assign(first); first.assign(d); own.assign(id); }).Else(() => { second.assign(min(second, d)); });
  });
  first.assign(sqrt(first)); const inside = min(sqrt(second).sub(first).mul(1.25), sub(0.70, first).mul(1.5));
  return vec3(sqrt(clamp(inside.sub(0.07).mul(2.1), 0, 1)), islandHash(own.add(17)), islandHash(own.add(83)));
}, { p: 'vec2', return: 'vec3' });

/** Blocks of stone about one unit wide that fill space. x: 0 in the cracks, 1 inside a block. y: a number, the same all over one block. z: the height of its broken face, which leans its own way. */
const blocks = Fn(([p]) => {
  const cell = floor(p.sub(0.5)).toVar(), to = vec3(0).toVar(), lean = vec3(0).toVar(), first = float(9).toVar(), second = float(9).toVar();
  Loop(2, 2, 2, ({ i, j, k }) => {
    const id = cell.add(vec3(float(i), float(j), float(k))).toVar(), a = islandHash(id.xz.add(id.y.mul(37))).toVar(), b = islandHash(id.zx.add(id.y.mul(17)).add(5)).toVar(), r = vec3(a, b, fract(a.mul(57.3).add(b.mul(31.7)))).toVar();
    const away = p.sub(id).sub(0.2).sub(r.mul(0.6)).toVar(), d = dot(away, away).toVar();
    If(d.lessThan(first), () => { second.assign(first); first.assign(d); to.assign(away); lean.assign(r); }).Else(() => { second.assign(min(second, d)); });
  });
  return vec3(smoothstep(0.02, 0.20, sqrt(second).sub(sqrt(first))), lean.z, dot(to, lean.sub(0.5)));
}, { p: 'vec3', return: 'vec3' });

/** For every grid point three numbers: how much it belongs to the river, the height of the water there, and 1 beside the water to 0 five metres away. */
function streamside({ field, river }) {
  const out = new Float32Array(field.heights.length * 3);
  for (let k = 0; k < field.heights.length; k++) { out[k * 3] = field.river[k]; out[k * 3 + 1] = field.water[k]; }
  for (const p of river?.points ?? []) field.around(p.x, p.z, p.half + 5, (x, z, k) => { out[k * 3 + 2] = Math.max(out[k * 3 + 2], Math.min(1, 1 - (Math.hypot(x - p.x, z - p.z) - p.half) / 5)); });
  return out;
}

/**
 * How the ground is drawn from a distance on, for a lens of 90 degrees. Seen from far away its triangles would be smaller than
 * the dots of the picture, and each costs as much as a large one. So pieces that are flat to within `flat` metres become one.
 */
const LEVELS = [{ far: 0, flat: 0 }, { far: 40, flat: 0.08 }, { far: 100, flat: 0.2 }];
/** The floor of the sea from here down, metres, is drawn simply from everywhere. */
const DEEP = { from: -3, flat: 0.3 };

/**
 * Cuts the grid into the largest pieces, of up to 8 cells a side, that are `flat` enough, and returns a function that adds the
 * triangles of one cell's piece to a list. A piece keeps every corner that a neighbour has on their common side, or there would be
 * cracks. On the lines between squares, `wide` cells apart, all corners stay, for the next square may be drawn at another level.
 */
function pieces({ heights, path, resolution: n, cells }, stream, flat, wide) {
  const sides = new Uint8Array(n * n), used = new Uint8Array(n * n);
  const isFlat = (k, s) => {
    let top = -Infinity; for (let z = 0; z <= s; z++) for (let x = 0; x <= s; x++) top = Math.max(top, heights[k + z * n + x]);
    const most = top < DEEP.from ? DEEP.flat : flat; if (!most) return false;
    // The sides of paths and rivers are lines that one sees from afar.
    for (const [list, size, first, limit] of [[heights, 1, 0, most], [path, 1, 0, 0.2], [stream, 3, 0, 0.2], [stream, 3, 2, 0.2]]) {
      const read = (p) => list[p * size + first], a = read(k), b = read(k + s), c = read(k + s * n), d = read(k + s * n + s);
      for (let z = 0; z <= s; z++) for (let x = 0; x <= s; x++) { const u = x / s, v = z / s; if (Math.abs((u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) - read(k + z * n + x)) > limit) return false; }
    }
    return true;
  };
  const cut = (x, z, s) => {
    if (x >= cells || z >= cells) return; const k = z * n + x;
    if (s === 1 || (x + s <= cells && z + s <= cells && isFlat(k, s))) { sides[k] = s; used[k] = used[k + s] = used[k + s * n] = used[k + s * n + s] = 1; return; }
    const h = s / 2; cut(x, z, h); cut(x + h, z, h); cut(x, z + h, h); cut(x + h, z + h, h);
  };
  for (let z = 0; z < cells; z += 8) for (let x = 0; x < cells; x += 8) cut(x, z, 8);
  for (let i = 0; i < n; i++) for (let line = 0; line < n; line += wide) used[line * n + i] = used[i * n + line] = 1;
  return (k, out) => {
    const s = sides[k], a = k, b = k + s, c = k + s * n, d = c + s, rim = []; if (!s) return;
    for (const [from, step] of [[a, n], [c, 1], [d, -n], [b, -1]]) for (let i = 0; i < s; i++) if (used[from + step * i]) rim.push(from + step * i);
    if (rim.length === 4) out.push(a, c, b, c, d, b); else rim.forEach((p, i) => out.push(k + (s / 2) * (n + 1), p, rim[(i + 1) % rim.length]));
  };
}

/** 0 where the relief says nothing, as the dots beside this one lie on another triangle that looks different. */
const even = property('float', 'even');
/** Sand, turf, soil, rock, snow and river bed, each where height, slope and water put it. */
function groundMaterial(world) {
  const { sand, soil: bareSoil, grass, meadow, cliff, rock, snow: white } = Object.fromEntries(Object.entries(world.ground).map(([name, color]) => [name, shared(new THREE.Color(color))])), uSnow = shared(Math.min(world.snow, 9999));
  const material = new WorldMaterial({ key: 'ground', look() {
    const p = positionGeometry, up = normalize(normalGeometry).toVar(), stream = attribute('stream', 'vec3'), y = p.y, px = pixel(p).toVar(), slope = length(up.xz).div(max(up.y, 0.05)).toVar(), read = (at) => texture(details().detail, at);
    const wide = fbm2(p.xz.mul(0.35)).toVar(), mid = fbm2(p.xz.mul(2.3).add(11)).toVar(), small = fbm2(p.xz.mul(15)).toVar(), slow = wide.x.toVar();
    // Seen from above, noise stretches on steep faces. There it is read from three sides instead. Where a slope breaks
    // sharply, as on the banks of a path, the smooth normal looks too flat, so the face itself decides.
    const face = normalize(cross(dFdx(p), dFdy(p))).toVar(), fall = length(face.xz).div(max(abs(face.y), 0.05)).toVar(), sharp = smoothstep(0.2, 0.6, fall.sub(slope)).toVar();
    // The slope of a face comes from the dots beside this one. With WebGPU some graphics cards, such as Apple's, also take those of
    // the next triangle, and get the slope of neither. Where the face decides, the relief would jump and leave dark dots along its sides.
    even.assign(ebb(0.1, 0.05, length(fwidth(face)).mul(min(sharp.add(fwidth(sharp)), 1))));
    const w = pow(mix(abs(up), abs(face), sharp), vec3(4)).toVar(), steep = smoothstep(0.45, 0.95, mix(slope, fall, sharp)).toVar(); w.divAssign(w.x.add(w.y).add(w.z));
    const [lump, stony, grain] = [0.034, 0.19, 0.93].map((k) => read(p.zy.mul(k)).mul(w.x).add(read(p.xz.mul(k)).mul(w.y)).add(read(p.xy.mul(k)).mul(w.z)).toVar());
    wide.assign(mix(wide, vec2(stony.g, lump.r), steep)); small.assign(mix(small, grain.rg, steep)); mid.assign(mix(mid, stony.rg, steep));
    const broad = wide.x, fine = mid.x, grit = small.x, over = y.sub(stream.y).toVar(), below = mix(y, over, step(0.3, stream.x)).toVar();

    // Beach: pale dry sand with grains, wind ripples and bits of shell; dark and smooth where the waves reach.
    const wet = smoothstep(0.10, 0.50, y.add(fine.sub(0.5).mul(0.30))).oneMinus().toVar(), grains = mix(fbm(p.xz.mul(67)), grain.g, steep).toVar(), wave = sin(p.x.mul(0.55).add(p.z.mul(0.84)).add(broad.sub(0.5).mul(5)).add(fine.sub(0.5).mul(0.5)).mul(11));
    const shells = smoothstep(0.735, 0.76, fbm(p.xz.mul(7).add(3))).mul(ebb(1.4, 0.3, abs(y.sub(0.5)))).toVar();
    const c = sand.mul(broad.sub(0.5).mul(0.30).add(1).add(fine.sub(0.5).mul(0.24)).add(grit.sub(0.5).mul(0.24)).add(grains.sub(0.5).mul(0.35))).toVar();
    c.assign(mix(c, sand.mul(mix(1.45, 0.36, step(0.5, small.y))), shells.mul(0.7)).mul(mix(vec3(1), vec3(0.60, 0.555, 0.50), wet)));
    const h = fine.mul(0.025).add(grit.mul(0.006)).add(shells.mul(0.008)).add(wave.mul(0.0045).mul(smoothstep(0.35, 0.65, wide.y)).mul(wet.mul(0.6).oneMinus())).toVar();

    // Turf, thinning to soil on steeper ground.
    const green = smoothstep(1.10, 1.65, y.add(broad.sub(0.5).mul(1.3)).add(fine.sub(0.5).mul(0.7))).toVar();
    const soil = bareSoil.mul(fine.sub(0.5).mul(0.9).add(1).add(grit.sub(0.5).mul(0.7)).add(broad.sub(0.5).mul(0.4))).toVar(), lawn = turf(p.xz, grass, meadow).mul(grit.mul(0.55).add(0.52).add(small.y.mul(0.30))).toVar();
    // Bare earth is lumpy, darker where it is moist, with small stones in it.
    const earth = smoothstep(0.44, 0.74, slope.add(fine.sub(0.5).mul(0.6))).toVar(), clod = smoothstep(0.30, 0.70, stony.r).toVar(), crumb = smoothstep(0.30, 0.70, grain.r).toVar(), chipped = float(0).toVar(), chalk = float(0).toVar();
    If(earth.mul(green).greaterThan(0.02).and(px.lessThan(0.03)), () => {
      const bit = blocks(p.mul(7).add(vec3(stony.r, stony.g, stony.r).sub(0.5).mul(1.6))).toVar();
      chipped.assign(bit.x.mul(smoothstep(0.74, 0.78, bit.y.add(lump.g.sub(0.5).mul(0.4)))).mul(ebb(0.03, 0.015, px))); chalk.assign(fract(bit.y.mul(37)));
    });
    soil.mulAssign(clod.mul(0.40).add(0.76).mul(crumb.mul(0.40).add(0.76)).mul(smoothstep(0.50, 0.66, lump.g).mul(0.28).oneMinus()));
    soil.assign(mix(soil, mix(cliff, mix(rock, sand, 0.20), chalk).mul(grain.r.mul(0.7).add(0.50)).mul(chipped.mul(0.4).add(0.6)), smoothstep(0, 0.35, chipped)));
    lawn.assign(mix(lawn, soil, earth.mul(0.88)));
    c.assign(mix(c, lawn, green)); h.assign(mix(h, mix(fine.mul(0.05).add(grit.mul(0.028)), fine.mul(0.07).add(clod.mul(0.030)).add(crumb.mul(0.007)).add(chipped.mul(0.014)), earth), green));

    // Rock: beds of stone tilted a little, split by cracks, stained in long streaks. Beside a river the soil is washed off sooner.
    const brook = smoothstep(0, 0.75, stream.z).toVar(), rocky = smoothstep(0.68, 0.98, slope.add(broad.sub(0.5).mul(0.55)).add(fine.sub(0.5).mul(0.35)).add(brook.mul(0.34))).toVar(), close = ebb(0.10, 0.05, px).toVar();
    // Close by, whole blocks come out of the soil one after the other. Only what changes slowly decides which. Their colour
    // ends sharply but they rise slowly: a steep rise would show the small steps in the values of a coarse texture.
    const bare = slope.add(slow.sub(0.5).mul(0.7)).add(brook.mul(0.34)).toVar(), rise = rocky.toVar(), block = vec3(1, 0.5, 0).toVar();
    If(close.greaterThan(0).and(bare.greaterThan(0.6)), () => {
      block.assign(blocks(p.mul(vec3(1.2, 1.9, 1.2)).add(vec3(lump.r, lump.r.add(stony.r.mul(0.5)), lump.g).sub(vec3(0.5, 0.75, 0.5)).mul(vec3(2.8, 1.2, 2.8)))));
      const shown = bare.sub(0.64).sub(block.y.mul(0.34)).toVar(), edge = mix(block.x, 1, smoothstep(0.95, 1.35, bare)).toVar();
      rise.assign(mix(rise, smoothstep(0, 0.45, shown).mul(edge), close)); rocky.assign(mix(rocky, smoothstep(0, 0.05, shown).mul(edge), close)); block.assign(mix(vec3(1, 0.5, 0), block, close));
    }).Else(() => { rocky.mulAssign(close.oneMinus()); rise.assign(rocky); });
    const inland = smoothstep(0.4, 2, y.add(brook.mul(1.3))).toVar(); rocky.mulAssign(inland); rise.mulAssign(inland);
    const bed = y.mul(0.62).add(p.x.mul(0.09)).sub(p.z.mul(0.06)).add(lump.r.sub(0.5).mul(2.4)).toVar(), layer = read(vec2(bed.mul(0.055), lump.g.mul(0.10))).r.mul(0.72).add(read(vec2(bed.mul(0.17), stony.g.mul(0.06))).g.mul(0.28)).toVar();
    const split = smoothstep(0.02, 0.16, lump.b).oneMinus().mul(0.8).toVar(), chip = smoothstep(0.02, 0.20, stony.b).oneMinus().toVar();
    const stone = mix(cliff, rock, smoothstep(0.36, 0.62, layer)).mul(lump.r.sub(0.5).mul(0.6).add(1).add(stony.r.sub(0.5).mul(0.75)).add(grain.r.sub(0.5).mul(0.6))).toVar();
    stone.mulAssign(split.mul(0.45).oneMinus().sub(chip.mul(0.24)).mul(block.y.mul(0.52).add(0.74)).mul(block.x.mul(0.48).add(0.52)));
    stone.mulAssign(mix(vec3(1), vec3(1.20, 1, 0.78), smoothstep(0.50, 0.68, lump.g).mul(0.7)));
    stone.mulAssign(smoothstep(0.54, 0.76, fbm(vec2(p.x.add(p.z).mul(1.1), y.mul(0.13)))).mul(0.30).mul(smoothstep(1.1, 1.9, slope)).oneMinus());
    // Moss starts in the cracks and has a ragged edge.
    const moss = smoothstep(0, 0.07, slow.mul(0.55).add(stony.g.mul(0.45)).sub(0.52).add(grain.g.sub(0.5).mul(0.34)).sub(block.x.mul(0.05)));
    stone.assign(mix(stone, mix(grass, bareSoil, 0.18).mul(stony.r.mul(0.36).add(0.30).add(grain.r.mul(0.42))), moss.mul(ebb(1.5, 0.75, slope)).mul(0.85)));
    const wall = mix(1, smoothstep(0.95, 1.35, bare), close), beds = layer.sub(0.5).mul(0.34).add(lump.r.sub(0.5).mul(0.42)).mul(wall);
    c.assign(mix(c, stone, rocky)); h.assign(mix(h, beds.add(0.06).add(stony.r.mul(0.12)).add(grain.r.mul(0.020)).sub(split.mul(0.12)).sub(chip.mul(0.022)).add(block.z.mul(0.22).add(0.05).mul(block.x)), rise));

    // Snow fills hollows and cracks first, and where it ends its edge is sharp.
    const lies = smoothstep(uSnow.sub(3), uSnow.add(4), y.add(slow.sub(0.5).mul(12))).mul(ebb(1.9, 0.95, slope.add(fine.sub(0.5).mul(0.4)))), pile = lies.mul(1.35).sub(0.12).sub(stony.r.mul(0.62)).sub(grain.r.mul(0.18)).sub(block.x.mul(rocky).mul(0.20)).toVar();
    c.assign(mix(c, white.mul(fine.mul(0.16).add(0.86).add(grains.sub(0.5).mul(0.08))), smoothstep(0, 0.10, pile))); h.assign(mix(h, slow.mul(0.14).add(0.10).add(fine.mul(0.02)), smoothstep(0, 0.5, pile)));

    // River bed: cobbles and pebbles in silt, dark and shiny where they are wet. Along the banks more and more soil lies between them.
    const gravel = smoothstep(0.15, 0.75, stream.x.add(fine.sub(0.5).mul(0.9))).mul(ebb(1.5, 0.8, slope)).mul(smoothstep(-1.1, -0.15, y)).mul(rocky.mul(0.85).mul(smoothstep(-0.25, 0.15, over)).oneMinus()).toVar(), damp = smoothstep(0.02, 0.28, over.add(fine.sub(0.5).mul(0.25))).oneMinus().toVar(), dull = mix(1, 0.60, damp).toVar();
    const silt = mix(bareSoil, sand, 0.40).mul(fine.mul(0.5).add(0.62).add(grit.sub(0.5).mul(0.4))).mul(crumb.mul(0.34).add(0.76)).mul(mix(1, 0.62, damp));
    c.assign(mix(c, silt, gravel)); h.assign(mix(h, fine.mul(0.03).add(grit.mul(0.012)).add(grains.mul(0.004)), gravel));
    // Only what changes slowly decides where stones lie, or it would cut through them.
    const strewn = max(smoothstep(0.1, 0.6, stream.x).mul(0.96), stream.z.mul(stream.z).mul(ebb(1.3, 0.1, over.add(broad.sub(0.5).mul(0.7)))).mul(0.62)).mul(ebb(1.06, 0.82, slope.add(brook.mul(0.30)))).mul(smoothstep(-1.4, -0.3, y)).toVar();
    If(strewn.greaterThan(0.02), () => {
      const mean = mix(rock, sand, 0.32).mul(dull.mul(0.92)).toVar(), alga = smoothstep(0.52, 0.70, wide.y).mul(gravel).mul(0.42).toVar();
      // First the pebbles, then the cobbles over them. From afar only their average is left.
      for (const [k, wideness, share] of [[0, 0.115, 1], [1, 0.40, 0.72]]) {
        const at = p.xz.div(wideness), clear = ebb(0.32, 0.12, px.div(wideness)).toVar(), many = strewn.mul(share).toVar();
        const s = cobbles(at.add(vec2(islandNoise(at.mul(2.3)), islandNoise(at.yx.mul(2.3).add(9))).sub(0.5).mul(0.16)).add(k * 7.3)).toVar(), body = s.x.mul(smoothstep(s.y, s.y.add(0.10), many)).toVar();
        const own = mix(mix(cliff, rock, s.z), sand, smoothstep(0.45, 1, fract(s.z.mul(7.7))).mul(0.8)).mul(fract(s.z.mul(13.1)).mul(0.75).add(0.62)).mul(mix(vec3(1), vec3(1.16, 0.97, 0.82), step(0.72, fract(s.z.mul(3.3))))).toVar();
        own.mulAssign(s.x.mul(0.45).add(0.55).mul(grit.sub(0.5).mul(0.5).add(1).add(grains.sub(0.5).mul(0.3))).mul(dull)); own.assign(mix(own, grass.mul(0.42), alga.mul(s.x)));
        c.assign(mix(c, mix(mean, own, clear), mix(many.mul(0.72), smoothstep(0, 0.30, body), clear))); h.addAssign(body.mul(clear).mul(wideness * 0.17));
      }
    });
    const wetness = max(wet.mul(smoothstep(-0.4, 0.05, y)), max(gravel, strewn).mul(damp).mul(step(0, over)));

    // Under the stones of a path lies trodden earth with gravel, and moss along its sides.
    const worn = attribute('path', 'float'), path = smoothstep(0.30, 0.62, worn.add(fine.sub(0.5).mul(0.7))).toVar();
    const trodden = mix(soil.mul(0.85), sand.mul(0.62), smoothstep(0.42, 0.62, grains).mul(0.45).add(0.15)).mul(grit.sub(0.5).mul(0.5).add(0.85));
    c.assign(mix(c, mix(lawn.mul(0.8), trodden, smoothstep(0.35, 0.8, worn.add(broad.sub(0.5).mul(0.8)))), path)); h.assign(mix(h, fine.mul(0.012).add(grit.mul(0.010)).add(grains.mul(0.004)), path));

    // Webs of light that the waves throw on the floor: two layers, bright only where both are.
    const q = p.xz.add(up.xz.mul(0.6)).toVar(), fresh = step(0.3, stream.x).toVar(), size = fresh.mul(0.7).add(1).toVar(), { waves } = details(), { uTime } = SHARED;
    const web = min(texture(waves, q.mul(0.097).mul(size).add(uTime.mul(vec2(0.013, 0.005)))).a, texture(waves, q.yx.mul(0.079).mul(size).sub(uTime.mul(vec2(0.007, 0.012)))).a);
    c.mulAssign(web.sub(0.55).mul(fresh.mul(0.5).add(0.80)).mul(smoothstep(-5, -0.5, below)).mul(ebb(-0.02, mix(-0.25, -0.16, fresh), below)).add(1));
    // Light fades on its way down, red first.
    c.mulAssign(exp(min(below, 0).mul(vec3(0.42, 0.13, 0.10))));
    diffuseColor.rgb.assign(max(c, 0)); relief.assign(h); rough.assign(mix(0.96, 0.32, wetness));
  } });
  return Object.assign(material, { roughnessNode: rough, normalNode: bumped(relief, even), userData: { values: { uSand: sand, uSoil: bareSoil, uGrass: grass, uMeadow: meadow, uCliff: cliff, uRock: rock, uWhite: white, uSnow } } });
}

export function createGround(world) {
  const at = new THREE.Vector3();
  const { field } = world, n = field.resolution;
  const geometry = new THREE.PlaneGeometry(field.size, field.size, field.cells, field.cells).rotateX(-Math.PI / 2);
  field.heights.forEach((y, i) => geometry.attributes.position.setY(i, y));
  geometry.setAttribute('path', new THREE.BufferAttribute(field.path, 1));
  geometry.setAttribute('stream', new THREE.BufferAttribute(streamside(world), 3));
  geometry.computeVertexNormals();
  const material = groundMaterial(world);
  // In squares, so that those out of sight need not be drawn. They share their corners.
  const mesh = new THREE.Group(), wide = Math.ceil(field.cells / 32) * 8, box = new THREE.Box3(), high = field.heights, levels = LEVELS.map(({ far, flat }) => ({ far, add: pieces(field, geometry.attributes.stream.array, flat, wide) }));
  for (let j = 0; j < field.cells; j += wide) for (let i = 0; i < field.cells; i += wide) {
    const own = new THREE.BufferGeometry(), index = [], right = Math.min(i + wide, field.cells), low = Math.min(j + wide, field.cells); box.makeEmpty();
    for (const [name, a] of Object.entries(geometry.attributes)) own.setAttribute(name, a);
    for (let z = j; z <= low; z++) for (let x = i; x <= right; x++) box.expandByPoint(at.fromBufferAttribute(geometry.attributes.position, z * n + x));
    const drawn = levels.map(({ far, add }) => {
      const all = [], dry = [], wet = []; for (let z = j; z < low; z++) for (let x = i; x < right; x++) add(z * n + x, all);
      // The floor of the sea throws no shadow that anybody sees.
      for (let t = 0; t < all.length; t += 3) (Math.max(high[all[t]], high[all[t + 1]], high[all[t + 2]]) > -1 ? dry : wet).push(all[t], all[t + 1], all[t + 2]);
      const first = index.length; for (const p of dry) index.push(p); for (const p of wet) index.push(p); return { far, picture: [first, all.length], shadow: [first, dry.length] };
    });
    own.setIndex(index); own.boundingBox = box.clone(); own.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const square = new THREE.Mesh(own, material); square.name = 'ground'; square.renderOrder = 1; square.castShadow = drawn[0].shadow[1] > 0; square.receiveShadow = true; drawLevels(square, drawn); mesh.add(square);
  }
  return { mesh, map: createGroundMap(field.heights, n, field.size, { river: field.river }) };
}
