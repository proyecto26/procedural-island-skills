import { hand } from './furniture.js';
import { vary } from './kit.js';
import { STAIRS } from './plans.js';
import { stairBox } from './rooms.js';

// The stairs of a building as its rooms draw them. Each storey draws the flight that goes up from it with the edge of the opening over it, and the
// railing around the opening in its own floor. Everything is measured along the flight: `s` metres up from its first step, and `a` from its middle into the room.

/** Half the width of a flight, the line of its railing, and how far the edges of an opening reach into the floors around it. */
const HALF = STAIRS.wide / 2, EDGE = HALF - 0.04, RIM = 0.1, IRON = '#2b2d2e';
/** How far a handrail is above the front edges of the steps, and above a floor. */
const RAIL = { steps: 0.86, floor: 0.93 };

/** What the stairs are made of, as [surface, colour]: plain wood in a house of timber, elsewhere paint under a dark handrail. */
const made = ({ framed, boards, trim, inside }) => (framed || boards ? { post: ['board', '#5a3f29'], face: ['board', '#7d5a3a'], rail: ['board', '#5a3f29'], step: ['board', '#a98658'] } : { post: ['lacquer', trim], face: ['lacquer', trim], rail: ['board', '#4b3322'], step: ['board', inside.floor] });

/** The opening over a flight as a rectangle of the building's own axes, for what lies `more` metres around it. Where the flight leans on a wall it reaches into that. */
export const openingOver = (stairs, gap, more) => stairBox(stairs, -more, stairs.long + more, gap > 0.01 ? -HALF : -HALF - 0.06, HALF - 0.08 + more);
/** What is left of the rectangle from (x0, z0) to (x1, z1) around another one, as a list of rectangles. Those beside it reach all the way along x or, `lengthways`, along z. */
export function cutOut([x0, x1, z0, z1], hole, lengthways = false) {
  const { x, z, w, d } = hole || { x: 0, z: 0, w: -1, d: -1 }, a = Math.max(x0, x - w / 2), b = Math.min(x1, x + w / 2), c = Math.max(z0, z - d / 2), e = Math.min(z1, z + d / 2); if (a >= b || c >= e) return [[x0, x1, z0, z1]];
  return (lengthways ? [[x0, a, z0, z1], [b, x1, z0, z1], [a, b, z0, c], [a, b, e, z1]] : [[x0, x1, z0, c], [x0, x1, e, z1], [x0, a, c, e], [b, x1, c, e]]).filter(([p, q, u, v]) => q - p > 0.01 && v - u > 0.01);
}

/**
 * Draws the stairs of a storey, in the frame of the building with y = 0 on the floor. `height` is that of the ceiling, and `gap` the space between the
 * flight and the wall, `next` that on the storey above: in a house it hangs out further. `joists`: whether the ceiling has beams under it. `main` is the room.
 */
