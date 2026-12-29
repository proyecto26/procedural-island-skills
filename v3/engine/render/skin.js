import { abs, atan, attribute, cos, diffuseColor, exp, float, floor, Fn, fract, fwidth, If, length, Loop, max, min, mix, normalGeometry, positionGeometry, positionWorld, rotate, select, sin, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { details, fbm, SHARED } from './detail.js';
import { bumped, relief, rough, upward, WorldLight, WorldMaterial } from './material.js';
import { ebb, islandHash } from './noise.js';

/** The parts of a whale, as its shape names them in `about.w`. */
export const PART = { body: 0, flipper: 1, flukes: 2, knob: 3, eye: 4 };

/** What the body hands to its pixels: which part they are on and where on it, and their place and which way they face while it swims straight. */
const about = varying(attribute('about', 'vec4')), rest = varying(positionGeometry), faces = varying(normalGeometry);
/** 1 in the air, 0 under water, where nothing shines. */
const dry = smoothstep(-0.35, 0.12, positionWorld.y);

/** Layered noise that is fixed to the skin: read from the side, and on its back and belly from above. */
const grown = (size, other) => mix(fbm(rest.zy.mul(size).add(other).add(step(0, rest.x).mul(5))), fbm(rest.xz.mul(size).add(other + 3)), smoothstep(0.35, 0.65, abs(faces.y))).toVar();

/** Barnacles: how high it is on these small craters with ribs down their sides. */
const barnacles = Fn(([p]) => {
  const cell = floor(p).toVar(), to = vec2(0).toVar(), near = float(9).toVar();
  Loop(3, 3, ({ i, j }) => {
    const id = cell.add(vec2(i, j)).sub(1).toVar(), luck = islandHash(id.add(7)).toVar(), turn = luck.mul(6.283).toVar(), d = p.sub(id).sub(0.5).sub(vec2(cos(turn), sin(turn)).mul(0.24)).toVar(), far = length(d).div(fract(luck.mul(31)).mul(0.26).add(0.46)).toVar();
    If(far.lessThan(near), () => { near.assign(far); to.assign(d); });
  });
  return ebb(1.05, 0.42, near).mul(smoothstep(0.12, 0.36, near)).mul(sin(atan(to.y, to.x).mul(8)).mul(smoothstep(0.35, 0.6, near)).mul(0.14).add(0.86));
}, { p: 'vec2', return: 'float' });

/** Rakes of teeth and long scratches: a few parallel lines in some cells of a grid. */
const scratched = Fn(([p, some]) => {
  const luck = islandHash(floor(p)).toVar(), f = rotate(fract(p).sub(0.5), luck.mul(41)).toVar(); f.y.addAssign(f.x.mul(f.x).mul(luck.sub(0.5)).mul(0.8));
  const lines = floor(fract(luck.mul(17)).mul(4).add(1)).mul(0.045).toVar(), y = f.y.add(lines.mul(0.5)).toVar();
  return step(some.oneMinus(), luck).mul(step(0, y)).mul(step(y, lines)).mul(ebb(0.011, 0.004, abs(fract(y.div(0.045)).sub(0.5)).mul(0.045))).mul(ebb(0.36, 0.12, abs(f.x).add(fract(luck.mul(7)).mul(0.12))));
}, { p: 'vec2', some: 'float', return: 'float' });

function skin() {
  const { uTime } = SHARED, { waves } = details(), { x, y, z } = positionWorld, d = about.x, t = abs(about.y).toVar(), part = floor(about.w.add(0.5)).toVar(), is = (name) => part.equal(PART[name]);
  const broad = grown(0.9, 3), mid = grown(2.9, 17), fine = grown(9, 11), grain = grown(34, 5), pale = float(0).toVar(), groove = float(0).toVar(), c = mix(vec3(0.030, 0.036, 0.043), vec3(0.060, 0.064, 0.066), smoothstep(0.35, 0.7, broad.mul(0.6).add(mid.mul(0.4)))).toVar();
  const q = select(is('body'), vec2(rest.z, select(abs(faces.y).greaterThan(0.6), rest.x, rest.y)), rest.xz).toVar(); relief.assign(0);
  If(is('body').or(is('knob')), () => {
    groove.assign(select(is('body'), about.z, 0));
    pale.assign(smoothstep(0.47, 0.56, broad.mul(0.55).add(mid.mul(0.25)).add(fine.mul(0.14)).add(t.sub(1.40).mul(0.55)).sub(smoothstep(7.2, 9, d).mul(0.20)).add(0.03)));
    const lips = abs(t.sub(1.004)).toVar(); relief.assign(ebb(0.015, 0, lips).mul(ebb(3.1, 2.9, d)).mul(-0.012)); c.mulAssign(ebb(0.02, 0.004, lips).mul(ebb(3.12, 2.95, d)).mul(0.75).oneMinus());
    // The two slits of its blowholes, spread towards the back.
    const slit = ebb(0.032, 0.012, abs(abs(rest.x).sub(0.055).sub(d.sub(2.42).mul(0.32)))).mul(smoothstep(2.40, 2.47, d)).mul(ebb(2.74, 2.64, d)).mul(step(t, 0.4)).toVar(); c.mulAssign(slit.mul(0.85).oneMinus()); relief.subAssign(slit.mul(0.02));
  }).ElseIf(is('flipper'), () => {
    pale.assign(smoothstep(0.44, 0.54, broad.mul(0.4).add(mid.mul(0.3)).add(fine.mul(0.22)).add(select(about.z.greaterThan(0), smoothstep(1, 3.6, d).add(ebb(0.22, 0.05, t)).mul(0.10).sub(0.02), 0.20))));
  }).ElseIf(is('flukes'), () => {
    const inner = smoothstep(0.14, 0.34, d).mul(ebb(1.85, 1.5, d)).mul(smoothstep(0.10, 0.28, t)).mul(ebb(0.93, 0.80, t));
    pale.assign(select(about.z.greaterThan(0), 0, smoothstep(0.42, 0.50, broad.mul(0.35).add(mid.mul(0.3)).add(fine.mul(0.2)).add(inner.sub(0.5).mul(0.30)).add(0.10))));
  });
  c.assign(mix(c, vec3(0.46, 0.48, 0.47).mul(fine.mul(0.3).add(mid.mul(0.2)).add(0.75)), pale)); c.mulAssign(vec3(0.52, 0.58, 0.60).mul(groove).oneMinus());
  // Old scars heal white on dark skin and grey on pale skin.
  const luck = islandHash(floor(q.mul(2.6)).add(40)).toVar(), far = length(fract(q.mul(2.6)).sub(0.5).sub(vec2(fract(luck.mul(13)), fract(luck.mul(29))).sub(0.5).mul(0.6))), ring = step(0.86, luck).mul(ebb(0.030, 0.012, abs(far.sub(0.05).sub(fract(luck.mul(5)).mul(0.06))))).mul(0.7);
  const scar = max(max(scratched(q.mul(0.75), 0.42), scratched(q.mul(1.7).add(9), 0.25)).mul(fine.mul(0.6).add(0.4)), ring).toVar(); c.assign(mix(c, mix(vec3(0.27, 0.28, 0.28), vec3(0.16), pale), scar.mul(0.8))); relief.addAssign(scar.mul(0.002));
  // Barnacles sit where the water rushes past: on the chin, on the knobs and on the front edges.
  const wing = is('flipper').or(is('flukes')), edge = select(is('flipper'), ebb(0.15, 0.03, t).mul(abs(about.z).sub(0.5).mul(1.4).add(0.30)), select(is('flukes'), ebb(0.10, 0.02, t).mul(smoothstep(1, 1.9, d)), select(is('knob'), 0.62, select(is('body'), ebb(1, 0.25, d).mul(smoothstep(1.02, 1.2, t)), 0))));
  const b = select(is('knob'), vec2(d, t).mul(40), select(wing, rest.xz.add(rest.y), vec2(rest.z.add(rest.y.mul(0.7)), rest.x)).mul(27)).toVar(), crust = mix(barnacles(b), 0.55, smoothstep(0.35, 1.1, length(fwidth(b)))).toVar(), covered = smoothstep(0.60, 0.68, edge.mul(0.55).add(mid.mul(0.32)).add(fine.mul(0.18))).toVar();
  c.assign(mix(c, vec3(0.44, 0.43, 0.38).mul(crust.mul(0.95).add(0.22)), covered.mul(0.88))); relief.addAssign(covered.mul(crust).mul(0.013));
  rough.assign(mix(fine.mul(0.16).add(pale.mul(0.10)).add(0.24), 0.8, covered)); relief.addAssign(mid.sub(0.5).mul(0.010).add(fine.sub(0.5).mul(0.004)).add(grain.sub(0.5).mul(0.0012)));
  // In the air a film of water runs down over it.
  relief.addAssign(fbm(vec2(x.add(z), y.mul(0.6).add(uTime.mul(1.1))).mul(vec2(7, 2.6))).sub(0.5).mul(0.007).mul(dry));
  If(is('eye'), () => { c.assign(mix(mix(vec3(0.030, 0.020, 0.013), vec3(0.004), smoothstep(0.70, 0.76, d)), vec3(0.10, 0.10, 0.105), ebb(0.42, 0.34, d))); rough.assign(0.05); relief.assign(0); });
  // Below, light fades with the depth, and webs of it move over its back.
  const web = min(texture(waves, positionWorld.xz.mul(0.097).add(uTime.mul(vec2(0.013, 0.005)))).a, texture(waves, positionWorld.zx.mul(0.079).sub(uTime.mul(vec2(0.007, 0.012)))).a);
  c.mulAssign(web.sub(0.55).mul(1.3).mul(smoothstep(-7, -0.8, y)).mul(ebb(0.05, -0.4, y)).mul(smoothstep(0, 0.6, upward)).add(1)); c.mulAssign(exp(min(y, 0).mul(vec3(0.42, 0.13, 0.10))));
  diffuseColor.rgb.assign(c);
}

class WhaleLight extends WorldLight {
  indirect(builder) {
    super.indirect(builder); const { directSpecular, indirectSpecular, indirectDiffuse } = builder.context.reflectedLight;
    directSpecular.mulAssign(dry); indirectSpecular.mulAssign(dry);
    // What light comes from below comes from the sea, not from land.
    indirectDiffuse.mulAssign(mix(vec3(1), vec3(0.42, 0.86, 1.30), ebb(0.15, -0.6, upward)));
  }
}
/** The material of a whale's body, which has the attribute `about` beside the usual ones of a skinned mesh. */
export const skinMaterial = () => Object.assign(new WorldMaterial({ key: 'whale', look: skin, light: () => new WhaleLight() }), { roughnessNode: rough, normalNode: bumped() });
