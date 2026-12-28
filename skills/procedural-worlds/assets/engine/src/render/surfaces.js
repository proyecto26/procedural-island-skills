import * as THREE from 'three';
import { EBB_GLSL } from '../core/random.js';
import { DETAIL_GLSL, underClouds } from './detail.js';

/** How near the camera must be, in metres, to see through a window, and from where its room need not be drawn. */
export const SEEN = { clear: 15, dark: 24 };

const GLASS = /* glsl */ `
    // Curtains at the sides of some windows. After dark, most rooms have a lamp on.
    float curtain = smoothstep(0.27, 0.31, abs(local.x) + (fbm(vec2(p.x * 3.0, 2.0)) - 0.5) * 0.10) * step(0.35, rnd), fold = 0.6 + 0.4 * fbm(vec2(p.x * 24.0, p.y * 0.8));
    c = mix(c, vec3(0.42, 0.36, 0.28) * fold, curtain * 0.75); r = mix(0.05, 0.3, curtain);
    shine = vec3(1.0, 0.52, 0.18) * smoothstep(0.25, 0.6, uNight) * step(0.3, fract(rnd * 7.3)) * mix(1.5 - 1.1 * length(local.xy), 0.55 * fold, curtain);`;

/**
 * Surfaces: MeshStandardMaterial plus wear and grain computed per pixel, with no image files. Each one edits the
 * colour `c`, the roughness `r`, the relief `h` (metres) and the light it gives off, `shine`, from:
 *   p     position in metres in the part's own axes, continuous between parts that share a rotation
 *   uv    the two axes of p that lie on the face          rnd    0..1, fixed for each part
 *   cover how much it hides what is behind it (glass)
 *   edge  metres to the nearest edge of a box             above  metres over the ground the building stands on
 *   top   1 on faces that look up, -1 on those that look down      local  position in the part, -0.5..0.5
 */