export function drawStairs(kit, r, stairs, look, { height, gap, next, joists, main }) {
  const { from, to, room, long, rise, steps, up: rises, down } = stairs, turn = Math.atan2(room.x, room.z), way = Math.sign((to.x - from.x) * Math.cos(turn) - (to.z - from.z) * Math.sin(turn));
  const run = long / (steps - 1), up = rise / steps, steep = up / run, slope = Math.atan(steep), nose = (s) => up + s * steep, m = made(look), { iron } = hand(kit, r);
  const put = ([surface, color], [s, y, a], size, tilt = 0, amount = 0.1) => kit.add('box', surface, [way * s, y, a], size, vary(r, color, amount), [0, 0, way * tilt]);
  /** A board that rises with the steps from s0 to s1, `over` metres above the line of their front edges. */
  const slant = (what, s0, s1, over, a, [h, d]) => put(what, [(s0 + s1) / 2, nose((s0 + s1) / 2) + over, a], [(s1 - s0) / Math.cos(slope), h, d], slope);
  const baluster = (s, a, y0, y1) => (m.post[0] === 'board' ? kit.add('cylinder', 'board', [way * s, (y0 + y1) / 2, a], [0.03, y1 - y0, 0.03], vary(r, m.post[1], 0.1)) : put(m.post, [s, (y0 + y1) / 2, a], [0.026, y1 - y0, 0.026]));
  const newel = (s, a, y0, y1) => { put(m.post, [s, (y0 + y1) / 2, a], [0.092, y1 - y0, 0.092]); put(m.rail, [s, y1 + 0.012, a], [0.125, 0.026, 0.125]); kit.add('ball', m.rail[0], [way * s, y1 + 0.062, a], [0.095, 0.085, 0.095], vary(r, m.rail[1], 0.08)); };
  /** A railing on the floor, from (s0, a0) to (s1, a1): along the flight or across it. */
  const fence = (s0, a0, s1, a1) => { const l = Math.hypot(s1 - s0, a1 - a0), n = Math.max(1, Math.round(l / 0.125)); for (let i = 1; i < n; i++) baluster(s0 + ((s1 - s0) * i) / n, a0 + ((a1 - a0) * i) / n, 0, RAIL.floor); put(m.rail, [(s0 + s1) / 2, RAIL.floor, (a0 + a1) / 2], a0 === a1 ? [l, 0.055, 0.075] : [0.075, 0.055, l]); };

  kit.at([from.x, 0, from.z], [turn], () => {
    if (rises) {
      // The beams around the opening in the ceiling hang as deep as the joists that end at them. Under plaster a single one goes from wall to wall.
      const under = joists ? height - 0.2 : height - 0.07, thick = rise - 0.045 - under, beam = joists ? ['wood', look.timber] : ['lacquer', '#ddd5c4'], y = under + thick / 2, half = (room.x ? main.d : main.w) / 2, mid = (s) => (room.x ? from.z * Math.sign(to.z - from.z) : from.x * Math.sign(to.x - from.x)) + s, [s0, s1] = joists ? [-0.14, long + 0.14] : [-half - mid(0), half - mid(0)];
      put(beam, [(s0 + s1) / 2, y, HALF - 0.005], [s1 - s0, thick, 0.15]); for (const s of [-0.07, long + 0.07]) put(beam, [s, y, -0.04], [0.14, thick, STAIRS.wide - 0.08]); put(['limewash', look.inside.wall], [long / 2, (height + rise) / 2 - 0.03, -HALF + 0.012], [long, rise - height + 0.02, 0.03]);

      for (let i = 0; i < steps; i++) { if (i < steps - 1) put(m.step, [(i + 0.5) * run - 0.012, (i + 1) * up - 0.02, -0.02], [run + 0.045, 0.04, STAIRS.wide - 0.05], 0, 0.14); put(m.face, [i * run + 0.012, (i + 0.5) * up - 0.02, -0.02], [0.024, up, STAIRS.wide - 0.07]); }
      // One can get on the first two steps from the side as well. Behind them the flight has a railing.
      const first = run * 2, end = (under - 0.05 - RAIL.steps - up) / steep; put(m.face, [first / 2 + 0.01, up / 2 - 0.02, -0.02], [first - 0.02, up - 0.04, STAIRS.wide - 0.08]); put(m.face, [first * 0.75 + 0.01, up * 1.5 - 0.02, -0.02], [run - 0.02, up - 0.04, STAIRS.wide - 0.08]);
      slant(m.post, first, long, -0.13, HALF - 0.022, [0.28, 0.05]); slant(m.post, 0.02, long, -0.13, 0.014 - HALF, [0.28, 0.035]);
      newel(first, EDGE, 0, nose(first) + RAIL.steps + 0.1); slant(m.rail, first, end, RAIL.steps, EDGE, [0.055, 0.075]); put(m.post, [end, (nose(end) + under) / 2, EDGE], [0.085, under - nose(end) + 0.04, 0.085]);
      // Where the handrail meets the ceiling, bars close what is left of the side.
      for (let s = first + 0.12; nose(s) + 0.06 < under; s += 0.12) if (Math.abs(s - end) > 0.07) baluster(s, EDGE, nose(s) - 0.02, s < end ? nose(s) + RAIL.steps : under);
      // A second handrail on the wall, on iron hooks. Above the ceiling that wall is the one of the next storey.
      kit.add('cylinder', m.rail[0], [way * (run + long) / 2, nose((run + long) / 2) + RAIL.steps, STAIRS.hand - HALF], [STAIRS.grip * 2, (long - run) / Math.cos(slope), STAIRS.grip * 2], vary(r, m.rail[1], 0.08), [0, 0, way * slope + Math.PI / 2]);
      for (const t of [0.08, 0.36, 0.64, 0.92]) { const s = run + (long - run) * t, y = nose(s) + RAIL.steps, at = STAIRS.hand - HALF, deep = STAIRS.hand + (y > rise ? next : gap); iron([way * s, y - 0.045, at - deep / 2], [0.018, 0.018, deep], IRON); iron([way * s, y - 0.03, at], [0.022, 0.04, 0.022], IRON); iron([way * s, y - 0.045, at - deep + 0.006], [0.05, 0.09, 0.012], IRON); }

      const planks = (s1) => { const n = Math.round((s1 - first) / 0.19), w = (s1 - first) / n; for (let i = 0; i < n; i++) { const s = first + (i + 0.5) * w, h = Math.min(height, nose(s) - 0.24); put(m.face, [s, h / 2, HALF - 0.03], [w - 0.006, h, 0.026]); } };
      if (down) {
        // Over the flight from below: boards under the steps, planks where they are low, and further on a railing at the edge of the floor.
        slant(joists ? m.face : ['limewash', look.inside.wall], 0, long, -0.285, -0.01, [0.024, STAIRS.wide - 0.06]); const low = (RAIL.floor + 0.26 - up) / steep; planks(low); fence(low - 0.05, EDGE, long - run, EDGE); newel(long - run, EDGE, -0.02, RAIL.floor + 0.09);
      } else {
        // Under the stairs is a cupboard.
        planks(long); for (let i = 0; i < 5; i++) put(m.face, [long - 0.012, height / 2, ((i + 0.5) / 5 - 0.5) * (STAIRS.wide - 0.02)], [0.026, height, (STAIRS.wide - 0.02) / 5 - 0.006]);
        const s = long * 0.76, tall = height * 0.56; put(m.rail, [s, tall / 2 + 0.04, HALF - 0.008], [0.56, tall, 0.022]); for (const v of [0.18, 0.82]) iron([way * s, 0.04 + tall * v, HALF + 0.007], [0.48, 0.035, 0.012], IRON); kit.add('ball', 'metal', [way * (s - 0.22), tall * 0.55, HALF + 0.022], [0.04, 0.04, 0.04], '#9a7b3f');
      }
    }
    if (down) {
      // The edges of the opening in the floor, with their front edges over the last step.
      const y = -0.02; put(m.step, [long / 2, y, HALF - 0.08 + RIM / 2], [long + RIM * 2, 0.045, RIM]); put(m.step, [-RIM / 2, y, -0.04], [RIM, 0.045, STAIRS.wide - 0.08]); put(m.step, [long + RIM / 2 - 0.012, y, -0.04], [RIM + 0.024, 0.045, STAIRS.wide - 0.08]);
      if (!rises) { const s = -0.04; fence(s, EDGE, long - run, EDGE); fence(s, -HALF - gap, s, EDGE); newel(s, EDGE, -0.02, RAIL.floor + 0.09); newel(long - run, EDGE, -0.02, RAIL.floor + 0.09); }
      if (gap > 0.25) { fence(-0.04, -HALF - 0.04, long, -HALF - 0.04); newel(long, -HALF - 0.04, -0.02, RAIL.floor + 0.09); }
    }
  });
}
