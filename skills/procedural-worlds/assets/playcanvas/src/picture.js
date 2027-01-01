// What happens to the picture once the things are drawn: haze, shade in corners, light between surfaces, lamps, glow and finish. These are the passes of the
// engine as full-screen passes of PlayCanvas.
import { ADDRESS_CLAMP_TO_EDGE, DEPTHRESOLVE_SAMPLE0, FILTER_LINEAR, FILTER_NEAREST, PIXELFORMAT_DEPTH, PIXELFORMAT_R32F, PIXELFORMAT_RGBA16F, RenderPassShaderQuad, RenderTarget, SEMANTIC_POSITION, ShaderUtils, Texture } from 'playcanvas';
import { GLOWS } from '@ports/glow.js';
import { inside } from '@ports/light.js';
import { numberOf, plainOf, SUN } from './surface.js';

/** Pictures that were drawn here begin at the bottom with WebGL, and the translated code counts from the top, as WebGPU does. Those of the engine are as they were handed over. */
const DRAWN = new Set(['Color', 'Open', 'Mist', 'Far', ...GLOWS]);
const see = (wgsl, n, loose) => {
  // With several samples a pixel, WebGPU has the depth as a plain number: see `depthOf`.
  if (n === 'Depth') return wgsl ? `var islandSeenDepth: ${loose ? 'texture_2d<uff>' : 'texture_depth_2d'};\nfn seeDepth(uv: vec2f) -> vec4f { let size = vec2f(textureDimensions(islandSeenDepth)); let d = textureLoad(islandSeenDepth, vec2i(clamp(uv * size, vec2f(0.0), size - 1.0)), 0)${loose ? '.r' : ''}; return vec4f(select(d, 1.0, d > 0.9999985)); }`
    : 'uniform highp sampler2D islandSeenDepth;\nvec4 seeDepth(vec2 uv) { vec2 size = vec2(textureSize(islandSeenDepth, 0)); float d = texelFetch(islandSeenDepth, ivec2(clamp(vec2(uv.x, 1.0 - uv.y) * size, vec2(0.0), size - 1.0)), 0).r; return vec4(d > 0.9999985 ? 1.0 : d); }';
  // The alpha of the picture tells what a thing is, and the engine reads half of it.
  if (n === 'Mark') return wgsl ? 'fn seeMark(uv: vec2f) -> vec4f { return vec4f(seeColor(uv).a * 0.5); }' : 'vec4 seeMark(vec2 uv) { return vec4(seeColor(uv).a * 0.5); }';
  // Whether the sun reaches a place, from the shadow map of the whole island.
  if (n === 'Sun') return wgsl ? `uniform islandSunSees: mat4x4f;\n${SUN.wgsl}` : `uniform mat4 islandSunSees;\n${SUN.glsl}`;
  return wgsl ? `var islandSeen${n}: texture_2d<f32>;\nvar islandSeen${n}Sampler: sampler;\nfn see${n}(uv: vec2f) -> vec4f { return textureSampleLevel(islandSeen${n}, islandSeen${n}Sampler, uv, 0.0); }`
    : `uniform highp sampler2D islandSeen${n};\nvec4 see${n}(vec2 uv) { return textureLod(islandSeen${n}, ${DRAWN.has(n) ? 'vec2(uv.x, 1.0 - uv.y)' : 'uv'}, 0.0); }`;
};
/** A translated pass as a shader. `end` has the last word on RESULT, `given` are lines that come first, and `numbers` what those read, with their types. `fill` hands over what the pass reads. */
export function shaderOf(device, name, it, { end = '', given = '', numbers = {}, loose = false } = {}) {
  // The numbers of a pass begin with `island` here, as the shaders of a game look theirs up in the same place.
  const wgsl = device.isWebGPU, words = (code) => own.reduce((text, [n]) => text.replace(new RegExp(`\\b(?:fx\\.)?${n}\\b`, 'g'), wgsl ? `uniform.island_${n}` : `island_${n}`), code).replace(/\b(?:fx\.)?uTarget\b/g, 'TARGET').replace(/\b(?:input\.position|gl_FragCoord)\b/g, 'PIXEL').replace(/rowOf\(\s*(PIXEL\.y \/ TARGET\.y)\s*\)/g, '($1)');
  const own = Object.entries(it.fields).filter(([n]) => n !== 'uTarget'), fields = own.map(([n, field]) => [`island_${n}`, field]), pictures = [...new Set([...(it.pictures.includes('Mark') ? ['Color'] : []), ...it.pictures])];
  const heads = [numberOf(wgsl, 'islandExtent', 'vec2<f32>'), ...fields.map(([n, { type, size }]) => numberOf(wgsl, n, type, size)), ...Object.entries(numbers).map(([n, type]) => numberOf(wgsl, n, type)), ...pictures.map((n) => see(wgsl, n, loose))].join('\n'), body = inside(words(it.body), given);
  const code = wgsl ? `varying vUv0: vec2f;\n${heads}\nvar<private> PIXEL: vec4f;\nvar<private> TARGET: vec2f;\n${words(it.code)}\n@fragment\nfn fragmentMain(input: FragmentInput) -> FragmentOutput {\nvar output: FragmentOutput;\nTARGET = uniform.islandExtent; PIXEL = vec4f(input.vUv0.x * TARGET.x, (1.0 - input.vUv0.y) * TARGET.y, 0.0, 1.0);\n${body}\n${end}\noutput.color = RESULT;\nreturn output;\n}`
    : `varying vec2 vUv0;\n${heads}\nvec4 PIXEL;\nvec2 TARGET;\nfloat rowOf(float y) { return y; }\n${words(it.code)}\nvoid main(void) {\nTARGET = islandExtent; PIXEL = vec4(vUv0.x * TARGET.x, (1.0 - vUv0.y) * TARGET.y, 0.0, 1.0);\n${body}\n${end}\ngl_FragColor = RESULT;\n}`;
  let sum = 0; for (let i = 0; i < code.length; i++) sum = (Math.imul(sum, 31) + code.charCodeAt(i)) | 0;
  // PlayCanvas keeps shaders by their name, so it has to tell them apart by what is in them.
  const shader = ShaderUtils.createShader(device, { uniqueName: `${name} ${sum}`, attributes: { vertex_position: SEMANTIC_POSITION }, vertexChunk: 'fullscreenQuadVS', ...(wgsl ? { fragmentWGSL: code } : { fragmentGLSL: code }) });
  const at = fields.map(([n, { size, node }]) => [device.scope.resolve(size ? `${n}[0]` : n), node, size ? new Float32Array(size * 4) : [], size]), islandExtent = device.scope.resolve('islandExtent'), to = [0, 0];
  return { shader, fill(width, height) { to[0] = width; to[1] = height; islandExtent.setValue(to); for (const [id, node, own, size] of at) id.setValue(plainOf(size ? node.array ?? node.value : node.value, own)); } };
}

