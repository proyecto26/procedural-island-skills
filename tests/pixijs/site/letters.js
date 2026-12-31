// The letters behind the island, as PixiJS 3D draws them: what letters.js of the page does with three.js.
import { FlatMaterial, Geometry3D, Mesh3D } from '@pixi/3d';
import { Buffer, BufferUsage, CanvasSource, Texture } from 'pixi.js';

const WGSL = `
  let word = baseTex; let edge = clamp( ( word.r - 0.3 ) / 0.6, 0.0, 1.0 ); let high = clamp( ( ( 1.0 - input.vUV.y ) - 0.1 ) / 0.5, 0.0, 1.0 );`, GLSL = WGSL.replaceAll('let word', 'vec4 word').replaceAll('let ', 'float ').replaceAll('input.', '');
const LETTERS = `
  if ( word.r < 0.3 ) { discard; }
  albedo = mix( material.uAir.rgb, material.uTint.rgb, edge * edge * ( 3.0 - 2.0 * edge ) * mix( 0.72, 1.0, high * high * ( 3.0 - 2.0 * high ) ) ); alpha = material.uTint.a;`;
const AROUND = `
  albedo = mix( material.uAir.rgb, material.uTint.rgb, 0.75 ); alpha = word.g * 0.42 * material.uAir.a;`;
const bit = (name, code) => ({ name, bindings: { material: { uAir: 'vec4<f32>', uTint: 'vec4<f32>' } }, gpu: { fragment: { material: WGSL + code } }, gl: { fragment: { material: GLSL + code } } });

export function createLetters(stage, { canvas, atmosphere }) {
  const picture = () => new Texture({ source: new CanvasSource({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8, alphaMode: 'no-premultiply-alpha' }) });
  let map = picture();
  // The edges fade into the colour of the air: see letters.js of the page. Letters that are whole are drawn with what is solid, so that the sea can mirror them; on their way in or out they are blended.
  const list = (size, ...numbers) => ({ buffer: new Buffer({ data: new Float32Array(numbers), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), format: `float32x${size}`, stride: size * 4, offset: 0 });
  const shape = new Geometry3D({ attributes: { aPosition: list(3, -0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0), aNormal: list(3, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1), aUV: list(2, 0, 1, 1, 1, 1, 0, 0, 0) }, indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
  const make = (name, code, alphaMode, renderOrder) => { const material = new FlatMaterial({ baseColor: 0xffffff, baseColorTexture: map, alphaMode, extraBits: [bit(name, code)], label: name }), mesh = new Mesh3D({ geometry: shape, material, castShadow: false, receiveShadow: false, renderOrder }); stage.add(mesh); return mesh; };
  const around = make('letters_around', AROUND, 'blend', 4), whole = make('letters_whole', LETTERS, 'opaque', 0), fading = make('letters_fading', LETTERS, 'blend', 5), all = [around, whole, fading]; around.material.state.depthMask = false; fading.material.state.depthMask = true;
  const set = ({ material }, air, a, tint, b) => { const { uAir, uTint } = material.data; [air.r, air.g, air.b, a].forEach((v, i) => { uAir[i] = v; }); [tint.r, tint.g, tint.b, b].forEach((v, i) => { uTint[i] = v; }); material.update(); };
  return {
    renew() { const old = map; map = picture(); for (const { material } of all) material.textures.baseColor = map; old.destroy(true); },
    hide() { for (const mesh of all) mesh.visible = false; },
    place({ x, y, z, turn, width, height, shown, tint }) {
      const { horizon, top } = atmosphere; set(around, horizon, shown, top, 1); set(whole, horizon, 1, tint, 1); set(fading, horizon, 1, tint, shown);
      for (const mesh of all) { const back = mesh === around ? 1 : 0; mesh.position.set(x - Math.sin(turn) * back, y, z - Math.cos(turn) * back); mesh.quaternion.set(0, Math.sin(turn / 2), 0, Math.cos(turn / 2)); mesh.scale.set(width, height, 1); }
      around.visible = true; whole.visible = shown > 0.995; fading.visible = !whole.visible;
    },
  };
}
