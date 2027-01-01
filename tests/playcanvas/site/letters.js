// The letters behind the island, as PlayCanvas draws them: what letters.js of the page does with three.js.
import { BLEND_NONE, BLEND_NORMAL, CULLFACE_NONE, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, ShaderMaterial, Texture } from 'playcanvas';

const LETTERS = `
  if (WORD.r < 0.3) { discard; }
  LET edge = clamp((WORD.r - 0.3) / 0.6, 0.0, 1.0); LET high = clamp(((1.0 - vAt.y) - 0.1) / 0.5, 0.0, 1.0);
  RESULT = VEC4(mix(AIR.rgb, TINT.rgb, edge * edge * (3.0 - 2.0 * edge) * mix(0.72, 1.0, high * high * (3.0 - 2.0 * high))), AIR.a);`;
const AROUND = `
  RESULT = VEC4(mix(AIR.rgb, TINT.rgb, 0.75), WORD.g * 0.42 * AIR.a);`;
const words = (body, all) => Object.entries(all).reduce((text, [from, to]) => text.replaceAll(from, to), body);
const codeOf = (body) => ({
  vertexWGSL: 'attribute corner: vec3f; attribute uv: vec2f; uniform matrix_model: mat4x4f; uniform matrix_viewProjection: mat4x4f; varying vAt: vec2f;\n@vertex fn vertexMain(input: VertexInput) -> VertexOutput { var output: VertexOutput; output.position = uniform.matrix_viewProjection * uniform.matrix_model * vec4f(input.corner, 1.0); output.vAt = input.uv; return output; }'.replaceAll('; ', ';\n'),
  fragmentWGSL: `varying vAt: vec2f;\nuniform air: vec4f;\nuniform tint: vec4f;\nvar word: texture_2d<f32>;\nvar wordSampler: sampler;\n@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {\n  var output: FragmentOutput; let letter = textureSample(word, wordSampler, input.vAt);${words(body, { WORD: 'letter', LET: 'let', vAt: 'input.vAt', AIR: 'uniform.air', TINT: 'uniform.tint', VEC4: 'vec4f', RESULT: 'output.color' })}\n  return output;\n}`,
  vertexGLSL: 'attribute vec3 corner; attribute vec2 uv; uniform mat4 matrix_model; uniform mat4 matrix_viewProjection; varying vec2 vAt; void main() { gl_Position = matrix_viewProjection * matrix_model * vec4(corner, 1.0); vAt = uv; }',
  fragmentGLSL: `varying vec2 vAt; uniform vec4 air; uniform vec4 tint; uniform sampler2D word; void main() { vec4 letter = texture2D(word, vAt);${words(body, { WORD: 'letter', LET: 'float', AIR: 'air', TINT: 'tint', VEC4: 'vec4', RESULT: 'gl_FragColor' })} }`,
});

export function createLetters({ app, add }, { canvas, atmosphere }) {
  const device = app.graphicsDevice, group = new Entity('letters'); let map = null; app.root.addChild(group);
  const make = (name, body, blendType, depthWrite, z) => {
    const mesh = new Mesh(device); mesh.setPositions([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]); mesh.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0]); mesh.setIndices([0, 1, 2, 0, 2, 3]); mesh.update();
    const material = Object.assign(new ShaderMaterial({ uniqueName: name, attributes: { corner: SEMANTIC_POSITION, uv: SEMANTIC_TEXCOORD0 }, ...codeOf(body) }), { blendType, cull: CULLFACE_NONE, depthWrite }); material.update();
    const own = new Entity(name), instance = new MeshInstance(mesh, material); instance.cull = false; own.addComponent('render', { meshInstances: [instance], castShadows: false }); own.setLocalPosition(0, 0, z); own.enabled = false; group.addChild(own); add(own); return { own, material, instance };
  };
  // Letters that are whole are drawn with what is solid, so that the sea can mirror them. On their way in or out they are blended.
  // The air around them lies over the mountains but under the sea, so it goes with what is solid too, although it is blended.
  const around = make('letters around', AROUND, BLEND_NORMAL, false, -1), whole = make('letters whole', LETTERS, BLEND_NONE, true, 0), fading = make('letters fading', LETTERS, BLEND_NORMAL, true, 0), all = [around, whole, fading]; around.instance.transparent = false;
  return {
    renew() {
      const old = map; map = new Texture(device, { name: 'name', width: canvas.width, height: canvas.height, format: PIXELFORMAT_RGBA8, mipmaps: true, anisotropy: 8 }); map.setSource(canvas);
      for (const { material } of all) material.setParameter('word', map); old?.destroy();
    },
    hide() { for (const { own } of all) own.enabled = false; },
    place({ x, y, z, turn, width, height, shown, tint }) {
      const { horizon: h, top } = atmosphere;
      for (const one of all) { const { material } = one, c = one === around ? top : tint; material.setParameter('air', [h.r, h.g, h.b, shown]); material.setParameter('tint', [c.r, c.g, c.b, 1]); }
      group.setPosition(x, y, z); group.setEulerAngles(0, (turn * 180) / Math.PI, 0); group.setLocalScale(width, height, 1); around.own.enabled = true; whole.own.enabled = shown > 0.995; fading.own.enabled = !whole.own.enabled;
    },
  };
}