/** The depth of a picture with so many samples a pixel, for others to read. */
export const depthOf = (device, samples) => new Texture(device, { name: 'depth', width: 4, height: 4, format: device.isWebGPU && samples > 1 ? PIXELFORMAT_R32F : PIXELFORMAT_DEPTH, mipmaps: false, minFilter: FILTER_NEAREST, magFilter: FILTER_NEAREST, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE });
/** A picture to draw into, with the depth beside it if it has `depth`. */
export function targetOf(device, name, { depth = null, samples = 1 } = {}) {
  const colour = new Texture(device, { name, width: 4, height: 4, format: PIXELFORMAT_RGBA16F, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE });
  return new RenderTarget({ name, colorBuffer: colour, samples, ...(depth ? { depthBuffer: depth, depthResolveMode: DEPTHRESOLVE_SAMPLE0 } : { depth: false }) });
}

/** One pass of the engine. `reads` names its pictures, each as a texture or as a function that gives one. `part` is its size beside that of the screen. A `target` of null is the screen, and without one it makes its own. */
export class IslandPass extends RenderPassShaderQuad {
  constructor(device, name, it, reads, { part = 1, target } = {}) {
    super(device); this.name = name; Object.assign(this, { made: shaderOf(device, name, it, { loose: reads.Depth?.format === PIXELFORMAT_R32F }), reads: Object.entries(reads).map(([n, r]) => [device.scope.resolve(`islandSeen${n}`), typeof r === 'function' ? r : () => r]) });
    // Last, as all before may fail.
    if (target === undefined) target = targetOf(device, name); this.target = target; this.shader = this.made.shader; this.init(target, target ? { scaleX: part, scaleY: part } : {});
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