const DETAIL = {
  plain: 'c *= 0.9 + fbm(uv * 5.0) * 0.2;',
  plaster: /* glsl */ `
    float stain = fbm(uv * 0.5 + 3.0), fine = fbm(uv * 5.0 + 11.0), grain = fbm(uv * 34.0);
    c *= 1.0 + (stain - 0.5) * 0.40 + (fine - 0.5) * 0.14 + (grain - 0.5) * 0.10;
    // Rain draws long streaks, splashes darken the foot of the wall, and hairlines open here and there.
    c *= 1.0 - 0.24 * smoothstep(0.55, 0.78, fbm(vec2(uv.x * 4.2, uv.y * 0.3)));
    c = mix(c, c * vec3(0.66, 0.60, 0.48), ebb(1.5, 0.1, above + (fine - 0.5) * 1.6) * 0.7);
    float line = cracks(uv * 0.55 + 5.0, 0.05) * smoothstep(0.56, 0.68, fbm(uv * 0.43 + 27.0));
    c *= 1.0 - line * 0.4;
    // Where the coat has fallen off, the bricks below show, with a pale broken rim around them.
    float wear = fbm(uv * 0.62 + 31.0) + (fine - 0.5) * 0.30 + (fbm(uv * 13.0) - 0.5) * 0.06, gone = smoothstep(0.782, 0.792, wear), rim = smoothstep(0.755, 0.78, wear) * (1.0 - gone);
    vec3 bc; float bh; bricks(uv, px, bc, bh);
    c = mix(c * (1.0 + rim * 0.12), mix(bc, c * 0.75, 0.32), gone) * (1.0 - 0.38 * ebb(0.815, 0.79, wear) * gone);
    h = mix(0.020 + fine * 0.005 + grain * 0.0025 - line * 0.004, bh, gone); r = 0.94;`,
  brick: /* glsl */ `
    vec3 bc; float bh; bricks(uv, px, bc, bh);
    c = bc * c * 2.1 * (0.72 + fbm(uv * 0.5) * 0.56) * (1.0 - 0.25 * smoothstep(0.55, 0.78, fbm(vec2(uv.x * 3.1, uv.y * 0.26))));
    c = mix(c, c * vec3(0.62, 0.62, 0.52), ebb(1.4, 0.0, above + (fbm(uv * 2.0) - 0.5) * 1.6) * 0.8); h = bh; r = 0.9;`,
  stone: /* glsl */ `
    vec2 q = uv + rnd * 37.0; float big = fbm(q * 1.5), fine = fbm(q * 7.0 + 5.0), grain = fbm(q * 31.0), line = cracks(q * 0.8, 0.045) * smoothstep(0.45, 0.65, fbm(q * 0.6 + 9.0));
    c *= 1.0 + (big - 0.5) * 0.65 + (fine - 0.5) * 0.45 + (grain - 0.5) * 0.35;
    c *= 1.0 + 0.30 * ebb(0.035, 0.0, edge + (fine - 0.5) * 0.03) - line * 0.45;
    // Lichen in pale and ochre spots; moss on what looks up and near the ground.
    float spot = smoothstep(0.60, 0.76, fbm(q * 3.1 + 40.0) + (grain - 0.5) * 0.34 + (fine - 0.5) * 0.14); c = mix(c, mix(vec3(0.40, 0.40, 0.33), vec3(0.40, 0.31, 0.14), smoothstep(0.52, 0.66, fbm(q * 0.9 + 3.0))) * (0.65 + grain * 0.7), spot * 0.36);
    // Read from the side that the stone faces: one slanted direction for all would draw stripes on some of them.
    vec3 way = abs(normalize(vNormal) * mat3(viewMatrix)); vec2 side = way.y > max(way.x, way.z) ? vWorld.xz : way.x > way.z ? vWorld.zy : vWorld.xy;
    float green = smoothstep(0.50, 0.68, fbm(side * 1.1) + 0.13 * smoothstep(0.4, 0.95, top) + 0.10 * ebb(1.2, 0.0, above) - 0.05);
    c = mix(c, vec3(0.085, 0.105, 0.030) * (0.6 + grain * 0.9), green * 0.62);
    h = big * 0.022 + fine * 0.012 + grain * 0.004 - line * 0.010 + green * 0.008; r = 0.93;`,
  wood: /* glsl */ `
    // Fibres run along the part, bent a little around old knots; dry checks open between them.
    vec2 q = vec2(uv.x * 0.9 + rnd * 53.0, uv.y * 26.0 + rnd * 17.0); q.y += (fbm(vec2(uv.x * 0.8 + rnd * 9.0, uv.y * 3.0 + rnd * 5.0)) - 0.5) * 7.0;
    float grain = fbm(q), fibre = fbm(q * vec2(3.1, 3.7) + 3.0), broad = fbm(uv * vec2(0.7, 2.6) + rnd * 11.0), check = smoothstep(0.66, 0.80, fbm(vec2(q.x * 0.8 + 9.0, q.y * 0.62)));
    c *= 1.0 + (grain - 0.5) * 0.85 + (fibre - 0.5) * 0.55 + (broad - 0.5) * 0.45;
    // Weather bleaches boards to grey and rubs the edges pale.
    c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.16, 1.08, 0.98), smoothstep(0.50, 0.74, broad) * 0.35);
    c *= (1.0 + 0.38 * ebb(0.020, 0.0, edge + (fibre - 0.5) * 0.02)) * (1.0 - check * 0.42);
    h = grain * 0.0035 + fibre * 0.0012 - check * 0.003; r = 0.82;`,
  board: /* glsl */ `
    // Planed and waxed, for what stays indoors: a year of growth every few millimetres, cut into long arches, and fine pores.
    float heart = (abs(fract(uv.y * 1.7 + rnd * 17.0) - 0.5)) / 1.7, sway = fbm(vec2(uv.x * 0.5 + rnd * 31.0, uv.y * 1.4 + rnd * 7.0)), broad = fbm(uv * vec2(0.7, 2.2) + rnd * 11.0);
    float year = fract(sqrt(heart * heart + (0.015 + sway * 0.13) * (0.015 + sway * 0.13)) * 105.0 + fbm(vec2(uv.x * 1.6, uv.y * 11.0) + rnd * 13.0) * 1.5), fine = ebb(0.0042, 0.0012, px);
    float late = (smoothstep(0.1, 0.85, year) * ebb(1.0, 0.9, year) - 0.42) * fine, pore = (fbm(vec2(uv.x * 9.0, uv.y * 260.0) + rnd * 23.0) - 0.5) * ebb(0.003, 0.0008, px);
    c *= 1.0 + (broad - 0.5) * 0.42 + (sway - 0.5) * 0.24 - late * 0.34 + pore * 0.42; c = mix(c, c * vec3(1.1, 0.94, 0.78), smoothstep(0.45, 0.7, broad) * 0.5);
    c *= 0.62 + 0.38 * smoothstep(0.0, 0.005, edge); h = -late * 0.0002 + pore * 0.0004; r = 0.5 + (broad - 0.5) * 0.25 + late * 0.08;`,
  paint: /* glsl */ `
    // Old paint: brush marks along the board, faded in patches, worn to the bare wood along the edges and near the ground.
    vec2 q = vec2(p.y * 0.8 + rnd * 31.0, (p.x + p.z) * 24.0 + rnd * 7.0); float grain = fbm(q), broad = fbm(uv * 1.1 + rnd * 7.0);
    float bare = smoothstep(0.635, 0.695, broad * 0.5 + grain * 0.45 + ebb(0.012, 0.0, edge) * 0.10 + ebb(0.9, 0.0, above) * 0.05);
    c *= 1.0 + (broad - 0.5) * 0.5 + (grain - 0.5) * 0.35; c = mix(c, vec3(dot(c, vec3(0.33))) * 1.25, 0.18 * smoothstep(0.4, 0.7, broad));
    c = mix(c, vec3(0.27, 0.21, 0.155) * (0.5 + grain), bare * 0.8); h = grain * 0.002 - bare * 0.0012; r = 0.7;`,
  bark: /* glsl */ `
    // Plates split by deep furrows that run up the trunk. local.x goes once around it, local.y counts metres.
    vec2 q = vec2(local.x * 16.0, local.y * 2.1 + rnd * 16.0); q.x += (fbm(vec2(q.x, q.y * 1.3)) - 0.5) * 3.2; float plate = fbm(q * vec2(1.0, 0.55)), fine = fbm(vec2(local.x * 48.0, local.y * 9.0)), furrow = 1.0 - smoothstep(0.0, 0.085, abs(plate - 0.5));
    c *= (0.62 + 0.62 * smoothstep(0.03, 0.2, abs(plate - 0.5)) + (fine - 0.5) * 0.7) * (1.0 - furrow * 0.45);
    float moss = smoothstep(0.52, 0.68, fbm(vWorld.xz * 1.7 + vWorld.y * 0.6) + 0.16 * ebb(1.6, 0.0, above) + 0.12 * top); c = mix(c, vec3(0.10, 0.125, 0.035) * (0.6 + fine), moss * 0.65);
    h = (1.0 - furrow) * 0.018 + fine * 0.006; r = 0.95;`,
  birch: /* glsl */ `
    // White papery bark with dark scars across it, black and rough towards the foot.
    float fine = fbm(vec2(local.x * 16.0, local.y * 5.0)), scar = smoothstep(0.60, 0.67, fbm(vec2(local.x * 16.0, local.y * 23.0 + rnd * 16.0))), foot = ebb(1.3, 0.1, above + (fine - 0.5) * 1.2);
    c *= 0.82 + fine * 0.36; c = mix(c, vec3(0.055, 0.048, 0.042), max(scar * 0.85, foot * smoothstep(0.40, 0.56, fbm(vec2(local.x * 32.0, local.y * 6.0))) * 0.9)); h = fine * 0.003 - scar * 0.004 + foot * fine * 0.012; r = 0.8;`,
  tile: /* glsl */ `
    vec2 q = uv + rnd * 71.0; float big = fbm(q * 3.6), fine = fbm(q * 17.0), grain = fbm(q * 61.0);
    // Darker where the next row covers it, paler on the rounded lip.
    c *= (0.70 + 0.42 * smoothstep(-0.35, 0.48, local.z)) * (1.0 + (big - 0.5) * 0.55 + (fine - 0.5) * 0.35 + (grain - 0.5) * 0.2);
    // Read from above: any other direction would draw stripes on the roofs that lie along it.
    vec2 roof = vWorld.xz * 0.7; float old = fbm(roof) + (fine - 0.5) * 0.25;
    c = mix(c, vec3(0.34, 0.33, 0.24) * (0.6 + grain * 0.8), smoothstep(0.63, 0.70, fbm(roof * 5.0 + 9.0)) * 0.42);
    c = mix(c, vec3(0.10, 0.12, 0.035) * (0.6 + grain), smoothstep(0.63, 0.76, old) * 0.6);
    h = big * 0.005 + fine * 0.003; r = 0.86;`,
  thatch: /* glsl */ `
    // Bundles of straw: fine stalks down the slope, cut ends in shade under the next layer.
    float straw = fbm(vec2(uv.x * 46.0 + rnd * 9.0, uv.y * 2.2 + rnd * 31.0)), stalk = fbm(vec2(uv.x * 118.0, uv.y * 3.0 + rnd * 13.0)), broad = fbm(vWorld.xz * 0.65);
    c *= (0.70 + 0.40 * smoothstep(-0.4, 0.5, local.z)) * (1.0 + (straw - 0.5) * 0.9 + (stalk - 0.5) * 0.9 + (broad - 0.5) * 0.45) * mix(0.62, 1.0, smoothstep(-0.2, 0.25, local.y));
    c = mix(c, vec3(0.13, 0.14, 0.05) * (0.5 + straw), smoothstep(0.58, 0.74, broad) * 0.6); h = straw * 0.02; r = 0.96;`,
  metal: 'c *= 0.7 + fbm(uv * 6.0 + rnd * 9.0) * 0.6; c = mix(c, vec3(0.22, 0.10, 0.045), smoothstep(0.6, 0.72, fbm(uv * 4.0 + 5.0)) * 0.4); h = fbm(uv * 14.0) * 0.002;',
  cloth: 'float weave = fbm(uv * vec2(48.0, 5.0)) * 0.5 + fbm(uv * vec2(5.0, 48.0)) * 0.5; c *= (0.78 + weave * 0.44) * (0.88 + fbm(uv * 1.7) * 0.24); h = weave * 0.002; r = 0.95;',
  glass: GLASS,
  /** Glass of a room that one can enter. From near by it is clear; further off, where the room behind it is not drawn, it is like the rest. */
  pane: /* glsl */ `${GLASS}
    float far = smoothstep(${SEEN.clear.toFixed(1)}, ${SEEN.dark.toFixed(1)}, distance(cameraPosition, vWorld)), glance = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    shine *= far; c = mix(vec3(0.012, 0.016, 0.016), c, far); r = mix(0.04, r, far); cover = mix(0.13 + 0.6 * glance * glance * glance, 1.0, far);`,
  limewash: /* glsl */ `
    // Whitewash over uneven plaster: brush marks both ways, soft bumps, a few hairlines, soot under the ceiling.
    float broad = fbm(uv * 0.8 + 3.0), fine = fbm(uv * 5.0 + 11.0), brush = fbm(uv * vec2(3.0, 31.0)) * 0.5 + fbm(uv * vec2(31.0, 3.0) + 7.0) * 0.5;
    float line = cracks(uv * 0.5 + 5.0, 0.03) * smoothstep(0.58, 0.68, fbm(uv * 0.41 + 27.0));
    c *= 1.0 + (broad - 0.5) * 0.24 + (fine - 0.5) * 0.10 + (brush - 0.5) * 0.12 - line * 0.3;
    c = mix(c, c * vec3(0.76, 0.71, 0.63), smoothstep(1.9, 2.7, above + (broad - 0.5) * 0.7) * 0.4 + ebb(0.3, 0.0, above) * 0.3);
    h = broad * 0.010 + fine * 0.004 + brush * 0.001 - line * 0.003; r = 0.95;`,
  rug: /* glsl */ `
    // A woven rug that lies flat: a border, then lozenges in rows. Read in the part's own axes.
    vec2 q = local.xz, m = 0.5 - abs(q); float side = min(m.x * 1.5, m.y), knot = fbm(uv * vec2(90.0, 90.0));
    vec2 g = vec2(q.x * 7.0, q.y * 5.0), f = abs(fract(g) - 0.5); float lozenge = f.x + f.y, inner = step(0.13, side);
    vec3 dark = c * vec3(0.42, 0.40, 0.46), pale = mix(vec3(0.46, 0.37, 0.24), c, 0.18); lozenge += (knot - 0.5) * 0.05; side += (knot - 0.5) * 0.006;
    c = mix(mix(dark, pale, step(0.045, side) * step(side, 0.065) + step(0.10, side) * step(side, 0.112)), mix(c, mix(pale, dark, ebb(0.25, 0.22, lozenge)), ebb(0.42, 0.39, lozenge)), inner);
    c *= (0.62 + knot * 0.7) * (0.82 + fbm(uv * 1.9 + rnd * 9.0) * 0.36); h = knot * 0.003; r = 0.97;`,
  glaze: 'c *= 0.86 + fbm(uv * 7.0 + rnd * 31.0) * 0.28; r = 0.22;',
  lacquer: /* glsl */ `
    // Paint that no rain has touched: faint marks of the brush, rubbed thin along its edges.
    float brush = fbm(uv * vec2(2.0, 27.0) + rnd * 9.0) * 0.5 + fbm(uv * vec2(27.0, 2.0) + rnd * 5.0) * 0.5, hand = fbm(uv * 1.3 + rnd * 3.0);
    c *= 0.9 + (brush - 0.5) * 0.16 + (hand - 0.5) * 0.22 + 0.06; c = mix(c, vec3(0.30, 0.20, 0.12), ebb(0.006, 0.001, edge + (hand - 0.55) * 0.012) * 0.55);
    h = brush * 0.0006; r = 0.5 + (hand - 0.5) * 0.2;`,
  flag: /* glsl */ `
    // Flagstones worn smooth by feet: soft clouds of colour, a few pale veins, darker towards the joints.
    vec2 q = uv + rnd * 37.0; float cloud = fbm(q * 2.3), grain = fbm(q * 19.0), vein = cracks(q * 1.3 + (cloud - 0.5) * 0.8, 0.035) * smoothstep(0.5, 0.62, fbm(q * 0.9 + 5.0));
    c *= 0.74 + cloud * 0.42 + (grain - 0.5) * 0.16; c = mix(c, c * 1.35 + 0.05, vein * 0.5); c *= 0.72 + 0.28 * smoothstep(0.0, 0.022, edge);
    h = grain * 0.0008 + cloud * 0.0015; r = 0.42 + (grain - 0.5) * 0.3;`,
  glow: 'shine = c * mix(0.16, 5.0, smoothstep(0.15, 0.7, uNight)); r = 0.4;',
  wick: 'if (uNight < 0.12) discard; shine = vec3(6.0, 3.6, 1.3) * (0.7 + 0.6 * local.y);',
  fire: 'float lick = fbm(vec2(p.x * 9.0, p.y * 5.0 - uClouds.x * 9000.0)); shine = mix(vec3(1.0, 0.18, 0.02), vec3(1.0, 0.72, 0.22), lick) * (1.4 + 2.2 * uNight);',
  leaf: 'c *= (0.72 + rnd * 0.56) * (0.8 + fbm(uv * 9.0) * 0.4);',
};
const LOOK = {
  metal: { metalness: 0.75, roughness: 0.5 },
  glass: { metalness: 0, roughness: 0.06, envMapIntensity: 1.9 },
  pane: { metalness: 0, roughness: 0.06, envMapIntensity: 1.9, transparent: true, depthWrite: false },
  leaf: { side: THREE.DoubleSide, roughness: 0.75 },
  cloth: { side: THREE.DoubleSide },
};
const BEVEL = { stone: 0.03, wood: 0.014, board: 0.005, paint: 0.006, lacquer: 0.006, flag: 0.006, tile: 0.006, plaster: 0.0, brick: 0.006, metal: 0.004, cloth: 0.02 };

