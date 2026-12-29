import { roomOf } from '../build/rooms.js';

/** A checksum of everything in a world and in all rooms of its houses. Different codes mean different worlds; the same code means almost surely the same one. */
export function fingerprint(world) {
  let h = 0x811c9dc5;
  const word = new Float64Array(1), bytes = new Uint8Array(word.buffer), number = (v) => { word[0] = v; for (const b of bytes) h = Math.imul(h ^ b, 0x01000193); };
  const visit = (v) => {
    if (typeof v === 'number') number(v);
    else if (typeof v === 'boolean') number(v ? 1.5 : 2.5);
    else if (v === null || v === undefined) number(3.5);
    else if (typeof v === 'string') { number(v.length); for (const c of v) number(c.codePointAt(0)); }
    else if (ArrayBuffer.isView(v)) v.forEach(number);
    else if (v && typeof v === 'object') for (const key of Object.keys(v)) { visit(key); visit(v[key]); }
  };
  visit(world); for (const b of world.buildings) for (let k = 0; k === 0 || roomOf(b.plan, k); k++) visit(roomOf(b.plan, k));
  return (h >>> 0).toString(16).padStart(8, '0');
}
