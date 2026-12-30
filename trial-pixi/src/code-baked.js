// The same as code.js without three.js's renderer: everything was translated beforehand, by bake.mjs.
import { details, SHARED } from '@engine/render/detail.js';

const bound = (fields, names) => Object.fromEntries(Object.entries(fields).map(([n, { name, value, ...f }]) => { if (name && !names[name]) throw new Error(`nothing is called ${name}`); return [n, { ...f, node: name ? names[name] : { value } }]; }));
/** Hands out translated code with the values of the engine in the place of their names. `codes` is what bake.mjs wrote for the API in use. */
export function codesFrom(codes) {
  const find = (id) => { if (!codes[id]) throw new Error(`no code for ${id}`); return codes[id]; };
  return {
    surface(id, source, geometry, { known = new Map() }, names) {
      const it = find(id), all = details(), maps = Object.fromEntries(Object.entries(it.maps).map(([n, from]) => { const map = all[from] ?? (from === 'own' ? source.map : [...known].find(([, k]) => k === from)?.[0]); if (!map) throw new Error(`no picture ${from} for ${id}`); return [n, map]; }));
      return { ...it, maps, fields: bound(it.fields, { ...SHARED, ...names }) };
    },
    pass(id, node, own, names) { const it = find(id); return { ...it, fields: bound(it.fields, { ...SHARED, ...names }) }; },
  };
}
export async function createCode(api) { return codesFrom(await (await fetch(`code-${api}.json`)).json()); }
