// The surfaces of the island in materials of PlayCanvas: the front end of its LitMaterial, which colours and bends them, and a few of its shader chunks. The light, the shadows and the
// reflections are those of PlayCanvas. What a surface looks like was translated from the engine beforehand: see code-<api>.json.
import { LitMaterial } from 'playcanvas';
import { SHARED } from '@engine/render/detail.js';
import { LIVE } from '@ports/codes.js';
import { attributeOf } from './shapes.js';

/** The types of the translated code, as WGSL and GLSL write them. */
export const TYPES = { f32: ['f32', 'float'], i32: ['i32', 'int'], 'vec2<f32>': ['vec2f', 'vec2'], 'vec3<f32>': ['vec3f', 'vec3'], 'vec4<f32>': ['vec4f', 'vec4'], 'mat4x4<f32>': ['mat4x4f', 'mat4'], float32: ['f32', 'float'], float32x2: ['vec2f', 'vec2'], float32x3: ['vec3f', 'vec3'], float32x4: ['vec4f', 'vec4'] };
/** A number that the shader is given. */
export const numberOf = (wgsl, name, type, size) => (wgsl ? `uniform ${name}: ${size ? `array<vec4f, ${size}>` : TYPES[type][0]};` : `uniform highp ${TYPES[type][1]} ${name}${size ? `[${size}]` : ''};`);
/** What a number of the engine is called in PlayCanvas, which keeps those of all shaders in one place: one of a game with the same name would be overwritten. */
export const named = (n) => (n.startsWith('island') ? n : `island_${n}`);
/** A value of the engine as PlayCanvas takes it: a number, or a list of them, which is written into `to`. */
export function plainOf(v, to) {
  if (typeof v === 'number') return v; if (v.elements) return v.elements; if (Array.isArray(v) && typeof v[0] === 'number') return v;
  if (Array.isArray(v)) { v.forEach((p, i) => p.toArray(to, i * 4)); return to; } return v.toArray(to);
}
/** Whether the sun reaches a place, from the shadow map of the whole island. Its matrix gives places in the map, from 0 to 1. */
export const SUN = {
  wgsl: 'var islandSeenSun: texture_depth_2d;\nvar islandSeenSunSampler: sampler_comparison;\nfn seeSun(p: vec3f) -> vec4f { let at = (uniform.islandSunSees * vec4f(p, 1.0)).xyz; let lit = textureSampleCompareLevel(islandSeenSun, islandSeenSunSampler, clamp(at.xy, vec2f(0.0), vec2f(1.0)), clamp(at.z, 0.0, 1.0)); return vec4f(select(1.0, lit, all(abs(at.xy - 0.5) < vec2f(0.5)) && at.z < 1.0)); }',
  glsl: 'uniform highp sampler2DShadow islandSeenSun;\nvec4 seeSun(vec3 p) { vec3 at = (islandSunSees * vec4(p, 1.0)).xyz; return vec4(all(lessThan(abs(at.xy - 0.5), vec2(0.5))) && at.z < 1.0 ? textureLod(islandSeenSun, at, 0.0) : 1.0); }',
};
/** The same for water: six places around the point, in an order of its own for each pixel, and then the mean of four pixels. `sunlit` and `calm` in water.js. */
const SOFT = {
  wgsl: `fn seeSunSoft(p: vec3f, pixel: vec2f) -> f32 {
  let at = (uniform.islandSunSees * vec4f(p, 1.0)).xyz; let spin = fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715)))) * 6.2832; var sum = 0.0;
  for (var i = 0; i < 6; i++) { let k = f32(i); let a = spin + k * 2.4; sum += textureSampleCompareLevel(islandSeenSun, islandSeenSunSampler, at.xy + vec2f(cos(a), sin(a)) * (k * 0.00026 + 0.0004), at.z - 0.0012); }
  let v = select(1.0, sum / 6.0, max(abs(at.x - 0.5), abs(at.y - 0.5)) < 0.49); let odd = floor(pixel) % vec2f(2.0);
  let row = v + dpdx(v) * (0.5 - odd.x) * dpdx(odd.x); return row + dpdy(row) * (0.5 - odd.y) * dpdy(odd.y);
}`,
  glsl: `float seeSunSoft(vec3 p, vec2 pixel) {
  vec3 at = (islandSunSees * vec4(p, 1.0)).xyz; float spin = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) * 6.2832, sum = 0.0;
  for (int i = 0; i < 6; i++) { float k = float(i), a = spin + k * 2.4; sum += textureLod(islandSeenSun, vec3(at.xy + vec2(cos(a), sin(a)) * (k * 0.00026 + 0.0004), at.z - 0.0012), 0.0); }
  float v = max(abs(at.x - 0.5), abs(at.y - 0.5)) < 0.49 ? sum / 6.0 : 1.0; vec2 odd = mod(floor(pixel), 2.0);
  float row = v + dFdx(v) * (0.5 - odd.x) * dFdx(odd.x); return row + dFdy(row) * (0.5 - odd.y) * dFdy(odd.y);
}`,
};
// What water sees: the picture without it, and the distance in its alpha. The translated code counts rows from the top, as WebGPU does. WebGL begins at the bottom.
const WATER = {
  wgsl: 'var<private> PIXEL: vec4f;\nvar islandBehind: texture_2d<f32>;\nvar islandBehindSampler: sampler;\nfn pixelsBehind() -> vec2f { return vec2f(textureDimensions(islandBehind)); }\nfn sampleBehindDirect(uv: vec2f) -> vec4f { return textureSampleLevel(islandBehind, islandBehindSampler, uv, 0.0); }\nfn sampleBehind(uv: vec2f) -> vec4f { return sampleBehindDirect(uv); }',
  glsl: 'vec4 PIXEL;\nuniform highp sampler2D islandBehind;\nfloat rowOf(float y) { return y; }\nmat4 uprightProjection() { return islandLens; }\nvec2 pixelsBehind() { return vec2(textureSize(islandBehind, 0)); }\nvec4 sampleBehindDirect(vec2 uv) { return textureLod(islandBehind, vec2(uv.x, 1.0 - uv.y), 0.0); }\nvec4 sampleBehind(vec2 uv) { return sampleBehindDirect(uv); }',
};
/** Declares a picture and the functions by which the translated code reads it. */
const reader = (wgsl, n, fragment) => (wgsl
  ? `var island${n}: texture_2d<f32>;\nvar island${n}Sampler: sampler;\n${fragment ? `fn sample${n}(uv: vec2f) -> vec4f { return textureSample(island${n}, island${n}Sampler, uv); }\n` : ''}fn sample${n}Direct(uv: vec2f) -> vec4f { return textureSampleLevel(island${n}, island${n}Sampler, uv, 0.0); }\nfn sample${n}Grad(uv: vec2f, x: vec2f, y: vec2f) -> vec4f { return textureSampleGrad(island${n}, island${n}Sampler, uv, x, y); }`
  : `uniform highp sampler2D island${n};\n${fragment ? `vec4 sample${n}(vec2 uv) { return texture(island${n}, uv); }\n` : ''}vec4 sample${n}Direct(vec2 uv) { return textureLod(island${n}, uv, 0.0); }\nvec4 sample${n}Grad(vec2 uv, vec2 x, vec2 y) { return textureGrad(island${n}, uv, x, y); }`);

