import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, diffuseColor, Discard, distance, dot, float, floor, Fn, fract, If, length, Loop, materialEnvIntensity, max, min, mix, mod, normalize, normalLocal, normalView, normalViewGeometry, normalWorld, normalWorldGeometry, output, pmremTexture, positionLocal, positionViewDirection, positionWorld, referenceAttribute, select, sin, smoothstep, sqrt, step, sub, uniform, uniformArray, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { cracks, fbm, SHARED } from './detail.js';
import { bumped, pixel, relief, rough, shine, upward, WorldLight, WorldMaterial } from './material.js';
import { ebb, islandHash } from './noise.js';

/** How near the camera must be, in metres, to see through a window, and from where its room need not be drawn. */
export const SEEN = { clear: 15, dark: 24 };

/** A wall of bricks. rgb: its colour. a: its relief, in metres. */
const bricks = Fn(([uv, px]) => {
  const size = vec2(0.27, 0.095), g = uv.div(size).toVar(); g.x.addAssign(mod(floor(g.y), 2).mul(0.5));
  const f = fract(g).toVar(), m = min(f, f.oneMinus()).mul(size), grit = fbm(uv.mul(11)).toVar(), tone = islandHash(floor(g)).toVar();
  const body = smoothstep(0.004, 0.013, min(m.x, m.y).add(grit.sub(0.5).mul(0.006))).toVar(), far = smoothstep(0.02, 0.07, px).toVar(), brick = mix(vec3(0.215, 0.120, 0.088), vec3(0.42, 0.275, 0.205), tone).mul(grit.mul(0.68).add(0.66));
  return vec4(mix(mix(vec3(0.40, 0.355, 0.29).mul(grit.mul(0.5).add(0.7)), brick, body), vec3(0.33, 0.215, 0.165), far), body.mul(tone.mul(0.004).add(0.012)).mul(far.oneMinus()).add(grit.mul(0.004)));
}, { uv: 'vec2', px: 'float', return: 'vec4' });

/** How far a value lies from the middle of its range, 0.5. */
const off = (x) => x.sub(0.5);

/**
 * Surfaces: wear and grain computed per pixel, with no image files. Each one edits the colour `c`, the roughness `r`,
 * the relief `h` (metres) and the light it gives off, `shine`, from:
 *   p     position in metres in the part's own axes, continuous between parts that share a rotation
 *   uv    the two axes of p that lie on the face          rnd    0..1, fixed for each part
 *   cover how much it hides what is behind it (glass)     px     how large a pixel is on it, in metres
 *   edge  metres to the nearest edge of a box             above  metres over the ground the building stands on
 *   top   1 on faces that look up, -1 on those that look down      local  position in the part, -0.5..0.5
 */
