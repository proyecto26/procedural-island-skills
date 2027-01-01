// Shapes of the engine as buffers of Babylon.js, and meshes that draw a part of one. Hundreds of meshes of the engine share their corners, so the buffers are shared too.
import { Buffer, VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Geometry } from '@babylonjs/core/Meshes/geometry.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import { createStore } from '@ports/keep.js';
import { numbering } from '@ports/objects.js';

const KINDS = { position: 'position', normal: 'normal', uv: 'uv', color: 'color', skinIndex: 'matricesIndices', skinWeight: 'matricesWeights' };
/** What Babylon.js calls a number of a corner. */
export const attributeOf = (name) => KINDS[name] ?? `a${name[0].toUpperCase()}${name.slice(1)}`;

/** Colours with an alpha, as Babylon.js wants them. */
function withAlpha(array, corners) {
  const to = new Float32Array(corners * 4).fill(1);
  for (let i = 0; i < corners; i++) for (let c = 0; c < 3; c++) to[i * 4 + c] = array[i * 3 + c];
  return to;
}

export function createShapes(scene) {
  const engine = scene.getEngine(), numberOf = numbering(), free = ({ buffers, index }) => { for (const { buffer, shared } of Object.values(buffers)) if (!shared) buffer.dispose(); engine._releaseBuffer(index); }, store = createStore(free); let meshes = 0;
  function make(geometry, own) {
    const corners = geometry.attributes.position.count, buffers = {}, index = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: corners }, (_, i) => i);
    for (const [name, { array, itemSize }] of own) {
      const wide = name === 'color' && itemSize === 3, size = wide ? 4 : itemSize, data = wide ? withAlpha(array, corners) : array instanceof Float32Array ? array : Float32Array.from(array);
      buffers[attributeOf(name)] = { buffer: new Buffer(engine, data, false, size), size };
    }
    // Once more under a name of our own, as Babylon.js only hands over `uv` to materials with a texture.
    if (buffers.uv) buffers.aUv = { ...buffers.uv, shared: true };
    return { corners, count: index.length, buffers, index: engine.createIndexBuffer(index, false, 'island') };
  }
  const cornersOf = ({ buffers }) => Object.entries(buffers).map(([kind, { buffer, size }]) => new VertexBuffer(engine, buffer, kind, { updatable: false, stride: size, size, type: VertexBuffer.FLOAT }));
  return {
    ...store, numberOf,
    of(geometry) {
      const own = Object.entries(geometry.attributes).filter(([, a]) => !a.isInstancedBufferAttribute), key = `${own.map(([n, a]) => `${n}${numberOf(a)}`)}:${geometry.index ? numberOf(geometry.index) : ''}`;
      return store.of(key, () => make(geometry, own));
    },
    /** A mesh that draws the part `[from, count]` of a shape, which it does not own. */
    mesh(name, shape, material, [from, count]) {
      const mesh = new Mesh(name, scene), geometry = new Geometry(`${name} ${++meshes}`, scene);
      try {
        for (const buffer of cornersOf(shape)) geometry.setVerticesBuffer(buffer, shape.corners);
        shape.index.references++; geometry.setIndexBuffer(shape.index, shape.corners, shape.count, true);
        mesh.doNotSyncBoundingInfo = true; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; geometry.applyToMesh(mesh); mesh.releaseSubMeshes();
        new SubMesh(0, 0, shape.corners, from, Math.min(count, shape.count - from), mesh, mesh, false); mesh.material = material; mesh.island = true; return mesh;
      } catch (error) { mesh.dispose(true, false); geometry.dispose(); throw error; }
    },
    /** Has a mesh draw another part of its shape. */
    part({ subMeshes: [part] }, [from, count], shape) { part.indexStart = from; part.indexCount = Math.min(count, shape.count - from); },
    /** Gives a mesh another shape in the place of its own, as plants have when one comes nearer. Its copies and its program stay, which `setVerticesBuffer` would not see to. */
    reshape({ geometry, subMeshes: [part] }, shape) {
      const { _vertexBuffers: kinds } = geometry; for (const buffer of cornersOf(shape)) { const kind = buffer.getKind(); kinds[kind]?.dispose(); kinds[kind] = buffer; }
      shape.index.references++; engine._releaseBuffer(geometry._indexBuffer); geometry._indexBuffer = shape.index;
      geometry._totalVertices = part.verticesCount = shape.corners; geometry._totalIndices = shape.count; geometry._invalidateVertexBuffers(); geometry._disposeVertexArrayObjects();
    },
  };
}
