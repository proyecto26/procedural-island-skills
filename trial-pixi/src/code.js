// The code of the engine's surfaces and passes for PixiJS 3D, translated here and now with three.js. It also writes down what it made, in
// window.CODES, for a page that has PixiJS only (see code-baked.js).
import { details, SHARED } from '@engine/render/detail.js';
import { extract } from './extract.js';
import { extractPass } from './passes.js';

const CODES = window.CODES = {}, clashes = window.CLASHES = [], flat = (v) => (typeof v === 'number' ? v : v.isMatrix4 ? [...v.elements] : v.toArray());
/** What each field holds: the name of a value of the engine or, if it has none, what it is for good. */
const written = (fields, names, same = () => null) => Object.fromEntries(Object.entries(fields).map(([n, { type, size, i, node }]) => {
  const name = Object.keys(names).find((k) => names[k] === node) ?? same(node); return [n, { type, size, i, ...(name ? { name } : { value: flat(node.value) }) }];
}));
function keep(id, made) {
  const text = JSON.stringify(made), plain = (t) => t.replace(/\b(\w*?[A-Za-z_])\d+\b/g, '$1'); if (CODES[id] && plain(JSON.stringify(CODES[id])) !== plain(text)) clashes.push(id); CODES[id] ??= JSON.parse(text);
}
export async function createCode(api, renderer) {
  return {
    async surface(id, source, geometry, options, names) {
      const it = await extract(renderer, source, geometry, options), all = { ...SHARED, ...names }, { detail, waves, heaps } = details(), { raw, maps, ...rest } = it, fields = written(it.fields, all);
      const pictures = Object.fromEntries(Object.entries(maps).map(([n, map]) => [n, map === detail ? 'detail' : map === waves ? 'waves' : map === heaps ? 'heaps' : n === 'Own' ? 'own' : n]));
      // Numbers of nodes differ from page to page, so a field is called after what it holds.
      let text = JSON.stringify({ ...rest, fields, maps: pictures }); for (const [n, { name }] of Object.entries(fields)) if (name && /^u\d+$/.test(n)) text = text.replace(new RegExp(`\\b${n}\\b`, 'g'), name);
      keep(id, JSON.parse(text)); return it;
    },
    pass(id, node, own, names, same) {
      const it = extractPass(renderer, node, own), { raw, ...rest } = it, all = { ...SHARED, ...names }, fields = written(it.fields, all, same);
      keep(id, { ...rest, fields }); return it;
    },
  };
}
