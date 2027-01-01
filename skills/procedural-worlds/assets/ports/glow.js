// The glow of bright things, as passes that a port draws with its own engine. BloomNode of three.js writes its code anew for each size, so this is not translated but written here, in both languages.

export const GLOWS = ['GlowA', 'GlowB', 'GlowC', 'GlowD', 'GlowE'];

/**
 * The glow around what is brighter than the screen can show, with the steps and the sizes of BloomNode in three.js. `add(name, it, reads, { part })` takes each
 * pass, with its size beside that of the screen, and gives its picture, which `reads` of the next ones name. Gives a picture that already has the glow added.
 */
export function glowOf(wgsl, add, Color, { strength, radius, threshold }) {
  const v2 = wgsl ? 'vec2f' : 'vec2', v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4', set = (type, name) => (wgsl ? `let ${name}` : `${type} ${name}`), begin = `${wgsl ? 'var RESULT: vec4f;' : 'vec4 RESULT;'}\n\t${set('vec2', 'at')} = PIXEL.xy / TARGET;\n`;
  const pass = (name, body, reads, part) => add(name, { code: '', fields: {}, pictures: Object.keys(reads), body: begin + body }, reads, { part });
  const bright = pass('bright', `\t${set('vec3', 'c')} = seeColor(at).rgb;\n\tRESULT = ${v4}(c * smoothstep(${threshold}.0, ${threshold}.01, dot(c, ${v3}(0.2126, 0.7152, 0.0722))), 1.0);`, { Color }, 0.5), levels = [];
  let from = bright; for (const [i, wide] of [6, 10, 14, 18, 22].entries()) {
    const s = wide / 3, w = Array.from({ length: wide }, (_, k) => 0.39894 * Math.exp((-0.5 * k * k) / (s * s)) / s), part = 0.5 / 2 ** i;
    const along = (x, y) => { const lines = [`\t${set('vec2', 'one')} = ${v2}(${x}.0, ${y}.0) / TARGET;`, `\t${wgsl ? 'var sum' : 'vec3 sum'} = seeColor(at).rgb * ${w[0]};`]; for (let k = 1; k < wide; k += 2) { const b = w[k + 1] ?? 0, both = w[k] + b, off = ((k * w[k] + (k + 1) * b) / both).toFixed(6); lines.push(`\tsum += (seeColor(at + one * ${off}).rgb + seeColor(at - one * ${off}).rgb) * ${both};`); } return `${lines.join('\n')}\n\tRESULT = ${v4}(sum, 1.0);`; };
    from = pass(`glow ${i} down`, along(0, 1), { Color: pass(`glow ${i} across`, along(1, 0), { Color: from }, part) }, part); levels.push(from);
  }
  const parts = [1, 0.8, 0.6, 0.4, 0.2].map((f, i) => `see${GLOWS[i]}(at).rgb * ${((f + (1.2 - 2 * f) * radius) * strength).toFixed(6)}`);
  return pass('glow', `\tRESULT = ${v4}(seeColor(at).rgb + ${parts.join(' + ')}, 1.0);`, { Color, ...Object.fromEntries(levels.map((l, i) => [GLOWS[i], l])) }, 1);
}
