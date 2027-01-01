// Turns a pass of the engine, which is written in TSL, into the code that IslandPass of passes.js draws with.
import * as THREE from 'three/webgpu';
import { Fn, property, vec4 } from 'three/tsl';
import { details } from '@engine/render/detail.js';

const RESULT = property('vec4', 'RESULT'), TYPES = { float: 'f32', int: 'i32', vec2: 'vec2<f32>', vec3: 'vec3<f32>', color: 'vec3<f32>', vec4: 'vec4<f32>', mat4: 'mat4x4<f32>' };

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
