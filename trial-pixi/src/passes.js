// Turns the passes of the engine, which are written in TSL, into render passes of PixiJS 3D.
import * as THREE from 'three/webgpu';
import * as P3 from '@pixi/3d';
import { BindGroup, State, Texture, TextureStyle, UniformGroup } from 'pixi.js';
import { Fn, property, vec4 } from 'three/tsl';
import { details } from '@engine/render/detail.js';

const RESULT = property('vec4', 'RESULT'), TYPES = { float: 'f32', int: 'i32', vec2: 'vec2<f32>', vec3: 'vec3<f32>', color: 'vec3<f32>', vec4: 'vec4<f32>', mat4: 'mat4x4<f32>' };
const flat = (v) => (typeof v === 'number' || Array.isArray(v) ? v : v.isMatrix4 ? v.elements : v.toArray());
/** A picture that stands for one that PixiJS 3D has: its name is what the code calls it. */
export const stand = (name) => Object.assign(name === 'Sun' ? new THREE.Data3DTexture(new Uint8Array(32), 2, 2, 2) : new THREE.DataTexture(new Uint8Array(4), 1, 1), { name, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });

export function extractPass(renderer, node, own = {}) {
  const wgsl = Boolean(renderer.backend.isWebGPUBackend); let b;
  const material = Object.assign(new THREE.NodeMaterial(), { ...own, fog: false, lights: false, fragmentNode: Fn((builder) => { b = builder; RESULT.assign(vec4(node)); return RESULT; })() }), quad = new THREE.QuadMesh(material), target = new THREE.RenderTarget(7, 5);
  renderer.setRenderTarget(target); renderer.render(quad, quad.camera); renderer.setRenderTarget(null);
  const shader = b.fragmentShader, main = wgsl ? shader.search(/@fragment\s/) : shader.search(/void main\s*\(/), codes = shader.indexOf('// codes'), start = shader.indexOf('// code\n', main) + 8, vars = shader.indexOf('// vars');
  let flow = shader.slice(start), list = shader.slice(vars + 7, codes < 0 ? main : codes), code = codes < 0 ? '' : shader.slice(codes + 8, main); const last = flow.lastIndexOf('RESULT = '); flow = flow.slice(0, flow.indexOf(';', last) + 1);
  const fields = {}, pictures = {};
  const clean = (text) => {
    for (const u of [...b.uniforms.fragment]) {
      const word = new RegExp(`\\b(?:render\\.|object\\.)?${u.name}\\b`, 'g'); if (!word.test(text)) continue; word.lastIndex = 0; const { node } = u;
      if (node?.isTextureNode || u.type?.includes?.('exture')) { const map = node.value, { detail, waves, heaps } = details(), name = map === detail ? 'Detail' : map === waves ? 'Waves' : map === heaps ? 'Heaps' : map.name; pictures[name] = map;
        text = text.replace(wgsl ? new RegExp(`textureSample(?:Level)?\\( ${u.name}, ${u.name}_sampler, `, 'g') : new RegExp(`texture(?:Lod)?\\( ${u.name}, `, 'g'), `see${name}( `); continue; }
      // Three.js gives the size of the picture no name, so it is known by that of the one drawn here.
      if (u.type === 'vec2' && node?.value?.x === 7 && node.value.y === 5) { text = text.replace(word, wgsl ? 'fx.uTarget' : 'uTarget'); continue; }
      if (node?.isBufferNode || node?.array) { const name = `list${node.id}`; fields[name] = { type: 'vec4<f32>', size: node.array.length, node }; text = text.replace(new RegExp(`\\b(?:object\\.)?${u.name}(?:\\.value)?(?=\\s*\\[)`, 'g'), wgsl ? `fx.${name}` : name); continue; }
      if (u.type === 'uint' || u.type === 'bool') { text = text.replace(word, u.type === 'uint' ? `${Number(node.value)}u` : String(Boolean(node.value))); continue; }
      if (!TYPES[u.type]) { console.log('pass uniform?', u.name, u.type); continue; }
      const name = `u${node.id}`; fields[name] = { type: TYPES[u.type], node }; text = text.replace(word, wgsl ? `fx.${name}` : name);
    }
    // What reads a picture at a level ends with its number.
    for (let at = text.search(/\bsee[A-Z]\w*\( /); at >= 0;) { let deep = 0, i = text.indexOf('(', at); const from = i; do { if (text[i] === '(') deep++; if (text[i] === ')') deep--; i++; } while (deep); const inside = text.slice(at, i).replace(/, 0(?:\.0)? \)$/, ' )'); text = text.slice(0, at) + inside + text.slice(i); const next = text.slice(from + 1).search(/\bsee[A-Z]\w*\( /); at = next < 0 ? -1 : from + 1 + next; }
    return text.replace(/\bfragCoord\b/g, 'input.position').replace(/\( uTarget\.y - gl_FragCoord\.xy\.y \)/g, '( rowOf( gl_FragCoord.y / uTarget.y ) * uTarget.y )');
  };
  flow = clean(flow); code = clean(code);
  const vars2 = list.split('\n').map((l) => l.trim()).filter((l) => /;$/.test(l)).map((l) => l.replace('var<private>', 'var')).join('\n');
  material.dispose(); target.dispose(); return { wgsl, code, body: `${vars2}\n${flow}`, fields, pictures: Object.keys(pictures), raw: shader };
}

// With WebGL PixiJS may keep pictures upside down; the projection of the camera tells which way.
const ROW = 'float rowOf(float y) { return uProjectionMatrix[1].y > 0.0 ? 1.0 - y : y; }\n';
// How each kind of picture is read. A place in it is counted from its top left corner.
const COLOR = (n, wrap) => ({ gpu: `fn see${n}(uv: vec2<f32>) -> vec4<f32> { ${wrap ? `return textureSampleLevel(t${n}, t${n}Sampler, uv, 0.0);` : `let half = 0.5 / vec2<f32>(textureDimensions(t${n})); return textureSampleLevel(t${n}, t${n}Sampler, clamp(uv * fx.s${n}, half, fx.s${n} - half), 0.0);`} }`, gl: `vec4 see${n}(vec2 uv) { ${wrap ? `return textureLod(t${n}, uv, 0.0);` : `vec2 h = 0.5 / vec2(textureSize(t${n}, 0)); return textureLod(t${n}, clamp(vec2(uv.x, rowOf(uv.y)) * s${n}, h, s${n} - h), 0.0);`} }` });
const DEPTH = { gpu: `fn seeDepth(uv: vec2<f32>) -> vec4<f32> { let size = camera.uViewportUVScale * vec2<f32>(textureDimensions(tDepth)); let d = textureLoad(tDepth, clamp(vec2<i32>(clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)) * size), vec2<i32>(0), vec2<i32>(size) - 1), 0); return vec4<f32>(select(d, 1.0, d > 0.9999995)); }`,
  gl: `vec4 seeDepth(vec2 uv) { vec2 size = uViewportUVScale * vec2(textureSize(tDepth, 0)); float d = texelFetch(tDepth, clamp(ivec2(clamp(vec2(uv.x, rowOf(uv.y)), 0.0, 1.0) * size), ivec2(0), ivec2(size) - 1), 0).r; return vec4(d > 0.9999985 ? 1.0 : d); }` };
// 1 where the sun reaches a place: one look at the shadow map that PixiJS 3D has drawn for its light number k.
// In the shadow data of WebGL a light with one map has a count of 0.
const SUN = (k) => ({ gpu: `fn seeSun(p: vec3<f32>) -> vec4<f32> {
  let first = i32(global.uLightData[${k * 4 + 3}].y); if (first < 0) { return vec4<f32>(1.0); }
  for (var c = 0; c < i32(global.uLightData[${k * 4 + 3}].z); c++) {
    let o = (first + c) * 6; let q = mat4x4<f32>(global.uShadowData[o], global.uShadowData[o + 1], global.uShadowData[o + 2], global.uShadowData[o + 3]) * vec4<f32>(p, 1.0); let uv = q.xy * vec2<f32>(0.5, -0.5) + 0.5;
    if (all(uv > vec2<f32>(0.0)) && all(uv < vec2<f32>(1.0)) && q.z > 0.0 && q.z < 1.0) { return vec4<f32>(textureSampleCompareLevel(uShadowMap, uShadowSampler, uv, first + c, q.z - global.uShadowData[o + 4].x)); }
  } return vec4<f32>(1.0);
}`, gl: `vec4 seeSun(vec3 p) {
  int first = int(uLightData[${k * 4 + 3}].y); if (first < 0) return vec4(1.0);
  for (int c = 0; c < max(1, int(uShadowData[first * 6 + 4].w)); c++) {
    int o = (first + c) * 6; vec3 q = (mat4(uShadowData[o], uShadowData[o + 1], uShadowData[o + 2], uShadowData[o + 3]) * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0)))) return vec4(texture(uShadowMap, vec4(q.xy, float(first + c), q.z - uShadowData[o + 4].x)));
  } return vec4(1.0);
}` });
const template = { bindGroups: [{ name: 'global', ubo: true }, 'camera', 'fx'], gpu: `{{header}}
@vertex fn mainVertex(input: VertexInput) -> VertexOutput { var output: VertexOutput; output.position = vec4<f32>(input.aPosition, 0.0, 1.0); return output; }
@fragment fn mainFragment(input: FragmentInput) -> @location(0) vec4<f32> { {{fragmentMain}} }`,
gl: { vertex: '#version 300 es\n{{header}}\nvoid main() { gl_Position = vec4(aPosition, 0.0, 1.0); }', fragment: '#version 300 es\n{{header}}\nout vec4 fragColor;\nvoid main() { {{main}} }' } };

/** One of our passes. `from` names what it reads: handles of the render graph, or textures of PixiJS that repeat. */
export class IslandPass extends P3.RenderPass {
  constructor(renderer, name, baked, from, to) {
    // PixiJS knows a group of uniforms by the names and types in it, not by the length of its lists, and writes a short list as the long one it saw first: a change from high to low quality was black. So the length is in the name.
    const it = { ...baked, fields: {} }; for (const [n, f] of Object.entries(baked.fields)) { const own = f.size ? `${n}_${f.size}` : n; it.fields[own] = f; if (f.size) for (const k of ['code', 'body']) it[k] = it[k].replaceAll(new RegExp(`\\b${n}\\b`, 'g'), own); }
    super({ renderer, name, bit: P3.RenderPassBit.NONE }); this.it = it; this.from = from; this.to = to; const kind = (n) => (n === 'Depth' ? DEPTH : n === 'Sun' ? SUN(from.Sun) : COLOR(n, from[n].source)), lang = it.wgsl ? 'gpu' : 'gl', header = (it.wgsl ? '' : ROW) + it.pictures.map((n) => kind(n)[lang]).join('\n') + it.code;
    this.scaled = it.pictures.filter((n) => n !== 'Depth' && n !== 'Sun' && !from[n].source);
    const structure = { uTarget: { value: new Float32Array(2), type: 'vec2<f32>' } }; for (const n of this.scaled) structure[`s${n}`] = { value: new Float32Array(2), type: 'vec2<f32>' };
    for (const [n, { type, size }] of Object.entries(it.fields)) structure[n] = { type, ...(size && { size }), value: size ? new Float32Array(size * 4) : type === 'f32' || type === 'i32' ? 0 : new Float32Array({ 'vec2<f32>': 2, 'vec3<f32>': 3, 'vec4<f32>': 4 }[type] ?? 16) };
    this.uniforms = new UniformGroup(structure); const fx = {}, entries = { fx: this.uniforms }; for (const [n, { type }] of Object.entries(structure)) { const size = it.fields[n]?.size; fx[n] = size ? `array<${type}, ${size}>` : type; }
    for (const n of it.pictures) { if (n === 'Sun') continue; if (n === 'Depth') { fx.tDepth = it.wgsl ? 'texture_depth_2d' : 'texture_2d<f32>'; entries.tDepth = P3.DEPTH_VIEW_PLACEHOLDER; } else { fx[`t${n}`] = 'texture_2d<f32>'; fx[`t${n}Sampler`] = 'sampler'; entries[`t${n}`] = from[n].source ?? Texture.WHITE.source; entries[`t${n}Sampler`] = from[n].source?.style ?? new TextureStyle({ scaleMode: 'linear', addressMode: 'clamp-to-edge' }); } }
    this.fx = new BindGroup(entries); const text = `${it.body}\n${it.wgsl ? 'return RESULT;' : 'fragColor = RESULT;'}`;
    this.bit3d = { name: `island_${name}`, attributes: { aPosition: 'float32x2' }, bindings: { fx }, [lang]: it.wgsl ? { header, fragment: { main: text } } : { fragment: { header, main: text } } };
  }
  setup(b) { for (const n of this.it.pictures) if (n !== 'Sun' && !this.from[n].source) b.sample(this.from[n], { group: this.fx, slot: `t${n}` }); if (this.to) b.writeColor(this.to); else b.writeColor(b.defaultColor); }
  render(session) {
    if (!this.shader) { this.shader = session.renderer.material3d.compileViewShader([this.bit3d], template); this.state = Object.assign(new State(), { depthTest: false, depthMask: false, culling: false, blend: false }); }
    const { uniforms } = this.uniforms; uniforms.uTarget[0] = session.activeViewport.width; uniforms.uTarget[1] = session.activeViewport.height;
    for (const n of this.scaled) { const { frame, source } = session.view3d._graph.getTexture(this.from[n], session); uniforms[`s${n}`][0] = frame.width / source.pixelWidth; uniforms[`s${n}`][1] = frame.height / source.pixelHeight; }
    for (const [n, { node, size }] of Object.entries(this.it.fields)) { if (size) node.array.forEach((v, i) => v.toArray(uniforms[n], i * 4)); else { const v = flat(node.value); if (typeof v === 'number') uniforms[n] = v; else uniforms[n].set(v); } } this.uniforms.update();
    this.shader.groups[0] = session.globalBindGroup; this.shader.groups[1] = P3.getCameraData(session.view3d.camera).bindGroup; this.shader.groups[2] = this.fx;
    session.renderer.encoder.draw({ geometry: P3.fullscreenTriangleGeometry(), shader: this.shader, state: this.state });
  }
}