// A function in WGSL can not write what goes on to the fragments, so that is kept in `V_…` until the end.
const WORDS = {
  wgsl: { vertex: [[/\bmaterial\.(\w+)/g, 'uniform.$1'], [/\binput\.(\w+)/g, (_, own) => attributeOf(own)], [/\boutput\.(\w+)/g, 'V_$1']],
    fragment: [[/\binput\.position\b/g, 'PIXEL'], [/\bmaterial\.(\w+)/g, 'uniform.$1'], [/\binput\.vPosition\b/g, 'vPositionW'], [/\binput\.vNormal\b/g, 'vNormalW'], [/\binput\.(\w+)/g, '$1']],
    both: [[/\bcamera\.uCameraPosition\b/g, 'uniform.islandEye'], [/\bcamera\.uViewMatrix\b/g, 'uniform.islandView'], [/\bcamera\.uProjectionMatrix\b/g, 'uniform.islandLens']] },
  glsl: { vertex: [[/\bmaterial\.(\w+)/g, '$1'], [/\ba[A-Z]\w*\b/g, (own) => attributeOf(own)]],
    fragment: [[/\bgl_FragCoord\b/g, 'PIXEL'], [/\bmaterial\.(\w+)/g, '$1'], [/\bvPosition\b/g, 'vPositionW'], [/\bvNormal\b/g, 'vNormalW']],
    both: [[/\buCameraPosition\b/g, 'islandEye'], [/\buViewMatrix\b/g, 'islandView'], [/\buProjectionMatrix\b/g, 'islandLens']] },
};
const TINTS = { vertex: 'vertex_texCoord5', fragment: 'vTint' };
/** Translated code with the names of PlayCanvas in it. */
const worded = (wgsl, part, code = '') => {
  const w = WORDS[wgsl ? 'wgsl' : 'glsl'], own = [[/\binstance\.tint\b/g, TINTS[part]], ...(part === 'vertex' ? [[/\bmodelMatrix\b/g, 'dModelMatrix']] : [])]; return [...own, ...w[part], ...w.both].reduce((text, [from, to]) => text.replace(from, to), code);
};

