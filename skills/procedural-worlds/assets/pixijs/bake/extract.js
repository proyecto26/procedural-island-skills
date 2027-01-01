// Turns a surface written in TSL into a ShaderBit of PixiJS 3D: only its shape and its look, no light, shadow, fog or tone mapping.
import * as THREE from 'three/webgpu';
import { diffuseColor, Fn, normalView, property, vec3, vec4, float } from 'three/tsl';
import { relief, rough, shine } from '@engine/render/material.js';
import { details, SHARED } from '@engine/render/detail.js';

const BASE = property('vec4', 'BASE'), OUT = property('vec3', 'OUTCOLOR'), OUTN = property('vec3', 'OUTNORMAL'), OUTA = property('float', 'OUTALPHA'), CUT = property('float', 'CUTHERE');

class Probe extends THREE.NodeMaterial {
  constructor(source) {
    super(); this.source = source; this.lights = false; this.fog = false; this.side = source.side; this.positionNode = source.userData?.shape ?? source.positionNode ?? null;
    this.fragmentNode = Fn((builder) => {
      Probe.builder = builder; relief.assign(0); rough.assign(source.roughness ?? 0.9); shine.assign(vec3(0));
      const whole = source.fragmentNode && vec4(source.fragmentNode).toVar(); if (whole) OUT.assign(whole.rgb);
      else { diffuseColor.assign(source.colorNode ? vec4(BASE.rgb.mul(source.colorNode), BASE.a) : BASE); if (source.key !== 'leaves') source.look?.(builder); OUT.assign(diffuseColor.rgb); }
      OUTA.assign(whole ? whole.a : diffuseColor.a);
      if (source.normalNode) OUTN.assign(source.normalNode); else OUTN.assign(normalView);
      CUT.assign(1); return vec4(OUT.add(OUTN).add(relief).add(rough).add(shine).mul(CUT), OUTA);
    })();
  }
  setupPosition(builder) { this.source.shape?.(builder); return super.setupPosition(builder); }
}

export const attributeName = (name) => `a${name[0].toUpperCase()}${name.slice(1)}`;
const literal = (value, wgsl) => {
  const n = (v) => { const s = String(Number(v.toPrecision(9))); return /[.e]/.test(s) ? s : `${s}.0`; }, f = wgsl ? '<f32>' : '';
  if (typeof value === 'boolean') return String(value); if (typeof value === 'number') return n(value);
  if (value?.isColor) return `vec3${f}( ${[value.r, value.g, value.b].map(n)} )`;
  if (value?.isVector2 || value?.isVector3 || value?.isVector4) { const a = value.toArray(); return `vec${a.length}${f}( ${a.map(n)} )`; }
  return null;
};