const DETAIL = {
  plain({ c, uv }) { c.mulAssign(fbm(uv.mul(5)).mul(0.2).add(0.9)); },
  plaster({ c, h, r, uv, px, above }) {
    const stain = fbm(uv.mul(0.5).add(3)), fine = fbm(uv.mul(5).add(11)), grain = fbm(uv.mul(34));
    c.mulAssign(off(stain).mul(0.40).add(1).add(off(fine).mul(0.14)).add(off(grain).mul(0.10)));
    // Rain draws long streaks, splashes darken the foot of the wall, and hairlines open here and there.
    c.mulAssign(smoothstep(0.55, 0.78, fbm(vec2(uv.x.mul(4.2), uv.y.mul(0.3)))).mul(0.24).oneMinus());
    c.assign(mix(c, c.mul(vec3(0.66, 0.60, 0.48)), ebb(1.5, 0.1, above.add(off(fine).mul(1.6))).mul(0.7)));
    const line = cracks(uv.mul(0.55).add(5), 0.05).mul(smoothstep(0.56, 0.68, fbm(uv.mul(0.43).add(27)))); c.mulAssign(line.mul(0.4).oneMinus());
    // Where the coat has fallen off, the bricks below show, with a pale broken rim around them.
    const wear = fbm(uv.mul(0.62).add(31)).add(off(fine).mul(0.30)).add(off(fbm(uv.mul(13))).mul(0.06)), gone = smoothstep(0.782, 0.792, wear), rim = smoothstep(0.755, 0.78, wear).mul(gone.oneMinus()), b = bricks(uv, px);
    c.assign(mix(c.mul(rim.mul(0.12).add(1)), mix(b.rgb, c.mul(0.75), 0.32), gone).mul(ebb(0.815, 0.79, wear).mul(gone).mul(0.38).oneMinus()));
    h.assign(mix(fine.mul(0.005).add(0.020).add(grain.mul(0.0025)).sub(line.mul(0.004)), b.a, gone)); r.assign(0.94);
  },
  brick({ c, h, r, uv, px, above }) {
    const b = bricks(uv, px);
    c.assign(b.rgb.mul(c).mul(2.1).mul(fbm(uv.mul(0.5)).mul(0.56).add(0.72)).mul(smoothstep(0.55, 0.78, fbm(vec2(uv.x.mul(3.1), uv.y.mul(0.26)))).mul(0.25).oneMinus()));
    c.assign(mix(c, c.mul(vec3(0.62, 0.62, 0.52)), ebb(1.4, 0, above.add(off(fbm(uv.mul(2))).mul(1.6))).mul(0.8))); h.assign(b.a); r.assign(0.9);
  },
  stone({ c, h, r, uv, rnd, edge, top, above }) {
    const q = uv.add(rnd.mul(37)).toVar(), big = fbm(q.mul(1.5)), fine = fbm(q.mul(7).add(5)), grain = fbm(q.mul(31)), line = cracks(q.mul(0.8), 0.045).mul(smoothstep(0.45, 0.65, fbm(q.mul(0.6).add(9))));
    c.mulAssign(off(big).mul(0.65).add(1).add(off(fine).mul(0.45)).add(off(grain).mul(0.35)));
    c.mulAssign(ebb(0.035, 0, edge.add(off(fine).mul(0.03))).mul(0.30).add(1).sub(line.mul(0.45)));
    // Lichen in pale and ochre spots; moss on what looks up and near the ground.
    const spot = smoothstep(0.60, 0.76, fbm(q.mul(3.1).add(40)).add(off(grain).mul(0.34)).add(off(fine).mul(0.14))), lichen = mix(vec3(0.40, 0.40, 0.33), vec3(0.40, 0.31, 0.14), smoothstep(0.52, 0.66, fbm(q.mul(0.9).add(3))));
    c.assign(mix(c, lichen.mul(grain.mul(0.7).add(0.65)), spot.mul(0.36)));
    // Read from the side that the stone faces: one slanted direction for all would draw stripes on some of them.
    const way = abs(normalWorldGeometry), side = select(way.y.greaterThan(max(way.x, way.z)), positionWorld.xz, select(way.x.greaterThan(way.z), positionWorld.zy, positionWorld.xy));
    const green = smoothstep(0.50, 0.68, fbm(side.mul(1.1)).add(smoothstep(0.4, 0.95, top).mul(0.13)).add(ebb(1.2, 0, above).mul(0.10)).sub(0.05));
    c.assign(mix(c, vec3(0.085, 0.105, 0.030).mul(grain.mul(0.9).add(0.6)), green.mul(0.62)));
    h.assign(big.mul(0.022).add(fine.mul(0.012)).add(grain.mul(0.004)).sub(line.mul(0.010)).add(green.mul(0.008))); r.assign(0.93);
  },
  wood({ c, h, r, uv, rnd, edge }) {
    // Fibres run along the part, bent a little around old knots; dry checks open between them.
    const bend = off(fbm(vec2(uv.x.mul(0.8).add(rnd.mul(9)), uv.y.mul(3).add(rnd.mul(5))))).mul(7), q = vec2(uv.x.mul(0.9).add(rnd.mul(53)), uv.y.mul(26).add(rnd.mul(17)).add(bend)).toVar();
    const grain = fbm(q), fibre = fbm(q.mul(vec2(3.1, 3.7)).add(3)), broad = fbm(uv.mul(vec2(0.7, 2.6)).add(rnd.mul(11))), check = smoothstep(0.66, 0.80, fbm(vec2(q.x.mul(0.8).add(9), q.y.mul(0.62))));
    c.mulAssign(off(grain).mul(0.85).add(1).add(off(fibre).mul(0.55)).add(off(broad).mul(0.45)));
    // Weather bleaches boards to grey and rubs the edges pale.
    c.assign(mix(c, dot(c, vec3(0.33)).mul(vec3(1.16, 1.08, 0.98)), smoothstep(0.50, 0.74, broad).mul(0.35)));
    c.mulAssign(ebb(0.020, 0, edge.add(off(fibre).mul(0.02))).mul(0.38).add(1).mul(check.mul(0.42).oneMinus()));
    h.assign(grain.mul(0.0035).add(fibre.mul(0.0012)).sub(check.mul(0.003))); r.assign(0.82);
  },
  board({ c, h, r, uv, rnd, edge, px }) {
    // Planed and waxed, for what stays indoors: a year of growth every few millimetres, cut into long arches, and fine pores.
    const heart = abs(off(fract(uv.y.mul(1.7).add(rnd.mul(17))))).div(1.7), sway = fbm(vec2(uv.x.mul(0.5).add(rnd.mul(31)), uv.y.mul(1.4).add(rnd.mul(7)))), broad = fbm(uv.mul(vec2(0.7, 2.2)).add(rnd.mul(11))), deep = sway.mul(0.13).add(0.015);
    const year = fract(sqrt(heart.mul(heart).add(deep.mul(deep))).mul(105).add(fbm(vec2(uv.x.mul(1.6), uv.y.mul(11)).add(rnd.mul(13))).mul(1.5))), fine = ebb(0.0042, 0.0012, px);
    const late = smoothstep(0.1, 0.85, year).mul(ebb(1, 0.9, year)).sub(0.42).mul(fine), pore = off(fbm(vec2(uv.x.mul(9), uv.y.mul(260)).add(rnd.mul(23)))).mul(ebb(0.003, 0.0008, px));
    c.mulAssign(off(broad).mul(0.42).add(1).add(off(sway).mul(0.24)).sub(late.mul(0.34)).add(pore.mul(0.42))); c.assign(mix(c, c.mul(vec3(1.1, 0.94, 0.78)), smoothstep(0.45, 0.7, broad).mul(0.5)));
    c.mulAssign(smoothstep(0, 0.005, edge).mul(0.38).add(0.62)); h.assign(pore.mul(0.0004).sub(late.mul(0.0002))); r.assign(off(broad).mul(0.25).add(0.5).add(late.mul(0.08)));
  },
  paint({ c, h, r, p, uv, rnd, edge, above }) {
    // Old paint: brush marks along the board, faded in patches, worn to the bare wood along the edges and near the ground.
    const grain = fbm(vec2(p.y.mul(0.8).add(rnd.mul(31)), p.x.add(p.z).mul(24).add(rnd.mul(7)))), broad = fbm(uv.mul(1.1).add(rnd.mul(7)));
    const bare = smoothstep(0.635, 0.695, broad.mul(0.5).add(grain.mul(0.45)).add(ebb(0.012, 0, edge).mul(0.10)).add(ebb(0.9, 0, above).mul(0.05)));
    c.mulAssign(off(broad).mul(0.5).add(1).add(off(grain).mul(0.35))); c.assign(mix(c, vec3(dot(c, vec3(0.33)).mul(1.25)), smoothstep(0.4, 0.7, broad).mul(0.18)));
    c.assign(mix(c, vec3(0.27, 0.21, 0.155).mul(grain.add(0.5)), bare.mul(0.8))); h.assign(grain.mul(0.002).sub(bare.mul(0.0012))); r.assign(0.7);
  },
  bark({ c, h, r, local, rnd, above, top }) {
    // Plates split by deep furrows that run up the trunk. local.x goes once around it, local.y counts metres.
    const u = local.x.mul(16), v = local.y.mul(2.1).add(rnd.mul(16)), q = vec2(u.add(off(fbm(vec2(u, v.mul(1.3)))).mul(3.2)), v), plate = abs(off(fbm(q.mul(vec2(1, 0.55))))), fine = fbm(vec2(local.x.mul(48), local.y.mul(9))), furrow = smoothstep(0, 0.085, plate).oneMinus();
    c.mulAssign(smoothstep(0.03, 0.2, plate).mul(0.62).add(0.62).add(off(fine).mul(0.7)).mul(furrow.mul(0.45).oneMinus()));
    const moss = smoothstep(0.52, 0.68, fbm(positionWorld.xz.mul(1.7).add(positionWorld.y.mul(0.6))).add(ebb(1.6, 0, above).mul(0.16)).add(top.mul(0.12))); c.assign(mix(c, vec3(0.10, 0.125, 0.035).mul(fine.add(0.6)), moss.mul(0.65)));
    h.assign(furrow.oneMinus().mul(0.018).add(fine.mul(0.006))); r.assign(0.95);
  },
  birch({ c, h, r, local, rnd, above }) {
    // White papery bark with dark scars across it, black and rough towards the foot.
    const x = local.x.mul(16), fine = fbm(vec2(x, local.y.mul(5))), scar = smoothstep(0.60, 0.67, fbm(vec2(x, local.y.mul(23).add(rnd.mul(16))))), foot = ebb(1.3, 0.1, above.add(off(fine).mul(1.2)));
    c.mulAssign(fine.mul(0.36).add(0.82)); c.assign(mix(c, vec3(0.055, 0.048, 0.042), max(scar.mul(0.85), foot.mul(smoothstep(0.40, 0.56, fbm(vec2(x.mul(2), local.y.mul(6))))).mul(0.9))));
    h.assign(fine.mul(0.003).sub(scar.mul(0.004)).add(foot.mul(fine).mul(0.012))); r.assign(0.8);
  },
  tile({ c, h, r, uv, rnd, local }) {
    const q = uv.add(rnd.mul(71)).toVar(), big = fbm(q.mul(3.6)), fine = fbm(q.mul(17)), grain = fbm(q.mul(61));
    // Darker where the next row covers it, paler on the rounded lip.
    c.mulAssign(smoothstep(-0.35, 0.48, local.z).mul(0.42).add(0.70).mul(off(big).mul(0.55).add(1).add(off(fine).mul(0.35)).add(off(grain).mul(0.2))));
    // Read from above: any other direction would draw stripes on the roofs that lie along it.
    const roof = positionWorld.xz.mul(0.7), old = fbm(roof).add(off(fine).mul(0.25));
    c.assign(mix(c, vec3(0.34, 0.33, 0.24).mul(grain.mul(0.8).add(0.6)), smoothstep(0.63, 0.70, fbm(roof.mul(5).add(9))).mul(0.42)));
    c.assign(mix(c, vec3(0.10, 0.12, 0.035).mul(grain.add(0.6)), smoothstep(0.63, 0.76, old).mul(0.6)));
    h.assign(big.mul(0.005).add(fine.mul(0.003))); r.assign(0.86);
  },
  thatch({ c, h, r, uv, rnd, local }) {
    // Bundles of straw: fine stalks down the slope, cut ends in shade under the next layer.
    const straw = fbm(vec2(uv.x.mul(46).add(rnd.mul(9)), uv.y.mul(2.2).add(rnd.mul(31)))), stalk = fbm(vec2(uv.x.mul(118), uv.y.mul(3).add(rnd.mul(13)))), broad = fbm(positionWorld.xz.mul(0.65));
    c.mulAssign(smoothstep(-0.4, 0.5, local.z).mul(0.40).add(0.70).mul(off(straw).mul(0.9).add(1).add(off(stalk).mul(0.9)).add(off(broad).mul(0.45))).mul(mix(0.62, 1, smoothstep(-0.2, 0.25, local.y))));
    c.assign(mix(c, vec3(0.13, 0.14, 0.05).mul(straw.add(0.5)), smoothstep(0.58, 0.74, broad).mul(0.6))); h.assign(straw.mul(0.02)); r.assign(0.96);
  },
  metal({ c, h, uv, rnd }) { c.mulAssign(fbm(uv.mul(6).add(rnd.mul(9))).mul(0.6).add(0.7)); c.assign(mix(c, vec3(0.22, 0.10, 0.045), smoothstep(0.6, 0.72, fbm(uv.mul(4).add(5))).mul(0.4))); h.assign(fbm(uv.mul(14)).mul(0.002)); },
  cloth({ c, h, r, uv }) { const weave = fbm(uv.mul(vec2(48, 5))).add(fbm(uv.mul(vec2(5, 48)))).mul(0.5); c.mulAssign(weave.mul(0.44).add(0.78).mul(fbm(uv.mul(1.7)).mul(0.24).add(0.88))); h.assign(weave.mul(0.002)); r.assign(0.95); },
  glass({ c, r, shine, p, local, rnd }) {
    // Curtains at the sides of some windows. After dark, most rooms have a lamp on.
    const curtain = smoothstep(0.27, 0.31, abs(local.x).add(off(fbm(vec2(p.x.mul(3), 2))).mul(0.10))).mul(step(0.35, rnd)), fold = fbm(vec2(p.x.mul(24), p.y.mul(0.8))).mul(0.4).add(0.6);
    c.assign(mix(c, vec3(0.42, 0.36, 0.28).mul(fold), curtain.mul(0.75))); r.assign(mix(0.05, 0.3, curtain));
    shine.assign(vec3(1, 0.52, 0.18).mul(smoothstep(0.25, 0.6, SHARED.uNight)).mul(step(0.3, fract(rnd.mul(7.3)))).mul(mix(sub(1.5, length(local.xy).mul(1.1)), fold.mul(0.55), curtain)));
  },
  /** Glass of a room that one can enter. From near by it is clear; further off, where the room behind it is not drawn, it is like the rest. */
  pane(it) {
    DETAIL.glass(it); const { c, r, shine, cover } = it, far = smoothstep(SEEN.clear, SEEN.dark, distance(cameraPosition, positionWorld)), glance = abs(dot(normalViewGeometry, positionViewDirection)).oneMinus();
    shine.mulAssign(far); c.assign(mix(vec3(0.012, 0.016, 0.016), c, far)); r.assign(mix(0.04, r, far)); cover.assign(mix(glance.mul(glance).mul(glance).mul(0.6).add(0.13), 1, far));
  },
  limewash({ c, h, r, uv, above }) {
    // Whitewash over uneven plaster: brush marks both ways, soft bumps, a few hairlines, soot under the ceiling.
    const broad = fbm(uv.mul(0.8).add(3)), fine = fbm(uv.mul(5).add(11)), brush = fbm(uv.mul(vec2(3, 31))).add(fbm(uv.mul(vec2(31, 3)).add(7))).mul(0.5), line = cracks(uv.mul(0.5).add(5), 0.03).mul(smoothstep(0.58, 0.68, fbm(uv.mul(0.41).add(27))));
    c.mulAssign(off(broad).mul(0.24).add(1).add(off(fine).mul(0.10)).add(off(brush).mul(0.12)).sub(line.mul(0.3)));
    c.assign(mix(c, c.mul(vec3(0.76, 0.71, 0.63)), smoothstep(1.9, 2.7, above.add(off(broad).mul(0.7))).mul(0.4).add(ebb(0.3, 0, above).mul(0.3))));
    h.assign(broad.mul(0.010).add(fine.mul(0.004)).add(brush.mul(0.001)).sub(line.mul(0.003))); r.assign(0.95);
  },
  rug({ c, h, r, uv, rnd, local }) {
    // A woven rug that lies flat: a border, then lozenges in rows. Read in the part's own axes.
    const q = local.xz, m = sub(0.5, abs(q)), knot = fbm(uv.mul(90)), out = min(m.x.mul(1.5), m.y), side = out.add(off(knot).mul(0.006)), f = abs(off(fract(q.mul(vec2(7, 5))))), lozenge = f.x.add(f.y).add(off(knot).mul(0.05));
    const plain = c.toVar(), dark = plain.mul(vec3(0.42, 0.40, 0.46)), pale = mix(vec3(0.46, 0.37, 0.24), plain, 0.18), band = (a, b) => step(a, side).mul(step(side, b));
    c.assign(mix(mix(dark, pale, band(0.045, 0.065).add(band(0.10, 0.112))), mix(plain, mix(pale, dark, ebb(0.25, 0.22, lozenge)), ebb(0.42, 0.39, lozenge)), step(0.13, out)));
    c.mulAssign(knot.mul(0.7).add(0.62).mul(fbm(uv.mul(1.9).add(rnd.mul(9))).mul(0.36).add(0.82))); h.assign(knot.mul(0.003)); r.assign(0.97);
  },
  glaze({ c, r, uv, rnd }) { c.mulAssign(fbm(uv.mul(7).add(rnd.mul(31))).mul(0.28).add(0.86)); r.assign(0.22); },
  lacquer({ c, h, r, uv, rnd, edge }) {
    // Paint that no rain has touched: faint marks of the brush, rubbed thin along its edges.
    const brush = fbm(uv.mul(vec2(2, 27)).add(rnd.mul(9))).add(fbm(uv.mul(vec2(27, 2)).add(rnd.mul(5)))).mul(0.5), hand = fbm(uv.mul(1.3).add(rnd.mul(3)));
    c.mulAssign(off(brush).mul(0.16).add(0.96).add(off(hand).mul(0.22))); c.assign(mix(c, vec3(0.30, 0.20, 0.12), ebb(0.006, 0.001, edge.add(hand.sub(0.55).mul(0.012))).mul(0.55)));
    h.assign(brush.mul(0.0006)); r.assign(off(hand).mul(0.2).add(0.5));
  },
  flag({ c, h, r, uv, rnd, edge }) {
    // Flagstones worn smooth by feet: soft clouds of colour, a few pale veins, darker towards the joints.
    const q = uv.add(rnd.mul(37)).toVar(), cloud = fbm(q.mul(2.3)), grain = fbm(q.mul(19)), vein = cracks(q.mul(1.3).add(off(cloud).mul(0.8)), 0.035).mul(smoothstep(0.5, 0.62, fbm(q.mul(0.9).add(5))));
    c.mulAssign(cloud.mul(0.42).add(0.74).add(off(grain).mul(0.16))); c.assign(mix(c, c.mul(1.35).add(0.05), vein.mul(0.5))); c.mulAssign(smoothstep(0, 0.022, edge).mul(0.28).add(0.72));
    h.assign(grain.mul(0.0008).add(cloud.mul(0.0015))); r.assign(off(grain).mul(0.3).add(0.42));
  },
  glow({ c, r, shine }) { shine.assign(c.mul(mix(0.16, 5, smoothstep(0.15, 0.7, SHARED.uNight)))); r.assign(0.4); },
  wick({ shine, local }) { Discard(SHARED.uNight.lessThan(0.12)); shine.assign(vec3(6, 3.6, 1.3).mul(local.y.mul(0.6).add(0.7))); },
  fire({ shine, p }) { shine.assign(mix(vec3(1, 0.18, 0.02), vec3(1, 0.72, 0.22), fbm(vec2(p.x.mul(9), p.y.mul(5).sub(SHARED.uTime.mul(3.15))))).mul(SHARED.uNight.mul(2.2).add(1.4))); },
  leaf({ c, uv, rnd }) { c.mulAssign(rnd.mul(0.56).add(0.72).mul(fbm(uv.mul(9)).mul(0.4).add(0.8))); },
};
/** The names that `surface` knows. */
export const SURFACES = Object.keys(DETAIL);
/** How wide the edges of a surface are rounded, in metres. */
export const bevelOf = (name) => BEVEL[name] ?? 0.008;
const LOOK = {
  metal: { metalness: 0.75, roughness: 0.5 },
  glass: { metalness: 0, roughness: 0.06 },
  pane: { metalness: 0, roughness: 0.06, transparent: true, depthWrite: false },
  leaf: { side: THREE.DoubleSide, roughness: 0.75 },
  cloth: { side: THREE.DoubleSide },
};
/** How far the edges of a box are rounded off, in metres. */
const BEVEL = { stone: 0.03, wood: 0.014, board: 0.005, paint: 0.006, lacquer: 0.006, flag: 0.006, tile: 0.006, plaster: 0, brick: 0.006, metal: 0.004, cloth: 0.02 };
/** Surfaces that give off light, and those without any relief. */
const SHINES = ['glass', 'pane', 'glow', 'wick', 'fire'], SMOOTH = [...SHINES, 'plain', 'glaze', 'leaf'], bump = bumped();