/**
 * What is the same for every surface and changes with each picture: the clock, the clouds and the cameras. PlayCanvas finds these by their name alone, so each is set once in a picture.
 */
const MOMENT = { islandEye: 'vec3<f32>', islandView: 'mat4x4<f32>', islandLens: 'mat4x4<f32>', islandSunSees: 'mat4x4<f32>', islandAround: 'vec3<f32>', islandClouds: 'vec3<f32>', islandClock: 'f32', islandDark: 'f32', islandThin: 'f32', islandInside: 'f32', islandWind: 'f32' };
export const SAME = new Map(Object.entries(SHARED).map(([k, node]) => [node, `island${(LIVE.get(node) ?? k).slice(1)}`]));
/** Gives the function that sets them. `values` gives each by its name. */
export function createMoment(device, values) {
  const all = Object.keys(MOMENT).map((name) => [device.scope.resolve(name), values[name], []]);
  return () => { for (const [at, value, to] of all) at.setValue(plainOf(value(), to)); };
}

const line = (...all) => all.flat().filter(Boolean).join('\n');
/**
 * What all materials of one kind share: their code for PlayCanvas. `it` is an entry of ports/codes.js, or null for a plain thing. `light` comes from shade.js, and is null for what has none.
 * In `options`, `tint` says that every copy has a colour, `placed` that copies have numbers of their own instead of a place, `mark` is what goes into the alpha of the picture, `leaf` cuts out
 * leaves, `coloured` says that corners have a colour, and `dark` is for what throws a shadow and has no look.
 */
