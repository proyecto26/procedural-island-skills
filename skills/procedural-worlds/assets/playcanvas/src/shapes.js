// Shapes of the engine as buffers of PlayCanvas, and mesh instances that draw a part of one. Hundreds of meshes of the engine share their corners, so the buffers are shared too.
import {
  BUFFER_STATIC, INDEXFORMAT_UINT32, IndexBuffer, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, SEMANTIC_BLENDINDICES, SEMANTIC_BLENDWEIGHT, SEMANTIC_COLOR, SEMANTIC_NORMAL, SEMANTIC_POSITION,
  SEMANTIC_TEXCOORD0, SEMANTIC_TEXCOORD1, SEMANTIC_TEXCOORD2, SEMANTIC_TEXCOORD3, SEMANTIC_TEXCOORD4, SEMANTIC_TEXCOORD5, TYPE_FLOAT32, VertexBuffer, VertexFormat,
} from 'playcanvas';
import { createStore } from '@ports/keep.js';
import { numbering } from '@ports/objects.js';

// PlayCanvas hands over the numbers of a corner by what they mean and knows no others, so those of the engine go where it would look for texture places. No shape has two of a group.
const MEANS = { position: SEMANTIC_POSITION, normal: SEMANTIC_NORMAL, color: SEMANTIC_COLOR, skinIndex: SEMANTIC_BLENDINDICES, skinWeight: SEMANTIC_BLENDWEIGHT };
const PLACES = [[SEMANTIC_TEXCOORD0, 'uv'], [SEMANTIC_TEXCOORD1, 'bevel', 'path', 'flow', 'paint', 'about', 'source'], [SEMANTIC_TEXCOORD2, 'stream', 'order', 'way'], [SEMANTIC_TEXCOORD3, 'look', 'tone'], [SEMANTIC_TEXCOORD4, 'sort'], [SEMANTIC_TEXCOORD5, 'tint']];
PLACES.forEach(([meaning, ...names]) => { for (const name of names) MEANS[name] = meaning; });
/** What a shader calls a number of a corner: `aBevel`, as the translated code has it, is `vertex_texCoord1`. */
export const attributeOf = (own) => { const name = own[1].toLowerCase() + own.slice(2), at = PLACES.findIndex((place) => place.includes(name)); if (at < 0) throw new Error(`PlayCanvas has no place for ${own}`); return `vertex_texCoord${at}`; };

/** Numbers of the engine side by side in one buffer: `own` is a list of names with `{ array, itemSize }`. */
export function interleaved(own, count, into = null) {
  const wide = own.reduce((n, [, a]) => n + a.itemSize, 0), to = into ?? new Float32Array(count * wide); let at = 0;
  for (const [, { array, itemSize }] of own) { for (let i = 0; i < count; i++) for (let c = 0; c < itemSize; c++) to[i * wide + at + c] = array[i * itemSize + c]; at += itemSize; }
  return to;
}
/** How such a buffer is read. */
export const formatOf = (device, own) => new VertexFormat(device, own.map(([name, { itemSize }]) => ({ semantic: MEANS[name], components: itemSize, type: TYPE_FLOAT32 })));

export function createShapes(device) {
  const numberOf = numbering(), store = createStore(({ corners, index }) => { corners.destroy(); index.destroy(); });
  function make(geometry, own) {
    const size = geometry.attributes.position.count, numbers = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: size }, (_, i) => i);
    return { corners: new VertexBuffer(device, formatOf(device, own), size, { data: interleaved(own, size).buffer }), index: new IndexBuffer(device, INDEXFORMAT_UINT32, numbers.length, BUFFER_STATIC, numbers.buffer), count: numbers.length };
  }
  /** Has a mesh draw the part `[from, count]` of a shape. */
  function part(mesh, [from, count], shape) { Object.assign(mesh.primitive[0], { base: from, count: Math.min(count, shape.count - from) }); }
  function reshape(mesh, shape) { mesh.vertexBuffer = shape.corners; mesh.indexBuffer[0] = shape.index; }
  return {
    ...store, numberOf,
    of(geometry) {
      const own = Object.entries(geometry.attributes).filter(([name, a]) => !a.isInstancedBufferAttribute && name in MEANS), key = `${own.map(([n, a]) => `${n}${numberOf(a)}`)}:${geometry.index ? numberOf(geometry.index) : ''}`;
      return store.of(key, () => make(geometry, own));
    },
    /** A mesh instance that draws a part of a shape, which it does not own. What is in sight is for `things.js` to say. */
    mesh(name, shape, material, range, node) {
      const mesh = new Mesh(device); reshape(mesh, shape); mesh.primitive[0] = { type: PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: 0, indexed: true }; part(mesh, range, shape);
      const instance = new MeshInstance(mesh, material, node); Object.assign(instance, { cull: false, name }); return instance;
    },
    /** Frees a mesh instance and leaves its shape, which others may have too. */
    free(instance) { const { mesh } = instance; mesh.vertexBuffer = null; mesh.indexBuffer.length = 0; instance.destroy(); },
    part: ({ mesh }, range, shape) => part(mesh, range, shape),
    /** Gives a mesh another shape in the place of its own, as plants have when one comes nearer. */
    reshape: ({ mesh }, shape) => reshape(mesh, shape),
  };
}
