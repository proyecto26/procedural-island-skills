// The light from all around as a cube texture of PixiJS. Its colours are drawn by the graphics card and read back as whole bytes: three for
// each number, as pictures of 8 bits are all that every device can give back.
import { BufferImageSource, CubeTexture, Geometry, Mesh, RenderTexture, Shader, UniformGroup } from 'pixi.js';

const FACES = { right: [[1, 0, 0], [0, 1, 0]], left: [[-1, 0, 0], [0, 1, 0]], top: [[0, 1, 0], [0, 0, -1]], bottom: [[0, -1, 0], [0, 0, 1]], front: [[0, 0, 1], [0, 1, 0]], back: [[0, 0, -1], [0, 1, 0]] };
const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x], MOST = 64;
const half = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return (v) => { f[0] = v; const x = u[0], e = ((x >> 23) & 255) - 112; return v <= 0 ? 0 : e <= 0 ? Math.round(v * 16777216) : e > 30 ? 31743 : Math.min(31743, (e << 10) + Math.round((x & 0x7fffff) / 8192)); }; })();

/** `it` is a pass whose RESULT is the colour along PLACE. `ground(down)` gives the colour below the horizon, and `strength` multiplies everything. */
export function createCube(renderer, it, texture, { ground, strength, size = 64 }) {
  const faces = Object.values(FACES), wgsl = it.wgsl, W = size * 6, H = size * 3, structure = {}, values = [];
  for (const [n, { type, node }] of Object.entries(it.fields)) { const v = node.value; structure[n] = { type, value: typeof v === 'number' ? v : new Float32Array(Array.isArray(v) ? v : v.toArray()) }; values.push(wgsl ? `${n}: ${type},` : `uniform ${{ f32: 'float', i32: 'int' }[type] ?? type.replace('<f32>', '')} ${n};`); }
  const lines = it.body.split('\n'), at = lines.findIndex((l) => /^\s/.test(l) && l.trim()); lines.splice(at, 0, 'PLACE = way;');
  const v3 = wgsl ? 'vec3<f32>' : 'vec3', list = (k) => faces.map(([look, up]) => `${v3}(${(k === 0 ? look : k === 1 ? up : cross(look, up)).map((v) => v.toFixed(1))})`), tables = ['LOOK', 'UP', 'SIDE'].map((n, k) => (wgsl ? `const ${n} = array<vec3<f32>, 6>(${list(k)});` : `const vec3 ${n}[6] = vec3[6](${list(k)});`)).join('\n');
  const see = it.pictures.map((n) => (wgsl ? `@group(0) @binding(BIND) var t${n}: texture_2d<f32>;\n@group(0) @binding(BIND) var t${n}Sampler: sampler;\nfn see${n}(uv: vec2<f32>) -> vec4<f32> { return textureSampleLevel(t${n}, t${n}Sampler, uv, 0.0); }` : `uniform sampler2D t${n};\nvec4 see${n}(vec2 uv) { return textureLod(t${n}, uv, 0.0); }`)).join('\n');
  const bytes = (f) => `let4 e = floor(clamp(c / ${MOST}.0, 0.0, 0.999999) * 16777215.0); let4 r = floor(e / 65536.0); let4 g = floor((e - r * 65536.0) / 256.0);`.replaceAll('let4', wgsl ? 'let' : 'float') + (wgsl ? 'return vec4<f32>(vec3<f32>(r, g, e - r * 65536.0 - g * 256.0) / 255.0, 1.0);' : `${f} = vec4(vec3(r, g, e - r * 65536.0 - g * 256.0) / 255.0, 1.0);`);
  let bind = 1; const S = `${size}.0`, both = wgsl ? { gpu: { vertex: { entryPoint: 'vert', source: null }, fragment: { entryPoint: 'frag', source: null } } } : { gl: {
    vertex: '#version 300 es\nin vec2 aPosition;\nvoid main() { gl_Position = vec4(aPosition, 0.0, 1.0); }',
    fragment: `#version 300 es\nprecision highp float;\nprecision highp int;\n${values.join('\n')}\n${see}\n${tables}\n${it.code}\nvec3 along(vec3 way) {\n${lines.join('\n')}\nreturn RESULT.xyz;\n}\nout vec4 fragColor;\nvoid main() { int f = int(gl_FragCoord.x / ${S}), k = int(gl_FragCoord.y / ${S}); vec2 q = mod(gl_FragCoord.xy, ${S}) / ${S} * 2.0 - 1.0; float c = along(normalize(LOOK[f] - SIDE[f] * q.x - UP[f] * q.y))[k]; ${bytes('fragColor')} }` } };
  if (wgsl) both.gpu.vertex.source = both.gpu.fragment.source = `struct Fx { ${values.join(' ')} }\n@group(0) @binding(0) var<uniform> fx: Fx;\n${see.replace(/BIND/g, () => bind++)}\n${tables}\n${it.code}\nfn along(way: vec3<f32>) -> vec3<f32> {\n${lines.join('\n')}\nreturn RESULT.xyz;\n}
@vertex fn vert(@location(0) aPosition: vec2<f32>) -> @builtin(position) vec4<f32> { return vec4<f32>(aPosition, 0.0, 1.0); }
@fragment fn frag(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> { var look = LOOK; var up = UP; var side = SIDE; let f = i32(at.x / ${S}); let k = i32(at.y / ${S}); let q = (at.xy % vec2<f32>(${S})) / ${S} * 2.0 - 1.0; let c = along(normalize(look[f] - side[f] * q.x - up[f] * q.y))[k]; ${bytes()} }`;
  const fx = new UniformGroup(structure), resources = { fx }; for (const n of it.pictures) { resources[`t${n}`] = texture(n).source; if (wgsl) resources[`t${n}Sampler`] = texture(n).source.style; }
  const shader = Shader.from({ ...both, resources }), geometry = new Geometry({ attributes: { aPosition: [-1, -1, 3, -1, -1, 3] } }), mesh = new Mesh({ geometry, shader }), target = RenderTexture.create({ width: W, height: H, resolution: 1 });
  renderer.render({ container: mesh, target }); const { pixels } = renderer.texture.getPixels(target), sources = {};
  Object.keys(FACES).forEach((name, f) => {
    const face = new Uint16Array(size * size * 4), [look, up] = FACES[name], side = cross(look, up);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const a = ((x + 0.5) / size) * 2 - 1, b = ((y + 0.5) / size) * 2 - 1, [dx, dy, dz] = look.map((v, i) => v - side[i] * a - up[i] * b), down = -dy / Math.hypot(dx, dy, dz), low = down > 0 && ground(down), to = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) { const i = ((k * size + y) * W + f * size + x) * 4; face[to + k] = half(strength * (low ? low[k] : ((pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2]) / 16777215) * MOST)); } face[to + 3] = 15360;
    }
    sources[name] = new BufferImageSource({ resource: face, format: 'rgba16float', width: size, height: size, alphaMode: 'no-premultiply-alpha' });
  });
  // A mesh leaves all that it was given, and PixiJS never frees the numbers of a shader by itself.
  mesh.destroy(); shader.destroy(); geometry.destroy(true); fx.buffer?.destroy(); target.destroy(true); return CubeTexture.from({ faces: sources, label: 'surroundings' });
}
