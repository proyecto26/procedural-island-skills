// The same as code.js without three.js's renderer: everything was translated beforehand, by bake.mjs.
import { details, SHARED } from '@engine/render/detail.js';

const bound = (fields, names) => Object.fromEntries(Object.entries(fields).map(([n, { name, value, ...f }]) => { if (name && !names[name]) throw new Error(`nothing is called ${name}`); return [n, { ...f, node: name ? names[name] : { value } }]; }));
export async function createCode(api) {
  const codes = await (await fetch(`code-${api}.json`)).json(), find = (id) => { if (!codes[id]) throw new Error(`no code for ${id}`); return codes[id]; };
  return {
    async surface(id, source, geometry, { known = new Map() }, names) {
      const it = find(id), all = details(), maps = Object.fromEntries(Object.entries(it.maps).map(([n, from]) => [n, all[from === 'detail' ? 'detail' : from] ?? (from === 'own' ? source.map : [...known].find(([, k]) => k === from)[0])]));
      return { ...it, maps, fields: bound(it.fields, { ...SHARED, ...names }) };
    },
    pass(id, node, own, names) { const it = find(id); return { ...it, fields: bound(it.fields, { ...SHARED, ...names }) }; },
  };
}
