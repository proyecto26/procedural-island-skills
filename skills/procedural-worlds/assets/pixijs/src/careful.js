// Where PixiJS 3D 0.2.1 has to be kept from something. Both reach into it, so with another version they step aside.
import { isWebKit } from 'pixi.js';

/**
 * Safari 27 loses the graphics card, now and then, when something is submitted while another command buffer has a pass that was not (github.com/pixijs/pixijs/issues/12344; WebKit has
 * mended it for Safari 28). PixiJS 3D does just that in every picture when the graphics card leaves out what is out of sight, so there the processor does it. submits.mjs counts such submits.
 */
export const CAREFUL = isWebKit({ from: '27', before: '28' }) || globalThis.CAREFUL === true;

/** PixiJS also draws the smaller sizes of a texture that it has just made and that is still empty, in the middle of a picture. They are drawn again once it is filled. */
export function noEmptySizes({ texture }) {
  if (Object.hasOwn(texture, 'initSource')) return; const start = texture.initSource, sizes = texture.onUpdateMipmaps; let empty = false;
  texture.initSource = function (source) { const before = empty; empty = !source.resource; try { return start.call(this, source); } finally { empty = before; } };
  texture.onUpdateMipmaps = function (...a) { if (!empty) sizes.apply(this, a); };
}

/**
 * Keeps a light that is only there for its shadow map away from every surface. PixiJS 3D works out each light that reaches a place, with nine looks at its shadow, also when it has no
 * strength: that made the ground, leaves and walls cost twice as much. It sorts lights by the part of the picture that they reach, so this one is handed over as a speck behind the eye.
 * `eye` and `along` are where that is and where it looks.
 */
export function onlyShadow(view3d, light, eye, along) {
  const list = view3d._lightDataList, add = list?.add; if (typeof add !== 'function' || !(list.data instanceof Float32Array)) return;
  list.add = function (it) {
    const o = this.count * 16; add.call(this, it); if (it !== light) return; const { data } = this;
    data[o] = eye.x - along.x * 10; data[o + 1] = eye.y - along.y * 10; data[o + 2] = eye.z - along.z * 10; data[o + 3] = 1; data[o + 7] = 1e-12;
  };
}
