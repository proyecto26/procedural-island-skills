// What happens to the picture once the things are drawn: haze, shade in corners, light between surfaces, lamps, glow and finish. These are the passes of the
// engine as full-screen passes of PlayCanvas.
import { ADDRESS_CLAMP_TO_EDGE, DEPTHRESOLVE_SAMPLE0, FILTER_LINEAR, FILTER_NEAREST, PIXELFORMAT_DEPTH, PIXELFORMAT_R32F, PIXELFORMAT_RGBA16F, RenderPassShaderQuad, RenderTarget, SEMANTIC_POSITION, ShaderUtils, Texture } from 'playcanvas';
import { inside } from '@ports/light.js';
import { numberOf, plainOf, SUN } from './surface.js';

/** Pictures that were drawn here begin at the bottom with WebGL, and the translated code counts from the top, as WebGPU does. Those of the engine are as they were handed over. */
const GLOWS = ['GlowA', 'GlowB', 'GlowC', 'GlowD', 'GlowE'], DRAWN = new Set(['Color', 'Open', 'Mist', 'Far', ...GLOWS]);
const see = (wgsl, n, loose) => {
  // With several samples a pixel, WebGPU has the depth as a plain number: see `depthOf`.
  if (n === 'Depth') return wgsl ? `var seenDepth: ${loose ? 'texture_2d<uff>' : 'texture_depth_2d'};\nfn seeDepth(uv: vec2f) -> vec4f { let size = vec2f(textureDimensions(seenDepth)); let d = textureLoad(seenDepth, vec2i(clamp(uv * size, vec2f(0.0), size - 1.0)), 0)${loose ? '.r' : ''}; return vec4f(select(d, 1.0, d > 0.9999985)); }`
    : 'uniform highp sampler2D seenDepth;\nvec4 seeDepth(vec2 uv) { vec2 size = vec2(textureSize(seenDepth, 0)); float d = texelFetch(seenDepth, ivec2(clamp(vec2(uv.x, 1.0 - uv.y) * size, vec2(0.0), size - 1.0)), 0).r; return vec4(d > 0.9999985 ? 1.0 : d); }';
  // The alpha of the picture tells what a thing is, and the engine reads half of it.
  if (n === 'Mark') return wgsl ? 'fn seeMark(uv: vec2f) -> vec4f { return vec4f(seeColor(uv).a * 0.5); }' : 'vec4 seeMark(vec2 uv) { return vec4(seeColor(uv).a * 0.5); }';
  // Whether the sun reaches a place, from the shadow map of the whole island.
  if (n === 'Sun') return wgsl ? `uniform sunSees: mat4x4f;\n${SUN.wgsl}` : `uniform mat4 sunSees;\n${SUN.glsl}`;
  return wgsl ? `var seen${n}: texture_2d<f32>;\nvar seen${n}Sampler: sampler;\nfn see${n}(uv: vec2f) -> vec4f { return textureSampleLevel(seen${n}, seen${n}Sampler, uv, 0.0); }`
    : `uniform highp sampler2D seen${n};\nvec4 see${n}(vec2 uv) { return textureLod(seen${n}, ${DRAWN.has(n) ? 'vec2(uv.x, 1.0 - uv.y)' : 'uv'}, 0.0); }`;
};
/** A translated pass as a shader. `end` has the last word on RESULT, `given` are lines that come first, and `numbers` what those read, with their types. `fill` hands over what the pass reads. */
export function shaderOf(device, name, it, { end = '', given = '', numbers = {}, loose = false } = {}) {
  const wgsl = device.isWebGPU, words = (code) => code.replace(/\b(?:fx\.)?uTarget\b/g, 'TARGET').replace(/\bfx\.(\w+)/g, 'uniform.$1').replace(/\b(?:input\.position|gl_FragCoord)\b/g, 'PIXEL').replace(/rowOf\(\s*(PIXEL\.y \/ TARGET\.y)\s*\)/g, '($1)');
  const fields = Object.entries(it.fields).filter(([n]) => n !== 'uTarget'), pictures = [...new Set([...(it.pictures.includes('Mark') ? ['Color'] : []), ...it.pictures])];
  const heads = [numberOf(wgsl, 'extent', 'vec2<f32>'), ...fields.map(([n, { type, size }]) => numberOf(wgsl, n, type, size)), ...Object.entries(numbers).map(([n, type]) => numberOf(wgsl, n, type)), ...pictures.map((n) => see(wgsl, n, loose))].join('\n'), body = inside(words(it.body), given);
  const code = wgsl ? `varying vUv0: vec2f;\n${heads}\nvar<private> PIXEL: vec4f;\nvar<private> TARGET: vec2f;\n${words(it.code)}\n@fragment\nfn fragmentMain(input: FragmentInput) -> FragmentOutput {\nvar output: FragmentOutput;\nTARGET = uniform.extent; PIXEL = vec4f(input.vUv0.x * TARGET.x, (1.0 - input.vUv0.y) * TARGET.y, 0.0, 1.0);\n${body}\n${end}\noutput.color = RESULT;\nreturn output;\n}`
    : `varying vec2 vUv0;\n${heads}\nvec4 PIXEL;\nvec2 TARGET;\nfloat rowOf(float y) { return y; }\n${words(it.code)}\nvoid main(void) {\nTARGET = extent; PIXEL = vec4(vUv0.x * TARGET.x, (1.0 - vUv0.y) * TARGET.y, 0.0, 1.0);\n${body}\n${end}\ngl_FragColor = RESULT;\n}`;
  let sum = 0; for (let i = 0; i < code.length; i++) sum = (Math.imul(sum, 31) + code.charCodeAt(i)) | 0;
  // PlayCanvas keeps shaders by their name, so it has to tell them apart by what is in them.
  const shader = ShaderUtils.createShader(device, { uniqueName: `${name} ${sum}`, attributes: { vertex_position: SEMANTIC_POSITION }, vertexChunk: 'fullscreenQuadVS', ...(wgsl ? { fragmentWGSL: code } : { fragmentGLSL: code }) });
  const at = fields.map(([n, { size, node }]) => [device.scope.resolve(size ? `${n}[0]` : n), node, size ? new Float32Array(size * 4) : [], size]), extent = device.scope.resolve('extent'), to = [0, 0];
  return { shader, fill(width, height) { to[0] = width; to[1] = height; extent.setValue(to); for (const [id, node, own, size] of at) id.setValue(plainOf(size ? node.array ?? node.value : node.value, own)); } };
}