export const SURFACE_GLSL = /* glsl */ `
  ${DETAIL_GLSL}
  /** Tilts a normal by the slope of a height given in metres. */
  vec3 bump(vec3 n, float h) {
    vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1), size = max(abs(det), 1e-9);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    // On a face that falls away diagonally, both screen directions run almost the same way over it. They then say little about
    // the direction across, which would flicker from pixel to pixel, so there the relief fades.
    vec3 way = normalize(dx + sign(dot(dx, dy)) * dy), along = way * dot(grad, way); float sure = min(size / (length(dx) * length(dy) + 1e-12), 1.0);
    grad = along + (grad - along) * sure * sure * sure;
    return normalize(size * n - clamp(grad, -size * 1.5, size * 1.5));
  }
  void bricks(vec2 uv, float px, out vec3 c, out float h) {
    vec2 g = uv / vec2(0.27, 0.095);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 id = floor(g), f = fract(g), m = min(f, 1.0 - f) * vec2(0.27, 0.095);
    float grit = fbm(uv * 11.0), body = smoothstep(0.004, 0.013, min(m.x, m.y) + (grit - 0.5) * 0.006), far = smoothstep(0.02, 0.07, px), tone = islandHash(id);
    c = mix(vec3(0.215, 0.120, 0.088), vec3(0.42, 0.275, 0.205), tone) * (0.66 + grit * 0.68);
    c = mix(mix(vec3(0.40, 0.355, 0.29) * (0.7 + grit * 0.5), c, body), vec3(0.33, 0.215, 0.165), far);
    h = body * (0.012 + tone * 0.004) * (1.0 - far) + grit * 0.004;
  }`;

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