/** What a part hands from its corners to its pixels, in the words of DETAIL. `edges` are the distances to the three pairs of sides. */
const on = Object.fromEntries([['p', 'vec3'], ['facing', 'vec3'], ['edges', 'vec3'], ['local', 'vec3'], ['rnd', 'float'], ['above', 'float']].map(([name, type]) => [name, varyingProperty(type, `vPart_${name}`)]));

/** Trunks are painted along the numbers that their shapes bring. All other surfaces go by the place. */
export const readsUv = (name) => name === 'bark' || name === 'birch';

/** Rounds the edges of boxes by a fixed width, whatever their size, and notes for each corner where on its part it is. */
const shapeOf = (name) => (builder) => {
  const copy = builder.object.isInstancedMesh && referenceAttribute('instanceMatrix', 'mat4'), [x, y, z, at] = copy ? [0, 1, 2, 3].map((i) => copy[i].xyz) : [], size = (copy ? vec3(length(x), length(y), length(z)) : vec3(1)).toVar();
  const bevel = attribute('bevel', 'vec4'), box = bevel.w.greaterThan(0.5); positionLocal.subAssign(bevel.xyz.mul(min(vec3(bevelOf(name)), size.mul(0.3))).div(size));
  // The grain of wood runs along the longest side.
  const grain = (v) => (copy && (name === 'wood' || name === 'board') ? select(size.y.greaterThan(max(size.x, size.z)), v.yxz, select(size.z.greaterThan(size.x), v.zyx, v)) : v);
  on.facing.assign(grain(select(box, normalLocal, normalize(normalLocal.div(size))))); on.edges.assign(select(box, sub(0.5, abs(positionLocal)).mul(size), vec3(1)));
  on.p.assign(grain(copy ? positionLocal.mul(size).add(vec3(dot(at, x), dot(at, y), dot(at, z)).div(size)) : positionLocal)); on.rnd.assign(copy ? fract(sin(dot(at, vec3(12.99, 78.23, 37.72))).mul(43758.55)) : 0.5);
  on.local.assign(readsUv(name) ? vec3(attribute('uv', 'vec2'), 0) : positionLocal);
  const height = copy ? copy.mul(vec4(positionLocal, 1)).y : positionLocal.y; on.above.assign(builder.hasGeometryAttribute('floorY') ? height.sub(attribute('floorY', 'float')) : height);
  // Three divides normals by the scale; a bevelled box keeps its corners round at any size.
  normalLocal.assign(select(box, normalLocal.mul(size), normalLocal));
};

