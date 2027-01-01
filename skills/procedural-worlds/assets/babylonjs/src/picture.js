// What happens to the picture once the things are drawn: haze, shade in corners, light between surfaces, lamps, glow and finish. These are the passes of the
// engine as tasks of a frame graph of Babylon.js, which owns all the pictures in between.
import { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { EffectWrapper } from '@babylonjs/core/Materials/effectRenderer.js';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js';
import { FrameGraphTask } from '@babylonjs/core/FrameGraph/frameGraphTask.js';
import { inside } from './shade.js';
import { SUN, TYPES } from './surface.js';

const HALF = 2, RGBA = 5, LINEAR = 2, NEAREST = 1;
/** Pictures that were drawn here begin at the bottom, and the translated code counts from the top. Those of the engine are as they were handed over. */
const GLOWS = ['GlowA', 'GlowB', 'GlowC', 'GlowD', 'GlowE'], DRAWN = new Set(['Color', 'Open', 'Mist', 'Far', ...GLOWS]);
const see = (wgsl, n) => {
  if (n === 'Depth') return wgsl ? 'var seenDepth: texture_2d<f32>;\nfn seeDepth(uv: vec2f) -> vec4f { let size = vec2f(textureDimensions(seenDepth)); let d = textureLoad(seenDepth, vec2i(clamp(vec2f(uv.x, 1.0 - uv.y) * size, vec2f(0.0), size - 1.0)), 0).r; return vec4f(select(d, 1.0, d > 0.9999985)); }'
    : 'uniform highp sampler2D seenDepth;\nvec4 seeDepth(vec2 uv) { vec2 size = vec2(textureSize(seenDepth, 0)); float d = texelFetch(seenDepth, ivec2(clamp(vec2(uv.x, 1.0 - uv.y) * size, vec2(0.0), size - 1.0)), 0).r; return vec4(d > 0.9999985 ? 1.0 : d); }';
  // The alpha of the picture tells what a thing is, and the engine reads half of it.
  if (n === 'Mark') return wgsl ? 'fn seeMark(uv: vec2f) -> vec4f { return vec4f(seeColor(uv).a * 0.5); }' : 'vec4 seeMark(vec2 uv) { return vec4(seeColor(uv).a * 0.5); }';
  // Whether the sun reaches a place, from the shadow map of the whole island.
  if (n === 'Sun') return wgsl ? `${SUN.wgsl}\nuniform sunSees: mat4x4f;` : `uniform mat4 sunSees;\n${SUN.glsl}`;
  const at = DRAWN.has(n) ? (wgsl ? 'vec2f(uv.x, 1.0 - uv.y)' : 'vec2(uv.x, 1.0 - uv.y)') : 'uv';
  return wgsl ? `var seen${n}Sampler: sampler;\nvar seen${n}: texture_2d<f32>;\nfn see${n}(uv: vec2f) -> vec4f { return textureSampleLevel(seen${n}, seen${n}Sampler, ${at}, 0.0); }` : `uniform sampler2D seen${n};\nvec4 see${n}(vec2 uv) { return textureLod(seen${n}, ${at}, 0.0); }`;
};
const scratch = new Matrix();
/** Hands a value of the engine to an effect. */
function give(effect, name, type, size, v) {
  if (size) effect.setArray4(name, v.flatMap((p) => p.toArray())); else if (type === 'f32') effect.setFloat(name, v); else if (type === 'i32') effect.setInt(name, v); else if (type === 'vec2<f32>') effect.setFloat2(name, v.x, v.y); else if (type === 'vec3<f32>') effect.setFloat3(name, v.x ?? v.r, v.y ?? v.g, v.z ?? v.b); else if (type === 'vec4<f32>') effect.setFloat4(name, v.x, v.y, v.z, v.w); else { Matrix.FromArrayToRef(v.elements, 0, scratch); effect.setMatrix(name, scratch); }
}
/** A translated pass as an effect. `end` has the last word on RESULT, `vertex` may give other corners than those of the screen, and `given` lines that come first. */
export function effectOf(engine, name, it, { end = '', given = '', varyings = '', vertex, uniforms = [], defines } = {}) {
  const wgsl = engine.isWebGPU, body = it.body.replace(/\bfx\.uTarget\b/g, 'TARGET').replace(/\bfx\.(\w+)/g, 'uniforms.$1').replace(/\binput\.position\b/g, 'PIXEL').replace(/\bgl_FragCoord\b/g, 'PIXEL').replace(/\buTarget\b/g, 'TARGET').replace(/rowOf\(\s*(PIXEL\.y \/ TARGET\.y)\s*\)/g, '($1)'), code = it.code.replace(/\bfx\.(\w+)/g, 'uniforms.$1').replace(/\bgl_FragCoord\b/g, 'PIXEL').replace(/\binput\.position\b/g, 'PIXEL');
  const fields = Object.entries(it.fields).map(([n, { type, size }]) => (wgsl ? `uniform ${n}: ${size ? `array<vec4f, ${size}>` : TYPES[type][0]};` : `uniform ${TYPES[type][1]} ${n}${size ? `[${size}]` : ''};`)), pictures = [...new Set([...(it.pictures.includes('Mark') ? ['Color'] : []), ...it.pictures])], samplers = pictures.filter((n) => n !== 'Mark').map((n) => `seen${n}`);
  const row = wgsl ? '' : 'float rowOf(float y) { return y; }\n', heads = `${fields.join('\n')}\n${pictures.map((n) => see(wgsl, n)).join('\n')}\n`;
  const fragmentShader = wgsl ? `varying vUV: vec2f;\n${varyings}\nuniform extent: vec2f;\n${heads}var<private> PIXEL: vec4f;\nvar<private> TARGET: vec2f;\n${code}\n@fragment\nfn main(input: FragmentInputs) -> FragmentOutputs {\nTARGET = uniforms.extent; PIXEL = vec4f(fragmentInputs.vUV.x * TARGET.x, (1.0 - fragmentInputs.vUV.y) * TARGET.y, 0.0, 1.0);\n${inside(body, given)}\n${end}\nfragmentOutputs.color = RESULT;\n}`
    : `precision highp float;\nprecision highp int;\nvarying vec2 vUV;\n${varyings}\nuniform vec2 extent;\n${heads}vec4 PIXEL;\nvec2 TARGET;\n${row}${code}\nvoid main(void) {\nTARGET = extent; PIXEL = vec4(vUV.x * TARGET.x, (1.0 - vUV.y) * TARGET.y, 0.0, 1.0);\n${inside(body, given)}\n${end}\ngl_FragColor = RESULT;\n}`;
  const vertexShader = vertex ?? (wgsl ? 'attribute position: vec2f;\nvarying vUV: vec2f;\n@vertex\nfn main(input: VertexInputs) -> FragmentInputs { vertexOutputs.vUV = vertexInputs.position * 0.5 + 0.5; vertexOutputs.position = vec4f(vertexInputs.position, 0.0, 1.0); }' : 'attribute vec2 position;\nvarying vec2 vUV;\nvoid main(void) { vUV = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0); }');
  const wrapper = new EffectWrapper({ engine, name, vertexShader, fragmentShader, defines, uniformNames: ['extent', ...(pictures.includes('Sun') ? ['sunSees'] : []), ...uniforms, ...Object.keys(it.fields)], samplerNames: samplers, shaderLanguage: wgsl ? ShaderLanguage.WGSL : ShaderLanguage.GLSL });
  return { wrapper, fill(width, height) { const { effect } = wrapper; effect.setFloat2('extent', width, height); for (const [n, { type, size, node }] of Object.entries(it.fields)) give(effect, n, type, size, size ? node.array ?? node.value : node.value); } };
}

/** One pass of the engine. `reads` names its pictures: a handle of the frame graph, or a function that gives a texture. `part` is its size, in hundredths of the screen. */
export class IslandTask extends FrameGraphTask {
  constructor(graph, name, it, reads, { part = 100, to, end } = {}) {
    super(name, graph); Object.assign(this, { reads, part, to, made: effectOf(graph.engine, name, it, { end }) }); this.outputTexture = graph.textureManager.createDanglingHandle();
  }
  getClassName() { return 'IslandTask'; }
  isReady() { return this.made.wrapper.isReady(); }
  record() {
    const { textureManager: textures } = this._frameGraph, out = this.to ?? textures.createRenderTargetTexture(this.name, { size: { width: this.part, height: this.part }, sizeIsPercentage: true, options: { createMipMaps: false, samples: 1, types: [HALF], formats: [RGBA], useSRGBBuffers: [false], labels: [this.name] } });
    textures.resolveDanglingHandle(this.outputTexture, out); const { size } = textures.getTextureDescription(out), pass = this._frameGraph.addRenderPass(this.name), { wrapper, fill } = this.made, handles = Object.entries(this.reads).filter(([, r]) => typeof r === 'number');
    pass.addDependencies(handles.map(([, r]) => r)); pass.setRenderTarget(out);
    pass.setExecuteFunc((context) => {
      for (const [n, r] of handles) if (n !== 'Depth') context.setTextureSamplingMode(r, LINEAR);
      context.applyFullScreenEffect(wrapper.drawWrapper, () => {
        const { effect } = wrapper; fill(size.width, size.height); for (const [n, r] of handles) context.bindTextureHandle(effect, `seen${n}`, r);
        for (const [n, r] of Object.entries(this.reads)) if (typeof r === 'function') { const got = r(); if (n === 'Sun') { effect.setDepthStencilTexture('seenSun', got.map); effect.setMatrix('sunSees', got.sees); } else effect.setTexture(`seen${n}`, got); }
      });
    });
  }
  dispose() { this.made.wrapper.dispose(); super.dispose(); }
}
export { HALF, LINEAR, NEAREST, RGBA };

/** The picture as it is before the water, with the distance in its alpha, for the water to bend and to mirror. */
export const behindOf = (wgsl, projection) => ({ code: '', fields: { lens: { type: 'mat4x4<f32>', node: projection } }, pictures: ['Color', 'Depth'], body: wgsl
  ? 'var RESULT: vec4f;\n\tlet at = PIXEL.xy / TARGET;\n\tRESULT = vec4f(seeColor(at).rgb, fx.lens[3].z / (seeDepth(at).x + fx.lens[2].z));'
  : 'vec4 RESULT;\n\tvec2 at = PIXEL.xy / TARGET;\n\tRESULT = vec4(seeColor(at).rgb, lens[3].z / (seeDepth(at).x * 2.0 - 1.0 + lens[2].z));' });

/** The glow around what is brighter than the screen can show, with the steps and the sizes of BloomNode in three.js. Gives a picture that already has the glow added. */
export function glowOf(graph, Color, { strength, radius, threshold }) {
  const wgsl = graph.engine.isWebGPU, v2 = wgsl ? 'vec2f' : 'vec2', v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4', set = (type, name) => (wgsl ? `let ${name}` : `${type} ${name}`), begin = `${wgsl ? 'var RESULT: vec4f;' : 'vec4 RESULT;'}\n\t${set('vec2', 'at')} = PIXEL.xy / TARGET;\n`;
  const pass = (name, body, reads, part) => { const t = new IslandTask(graph, name, { code: '', fields: {}, pictures: Object.keys(reads), body: begin + body }, reads, { part }); graph.addTask(t); return t.outputTexture; };
  const bright = pass('bright', `\t${set('vec3', 'c')} = seeColor(at).rgb;\n\tRESULT = ${v4}(c * smoothstep(${threshold}.0, ${threshold}.01, dot(c, ${v3}(0.2126, 0.7152, 0.0722))), 1.0);`, { Color }, 50), levels = [];
  let from = bright; for (const [i, wide] of [6, 10, 14, 18, 22].entries()) {
    const s = wide / 3, w = Array.from({ length: wide }, (_, k) => 0.39894 * Math.exp((-0.5 * k * k) / (s * s)) / s), part = 50 / 2 ** i;
    const along = (x, y) => { const lines = [`\t${set('vec2', 'one')} = ${v2}(${x}.0, ${y}.0) / TARGET;`, `\t${wgsl ? 'var sum' : 'vec3 sum'} = seeColor(at).rgb * ${w[0]};`]; for (let k = 1; k < wide; k += 2) { const b = w[k + 1] ?? 0, both = w[k] + b, off = ((k * w[k] + (k + 1) * b) / both).toFixed(6); lines.push(`\tsum += (seeColor(at + one * ${off}).rgb + seeColor(at - one * ${off}).rgb) * ${both};`); } return `${lines.join('\n')}\n\tRESULT = ${v4}(sum, 1.0);`; };
    from = pass(`glow ${i} down`, along(0, 1), { Color: pass(`glow ${i} across`, along(1, 0), { Color: from }, part) }, part); levels.push(from);
  }
  const parts = [1, 0.8, 0.6, 0.4, 0.2].map((f, i) => `see${GLOWS[i]}(at).rgb * ${((f + (1.2 - 2 * f) * radius) * strength).toFixed(6)}`);
  return pass('glow', `\tRESULT = ${v4}(seeColor(at).rgb + ${parts.join(' + ')}, 1.0);`, { Color, ...Object.fromEntries(levels.map((l, i) => [GLOWS[i], l])) }, 100);
}