const ROOM_GLSL = /* glsl */ `${EBB_GLSL}
  uniform vec4 uPanes[${PANES}], uFire, uLamp, uDoor; uniform vec2 uInto[${PANES}]; uniform float uThin, uInside; const vec3 EMBER = vec3(1.0, 0.55, 0.25);
  /** 1 on the street side of the door. The wing of a house lies in front of that plane too, but further along. */
  float street(vec3 p) { vec2 v = p.xz - uDoor.xy; return ebb(-0.004, -0.018, dot(v, uDoor.zw)) * step(dot(v, v), 1.0); }
  /** Daylight from the windows and the open door, as a share of what falls on open ground: the more sky a place sees, the brighter. */
  float daylight(vec3 p, vec3 n) {
    float sum = 0.0;
    for (int i = 0; i < ${PANES}; i++) {
      float size = uPanes[i].w; if (size <= 0.0) continue;
      vec3 v = uPanes[i].xyz - p; float d2 = dot(v, v) + 0.01; v /= sqrt(d2);
      sum += size * max(-dot(v.xz, uInto[i]), 0.0) * max(dot(n, v) * 0.85 + 0.15, 0.0) / (3.1416 * d2 + size);
    }
    return sum;
  }
  vec3 flame(vec4 at, vec3 p, vec3 n) { vec3 v = at.xyz - p; float d2 = dot(v, v); return EMBER * at.w * max(dot(n, v) / sqrt(d2 + 0.01) * 0.75 + 0.25, 0.0) / (0.4 + d2); }`;

