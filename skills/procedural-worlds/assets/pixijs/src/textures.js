// Pictures of the engine as textures of PixiJS. Those of a world go with it.
import * as THREE from 'three/webgpu';
import { BufferImageSource, CompressedSource, Texture } from 'pixi.js';
import { createStore } from '@ports/keep.js';

/** Colours multiplied by their alpha, as PixiJS keeps them. */
function multiplied(from) {
  const to = from.slice(); for (let i = 0; i < to.length; i += 4) for (let c = 0; c < 3; c++) to[i + c] = (to[i + c] * to[i + 3]) / 255; return to;
}

export function createTextures(renderer) {
  const store = createStore((texture) => texture.destroy(true));
  function make(map) {
    const { width, height, data } = map.image, levels = map.mipmaps?.length > 1 ? map.mipmaps : null, half = data instanceof Uint16Array;
    // Leaves bring their own smaller versions: averaged ones would let the sun through far crowns and their shadows. Their colours stay as they are and the graphics card makes them linear
    // before it blends texels, as in three.js; `leafTint` in materials.js reads them.
    const srgb = Boolean(levels) && map.colorSpace === THREE.SRGBColorSpace, asIs = half || srgb, ready = (from) => (asIs ? from : multiplied(from));
    const look = {
      width, height, format: half ? 'rgba16float' : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', alphaMode: asIs ? 'no-premultiply-alpha' : 'premultiplied-alpha',
      scaleMode: 'linear', mipmapFilter: 'linear', addressMode: map.wrapS === THREE.RepeatWrapping ? 'repeat' : 'clamp-to-edge', maxAnisotropy: levels ? map.anisotropy : 8,
    };
    const source = levels ? new CompressedSource({ ...look, resource: levels.map((level) => ready(level.data)) }) : new BufferImageSource({ ...look, resource: ready(data), autoGenerateMipmaps: true }), texture = new Texture({ source });
    // Sent at once: its smaller sizes are drawn and submitted, and that must not happen while a picture is being drawn (see careful.js).
    renderer.texture.initSource(source); return texture;
  }
  return { ...store, of: (map) => store.of(map, () => make(map)) };
}
