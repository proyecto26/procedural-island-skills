// The surfaces of the island in materials of Babylon.js: a plugin for its PBRMaterial that colours and bends them. The light, the shadows and the
// reflections are those of Babylon.js. What a surface looks like was translated from the engine beforehand: see code-<api>.json.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js';
import { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer.js';
import { SHARED } from '@engine/render/detail.js';
import { LIVE } from '@ports/codes.js';

/** The types of the translated code: as WGSL and GLSL write them, and how many numbers they hold. */
export const TYPES = { f32: ['f32', 'float', 1], i32: ['i32', 'int', 1], 'vec2<f32>': ['vec2f', 'vec2', 2], 'vec3<f32>': ['vec3f', 'vec3', 3], 'vec4<f32>': ['vec4f', 'vec4', 4], 'mat4x4<f32>': ['mat4x4f', 'mat4', 16], float32: ['f32', 'float', 1], float32x2: ['vec2f', 'vec2', 2], float32x3: ['vec3f', 'vec3', 3], float32x4: ['vec4f', 'vec4', 4] };
/** Whether the sun reaches a place, from the shadow map of the whole island. */
export const SUN = {
  wgsl: 'var seenSunSampler: sampler_comparison;\nvar seenSun: texture_depth_2d;\nfn seeSun(p: vec3f) -> vec4f { let c = (uniforms.sunSees * vec4f(p, 1.0)).xyz; let uv = c.xy * 0.5 + 0.5; let lit = textureSampleCompareLevel(seenSun, seenSunSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), clamp(c.z, 0.0, 1.0)); return vec4f(select(1.0, lit, all(abs(c.xy) < vec2f(1.0)) && c.z < 1.0)); }',
  glsl: 'uniform highp sampler2DShadow seenSun;\nvec4 seeSun(vec3 p) { vec3 c = (sunSees * vec4(p, 1.0)).xyz; vec3 at = c * 0.5 + 0.5; return vec4(all(lessThan(abs(c), vec3(1.0))) ? textureLod(seenSun, at, 0.0) : 1.0); }',
};
/** The same for water: six places around the point, in an order of its own for each pixel, and then the mean of four pixels. `sunlit` and `calm` in water.js. */
const SOFT = {
  wgsl: `fn seeSunSoft(p: vec3f, pixel: vec2f) -> f32 {
  let c = (uniforms.sunSees * vec4f(p, 1.0)).xyz; let uv = c.xy * 0.5 + 0.5; let spin = fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715)))) * 6.2832; var sum = 0.0;
  for (var i = 0; i < 6; i++) { let k = f32(i); let a = spin + k * 2.4; sum += textureSampleCompareLevel(seenSun, seenSunSampler, uv + vec2f(cos(a), sin(a)) * (k * 0.00026 + 0.0004), c.z - 0.0012); }
  let v = select(1.0, sum / 6.0, max(abs(uv.x - 0.5), abs(uv.y - 0.5)) < 0.49); let odd = floor(pixel) % vec2f(2.0);
  let row = v + dpdx(v) * (0.5 - odd.x) * dpdx(odd.x); return row + dpdy(row) * (0.5 - odd.y) * dpdy(odd.y);
}`,
  glsl: `float seeSunSoft(vec3 p, vec2 pixel) {
  vec3 at = (sunSees * vec4(p, 1.0)).xyz * 0.5 + 0.5; float spin = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) * 6.2832, sum = 0.0;
  for (int i = 0; i < 6; i++) { float k = float(i), a = spin + k * 2.4; sum += textureLod(seenSun, vec3(at.xy + vec2(cos(a), sin(a)) * (k * 0.00026 + 0.0004), at.z - 0.0012), 0.0); }
  float v = max(abs(at.x - 0.5), abs(at.y - 0.5)) < 0.49 ? sum / 6.0 : 1.0; vec2 odd = mod(floor(pixel), 2.0);
  float row = v + dFdx(v) * (0.5 - odd.x) * dFdx(odd.x); return row + dFdy(row) * (0.5 - odd.y) * dFdy(odd.y);
}`,
};
// What water sees: the picture without it, and the distance in its alpha. Babylon.js counts rows from the bottom, the translated code from the top.
const WATER = {
  wgsl: 'var<private> PIXEL: vec4f;\nvar islandBehindSampler: sampler;\nvar islandBehind: texture_2d<f32>;\nfn pixelsBehind() -> vec2f { return vec2f(textureDimensions(islandBehind)); }\nfn sampleBehindDirect(uv: vec2f) -> vec4f { return textureSampleLevel(islandBehind, islandBehindSampler, vec2f(uv.x, 1.0 - uv.y), 0.0); }\nfn sampleBehind(uv: vec2f) -> vec4f { return sampleBehindDirect(uv); }',
  glsl: 'vec4 PIXEL;\nuniform sampler2D islandBehind;\nfloat rowOf(float y) { return y; }\nmat4 uprightProjection() { return islandLens; }\nvec2 pixelsBehind() { return vec2(textureSize(islandBehind, 0)); }\nvec4 sampleBehindDirect(vec2 uv) { return textureLod(islandBehind, vec2(uv.x, 1.0 - uv.y), 0.0); }\nvec4 sampleBehind(vec2 uv) { return sampleBehindDirect(uv); }',
};
/** Declares a picture and the functions by which the translated code reads it. */
export const reader = (wgsl, n, fragment) => (wgsl
  ? `var island${n}Sampler: sampler;\nvar island${n}: texture_2d<f32>;\n${fragment ? `fn sample${n}(uv: vec2f) -> vec4f { return textureSample(island${n}, island${n}Sampler, uv); }\n` : ''}fn sample${n}Direct(uv: vec2f) -> vec4f { return textureSampleLevel(island${n}, island${n}Sampler, uv, 0.0); }\nfn sample${n}Grad(uv: vec2f, x: vec2f, y: vec2f) -> vec4f { return textureSampleGrad(island${n}, island${n}Sampler, uv, x, y); }`
  : `uniform sampler2D island${n};\n${fragment ? `vec4 sample${n}(vec2 uv) { return texture(island${n}, uv); }\n` : ''}vec4 sample${n}Direct(vec2 uv) { return textureLod(island${n}, uv, 0.0); }\nvec4 sample${n}Grad(vec2 uv, vec2 x, vec2 y) { return textureGrad(island${n}, uv, x, y); }`);

const WORDS = {
  wgsl: { vertex: [[/\bmaterial\.(\w+)/g, 'uniforms.$1'], [/\binstance\.tint\b/g, 'vertexInputs.aTint'], [/\binput\.(\w+)/g, 'vertexInputs.$1'], [/\boutput\.(\w+)/g, 'vertexOutputs.$1'], [/\bmodelMatrix\b/g, 'finalWorld']],
    fragment: [[/\binput\.position\b/g, 'PIXEL'], [/\bmaterial\.(\w+)/g, 'uniforms.$1'], [/\binstance\.tint\b/g, 'fragmentInputs.vTint'], [/\binput\.vPosition\b/g, 'fragmentInputs.vPositionW'], [/\binput\.vNormal\b/g, 'fragmentInputs.vNormalW'], [/\binput\.(\w+)/g, 'fragmentInputs.$1']],
    both: [[/\bcamera\.uCameraPosition\b/g, 'scene.vEyePosition.xyz'], [/\bcamera\.uViewMatrix\b/g, 'scene.view'], [/\bcamera\.uProjectionMatrix\b/g, 'scene.projection']] },
  glsl: { vertex: [[/\bmaterial\.(\w+)/g, '$1'], [/\binstance\.tint\b/g, 'aTint'], [/\bmodelMatrix\b/g, 'finalWorld']],
    fragment: [[/\bgl_FragCoord\b/g, 'PIXEL'], [/\bmaterial\.(\w+)/g, '$1'], [/\binstance\.tint\b/g, 'vTint'], [/\bvPosition\b/g, 'vPositionW'], [/\bvNormal\b/g, 'vNormalW']],
    both: [[/\buCameraPosition\b/g, 'vEyePosition.xyz'], [/\buViewMatrix\b/g, 'islandView'], [/\buProjectionMatrix\b/g, 'islandLens']] },
};
/** Translated code with the names of Babylon.js in it. */
export const worded = (wgsl, part, code = '') => { const w = WORDS[wgsl ? 'wgsl' : 'glsl']; return [...w[part], ...w.both].reduce((text, [from, to]) => text.replace(from, to), code); };

/** The number of a program, by all that is in it. Islands that come one after the other on a page so find what Babylon.js has compiled. */
const numbers = new Map(), numberOf = (program) => { const text = JSON.stringify(program); if (!numbers.has(text)) numbers.set(text, numbers.size + 1); return numbers.get(text); };
/**
 * What is the same for every surface and changes with each picture: the clock, the clouds and the cameras. It has a block of its own, written once in a picture. Among the numbers of
 * each material it would have them all sent again, for every mesh.
 */
const MOMENT = { islandView: 'mat4x4<f32>', islandLens: 'mat4x4<f32>', sunSees: 'mat4x4<f32>', uClouds: 'vec3<f32>', cloudsAir: 'vec3<f32>', aroundNow: 'vec3<f32>', uClock: 'f32', uDark: 'f32', uThin: 'f32', uInside: 'f32', uWind: 'f32' };
export const SAME = new Map(Object.entries(SHARED).map(([k, node]) => [node, LIVE.get(node) ?? k]));
const BLOCK = 'IslandMoment', OFTEN = new RegExp(`\\buniforms\\.(${Object.keys(MOMENT).join('|')})\\b`, 'g');
const momentOf = (wgsl) => (wgsl ? `struct ${BLOCK}Numbers { ${Object.entries(MOMENT).map(([n, t]) => `${n}: ${t},`).join(' ')} };\nvar<uniform> ${BLOCK}: ${BLOCK}Numbers;` : `layout(std140) uniform ${BLOCK} { ${Object.entries(MOMENT).map(([n, t]) => `highp ${TYPES[t][1]} ${n};`).join(' ')} };`);
/** The block for one scene. `values` gives each number by its name. Call `write` before the first surface of a picture is drawn. */
export function createMoment(engine, values) {
  const block = new UniformBuffer(engine, undefined, true, BLOCK); for (const [n, t] of Object.entries(MOMENT)) block.addUniform(n, TYPES[t][2]); block.create(); let last = -1;
  return { block, dispose: () => block.dispose(), write() {
    if (last === engine.frameId) return; last = engine.frameId;
    for (const [n, t] of Object.entries(MOMENT)) { const v = values[n](), size = TYPES[t][2]; if (size === 1) block.updateFloat(n, v); else if (size === 3) block.updateFloat3(n, v.x ?? v.r, v.y ?? v.g, v.z ?? v.b); else block.updateMatrices(n, v.elements); }
    // `update` also binds the block to the last shader that had it, which may be gone with its world.
    block._currentEffect = null; block.update();
  } };
}

/**
 * What all materials of one kind share: their code for Babylon.js. `it` is an entry of ports/codes.js, or null for a plain thing. `light` comes from shade.js. In `options`,
 * `tint` says that every copy has a colour, `mark` is what goes into the alpha of the picture, `leaf` cuts out leaves, and `unlit` leaves the colour as it is.
 */
export function programOf(id, wgsl, it, light, { tint = false, mark = '1.0', leaf = false, unlit = false, shine = false, far = false, blend = false, wet = false, sunny = false, dark = false, blocks = true, coded = Boolean(it) } = {}) {
  const k = wgsl ? 0 : 1, v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4', own = (type, name, value) => (wgsl ? `var ${name}: ${TYPES[type][0]} = ${value};` : `${TYPES[type][1]} ${name} = ${value};`);
  const fix = (type, name, value) => (wgsl ? `let ${name} = ${value};` : `${TYPES[type][1]} ${name} = ${value};`), varying = (name, type) => (wgsl ? `varying ${name}: ${TYPES[type][0]};` : `varying ${TYPES[type][1]} ${name};`), attribute = (name, type) => (wgsl ? `attribute ${name}: ${TYPES[type][0]};` : `attribute ${TYPES[type][1]} ${name};`);
  const at = (name) => (wgsl ? `fragmentInputs.${name}` : name), to = (name) => (wgsl ? `vertexOutputs.${name}` : name), from = (name) => (wgsl ? `vertexInputs.${name}` : name), held = (name) => (wgsl ? `uniforms.${name}` : name);
  const flat = /(?<![\w.])uv(?![\w(])/.test(it?.vertex ?? ''), attributes = { ...(tint && { aTint: 'float32x4' }), ...(flat && { aUv: 'float32x2' }), ...it?.attributes }, types = { ...(tint && { vTint: 'vec4<f32>' }), ...it?.types }, early = it?.early ?? [], pictures = [...new Set([...(it?.pictures ?? []), ...(light ? ['Detail'] : [])])];
  const vertex = { CUSTOM_VERTEX_DEFINITIONS: [...Object.entries(attributes).map(([n, t]) => attribute(n, t)), ...Object.entries(types).map(([n, t]) => varying(n, t)), ...early.map((n) => reader(wgsl, n, false)), worded(wgsl, 'vertex', it?.vertexHeader)].join('\n') };
  // The copy and the bones are in `finalWorld` here, and the corner is still where its shape has it.
  const bend = `${tint ? `${to('vTint')} = ${from('aTint')};` : ''}${it?.vertex ? `{ ${own('vec4<f32>', 'position', `${v4}(positionUpdated, 1.0)`)} ${own('vec3<f32>', 'normal', 'normalUpdated')}${flat ? own('vec2<f32>', 'uv', from('aUv')) : ''}\n${worded(wgsl, 'vertex', it.vertex)}\npositionUpdated = position.xyz; normalUpdated = normal; }` : ''}`, WORLD = wgsl ? 'var worldPos: vec4f=finalWorld* vec4f(positionUpdated,1.0);' : 'vec4 worldPos=finalWorld*vec4(positionUpdated,1.0);';
  if (bend) vertex[`!${WORLD.replace(/[()[\].*+]/g, '\\$&').replace(/ /g, '\\s*')}`] = `${bend}\n${WORLD}`;
  // The sun is looked up a little way out from the surface, as three.js does with its normalBias of 0.04.
  if (light) vertex['!vPositionFromLight(\\d)=(\\w*\\.?)lightMatrix(\\d)\\*worldPos;'] = `vPositionFromLight$1=$2lightMatrix$3*(worldPos+${v4}(normalize(${to('vNormalW')})*0.04,0.0));`;
  if (far) vertex.CUSTOM_VERTEX_MAIN_END = `${wgsl ? 'vertexOutputs.position.z = vertexOutputs.position.w * 0.9999993;' : 'gl_Position.z = gl_Position.w * 0.999999;'}`;
  const fragment = { CUSTOM_FRAGMENT_DEFINITIONS: [...Object.entries(types).map(([n, t]) => varying(n, t)), ...pictures.map((n) => reader(wgsl, n, true)), ...(wet ? [WATER[wgsl ? 'wgsl' : 'glsl']] : []), ...(sunny ? [SUN[wgsl ? 'wgsl' : 'glsl'], SOFT[wgsl ? 'wgsl' : 'glsl']] : []), worded(wgsl, 'fragment', it?.header), light?.header ?? ''].join('\n') };
  // Roughness as three.js has it: never quite smooth, and more where the surface turns away within a pixel.
  const turn = (d) => `abs(${wgsl ? `dpd${d}` : `dFd${d}`}(${at('vNormalW')}))`, extra = coded && !leaf ? `islandRough = rough;${shine ? ' islandShine = shine;' : ''}` : '';
  fragment.CUSTOM_FRAGMENT_BEFORE_LIGHTS = [own('f32', 'islandRough', '-1.0'), own('vec3<f32>', 'islandShine', `${v3}(0.0)`), fix('vec3<f32>', 'islandTurn', `max(${turn('x')}, ${turn('y')})`),
    it ? `${wet ? `PIXEL = ${wgsl ? 'fragmentInputs.position' : 'gl_FragCoord'}; PIXEL.y = pixelsBehind().y - PIXEL.y;` : ''}{ ${own('vec3<f32>', 'albedo', `surfaceAlbedo${tint ? ` * ${at('vTint')}.rgb` : ''}`)} ${own('vec3<f32>', 'normal', `normalize(${at('vNormalW')})`)}\n${worded(wgsl, 'fragment', it.fragment).replaceAll('ISFRONT', wgsl ? 'fragmentInputs.frontFacing' : 'gl_FrontFacing').replace('SUNLIT', sunny ? `seeSunSoft(${at('vPositionW')}, PIXEL.xy)` : '1.0').replace('EXTRA', extra)}\nsurfaceAlbedo = albedo; normalW = normal; }` : tint ? `surfaceAlbedo *= ${at('vTint')}.rgb;` : '',
    // The colour before Babylon.js takes the share of metal out of it.
    fix('vec3<f32>', 'islandPaint', 'surfaceAlbedo')].join('\n');
  if (leaf) {
    // The edge of a leaf is a pixel wide and lies around an alpha of 0.42, and becomes how much of the pixel is covered.
    fragment['!if\\s*\\(alpha<ALPHATESTVALUE\\)\\s*(\\{\\s*)?discard;(\\s*\\})?'] = ' '; fragment['!#ifndef ALPHABLEND\\s*alpha=1\\.0;\\s*#endif'] = ' ';
    fragment.CUSTOM_FRAGMENT_UPDATE_ALPHA = `{ ${fix('f32', 'wide', `max(fwidth(alpha), 0.00001)`)} alpha = smoothstep(0.42 - wide * 0.5, 0.42 + wide * 0.5, alpha); if (alpha <= 0.05) { discard; } }`;
  }
  if (!unlit) {
    const ROUGH = wgsl ? 'var microSurface: f32=reflectivityOut.microSurface;var roughness: f32=reflectivityOut.roughness;' : 'float microSurface=reflectivityOut.microSurface;float roughness=reflectivityOut.roughness;';
    fragment[`!${ROUGH.replace(/\./g, '\\.').replace(/ /g, '\\s+')}`] = `${ROUGH}\nif (islandRough >= 0.0) { roughness = islandRough; } roughness = min(max(roughness, 0.0525) + max(islandTurn.x, max(islandTurn.y, islandTurn.z)), 1.0); microSurface = 1.0 - roughness;`;
    Object.assign(fragment, light.fragment);
  }
  // What throws a shadow has a shape and no look.
  if (dark) { for (const part of Object.keys(fragment)) delete fragment[part]; fragment.CUSTOM_FRAGMENT_DEFINITIONS = Object.entries(types).map(([n, t]) => varying(n, t)).join('\n'); pictures.splice(0, pictures.length, ...early); } else {
  const body = fragment.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION ?? ''; fragment.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION = `${body}\n${shine ? 'finalEmissive += islandShine;' : ''}`;
  // The picture keeps light as it is, and its alpha tells what a thing is: see LIGHT in the engine.
  fragment.CUSTOM_FRAGMENT_BEFORE_FOG = own('vec3<f32>', 'islandLight', 'finalColor.rgb'); fragment.CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR = `finalColor = ${v4}(max(islandLight, ${v3}(0.0)), ${blend ? 'alpha' : mark});`; }
  const fields = [...(it?.used ?? []).map((n) => [n, 'f32']), ...Object.entries(it?.fields ?? {}).map(([n, { type }]) => [n, type]), ...Object.entries(light?.fields ?? {}), ...(sunny ? [['sunSees', 'mat4x4<f32>']] : [])], all = JSON.stringify([vertex, fragment]); for (const n of ['islandView', 'islandLens']) if (all.includes(n)) fields.push([n, 'mat4x4<f32>']);
  // The numbers of the moment are read from their own block, whatever name the translated code has for them. Babylon.js has no blocks with WebGL in some browsers, such as Chrome on a Mac.
  const other = !blocks ? [] : Object.entries(it?.fields ?? {}).filter(([n, { node, i }]) => i === undefined && SAME.has(node) && SAME.get(node) !== n).map(([n, { node }]) => [n, SAME.get(node)]); let moment = false;
  if (blocks) for (const [stage, code] of Object.entries({ VERTEX: vertex, FRAGMENT: fragment })) {
    let used = false; for (const part of Object.keys(code)) { for (const [n, same] of other) code[part] = code[part].replace(new RegExp(`\\b${n}\\b`, 'g'), same); if (Object.keys(MOMENT).some((n) => new RegExp(`\\b${n}\\b`).test(code[part]))) used = true; if (wgsl) code[part] = code[part].replace(OFTEN, `${BLOCK}.$1`); }
    if (used) { moment = true; const top = `CUSTOM_${stage}_DEFINITIONS`; code[top] = `${momentOf(wgsl)}\n${code[top] ?? ''}`; }
  }
  const renamed = new Set(other.map(([n]) => n));
  const program = { code: { vertex, fragment }, attributes: Object.keys(attributes), pictures, wet, sunny, moment, uniforms: fields.filter(([n], i) => fields.findIndex(([m]) => m === n) === i && !(moment && n in MOMENT) && !renamed.has(n)).map(([name, type]) => ({ name, size: TYPES[type][2], type: TYPES[type][1] })) };
  return { ...program, number: numberOf([wgsl, program]), id, held };
}

/** The plugin. `values` gives each number that the surface reads, by its name, and `pictures` its textures. */
export class IslandSurface extends MaterialPluginBase {
  constructor(material, program, values, pictures, seen) {
    super(material, 'IslandSurface', 210, { ISLANDSURFACE: 0 }, false); const wgsl = material.shaderLanguage === ShaderLanguage.WGSL;
    // WebGPU keeps what is bound for every draw, so the shared block is bound once. In WebGL 2 its place is also that of other blocks, so it is bound each time.
    this.registerForExtraEvents = !wgsl; this._bindsMaterialValuesOnly = wgsl; Object.assign(this, { program, values, pictures, seen }); this.doNotSerialize = true;
    this._pluginManager._addPlugin(this); this._enable(true);
  }
  getClassName() { return 'IslandSurface'; }
  isCompatible(language) { return language === ShaderLanguage.WGSL || language === ShaderLanguage.GLSL; }
  // Babylon.js keeps programs by their name and these, so each kind of surface needs a number of its own.
  prepareDefines(defines) { defines.ISLANDSURFACE = this.program.number; }
  getCustomCode(part) { return this.program.code[part] ?? null; }
  getUniforms() { const own = this.program.uniforms.map(({ name, type }) => `uniform ${type} ${name};`).join('\n'); return { ubo: this.program.uniforms, vertex: own, fragment: own }; }
  getSamplers(list) { list.push(...this.program.pictures.map((n) => `island${n}`), ...(this.program.wet ? ['islandBehind'] : []), ...(this.program.sunny ? ['seenSun'] : [])); }
  getUniformBuffersNames(list) { if (this.program.moment) list.push(BLOCK); }
  getAttributes(list) { list.push(...this.program.attributes); }
  getActiveTextures(list) { list.push(...Object.values(this.pictures)); }
  hasTexture(texture) { return Object.values(this.pictures).includes(texture); }
  isReadyForSubMesh() { return Object.values(this.pictures).every((t) => t.isReadyOrNotBlocking()); }
  bindMoment(effect) { if (!this.program.moment) return; const { block } = this.seen.moment; block.bindToEffect(effect, BLOCK); block.bindUniformBuffer(); }
  hardBindForSubMesh(ubo, scene, engine, subMesh) { this.bindMoment(subMesh.effect); }
  bindForSubMesh(ubo, scene, engine, subMesh) {
    this.bindMoment(subMesh.effect);
    for (const { name, size } of this.program.uniforms) {
      const v = this.values[name]();
      if (size === 1) ubo.updateFloat(name, v); else if (size === 3) ubo.updateFloat3(name, v.x ?? v.r, v.y ?? v.g, v.z ?? v.b); else if (size === 2) ubo.updateFloat2(name, v.x, v.y); else if (size === 4) ubo.updateFloat4(name, v.x ?? v[0], v.y ?? v[1], v.z ?? v[2], v.w ?? v[3]); else ubo.updateMatrices(name, v.elements);
    }
    for (const n of this.program.pictures) ubo.setTexture(`island${n}`, this.pictures[n]);
    if (this.program.wet) subMesh.effect._bindTexture('islandBehind', this.seen.behind()); if (this.program.sunny) subMesh.effect.setDepthStencilTexture('seenSun', this.seen.sun().map);
  }
}