const lookOf = (name) => () => {
  const { p, facing, edges, local, rnd, above } = on, a = abs(facing).toVar(), c = diffuseColor.rgb.toVar(), cover = float(1).toVar();
  const uv = select(a.y.greaterThan(max(a.x, a.z)), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)).toVar();
  // Of the three distances to the sides of a box, one is 0 on its face; the next is the way to the edge.
  const edge = max(min(edges.x, edges.y), min(max(edges.x, edges.y), edges.z));
  relief.assign(0); rough.assign(LOOK[name]?.roughness ?? 0.88); shine.assign(vec3(0));
  DETAIL[name]({ p, uv, rnd, edge, above, top: upward, local, px: pixel(), c, r: rough, h: relief, shine, cover });
  diffuseColor.rgb.assign(max(c, 0)); if (LOOK[name]?.transparent) diffuseColor.a.assign(cover);
};

/** Windows and doors that can light one room. */
const PANES = 14;
/**
 * What lights a room: `uPanes`, the middle of each window and how many square metres of sky it shows, `uInto`, the way into the room from it,
 * and the places and strengths of its fire and its lamp. `uDoor` is the plane of its outer door, as a place (x, z) and the way in: the face
 * of the door that is turned to the street is lit from there. Places are in the axes of the world. All is dark until it is set, as in a room without that door.
 */
