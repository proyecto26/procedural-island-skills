import { expect, it } from 'vitest';
import { createShapeStore } from '../../ports/shapes.js';

it('frees corners that shapes share only when the last of them goes, and everything once', () => {
  const held = new Set(), made = (kind) => { const thing = { kind }; held.add(thing); return thing; }, free = (thing) => { expect(held.delete(thing)).toBe(true); };
  const store = createShapeStore({ cornersOf: () => ({ corners: made('corners') }), free: ({ corners }) => free(corners), indexOf: () => made('index'), freeIndex: free });
  const grid = { position: { count: 4 } }, [a, b, other] = [[0, 1, 2], [2, 1, 3], [0, 1, 2]].map((array, i) => ({ attributes: i < 2 ? grid : { position: { count: 3 } }, index: { array } }));
  const kinds = () => [...held].map(({ kind }) => kind).sort();
  const [first, second] = [a, b].map((shape) => store.of(shape)); expect(second.corners).toBe(first.corners); expect(second.index).not.toBe(first.index); expect(store.of(a)).toBe(first); expect(kinds()).toEqual(['corners', 'index', 'index']);
  // The next world has one of the two tiles and a shape of its own.
  store.begin(); store.of(b); store.of(other); store.sweep(); expect(held.has(first.corners)).toBe(true); expect(held.has(first.index)).toBe(false); expect(kinds()).toEqual(['corners', 'corners', 'index', 'index']);
  store.begin(); store.of(other); store.sweep(); expect(held.has(first.corners)).toBe(false); expect(kinds()).toEqual(['corners', 'index']);
  store.dispose(); store.dispose(); expect(held.size).toBe(0);
});