export function programOf(wgsl, it, light, { tint = false, placed = false, mark = '1.0', leaf = false, coloured = false, shine = false, far = false, blend = false, wet = false, sunny = false, dark = false, coded = Boolean(it) } = {}) {
  const v2 = wgsl ? 'vec2f' : 'vec2', v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4', k = wgsl ? 0 : 1, held = (n) => (wgsl ? `uniform.${n}` : n);
  const own = (type, name, value) => (wgsl ? `var ${name}: ${TYPES[type][0]} = ${value};` : `${TYPES[type][1]} ${name} = ${value};`), fix = (type, name, value) => (wgsl ? `let ${name} = ${value};` : own(type, name, value));
  const varying = (name, type) => (wgsl ? `varying ${name}: ${TYPES[type][0]};` : `varying highp ${TYPES[type][1]} ${name};`), attribute = (name, type) => (wgsl ? `attribute ${name}: ${TYPES[type][0]};` : `attribute ${TYPES[type][1]} ${name};`), set = (name, value) => `${wgsl ? 'output.' : ''}${name} = ${value};`;
  const flat = leaf || /(?<![\w.])uv(?![\w(])/.test(it?.vertex ?? ''), early = it?.early ?? [], pictures = dark ? [...early] : [...new Set([...(it?.pictures ?? []), ...(light ? ['Detail'] : [])])], lit = Boolean(light);
  // What has no light may ask for its normal all the same, as the mountains far away do, and PlayCanvas then has none for it.
  const faces = !lit && /\bnormalWorld/.test(it?.fragment ?? ''), facing = lit ? 'vNormalW' : faces ? 'vFacing' : `${v3}(0.0, 1.0, 0.0)`;
  const attributes = { ...((tint || /\binstance\.tint\b/.test(it?.vertex ?? '')) && { vertex_texCoord5: 'float32x4' }), ...(flat && { vertex_texCoord0: 'float32x2' }), ...(coloured && !dark && { vertex_color: 'float32x3' }), ...Object.fromEntries(Object.entries(it?.attributes ?? {}).map(([n, t]) => [attributeOf(n), t])) };
  const passed = it?.types ?? {}, types = { ...(tint && !dark && { vTint: 'vec4<f32>' }), ...(leaf && { vLeaf: 'vec2<f32>' }), ...(faces && { vFacing: 'vec3<f32>' }), ...(coloured && !dark && { vPaint: 'vec3<f32>' }), ...passed }, varyings = Object.entries(types).map(([n, t]) => varying(n, t));

  // The place of the copy and the bones are in `dModelMatrix`, and the corner is still where its shape has it.
  const bends = Boolean(it?.vertex), turned = lit || bends || faces, chunks = {
    litUserDeclarationVS: line(Object.entries(attributes).map(([n, t]) => attribute(n, t)), turned && attribute('vertex_normal', 'float32x3'), varyings, wgsl ? [...Object.entries(passed).map(([n, t]) => `var<private> V_${n}: ${TYPES[t][0]};`), 'var<private> islandBent: vec3f;'] : 'vec3 islandBent;', early.map((n) => reader(wgsl, n, false))),
    transformVS: `${worded(wgsl, 'vertex', it?.vertexHeader)}
${wgsl ? 'fn getPosition() -> vec4f' : 'vec4 getPosition()'} {
dModelMatrix = getModelMatrix(); ${own('vec4<f32>', 'position', `${v4}(vertex_position.xyz, 1.0)`)} ${own('vec3<f32>', 'normal', turned ? 'vertex_normal' : `${v3}(0.0, 1.0, 0.0)`)}
${bends ? `{ ${flat ? own('vec2<f32>', 'uv', 'vertex_texCoord0') : ''}\n${worded(wgsl, 'vertex', it.vertex)}\n}` : ''}
islandBent = normal; ${fix('vec4<f32>', 'place', `dModelMatrix * ${v4}(position.xyz, 1.0)`)} dPositionW = place.xyz; return ${held('matrix_viewProjection')} * place;
}${turned ? `
// Right also for what is not as wide as it is high.
${wgsl ? 'fn islandNormal() -> vec3f { let m = mat3x3f(dModelMatrix[0].xyz, dModelMatrix[1].xyz, dModelMatrix[2].xyz);' : 'vec3 islandNormal() { mat3 m = mat3(dModelMatrix);'} return normalize(m * (islandBent / ${v3}(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])))); }` : ''}
${wgsl ? 'fn getWorldPosition() -> vec3f' : 'vec3 getWorldPosition()'} { return dPositionW; }`,
    // The attribute is declared above, as shadows may need it too.
    normalCoreVS: '// See transformVS.\n',
    normalVS: `${wgsl ? 'fn getNormal() -> vec3f' : 'vec3 getNormal()'} { return islandNormal(); }`,
    litUserMainEndVS: line(wgsl && Object.keys(passed).map((n) => `output.${n} = V_${n};`), types.vTint && set('vTint', 'vertex_texCoord5'), leaf && set('vLeaf', 'vertex_texCoord0'), faces && set('vFacing', 'islandNormal()'), types.vPaint && set('vPaint', 'vertex_color'),
      far && (wgsl ? 'output.position.z = output.position.w * 0.9999993;' : 'gl_Position.z = gl_Position.w * 0.999999;')) || '// Nothing more.',
    ...(placed && { transformInstancingVS: wgsl ? 'fn getModelMatrix() -> mat4x4f { return uniform.matrix_model; }' : 'mat4 getModelMatrix() { return matrix_model; }' }),
  };

  const top = [varyings, leaf && (wgsl ? 'var islandLeaf: texture_2d<f32>;\nvar islandLeafSampler: sampler;' : 'uniform highp sampler2D islandLeaf;')], leafOf = fix('vec4<f32>', 'leaf', wgsl ? 'textureSample(islandLeaf, islandLeafSampler, vLeaf)' : 'texture(islandLeaf, vLeaf)');
  let front;
  if (dark) { chunks.litUserDeclarationPS = line(...top) || '// Nothing more.'; front = leaf ? `${leafOf} if (leaf.a < 0.42) { discard; }` : ''; } else {
    chunks.litUserDeclarationPS = line(...top, lit && (wgsl ? 'var<private> islandPaint: vec3f;' : 'vec3 islandPaint;'), pictures.map((n) => reader(wgsl, n, true)), wet && WATER[wgsl ? 'wgsl' : 'glsl'], sunny && [SUN[wgsl ? 'wgsl' : 'glsl'], SOFT[wgsl ? 'wgsl' : 'glsl']], worded(wgsl, 'fragment', it?.header), light?.header);
    const extra = coded && !leaf ? `islandRough = rough;${shine ? ' islandShine = shine;' : ''}` : '', turn = (d) => `abs(${wgsl ? 'dpd' : 'dFd'}${d}(vNormalW))`;
    const code = it && worded(wgsl, 'fragment', it.fragment).replaceAll('ISFRONT', wgsl ? 'pcFrontFacing' : 'gl_FrontFacing').replace('SUNLIT', sunny ? 'seeSunSoft(vPositionW, PIXEL.xy)' : '1.0').replace('EXTRA', extra).replaceAll('vNormalW', facing);
    front = line(own('vec3<f32>', 'paint', `${v3}(1.0)`), own('f32', 'alpha', '1.0'), own('vec3<f32>', 'turned', lit ? 'dVertexNormalW' : facing), own('f32', 'islandRough', lit ? held('islandRoughness') : '1.0'), own('vec3<f32>', 'islandShine', `${v3}(0.0)`),
      leaf && `${leafOf} paint = leaf.rgb; alpha = leaf.a;`, types.vPaint && 'paint *= vPaint;', types.vTint && 'paint *= vTint.rgb;', wet && (wgsl ? 'PIXEL = pcPosition;' : 'PIXEL = gl_FragCoord; PIXEL.y = pixelsBehind().y - PIXEL.y;'),
      code && `{ ${own('vec3<f32>', 'albedo', 'paint')} ${own('vec3<f32>', 'normal', 'turned')}\n${code}\npaint = albedo; turned = normal; }`,
      // The edge of a leaf is a pixel wide and lies around an alpha of 0.42, and becomes how much of the pixel is covered.
      leaf && `{ ${fix('f32', 'wide', 'max(fwidth(alpha), 0.00001)')} alpha = smoothstep(0.42 - wide * 0.5, 0.42 + wide * 0.5, alpha); if (alpha <= 0.05) { discard; } }`,
      // Roughness as three.js has it: never quite smooth, and more where the surface turns away within a pixel.
      lit ? `${fix('vec3<f32>', 'bent', `max(${turn('x')}, ${turn('y')})`)} islandPaint = paint; litArgs_gloss = 1.0 - min(max(islandRough, 0.0525) + max(bent.x, max(bent.y, bent.z)), 1.0); litArgs_metalness = ${held('islandMetalness')}; litArgs_specularity = ${v3}(1.0); litArgs_ior = 1.5;
litArgs_albedo = paint; litArgs_emission = islandShine; litArgs_worldNormal = turned;` : `litArgs_albedo = ${v3}(0.0); litArgs_emission = paint;`, 'litArgs_opacity = alpha; litArgs_ao = 1.0;');
    // The picture keeps light as it is, and its alpha tells what a thing is: see LIGHT in the engine.
    Object.assign(chunks, light?.chunks, { outputAlphaPS: '// See outputPS.\n', outputPS: wgsl ? `output.color = vec4f(max(output.color.rgb, vec3f(0.0)), ${blend || mark === 'alpha' ? 'litArgs_opacity' : mark});` : `gl_FragColor = vec4(max(gl_FragColor.rgb, vec3(0.0)), ${blend || mark === 'alpha' ? 'litArgs_opacity' : mark});` });
  }

  // The translated code has names of its own for some of the numbers of the moment, and the others get those of `named`.
  const fields = Object.entries(it?.fields ?? {}), others = { ...Object.fromEntries(fields.map(([n, { type }]) => [n, type])), ...light?.fields }, other = [...[...[...LIVE].map(([node, n]) => [n, node]), ...fields.filter(([, { i }]) => i === undefined).map(([n, { node }]) => [n, node])].filter(([, node]) => SAME.has(node)).map(([n, node]) => [n, SAME.get(node)]), ...Object.keys(others).map((n) => [n, named(n)])].map(([n, to]) => [new RegExp(`\\b${n}\\b`, 'g'), to]), same = (code) => other.reduce((text, [from, to]) => text.replace(from, to), code);
  for (const name of Object.keys(chunks)) chunks[name] = same(chunks[name]); front = same(front);
  const numbers = { ...MOMENT, ...(lit && { islandRoughness: 'f32', islandMetalness: 'f32' }), ...Object.fromEntries(Object.entries(others).map(([n, type]) => [named(n), type])) }, used = new Set();
  // Each stage says which numbers it reads. A name of the whole chunk `X.VS` belongs to the corners and one of `X.PS` to the fragments.
  for (const [stage, more] of [['VS', ''], ['PS', front]]) {
    const all = [...Object.entries(chunks).filter(([n]) => n.endsWith(stage)).map(([, code]) => code), more].join('\n'), here = Object.entries(numbers).filter(([n]) => new RegExp(`${wgsl ? '\\buniform\\.' : '\\b'}${n}\\b`).test(all)), name = `litUserDeclaration${stage}`;
    for (const [n] of here) used.add(n); chunks[name] = `${here.map(([n, type]) => numberOf(wgsl, n, type)).join('\n')}\n${chunks[name]}`;
  }
  return { chunks, front: `#include "litShaderCorePS"\n${wgsl ? 'fn evaluateFrontend()' : 'void evaluateFrontend()'} {\n${front}\n}\n`, pictures, leaf, lit, wet, sunny, uniforms: [...used].filter((n) => !(n in MOMENT)) };
}

