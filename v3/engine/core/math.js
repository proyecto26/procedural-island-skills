/**
 * Maths that gives the same bits everywhere. JavaScript lets each browser round sin, cos, atan2, hypot and pow its
 * own way, and generation magnifies the last digit into a house in another place. These use only + - * / and sqrt,
 * which are exact by standard. Everything that decides a world must use them instead of Math's versions.
 */
const HALF_PI = Math.PI / 2;

export const hypot = (a, b) => Math.sqrt(a * a + b * b);

export function sin(x) {
  const turns = Math.round(x / HALF_PI), t = x - turns * HALF_PI, q = ((turns % 4) + 4) % 4, s = t * t;
  const odd = t * (1 + s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s * (1 / 362880 - s / 39916800)))));
  const even = 1 + s * (-1 / 2 + s * (1 / 24 + s * (-1 / 720 + s * (1 / 40320 + s * (-1 / 3628800 + s / 479001600)))));
  return q === 0 ? odd : q === 1 ? even : q === 2 ? -odd : -even;
}
export const cos = (x) => sin(x + HALF_PI);

/** For 0 <= t <= 1: halves the angle three times, then a short series. */
function atan(t) {
  for (let i = 0; i < 3; i++) t /= 1 + Math.sqrt(1 + t * t);
  const s = t * t;
  return 8 * t * (1 - s * (1 / 3 - s * (1 / 5 - s * (1 / 7 - s * (1 / 9 - s * (1 / 11 - s / 13))))));
}
export function atan2(y, x) {
  const a = Math.abs(x), b = Math.abs(y);
  if (!a && !b) return 0;
  let angle = b <= a ? atan(b / a) : HALF_PI - atan(a / b);
  if (x < 0) angle = Math.PI - angle;
  return y < 0 ? -angle : angle;
}