/** `live` maps nodes to names of fields that change; what is not in it is written into the code as it is now. */
export function extract(renderer, source, geometry, { live, copies = true, known = new Map() }) {
  const wgsl = Boolean(renderer.backend.isWebGPUBackend), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), probe = new Probe(source);
  const mesh = copies ? new THREE.InstancedMesh(geometry, probe, 2000) : new THREE.Mesh(geometry, probe); mesh.frustumCulled = false; if (copies) mesh.count = 1; scene.add(mesh); Probe.builder = null;
  const target = new THREE.RenderTarget(7, 5); renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null);
  const b = Probe.builder; if (!b?.fragmentShader) throw new Error(`no code for ${source.name}`);
  const pictures = {}, used = new Set(), fields = {};
  const f = wgsl ? '<f32>' : '', M4 = `mat4x4${f}`, unit = wgsl ? `mat4x4<f32>( 1.0,0.0,0.0,0.0, 0.0,1.0,0.0,0.0, 0.0,0.0,1.0,0.0, 0.0,0.0,0.0,1.0 )` : 'mat4( 1.0 )';
  const helpers = new Set(); let prepare = '';
  const TYPES = { float: 'f32', vec2: 'vec2<f32>', vec3: 'vec3<f32>', color: 'vec3<f32>', vec4: 'vec4<f32>' };
  const clean = (stage, text) => {
    for (const u of [...b.uniforms.vertex, ...b.uniforms.fragment]) {
      const word = new RegExp(`\\b(?:render\\.|object\\.)?${u.name}\\b`, 'g'); if (!word.test(text)) continue; word.lastIndex = 0;
      if (u.node?.isTextureNode || u.type?.includes?.('exture')) { const map = u.node.value, { detail, waves, heaps } = details(), name = map === detail ? 'Detail' : map === waves ? 'Waves' : map === heaps ? 'Heaps' : known.get(map) ?? 'Own'; if (name !== 'Behind') pictures[name] = map;
        text = wgsl ? text.replace(new RegExp(`textureSampleLevel\\( ${u.name}, ${u.name}_sampler, `, 'g'), `sample${name}Direct( `).replace(new RegExp(`, 0\\.0 \\)(?=[^\\n]*)`, 'g'), (m) => m).replace(new RegExp(`textureSample(Grad)?\\( ${u.name}, ${u.name}_sampler, `, 'g'), (_, g) => `sample${name}${g ?? ''}( `)
          : text.replace(new RegExp(`textureLod\\( ${u.name}, `, 'g'), `sample${name}Direct( `).replace(new RegExp(`texture(Grad)?\\( ${u.name}, `, 'g'), (_, g) => `sample${name}${g ?? ''}( `);
        continue; }
      if (u.type === 'uint') { text = text.replace(word, `${Number(u.node?.value ?? u.value)}u`); continue; }
      const field = live.get(u.node) ?? (u.name === 'cameraPosition' ? 'EYE' : null);
      if (field === 'EYE') text = text.replace(word, wgsl ? 'camera.uCameraPosition' : 'uCameraPosition');
      else if (field) { used.add(field); text = text.replace(word, `material.${field}`); }
      else if ((stage === 'fragment' || source.sighted) && u.name === 'cameraViewMatrix') text = text.replace(word, wgsl ? 'camera.uViewMatrix' : 'uViewMatrix');
      else if (stage === 'fragment' && u.name === 'cameraProjectionMatrix') text = text.replace(word, wgsl ? 'camera.uProjectionMatrix' : 'uprightProjection()');
      // The size of the picture. Not uFrameSize of PixiJS 3D: that one counts pixels of CSS, and a fine screen has more. The function comes with waterBehind in shade.js.
      else if (u.type === 'vec2' && u.node?.value?.x === 7 && u.node.value.y === 5) text = text.replace(word, 'pixelsBehind()');
      else if (u.node?.array || u.node?.isBufferNode) { const list = u.node.array ?? [], at = `${u.name}`; const words = list.map((_, i) => { const n = `list_${at}_${i}`.replace(/\W/g, '_'); fields[n] = { type: 'vec4<f32>', node: u.node, i }; return `material.${n}`; });  helpers.add(wgsl ? `var<private> LIST: array<vec4<f32>, ${list.length}>;` : `vec4 LIST[${list.length}];`); prepare = wgsl ? `LIST = array<vec4<f32>, ${list.length}>( ${words} );\n` : `${words.map((v, i) => `LIST[${i}] = ${v};`).join(' ')}\n`; text = text.replace(new RegExp(`\\b(?:object\\.)?${u.name}(?:\\.value)?`, 'g'), 'LIST'); }
      else if (/^camera\w*Matrix$/.test(u.name) || u.type === 'mat4') text = text.replace(word, unit);
      else if (u.type === 'mat3') text = text.replace(word, wgsl ? 'mat3x3<f32>( 1.0,0.0,0.0, 0.0,1.0,0.0, 0.0,0.0,1.0 )' : 'mat3( 1.0 )');
      else if (u.node?.isUniformNode && TYPES[u.type] && !/^(render|object|frame)$/.test(u.name) && u.node.groupNode?.name !== 'object') { const n = `u${u.node.id}`; fields[n] = { type: TYPES[u.type], node: u.node }; text = text.replace(word, `material.${n}`); }
      else { const v = literal(u.node?.value ?? u.value, wgsl); if (v === null) { console.warn(source.name, 'uniform?', u.name, u.type); continue; } text = text.replace(word, u.type === 'bool' || /bool/.test(text.slice(text.search(word) - 8, text.search(word))) ? String(v).startsWith('0') || v === 'false' ? (wgsl ? 'false' : 'false') : 'true' : v); }
    }
    // With WebGL PixiJS draws into a picture upside down. The engine counts rows from the top.
    if (!wgsl) text = text.replaceAll('( pixelsBehind().y - gl_FragCoord.xy.y )', '( rowOf( gl_FragCoord.y / pixelsBehind().y ) * pixelsBehind().y )');
    // A picture read in the vertex stage has no level of its own there; one read at a level ends with its number, which the getter of Pixi does not take.
    if (stage === 'vertex') text = text.replace(/\bsample([A-Z][a-z]+)\(/g, (m, n) => (n === 'Direct' ? m : `sample${n}Direct(`));
    for (let at = text.indexOf('Direct( '); at >= 0; at = text.indexOf('Direct( ', at + 1)) { let deep = 0, i = at + 6; do { if (text[i] === '(') deep++; if (text[i] === ')') deep--; i++; } while (deep); const inside = text.slice(at, i).replace(/, 0(?:\.0)? \)$/, ' )'); text = text.slice(0, at) + inside + text.slice(i); }
    return text;
  };
  const part = (shader, stage) => {
    const main = wgsl ? shader.search(/@(vertex|fragment)\s/) : shader.search(/void main\s*\(/), codes = shader.indexOf('// codes'), flow = shader.indexOf('// code\n', main) + 8, vars = shader.indexOf('// vars');
    const loose = wgsl ? [] : [...shader.slice(shader.indexOf('// varyings'), shader.indexOf('// attributes') > 0 ? shader.indexOf('// attributes') : vars).matchAll(/^(?:vec\d|float|mat\d|int|bool) \w+;/gm)].map((m) => m[0]);
    const list = shader.slice(vars + 7, codes < 0 ? main : codes).split('\n').map((l) => l.trim()).filter((l) => /;$/.test(l)).map((l) => l.replace('var<private>', 'var'));
    return { vars: [...loose, ...list].join('\n'), codes: codes < 0 ? '' : shader.slice(codes + 8, main), flow: shader.slice(flow) };
  };
  const v = part(b.vertexShader, 'vertex'), p = part(b.fragmentShader, 'fragment'), KNOWN = ['v_positionWorld', 'v_positionView', 'v_normalViewGeometry', 'v_positionViewDirection', 'vInstanceColor', 'v_normalWorldGeometry', 'v_modelViewProjection', 'builtinClipSpace'];
  // Varyings that the surface itself needs.
  const seen = new Set([...p.flow.matchAll(/\b(v[A-Z_]\w*|nodeVarying\d+)\b/g), ...p.codes.matchAll(/\b(v[A-Z_]\w*|nodeVarying\d+)\b/g)].map(([, n]) => n)), types = {};
  for (const m of b.vertexShader.matchAll(wgsl ? /@location\( \d+ \)(?: @interpolate\([^)]*\))? (v\w+|nodeVarying\d+) : ([\w<>]+)/g : /out (?:highp |flat )*(\w+) (\w+);/g)) { const [name, type] = wgsl ? [m[1], m[2]] : [m[2], m[1]]; if (!KNOWN.includes(name) && seen.has(name)) types[name] = wgsl ? type : { float: 'f32', vec2: 'vec2<f32>', vec3: 'vec3<f32>', vec4: 'vec4<f32>' }[type]; }
  const cutV = source.positionNode ? v.flow.search(/\n\s*\/\/ result/) : v.flow.search(copies ? /\n\s*positionLocal = \( mat4(?:x4<f32>)?\( nodeAttribute/ : /\n\s*(?:varyings\.)?v_(?:normalViewGeometry|normalWorldGeometry|positionWorld|positionView) = |\n\s*modelViewMatrix = |\n\s*\/\/ result/), before = v.flow.slice(0, cutV), after = v.flow.slice(cutV), late = Object.keys(types).filter((n) => !new RegExp(`\\b${n} =`).test(before)).map((n) => { const line = after.match(new RegExp(`(?:varyings\\.)?\\b${n} = [^\\n]*;`)); if (!line) throw new Error(`${source.name}: where does ${n} come from?`); return line[0]; });
  // What those lines need in turn, and is worked out only after the shape.
  const have = new Set(), bring = (line) => [...line.matchAll(/\bnode(?:Const|Var)\d+\b/g)].flatMap(([n]) => { if (have.has(n) || new RegExp(`\\b${n} =`).test(before)) return []; have.add(n); const found = after.match(new RegExp(`(?:(?:let|const|mat\\d|vec\\d|float) +)*\\b${n} = [^\\n]*;`)); return found ? [...bring(found[0].slice(found[0].indexOf('=') + 1)), found[0]] : []; });
  let shape = before + '\n' + late.flatMap((l) => [...bring(l), l]).join('\n');
  const outs = [...b.vertexShader.matchAll(wgsl ? /@location\( \d+ \)(?: @interpolate\([^)]*\))? (v\w+|nodeVarying\d+) :/g : /out (?:highp |flat )*\w+ (\w+);/g)].map((m) => m[1]).filter((n) => !types[n]);
  for (const n of outs) shape = shape.replace(new RegExp(`\\n\\s*(?:varyings\\.)?${n} = [^\\n]*;`, 'g'), '');
  const moved = Boolean(source.positionNode), one = (re) => { shape = shape.replace(re, ''); };
  if (moved) { one(/\n\s*(?:normalLocal|normalViewGeometry|modelViewMatrix|VERTEX_\w+) = [^\n]*;/g); }
  const attributes = {};
  const own = Object.entries(geometry.attributes).filter(([name, a]) => !['position', 'normal', 'uv', 'color'].includes(name) && (geometry.isInstancedBufferGeometry || !a.isInstancedBufferAttribute));
  const attribute = (text) => { for (const [name, a] of own) { const re = new RegExp(`(?<![.\\w])${name}\\b`, 'g'), word = attributeName(name); if (re.test(text)) { attributes[word] = ['float32', 'float32x2', 'float32x3', 'float32x4'][a.itemSize - 1]; text = text.replace(re, wgsl ? `input.${word}` : word); } } return text; };
  shape = shape.replace(new RegExp(`${wgsl ? 'mat4x4<f32>' : 'mat4'}\\( (?:nodeAttribute\\d+, ){3}nodeAttribute\\d+ \\)`, 'g'), 'modelMatrix').replace(/(?<![.\w])position\b(?!\.)/g, 'position.xyz').replace(/\bfloorY\b/g, 'instance.tint.w').replace(/varyings\.(\w+)/g, 'output.$1');
  shape = attribute(clean('vertex', shape)); if (moved) shape += wgsl ? '\nlet away = positionLocal - modelMatrix[3].xyz;\nposition = vec4<f32>( dot( away, modelMatrix[0].xyz ) / dot( modelMatrix[0].xyz, modelMatrix[0].xyz ), dot( away, modelMatrix[1].xyz ) / dot( modelMatrix[1].xyz, modelMatrix[1].xyz ), dot( away, modelMatrix[2].xyz ) / dot( modelMatrix[2].xyz, modelMatrix[2].xyz ), 1.0 );' : '\nvec3 away = positionLocal - modelMatrix[3].xyz;\nposition = vec4( dot( away, modelMatrix[0].xyz ) / dot( modelMatrix[0].xyz, modelMatrix[0].xyz ), dot( away, modelMatrix[1].xyz ) / dot( modelMatrix[1].xyz, modelMatrix[1].xyz ), dot( away, modelMatrix[2].xyz ) / dot( modelMatrix[2].xyz, modelMatrix[2].xyz ), 1.0 );';
  if (source.shape) shape += '\nposition = ' + (wgsl ? 'vec4<f32>( positionLocal, 1.0 );' : 'vec4( positionLocal, 1.0 );') + '\nnormal = normalLocal;';
  // Functions of the vertex stage get names of their own: both stages may use the same ones.
  let vertexCodes = clean('vertex', v.codes); for (const [, name] of vertexCodes.matchAll(wgsl ? /\bfn (\w+)\s*\(/g : /^\s*(?:float|vec\d|mat\d|int|bool) (\w+)\s*\(/gm)) { const re = new RegExp(`\\b${name}\\b`, 'g'); vertexCodes = vertexCodes.replace(re, `${name}_v`); shape = shape.replace(re, `${name}_v`); }
  if (/tsl_inverse/.test(vertexCodes) && !/_v\s*\(/.test(shape)) vertexCodes = '';
  const need = (vars, text) => { let list = vars.split('\n'); return list.filter((l) => { const name = wgsl ? l.match(/var (\w+)/)?.[1] : l.match(/(\w+)(?:\[[^\]]*\])?;$/)?.[1]; return name && new RegExp(`\\b${name}\\b`).test(text); }).join('\n'); };
  const varyIn = (text) => {
    text = text.replace(/\bv_positionWorld\b/g, wgsl ? 'input.vPosition' : 'vPosition').replace(/\bv_positionView\b/g, wgsl ? '( input.vPosition - camera.uCameraPosition )' : '( vPosition - uCameraPosition )').replace(/\bv_positionViewDirection\b/g, wgsl ? '( camera.uCameraPosition - input.vPosition )' : '( uCameraPosition - vPosition )').replace(/\bv_normal(View|World)Geometry\b/g, moved ? (wgsl ? 'input.vNormal' : 'vNormal') : 'normal').replace(/\bvInstanceColor\b/g, 'instance.tint.rgb');
    if (wgsl) for (const n of Object.keys(types)) text = text.replace(new RegExp(`(?<![.\\w])${n}\\b`, 'g'), `input.${n}`); return text;
  };
  const cut = p.flow.search(/\n\s*CUTHERE = /); let look = varyIn(clean('fragment', p.flow.slice(0, cut)));
  look = prepare + (source.wet ? 'SUNOPEN = SUNLIT;\n' : '') + `${!/\bBASE\b/.test(look) ? '' : wgsl ? 'BASE = vec4<f32>( albedo, alpha );' : 'BASE = vec4( albedo, alpha );'}\n${look}\n`.replace(/\bfragCoord\b/g, 'input.position').replace(/\b(?:isFront|gl_FrontFacing)\b/g, 'ISFRONT');
  const wrap = (vars, text) => `{\n${need(vars, text)}\n${text}\n}`;
  const end = (s) => look + s, codesP = clean('fragment', p.codes), names = Object.keys(pictures);
  const forward = wgsl ? '' : names.map((n) => `vec4 sample${n}( vec2 uv ); vec4 sample${n}Grad( vec2 uv, vec2 ddx, vec2 ddy ); vec4 sample${n}Direct( vec2 uv );`).join('\n');
  scene.clear(); probe.dispose(); target.dispose();
  return { name: source.name, types, attributes, pictures: names, early: names.filter((n) => shape.includes(`sample${n}Direct`)), maps: pictures, used: [...used], fields, vertex: shape.trim() && Object.keys(types).length + (source.shape || moved ? 1 : 0) ? wrap(v.vars, shape) : null, header: [...helpers].join('\n') + forward + codesP, vertexHeader: (wgsl ? '' : names.map((n) => `vec4 sample${n}Direct( vec2 uv );`).join('\n')) + vertexCodes, fragment: wrap(p.vars, end(`albedo = OUTCOLOR;\n${source.transparent ? 'alpha = OUTALPHA;\n' : ''}${source.fragmentNode ? '' : 'normal = normalize( OUTNORMAL );'}\nEXTRA`)) , raw: { vertex: b.vertexShader, fragment: b.fragmentShader } };
}
