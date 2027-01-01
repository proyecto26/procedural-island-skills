// Shapes of the engine as geometries of PixiJS 3D.
import * as THREE from 'three/webgpu';
import { Buffer, BufferUsage } from 'pixi.js';
import { Box, Geometry3D, Vector3 } from '@pixi/3d';
import { createStore } from '@ports/keep.js';
import { numbering } from '@ports/objects.js';

const AFAR = 1e3, WORDS = { position: 'aPosition', normal: 'aNormal', uv: 'aUV', color: 'aColor', skinIndex: 'aJoints', skinWeight: 'aWeights' };
/** What PixiJS 3D calls a number of a corner. */
export const attributeOf = (name) => WORDS[name] ?? `a${name[0].toUpperCase()}${name.slice(1)}`;
export const everywhere = () => new Box(new Vector3(-AFAR, -AFAR, -AFAR), new Vector3(AFAR, AFAR, AFAR));
/** For shapes whose corners end up somewhere else than they say. PixiJS leaves out what is not in sight by the sphere, which it works out from the box only once. */
export const endless = (geometry) => { geometry.bounds3D = everywhere(); geometry.boundsSphere.setFromBox(geometry.bounds3D); return geometry; };
/** Numbers for the corners of a shape, `size` for each. */
export const numbersOf = (data, size) => ({ buffer: new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), format: size === 1 ? 'float32' : `float32x${size}`, stride: size * 4, offset: 0 });

// PixiJS 3D keeps all shapes whose corners carry the same numbers in one buffer. With WebGL some phones, such as those with a Mali chip, set aside room for that whole buffer for every copy:
// grass, with 60 000 of them, shared one with the rocks, took 4.7 GB, and Android closed Chrome. With a number more, which nobody reads, shapes with few corners, which have the most
// copies, get small buffers of their own.
const FEW = 200;

export function createShapes() {
  const store = createStore((geometry) => geometry.destroy(true)), numberOf = numbering();
  /** Only the corners that this part of the index needs. */
  function make({ index }, own, from, count) {
    const places = new Map(), indices = new Uint32Array(count), attributes = {};
    for (let i = 0; i < count; i++) { const corner = index ? index.array[from + i] : from + i; if (!places.has(corner)) places.set(corner, places.size); indices[i] = places.get(corner); }
    for (const [name, { array, itemSize }] of own) {
      // Colours get an alpha.
      const joints = name === 'skinIndex', size = name === 'color' ? 4 : itemSize, data = new (joints ? Uint8Array : Float32Array)(places.size * size);
      for (const [corner, place] of places) for (let c = 0; c < size; c++) data[place * size + c] = c < itemSize ? array[corner * itemSize + c] : 1;
      attributes[attributeOf(name)] = joints ? { ...numbersOf(data, size), format: 'uint8x4', stride: 4 } : numbersOf(data, size);
    }
    if (places.size < FEW) attributes.aFew = numbersOf(new Float32Array(places.size), 1);
    const box = new THREE.Box3().setFromArray(attributes.aPosition.buffer.data).expandByScalar(0.3);
    return new Geometry3D({ attributes, indices, bounds3D: new Box(new Vector3(...box.min), new Vector3(...box.max)) });
  }
  return {
    ...store,
    /** The part `range` of the index of a shape. Hundreds of meshes share their corners, so a shape is known by those. */
    of(geometry, range = [0, Infinity]) {
      const own = Object.entries(geometry.attributes).filter(([, a]) => !a.isInstancedBufferAttribute), [from] = range, count = Math.min(range[1], (geometry.index ?? geometry.attributes.position).count - from);
      const key = `${own.map(([n, a]) => `${n}${numberOf(a)}`)}:${geometry.index ? numberOf(geometry.index) : ''}:${from}:${count}`;
      return store.of(key, () => make(geometry, own, from, count));
    },
  };
}
