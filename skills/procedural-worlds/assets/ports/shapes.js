// The shapes of the engine as buffers of a port, each made once. Hundreds of meshes share their corners, and so do shapes that join the same corners in another order, as the tiles of the ground do.
import { createStore, numbering } from './keep.js';

/**
 * `cornersOf(own, size)` makes the buffers for `size` corners, where `own` lists their numbers as [name, attribute], and `indexOf(numbers)` the one that joins them. `free` takes back what
 * `cornersOf` gave, and `freeIndex` what `indexOf` gave. `knows` leaves out the numbers that the engine of the port has no place for.
 */
export function createShapeStore({ cornersOf, indexOf, free, freeIndex, knows = () => true }) {
  const numberOf = numbering(), grids = createStore(free), shapes = createStore(({ index }) => freeIndex(index)), both = [shapes, grids];
  return {
    numberOf, count: shapes.count,
    /** What `cornersOf` gave for a shape, with its `index`, and `count`, how many numbers that has. */
    of({ attributes, index }) {
      const own = Object.entries(attributes).filter(([name, a]) => !a.isInstancedBufferAttribute && knows(name)), size = attributes.position.count, key = own.map(([name, a]) => `${name}${numberOf(a)}`).join();
      const grid = grids.of(key, () => cornersOf(own, size));
      return shapes.of(`${key}:${index ? numberOf(index) : ''}`, () => { const numbers = index ? Uint32Array.from(index.array) : Uint32Array.from({ length: size }, (_, i) => i); return { ...grid, index: indexOf(numbers), count: numbers.length }; });
    },
    begin() { for (const store of both) store.begin(); }, sweep() { for (const store of both) store.sweep(); }, dispose() { for (const store of both) store.dispose(); },
  };
}
