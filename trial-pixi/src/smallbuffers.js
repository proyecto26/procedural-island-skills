// PixiJS 3D 0.2.1 keeps the values of all materials in one large uniform buffer. With WebGL on a Mac the browser converts that buffer again for every draw, from the row in use to its end,
// which more than doubled the time of a frame. This gives every material a small buffer of its own. It reaches into the store of the renderer, so with another version it steps aside.
import { Buffer, BufferResource, BufferUsage } from 'pixi.js';

const done = new WeakSet();
/** Call it once a renderer exists. Answers whether it could. Does nothing with WebGPU. */
export function giveSmallBuffers(renderer) {
  const store = renderer.gl && renderer.material3d?.materialStoreBuffer; if (!store) return false; if (done.has(store)) return true;
  if (['uniformResource', 'update', 'remove', 'destroy', '_units'].some((n) => typeof store[n] !== 'function') || !Array.isArray(store._dirtyQueue) || !(store._alignment > 0)) return false;
  const own = new Map(), { update, remove, destroy } = store, free = (material) => { const it = own.get(material); if (!it) return; own.delete(material); if (material._uniformResource === it.resource) material._uniformResource = null; it.resource.destroy(false); it.buffer.destroy(); };
  store.uniformResource = (material) => {
    let it = own.get(material); if (it) return it.resource; const from = material.data._f32, size = store._units(material) * store._alignment, data = new Float32Array(size / 4); data.set(from);
    const buffer = new Buffer({ data, usage: BufferUsage.UNIFORM | BufferUsage.COPY_DST, label: 'MaterialRow' }); material._uniformResource?.destroy(false);
    it = { buffer, data, resource: new BufferResource({ buffer, offset: 0, size }) }; own.set(material, it); return (material._uniformResource = it.resource);
  };
  store.update = () => { const changed = store._dirtyQueue.slice(0, store._dirtyCount); update.call(store); for (const m of changed) { const it = m && m._uploadQueue === store && own.get(m); if (it) { it.data.set(m.data._f32); it.buffer.update(); } } };
  store.remove = (material) => { free(material); remove.call(store, material); };
  store.destroy = () => { for (const m of [...own.keys()]) free(m); destroy.call(store); };
  done.add(store); return true;
}
