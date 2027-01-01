// The shaders of the engine for every port. The engine writes its surfaces and passes in TSL; `pixijs/bake.mjs` translates them once to WGSL and GLSL, into `code-webgpu.json` and
// `code-webgl.json`, and this hands them out with the live values of the engine in the place of their names.
//
// What a port has to know of that code. Each puts its own names in the place of these, in files of its own.
//
// Both: `fields` are the numbers the code reads ({ type, size, node }), `pictures` the names of its textures, `code` or `header` the functions it needs, and RESULT, PLACE and FACING
//   are variables of the code itself. Rows of a picture are counted from the top.
// Passes (`pass:…`, `clouds`, `room:…`, `around`): `body` leaves its colour in RESULT. Numbers are `fx.<field>` in WGSL and `<field>` in GLSL, `uTarget` is the size of the picture, and
//   `see<Picture>(uv)` reads one; only `seeSun(place)` takes a place in the map of the sun, with its depth, and gives how
//   much light is there. GLSL also wants `rowOf(y)`, which turns a row from 0 to 1 over where the port draws upside down. `pass:final` leaves what a screen wants, and the others light.
// Surfaces (all others): `vertex` changes `position` and `normal`, `fragment` sets `albedo`, `normal`, `OUTCOLOR`, `rough`, `relief` and `shine`, and has the word EXTRA where a port
//   adds lines of its own, ISFRONT for whether one sees the front of it, and, in water, SUNLIT for how much of the sun reaches it, from 0 to 1.
//   Numbers are `material.<field>`, the colour of a copy is `instance.tint` with the height of its floor as the fourth number,
//   and `modelMatrix`, `uCameraPosition`, `uViewMatrix`, `uProjectionMatrix`, `vPosition`, `vNormal`, `sample<Picture>`, `sample<Picture>Direct` and `sample<Picture>Grad` are what they say. `early` are the pictures that `vertex` reads.
// Water also looks through itself, at the picture of the island without it, which is in none of the lists. A port gives it `sampleBehind(uv)` and `sampleBehindDirect(uv)`, with the distance from
//   the eye in the alpha, and `pixelsBehind()`, its size. GLSL also wants `rowOf(y)`, as above, and `uprightProjection()`, which is the projection as it is for a picture with the first row at the bottom.
import { details, SHARED } from '@engine/render/detail.js';
import { FORMAT } from './format.js';

/** The numbers that change in every picture and that the code of a surface calls by names of its own. */
export const LIVE = new Map([[SHARED.uTime, 'uClock'], [SHARED.uNight, 'uDark']]);

function bound(fields, names) {
  const live = ([n, { name, value, ...field }]) => {
    if (name && !names[name]) throw new Error(`nothing is called ${name}`);
    return [n, { ...field, node: name ? names[name] : { value } }];
  };
  return Object.fromEntries(Object.entries(fields).map(live));
}

/** Hands out translated code. `codes` is what bake.mjs wrote for the API in use. */
export function codesFrom(codes) {
  const find = (id) => { if (!codes[id]) throw new Error(`no code for ${id}`); return codes[id]; };
  return {
    surface(id, source, geometry, { known = new Map() }, names) {
      const it = find(id), all = details();
      const mapOf = (from) => all[from] ?? (from === 'own' ? source.map : [...known].find(([, name]) => name === from)?.[0]);
      const maps = Object.fromEntries(Object.entries(it.maps).map(([n, from]) => {
        const map = mapOf(from); if (!map) throw new Error(`no picture ${from} for ${id}`);
        return [n, map];
      }));
      return { ...it, maps, fields: bound(it.fields, { ...SHARED, ...names }) };
    },
    /** The node and what is its own are only for the translator, which takes the same calls: see bake/code.js. */
    pass(id, node, own, names) { const it = find(id); return { ...it, fields: bound(it.fields, { ...SHARED, ...names }) }; },
  };
}

const BESIDE = { webgpu: () => new URL('./code-webgpu.json', import.meta.url), webgl: () => new URL('./code-webgl.json', import.meta.url) };
/** Loads the shaders for an API. `from` is an address or what is in the file; without it they lie beside the script that runs. */
export async function loadCodes(api, from = BESIDE[api]()) {
  let codes = from;
  if (typeof from === 'string' || from instanceof URL) { const got = await fetch(from); if (!got.ok) throw new Error(`No shaders for ${api} at ${from}: ${got.status}`); codes = await got.json(); }
  if (codes.format !== FORMAT) throw new Error(`These shaders belong to another version: copy code-${api}.json from this package again.`);
  return codesFrom(codes);
}