/** A material that hands over its numbers as they are at the moment when it is about to be drawn: most of an island is out of sight. */
class Surface extends LitMaterial {
  numbers = [];
  prepareForRender(device, scene) { this.hand(); super.prepareForRender(device, scene); }
  hand() { for (const [name, value, to] of this.numbers) this.setParameter(name, plainOf(value(), to)); }
}
/**
 * A material without light. All LitMaterials share one set of options in PlayCanvas 2.25, and `noShadow`, which it sets for those without lights, is never taken back: every one that gets its
 * shader later would have no shadows. It leaves that alone where lights are clustered, so that is what this one says. Nothing else asks for it without light.
 */
class Unlit extends Surface {
  getShaderVariant(params) { return super.getShaderVariant({ ...params, scene: Object.create(params.scene, { clusteredLightingEnabled: { value: true } }) }); }
}
/** A material of PlayCanvas with such a code in it. `values` gives each number that it reads, by its name from `named`. */
export function surfaceOf(wgsl, name, program, values, pictures) {
  const { chunks, front, lit, uniforms } = program, material = lit ? new Surface() : new Unlit(), language = wgsl ? 'wgsl' : 'glsl';
  Object.assign(material, { name, [wgsl ? 'shaderChunkWGSL' : 'shaderChunkGLSL']: front, usedUvs: [false], useLighting: lit, useSkybox: lit, hasSpecular: lit, hasMetalness: lit, useFog: false, useTonemap: false });
  for (const [n, code] of Object.entries(chunks)) material.shaderChunks[language].set(n, code);
  for (const [n, texture] of Object.entries(pictures)) material.setParameter(`island${n}`, texture);
  // LitMaterial leaves this one to whoever writes the front end.
  if (lit) material.setParameter('material_reflectivity', 1);
  material.numbers = uniforms.map((n) => [n, values[n], []]); material.hand(); return material;
}