export function roomLight() {
  const none = () => new THREE.Vector4(0, 0, 0, 0); // a new Vector4 has a 1 at its end
  return { uPanes: { value: Array.from({ length: PANES }, none) }, uInto: { value: Array.from({ length: PANES }, () => new THREE.Vector2()) }, uFire: { value: none() }, uLamp: { value: none() }, uDoor: { value: none() } };
}
/** The same nodes for all rooms, so that they share their programs. Before something is drawn they take the values of its room. */
const lit = roomLight(), single = (key) => uniform(lit[key].value).onObjectUpdate(({ material }) => material.room[key].value), several = (key) => uniformArray(lit[key].value).onObjectUpdate(({ material }, node) => { node.array = material.room[key].value; });
const here = { panes: several('uPanes'), into: several('uInto'), fire: single('uFire'), lamp: single('uLamp'), door: single('uDoor') }, EMBER = vec3(1, 0.55, 0.25);

/** 1 on the street side of the door. The wing of a house lies in front of that plane too, but further along. */
const street = Fn(([p]) => { const v = p.xz.sub(here.door.xy).toVar(); return ebb(-0.004, -0.018, dot(v, here.door.zw)).mul(step(dot(v, v), 1)); }, { p: 'vec3', return: 'float' });
/** Daylight from the windows and the open door, as a share of what falls on open ground: the more sky a place sees, the brighter. */
const daylight = Fn(([p, n]) => {
  const sum = float(0).toVar();
  Loop(PANES, ({ i }) => {
    const pane = here.panes.element(i).toVar(), size = pane.w;
    If(size.greaterThan(0), () => {
      const way = pane.xyz.sub(p).toVar(), d2 = dot(way, way).add(0.01).toVar(), v = way.div(sqrt(d2)).toVar();
      sum.addAssign(size.mul(max(dot(v.xz, here.into.element(i).xy).negate(), 0)).mul(max(dot(n, v).mul(0.85).add(0.15), 0)).div(d2.mul(3.1416).add(size)));
    });
  });
  return sum;
}, { p: 'vec3', n: 'vec3', return: 'float' });
const flame = Fn(([at, p, n]) => { const v = at.xyz.sub(p).toVar(), d2 = dot(v, v).toVar(); return EMBER.mul(at.w).mul(max(dot(n, v).div(sqrt(d2.add(0.01))).mul(0.75).add(0.25), 0)).div(d2.add(0.4)); }, { at: 'vec4', p: 'vec3', n: 'vec3', return: 'vec3' });