const cache = new Map();

/**
 * The shared material of a surface. `painted`: the shape carries its own colours, one for each corner.
 * With `room`, from roomLight, a material of its own that is lit as things in that room are: by windows, a fire and a lamp, not by the open sky.
 */
export function surface(name, painted = false, room) {
  const key = `${name}${painted ? ':painted' : ''}${room ? ':room' : ''}`;
  if (!room && cache.has(key)) return cache.get(key);
  if (!(name in DETAIL)) throw new Error(`Unknown surface "${name}"`);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.88, vertexColors: painted, ...LOOK[name] });
  material.name = name;
  material.userData.shared = !room;
  material.customProgramCacheKey = () => `surface:${key}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBevel = { value: BEVEL[name] ?? 0.008 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 bevel; attribute float floorY; uniform float uBevel;
        varying vec3 vPart, vPartNormal, vWorld, vEdge, vLocal; varying float vRandom, vAbove;`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        #ifdef USE_INSTANCING
          vec3 partSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vPartNormal = normalize(objectNormal / partSize);
          // Three divides normals by the scale; a bevelled box keeps its corners round at any size.
          if (bevel.w > 0.5) { objectNormal *= partSize; vPartNormal = normal; }
        #else
          vec3 partSize = vec3(1.0); vPartNormal = normal;
        #endif`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        transformed -= bevel.xyz * min(vec3(uBevel), partSize * 0.3) / partSize;
        vPart = transformed * partSize; vRandom = 0.5; vLocal = transformed;
        vEdge = bevel.w > 0.5 ? (0.5 - abs(transformed)) * partSize : vec3(1.0);
        vec4 placed = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
          mat3 turn = mat3(instanceMatrix[0].xyz / partSize.x, instanceMatrix[1].xyz / partSize.y, instanceMatrix[2].xyz / partSize.z);
          vPart += instanceMatrix[3].xyz * turn;
          vRandom = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.99, 78.23, 37.72))) * 43758.55);
          ${name === 'wood' || name === 'board' ? `// The grain runs along the longest side.
          if (partSize.y > partSize.x && partSize.y > partSize.z) { vPart = vPart.yxz; vPartNormal = vPartNormal.yxz; }
          else if (partSize.z > partSize.x) { vPart = vPart.zyx; vPartNormal = vPartNormal.zyx; }` : ''}
        #endif
        ${name === 'bark' || name === 'birch' ? 'vLocal = vec3(uv, 0.0);' : ''}
        vAbove = placed.y - floorY; vWorld = (modelMatrix * placed).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPart, vPartNormal, vWorld, vEdge, vLocal; varying float vRandom, vAbove; float relief = 0.0, detailRough = -1.0; vec3 shine = vec3(0.0);\n${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          vec3 p = vPart, a = abs(vPartNormal), c = diffuseColor.rgb, local = vLocal;
          vec2 uv = a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy;
          // Of the three distances to the sides of a box, one is 0 on its face; the next is the way to the edge.
          float edge = max(min(vEdge.x, vEdge.y), min(max(vEdge.x, vEdge.y), vEdge.z)), above = vAbove, top = dot(normalize(vNormal), viewMatrix[1].xyz);
          float px = length(fwidth(vWorld)), rnd = vRandom, h = 0.0, r = -1.0, cover = 1.0;
          ${DETAIL[name]}
          diffuseColor.rgb = max(c, 0.0); relief = h; detailRough = r; diffuseColor.a = cover;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (detailRough >= 0.0) roughnessFactor = detailRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        normal = bump(normal, relief);`);
    if (room) {
      Object.assign(shader.uniforms, room);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${ROOM_GLSL}`).replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
        #if defined(USE_ENVMAP) && defined(STANDARD) && defined(ENVMAP_TYPE_CUBE_UV)
          // A room gets its light from the sky, whichever way a face looks: a ceiling does not see the grass outside.
          iblIrradiance = mix(getIBLIrradiance(normalize(normal * 0.35 + viewMatrix[1].xyz)), iblIrradiance, street(vWorld));
        #endif`).replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        { vec3 n = inverseTransformDirection(normal, viewMatrix); float out1 = street(vWorld); vec3 day = mix(vec3(0.42, 0.37, 0.31) * (1.0 - 0.18 * n.y) + min(2.7 * daylight(vWorld, n), 1.0), vec3(1.0), out1); float t = uClouds.x * 2857.0, flicker = 0.88 + 0.12 * sin(t * 9.0) * sin(t * 5.3 + 1.0);
          // After dark a room has the light of its lamps, and hardly any of the blue outside.
          float evening = smoothstep(0.1, 0.7, uNight); day *= mix(vec3(1.0), vec3(0.6, 0.38, 0.2), evening * (1.0 - out1));
          reflectedLight.indirectDiffuse *= day; reflectedLight.indirectSpecular *= day;
          // Seen from the dark street, a room with a lamp in it is bright.
          reflectedLight.indirectDiffuse += (1.0 - out1) * diffuseColor.rgb * mix(1.0 + 2.2 * evening, 1.0, uInside) * (flame(uFire, vWorld, n) * flicker + (flame(uLamp, vWorld, n) + EMBER * 0.075) * evening); }`)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n// Tells the pipeline to keep the lamps of the street out.\ngl_FragColor.a += uThin * step(street(vWorld), 0.5);');
    }
    underClouds(shader);
  };
  if (!room) cache.set(key, material);
  return material;
}

export function disposeSurfaces() { for (const m of cache.values()) m.dispose(); cache.clear(); }