/** The depth of a picture with so many samples a pixel, for others to read. */
export const depthOf = (device, samples) => new Texture(device, { name: 'depth', width: 4, height: 4, format: device.isWebGPU && samples > 1 ? PIXELFORMAT_R32F : PIXELFORMAT_DEPTH, mipmaps: false, minFilter: FILTER_NEAREST, magFilter: FILTER_NEAREST, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE });
/** A picture to draw into, with the depth beside it if it has `depth`. */
export function targetOf(device, name, { depth = null, samples = 1 } = {}) {
  const colour = new Texture(device, { name, width: 4, height: 4, format: PIXELFORMAT_RGBA16F, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE });
  return new RenderTarget({ name, colorBuffer: colour, samples, ...(depth ? { depthBuffer: depth, depthResolveMode: DEPTHRESOLVE_SAMPLE0 } : { depth: false }) });
}

/** One pass of the engine. `reads` names its pictures, each as a texture or as a function that gives one. `part` is its size beside that of the screen. Without `target` it draws on the screen. */
export class IslandPass extends RenderPassShaderQuad {
  constructor(device, name, it, reads, { part = 1, target = targetOf(device, name) } = {}) {
    super(device); this.name = name; Object.assign(this, { made: shaderOf(device, name, it, { loose: reads.Depth?.format === PIXELFORMAT_R32F }), reads: Object.entries(reads).map(([n, r]) => [device.scope.resolve(`seen${n}`), typeof r === 'function' ? r : () => r]), target });
    this.shader = this.made.shader; this.init(target, target ? { scaleX: part, scaleY: part } : {});
  }
  /** What it drew. */
  get picture() { return this.target.colorBuffer; }
  execute() {
    const { width, height } = this.target ?? this.device; this.made.fill(width, height); for (const [id, read] of this.reads) id.setValue(read()); super.execute();
  }
  destroy() { const { target } = this; target?.destroyTextureBuffers(); target?.destroy(); this.target = null; super.destroy(); }
}

/** The picture as it is before the water, with the distance in its alpha, for the water to bend and to mirror. */
export const behindOf = (wgsl, projection) => ({ code: '', fields: { lens: { type: 'mat4x4<f32>', node: projection } }, pictures: ['Color', 'Depth'], body: wgsl
  ? 'var RESULT: vec4f;\n\tlet at = PIXEL.xy / TARGET;\n\tRESULT = vec4f(seeColor(at).rgb, fx.lens[3].z / (seeDepth(at).x + fx.lens[2].z));'
  : 'vec4 RESULT;\n\tvec2 at = PIXEL.xy / TARGET;\n\tRESULT = vec4(seeColor(at).rgb, lens[3].z / (seeDepth(at).x * 2.0 - 1.0 + lens[2].z));' });

/** The glow around what is brighter than the screen can show, with the steps and the sizes of BloomNode in three.js. `add` takes each pass. Gives a picture that already has the glow added. */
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
