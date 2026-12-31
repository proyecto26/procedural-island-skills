// The code of the engine's surfaces and passes for PixiJS 3D, translated here and now with three.js. It keeps what it made in window.CODES, for bake.mjs,
// and hands it out by the same way as the page that has PixiJS only (see code-baked.js).
import { details, SHARED } from '@engine/render/detail.js';
import { codesFrom } from '../src/code-baked.js';
import { extract } from './extract.js';
import { extractPass } from '../src/passes.js';

const CODES = {}, clashes = [], flat = (v) => (typeof v === 'number' ? v : v.isMatrix4 ? [...v.elements] : v.toArray()), plain = (t) => t.replace(/\b(\w*?[A-Za-z_])\d+\b/g, '$1');
if (globalThis.window) Object.assign(window, { CODES, CLASHES: clashes });
/** What each field holds: the name of a value of the engine or, if it has none, what it is for good. */
const written = (fields, names, same = () => null) => Object.fromEntries(Object.entries(fields).map(([n, { type, size, i, node }]) => {
  const name = Object.keys(names).find((k) => names[k] === node) ?? same(node); return [n, { type, size, i, ...(name ? { name } : { value: flat(node.value) }) }];
}));
/** `check` translates everything each time, to find two things of one name with different code. */
export async function createCode(api, renderer, check = false) {
  const kept = codesFrom(CODES), keep = (id, made) => { const text = JSON.stringify(made()); if (CODES[id] && plain(JSON.stringify(CODES[id])) !== plain(text)) clashes.push(id); CODES[id] ??= JSON.parse(text); };
  return {
    surface(id, source, geometry, options, names) {
      if (check || !CODES[id]) keep(id, () => {
        const it = extract(renderer, source, geometry, options), { detail, waves, heaps } = details(), { raw, maps, ...rest } = it, fields = written(it.fields, { ...SHARED, ...names });
        const pictures = Object.fromEntries(Object.entries(maps).map(([n, map]) => [n, map === detail ? 'detail' : map === waves ? 'waves' : map === heaps ? 'heaps' : n === 'Own' ? 'own' : n]));
        // Numbers of nodes differ from page to page, so a field is called after what it holds.
        let text = JSON.stringify({ ...rest, fields, maps: pictures }); for (const [n, { name }] of Object.entries(fields)) if (name && /^u\d+$/.test(n)) text = text.replace(new RegExp(`\\b${n}\\b`, 'g'), name);
        return JSON.parse(text);
      });
      return kept.surface(id, source, geometry, options, names);
    },
    pass(id, node, own, names, same) {
      if (check || !CODES[id]) keep(id, () => { const it = extractPass(renderer, node, own), { raw, ...rest } = it; return { ...rest, fields: written(it.fields, { ...SHARED, ...names }, same) }; });
      return kept.pass(id, node, own, names);
    },
  };
}
