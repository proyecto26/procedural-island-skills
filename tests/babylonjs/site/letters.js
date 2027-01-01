// The letters behind the island, as Babylon.js draws them: what letters.js of the page does with three.js.
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';

const LETTERS = `
  if (word.r < 0.3) { discard; }
  let edge = clamp((word.r - 0.3) / 0.6, 0.0, 1.0); let high = clamp(((1.0 - UV.y) - 0.1) / 0.5, 0.0, 1.0);
  RESULT = VEC4(mix(AIR.rgb, TINT.rgb, edge * edge * (3.0 - 2.0 * edge) * mix(0.72, 1.0, high * high * (3.0 - 2.0 * high))), AIR.a);`;
const AROUND = `
  RESULT = VEC4(mix(AIR.rgb, TINT.rgb, 0.75), word.g * 0.42 * AIR.a);`;
const wgsl = (body) => ({
  vertexSource: 'attribute position: vec3<f32>; attribute uv: vec2<f32>; uniform worldViewProjection: mat4x4<f32>; varying vAt: vec2<f32>;\n@vertex fn main(input: VertexInputs) -> FragmentInputs { vertexOutputs.position = uniforms.worldViewProjection * vec4f(vertexInputs.position, 1.0); vertexOutputs.vAt = vertexInputs.uv; }',
  fragmentSource: `varying vAt: vec2<f32>; uniform air: vec4<f32>; uniform tint: vec4<f32>; var wordSampler: sampler; var word: texture_2d<f32>;\n@fragment fn main(input: FragmentInputs) -> FragmentOutputs { let word = textureSample(word, wordSampler, fragmentInputs.vAt); ${body.replaceAll('UV', 'fragmentInputs.vAt').replaceAll('AIR', 'uniforms.air').replaceAll('TINT', 'uniforms.tint').replaceAll('VEC4', 'vec4f').replace('RESULT', 'fragmentOutputs.color')} }`,
});
const glsl = (body) => ({
  vertexSource: 'precision highp float; attribute vec3 position; attribute vec2 uv; uniform mat4 worldViewProjection; varying vec2 vAt; void main() { gl_Position = worldViewProjection * vec4(position, 1.0); vAt = uv; }',
  fragmentSource: `precision highp float; varying vec2 vAt; uniform vec4 air, tint; uniform sampler2D word; void main() { vec4 letter = texture2D(word, vAt); ${body.replaceAll('word', 'letter').replaceAll('let ', 'float ').replaceAll('UV', 'vAt').replaceAll('AIR', 'air').replaceAll('TINT', 'tint').replaceAll('VEC4', 'vec4').replace('RESULT', 'gl_FragColor')} }`,
});

export function createLetters({ scene, add }, { canvas, atmosphere }) {
  const isWgsl = scene.getEngine().isWebGPU, air = new Color4(), tone = new Color4(); let map = null;
  const shape = Object.assign(new VertexData(), { positions: [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], uvs: [0, 1, 1, 1, 1, 0, 0, 0], indices: [0, 1, 2, 0, 2, 3] });
  const make = (name, body, alphaIndex) => {
    const material = new ShaderMaterial(name, scene, isWgsl ? wgsl(body) : glsl(body), { attributes: ['position', 'uv'], uniforms: ['worldViewProjection', 'air', 'tint'], samplers: ['word'], needAlphaBlending: true, shaderLanguage: isWgsl ? ShaderLanguage.WGSL : ShaderLanguage.GLSL });
    const mesh = new Mesh(name, scene); shape.applyToMesh(mesh); material.backFaceCulling = false; Object.assign(mesh, { material, alphaIndex, alwaysSelectAsActiveMesh: true, isPickable: false, metadata: { castsShadow: false } }); mesh.setEnabled(false); add(mesh); return mesh;
  };
  const around = make('letters around', AROUND, 4), letters = make('letters', LETTERS, 5), all = [around, letters]; around.material.disableDepthWrite = true; letters.material.forceDepthWrite = true;
  return {
    renew() {
      const old = map; map = new DynamicTexture('name', { width: canvas.width, height: canvas.height }, { scene, generateMipMaps: true }); map.getContext().drawImage(canvas, 0, 0); map.update(false); map.anisotropicFilteringLevel = 8;
      for (const { material } of all) material.setTexture('word', map); old?.dispose();
    },
    hide() { for (const mesh of all) mesh.setEnabled(false); },
    place({ x, y, z, turn, width, height, shown, tint }) {
      const { horizon: h, top } = atmosphere; air.set(h.r, h.g, h.b, shown);
      for (const mesh of all) { const back = mesh === around ? 1 : 0, c = back ? top : tint; mesh.material.setColor4('air', air); mesh.material.setColor4('tint', tone.set(c.r, c.g, c.b, 1).clone()); mesh.position.set(x - Math.sin(turn) * back, y, z - Math.cos(turn) * back); mesh.rotation.y = turn; mesh.scaling.set(width, height, 1); mesh.setEnabled(true); }
    },
  };
}
