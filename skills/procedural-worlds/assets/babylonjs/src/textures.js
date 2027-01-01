// Pictures of the engine as textures of Babylon.js. Those of a world go with it.
import * as THREE from 'three/webgpu';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { createStore } from '@ports/keep.js';
import { HALF, RGBA } from './picture.js';

export function createTextures(scene) {
  const engine = scene.getEngine(), store = createStore((texture) => texture.dispose());
  function make(map) {
    // Leaves bring their own smaller sizes.
    const { width, height, data } = map.image, levels = map.mipmaps?.length > 1 ? map.mipmaps : null, type = data instanceof Uint16Array ? HALF : 0, srgb = map.colorSpace === THREE.SRGBColorSpace;
    const texture = new RawTexture(levels ? null : data, width, height, RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE, type, 0, srgb, false, levels?.length);
    // With WebGL `updateMipLevel` writes every level at the size of the first, and the browser turns it down.
    levels?.forEach((level, i) => {
      if (engine.isWebGPU || !i) texture.updateMipLevel(level.data, i); else engine._uploadArrayBufferViewToTexture(texture.getInternalTexture(), level.data, 0, i);
    });
    texture.name = map.name || 'island'; texture.gammaSpace = false; texture.hasAlpha = Boolean(levels); texture.anisotropicFilteringLevel = levels ? map.anisotropy : 8;
    texture.wrapU = texture.wrapV = map.wrapS === THREE.RepeatWrapping ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
    return texture;
  }
  return { ...store, of: (map) => store.of(map, () => make(map)) };
}