/**
 * How a room changes the light at the place `p` with the normal `n`, both in the axes of the world. `out` is 1 on the street side of its door,
 * `up` the way from which the sky lights a face, `day` what is left of the light from all around, and `glow` what fire and lamp add to a white thing.
 * RoomLight uses it, and so can the material of another renderer: the values come from the `room` of the material that is drawn.
 */
export function roomShade(p, n) {
  const { uNight, uInside, uTime: t } = SHARED, out = street(p).toVar(), inside = out.oneMinus();
  const flicker = sin(t.mul(9)).mul(sin(t.mul(5.3).add(1))).mul(0.12).add(0.88), evening = smoothstep(0.1, 0.7, uNight).toVar();
  // After dark a room has the light of its lamps, and hardly any of the blue outside.
  const day = mix(vec3(0.42, 0.37, 0.31).mul(n.y.mul(0.18).oneMinus()).add(min(daylight(p, n).mul(2.7), 1)), vec3(1), out).mul(mix(vec3(1), vec3(0.6, 0.38, 0.2), evening.mul(inside)));
  // Seen from the dark street, a room with a lamp in it is bright.
  const glow = inside.mul(mix(evening.mul(2.2).add(1), 1, uInside)).mul(flame(here.fire, p, n).mul(flicker).add(flame(here.lamp, p, n).add(EMBER.mul(0.075)).mul(evening)));
  // The light comes from the sky, whichever way a face looks: a ceiling does not see the grass outside.
  return { out, up: normalize(mix(n.mul(0.35).add(vec3(0, 1, 0)), n, out)), day, glow };
}
/** Things in a room are lit by its windows, its fire and its lamp, not by the open sky. */
class RoomLight extends WorldLight {
  indirect(builder) {
    const { irradiance, reflectedLight: { indirectDiffuse, indirectSpecular } } = builder.context, shade = roomShade(positionWorld, normalWorld);
    if (builder.environmentNode) irradiance.assign(pmremTexture(builder.environmentNode.value, shade.up, float(1)).mul(materialEnvIntensity).mul(Math.PI));
    super.indirect(builder);
    const day = shade.day.toVar(); indirectDiffuse.mulAssign(day); indirectSpecular.mulAssign(day);
    indirectDiffuse.addAssign(diffuseColor.rgb.mul(shade.glow));
  }
}
/** An alpha of 2 tells the pipeline to keep the lamps of the street out. */
const MARKED = vec4(output.rgb, output.a.add(SHARED.uThin.mul(step(street(positionWorld), 0.5))));

const cache = new Map();

/**
 * The shared material of a surface. `painted`: the shape carries its own colours, one for each corner.
 * With `room`, from roomLight, a material of its own that is lit as things in that room are: by windows, a fire and a lamp, not by the open sky.
 */
export function surface(name, painted = false, room) {
  const key = `${name}${painted ? ':painted' : ''}${room ? ':room' : ''}`;
  if (!room && cache.has(key)) return cache.get(key);
  if (!(name in DETAIL)) throw new Error(`Unknown surface "${name}"`);
  const material = new WorldMaterial({ key: `surface:${key}`, shape: shapeOf(name), look: lookOf(name), light: room && (() => new RoomLight()), vertexColors: painted, ...LOOK[name] });
  Object.assign(material, { name, roughnessNode: rough, normalNode: SMOOTH.includes(name) ? null : bump, emissiveNode: SHINES.includes(name) ? shine : null });
  if (room) Object.assign(material, { room, outputNode: MARKED }); else cache.set(key, material);
  material.userData.shared = !room;
  return material;
}

export function disposeSurfaces() { for (const m of cache.values()) m.dispose(); cache.clear(); }
