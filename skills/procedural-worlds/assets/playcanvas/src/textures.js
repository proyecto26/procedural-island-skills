// Pictures of the engine as textures of PlayCanvas. Those of a world go with it.
import * as THREE from 'three/webgpu';
import { ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA16F, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, Texture } from 'playcanvas';
import { createStore } from '@ports/keep.js';

export function createTextures(device) {
  const store = createStore((texture) => texture.destroy());
  function make(map) {
    // Leaves bring their own smaller sizes.
    const { width, height, data } = map.image, own = map.mipmaps?.length > 1 ? map.mipmaps.map((level) => level.data) : null, address = map.wrapS === THREE.RepeatWrapping ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE;
    return new Texture(device, {
      name: map.name || 'island', width, height, format: data instanceof Uint16Array ? PIXELFORMAT_RGBA16F : map.colorSpace === THREE.SRGBColorSpace ? PIXELFORMAT_SRGBA8 : PIXELFORMAT_RGBA8, mipmaps: true,
      levels: own ?? [data], minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, addressU: address, addressV: address, anisotropy: own ? map.anisotropy : 8, flipY: false,
    });
  }
  return { ...store, of: (map) => store.of(map, () => make(map)) };
}
