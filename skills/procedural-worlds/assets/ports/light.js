// Light of the engine that no other engine has: clouds that dim the sun, and rooms lit by their windows, fires and lamps. Here it becomes functions in WGSL or GLSL. Where they are called,
// in the materials of its engine, is for each port to say.
import { property, vec4 } from 'three/tsl';
import { cloudShade } from '@engine/render/detail.js';
import { roomLight, roomShade } from '@engine/render/surfaces.js';

/** The body of a translated pass as that of a function: `given` are lines that come before its first step. */
export function inside(body, given) {
  const lines = body.split('\n'), first = lines.findIndex((l) => /^\s/.test(l) && l.trim());
  lines.splice(first, 0, given); return lines.join('\n');
}

/** `cloudAt(place, clouds)`: how much of the sun comes through the clouds. It wants a function `sampleDetailDirect(uv)`. */
export function cloudsOf(coder, wgsl) {
  const it = coder.pass('clouds', vec4(cloudShade(property('vec3', 'PLACE')))), body = it.body.replace(/(?:fx\.)?\bu\d+\b/g, 'clouds').replaceAll('seeDetail(', 'sampleDetailDirect(');
  const head = wgsl ? 'fn cloudAt(place: vec3<f32>, clouds: vec3<f32>) -> f32' : 'float cloudAt(vec3 place, vec3 clouds)';
  return `${it.code}\n${head} {\n${inside(body, 'PLACE = place;')}\nreturn RESULT.x;\n}`;
}

/**
 * `roomDay(place, facing)` and `roomGlow(place, facing)`: what RoomLight does in three.js, from the same code. The first gives how much of the light from around gets there and, in its
 * alpha, whether that is outside; the second what fire and lamps add.
 * `held` writes how a shader of the port reads a field of its material, and `nameOf` may give another name to a number that all rooms share.
 * Gives `header` with the functions, `fill`, which has to run before they are called, the `fields` with their types, and `of(room)`, which tells how to read their values.
 */
export function roomsOf(coder, wgsl, { held, nameOf = () => undefined }) {
  const shade = roomShade(property('vec3', 'PLACE'), property('vec3', 'FACING')), room = roomLight();
  const keyOf = (node) => Object.keys(room).find((k) => room[k].value === (node.array ?? node.value));
  const parts = { Day: coder.pass('room:day', vec4(shade.day, shade.out), { room }, room, keyOf), Glow: coder.pass('room:glow', vec4(shade.glow, 0), { room }, room, keyOf) };
  const all = Object.assign({}, ...Object.values(parts).map((part) => part.fields)), fields = {}, globals = [], fill = [];
  for (const [n, { type, size, node }] of Object.entries(all)) {
    const key = keyOf(node);
    if (size) {
      // One by one: the compiler of some phones takes no list of vectors at once.
      for (let i = 0; i < size; i++) { fields[`${n}_${i}`] = { type: 'vec4<f32>', key, i }; fill.push(`R_${n}[${i}] = ${held(`${n}_${i}`)};`); }
      globals.push(wgsl ? `var<private> R_${n}: array<vec4<f32>, ${size}>;` : `vec4 R_${n}[${size}];`);
    } else {
      const own = (!key && nameOf(node)) || n; fields[own] = { type, key, node }; fill.push(`R_${n} = ${held(own)};`);
      globals.push(wgsl ? `var<private> R_${n}: ${type};` : `${{ f32: 'float', 'vec4<f32>': 'vec4' }[type]} R_${n};`);
    }
  }
  const word = (text) => Object.keys(all).reduce((t, n) => t.replace(new RegExp(`\\b(?:fx\\.)?${n}\\b`, 'g'), `R_${n}`), text);
  // Both parts bring the functions they need, and some are the same. A function stands before those that call it.
  const functions = new Map();
  for (const part of Object.values(parts)) for (const text of part.code.split(/\n(?=(?:fn|float|vec[234]) \w+ ?\()/)) {
    const name = text.match(/^(?:fn|float|vec[234]) (\w+)/)?.[1]; if (name && !functions.has(name)) functions.set(name, text);
  }
  const made = (name, { body }) => `${wgsl ? `fn room${name}(place: vec3<f32>, facing: vec3<f32>) -> vec4<f32>` : `vec4 room${name}(vec3 place, vec3 facing)`} {\n${inside(body, 'PLACE = place; FACING = facing;')}\nreturn RESULT;\n}`;
  /** Gives what `live` holds, with a vector filled up to four numbers. It is asked in every picture, and so always uses the same list. */
  const four = (live, to = [0, 0, 0, 0]) => () => { const v = live(); return typeof v === 'number' ? v : v.toArray(to); };
  return {
    header: `${globals.join('\n')}\n${word([...functions.values(), made('Day', parts.Day), made('Glow', parts.Glow)].join('\n'))}`,
    fill: fill.join(' '), fields: Object.fromEntries(Object.entries(fields).map(([n, { type }]) => [n, type])),
    /** The values of the room of a material, or those that all rooms share: the hour, the time, and how used the eyes are to the dark. */
    of: (lit) => Object.fromEntries(Object.entries(fields).map(([n, { key, i, node }]) => [n, key ? four(() => (i === undefined ? lit[key].value : lit[key].value[i])) : () => node.value])),
  };
}
