// What our light does beyond that of PixiJS 3D, as shader bits for its own materials: clouds that dim the sun, leaves it shines through, and rooms lit
// by their windows, fires and lamps.
import { property, vec4 } from 'three/tsl';
import { cloudShade, SHARED } from '@engine/render/detail.js';
import { roomLight, roomShade } from '@engine/render/surfaces.js';

export function createShade(api, CODER) {
  const CLOUD = CODER.pass('clouds', vec4(cloudShade(property('vec3', 'PLACE'))));
  // A room is lit by its windows, its fire and its lamp: what RoomLight does in three.js, from the same code.
  const ROOM = (() => {
    const s = roomShade(property('vec3', 'PLACE'), property('vec3', 'FACING')), room = roomLight(), same = (node) => Object.keys(room).find((k) => room[k].value === (node.array ?? node.value)), parts = { Day: CODER.pass('room:day', vec4(s.day, s.out), { room }, room, same), Glow: CODER.pass('room:glow', vec4(s.glow, 0), { room }, room, same) };
    const wgsl = api === 'webgpu', key = (node) => Object.keys(room).find((k) => room[k].value === (node.array ?? node.value)), fields = {}, globals = [], fill = [], seen = new Set(), codes = [];
    const word = (text) => { for (const n of Object.keys(fields).map((f) => f.split('_')[0])) text = text.replace(new RegExp(`\\b(?:fx\\.)?${n}\\b`, 'g'), `R_${n}`); return text; };
    for (const part of Object.values(parts)) for (const [n, { type, size, node }] of Object.entries(part.fields)) {
      if (seen.has(n)) continue; seen.add(n); const k = key(node), t = wgsl ? type : { f32: 'float', 'vec4<f32>': 'vec4' }[type];
      if (size) { const names = Array.from({ length: size }, (_, i) => { fields[`${n}_${i}`] = { type: 'vec4<f32>', k, i }; return `material.${n}_${i}`; }); globals.push(wgsl ? `var<private> R_${n} : array<vec4<f32>, ${size}>;` : `vec4 R_${n}[${size}];`); // One by one: the compiler of some phones takes no list of vectors at once.
        fill.push(wgsl ? `R_${n} = array<vec4<f32>, ${size}>( ${names} );` : names.map((v, i) => `R_${n}[${i}] = ${v};`).join(' ')); }
      else { fields[n] = { type, k, node }; globals.push(wgsl ? `var<private> R_${n} : ${t};` : `${t} R_${n};`); fill.push(`R_${n} = material.${n};`); }
    }
    for (const part of Object.values(parts)) for (const f of part.code.split(/\n(?=(?:fn|float|vec[234]) \w+ ?\()/)) { const name = f.match(/^(?:fn|float|vec[234]) (\w+)/)?.[1]; if (name && !seen.has(name)) { seen.add(name); codes.push(f); } }
    const fn = (name, part) => { const lines = part.body.split('\n'), at = lines.findIndex((l) => /^\s/.test(l) && l.trim()); lines.splice(at, 0, 'PLACE = place; FACING = facing;'); return `${wgsl ? `fn room${name}( place: vec3<f32>, facing: vec3<f32> ) -> vec4<f32>` : `vec4 room${name}( vec3 place, vec3 facing )`} {\n${lines.join('\n')}\nreturn RESULT;\n}`; };
    globals.push(wgsl ? 'var<private> R_out : f32;' : 'float R_out;');
    const header = word(`${globals.join('\n')}\n${codes.join('\n')}\n${fn('Day', parts.Day)}\n${fn('Glow', parts.Glow)}`), v3 = wgsl ? 'vec3<f32>' : 'vec3', at = wgsl ? 'input.vPosition' : 'vPosition', let4 = wgsl ? 'let' : 'vec4', let3 = wgsl ? 'let' : 'vec3';
    const fragment = { end: 'outputs.mark = 1.0 - 0.5 * step( 0.5, R_out );', lobePreLighting: fill.join(' '), lobePostLighting: `{ ${let4} shade = roomDay( ${at}, normal ); ${let3} up = normalize( mix( normal * 0.35 + ${v3}( 0.0, 1.0, 0.0 ), normal, shade.w ) );
        finalColor = ( ambient + ( sampleEnvironment( up, 1.0 ) - sampleEnvironment( normal, 1.0 ) ) * albedo * ( 1.0 - metallic ) ) * occlusion * shade.xyz + directLight + emissive + albedo * ( 1.0 - metallic ) * roomGlow( ${at}, normal ).xyz; R_out = shade.w; }` };
    const types = Object.fromEntries(Object.entries(fields).map(([n, { type }]) => [n, type])), bit = { name: 'roomLight', outputs: { mark: 'f32' }, bindings: { material: types }, ...(wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } }) };
    // The values of the room of a material, or those that all rooms share: the hour, the time, and how used the eyes are to the dark.
    const four = (v) => (typeof v === 'number' ? v : [...v.toArray(), 0, 0].slice(0, Math.max(4, v.toArray().length)));
    const of = (lit) => Object.fromEntries(Object.entries(fields).map(([n, { type, k, i, node }]) => [n, { type, get: k ? () => four(i === undefined ? lit[k].value : lit[k].value[i]) : () => node.value }]));
    return { bit, of, raw: parts };
  })();
  function sunBit(through, seesDetail) {
    const wgsl = api === 'webgpu', v3 = wgsl ? 'vec3<f32>' : 'vec3', let3 = wgsl ? 'let' : 'vec3', let1 = wgsl ? 'let' : 'float', at = wgsl ? 'input.vPosition' : 'vPosition', data = wgsl ? 'global.uLightData' : 'uLightData', body = CLOUD.body.replace(/(?:fx\.)?\bu\d+\b/g, 'clouds').replaceAll('seeDetail(', 'sampleDetailDirect(');
    const header = `${wgsl ? '' : 'vec4 sampleDetailDirect( vec2 uv );'}\n${CLOUD.code}\n${wgsl ? 'fn cloudAt( place: vec3<f32>, clouds: vec3<f32> ) -> f32' : 'float cloudAt( vec3 place, vec3 clouds )'} {\n${body.replace(/(\n(?![^\n]*;)|$)/, '\n$1').replace(/(\n\s*(?!var |vec|float|int|bool|mat))/, '\nPLACE = place;$1')}\nreturn RESULT.x;\n}`;
    const fragment = { lobePreLighting: `${let1} cloud = cloudAt( ${at}, material.cloudsAir );`, lobePerLight: `if ( light.${wgsl ? 'kind' : 'type'} == LIGHT_DIRECTIONAL ) { directLight -= ( diffuseWeight * albedoOverPI + specular ) * radiance * nDotL * shadow * ( 1.0 - cloud ); }`,
      ...(through && { lobePostLighting: `{ ${let3} away = ${data}[ 2 ].xyz; ${let1} facing = max( dot( normal, -away ), 0.0 ); ${let1} lit = cloud * calculateShadow( ${wgsl ? `${data}[ 3 ].y, ${data}[ 3 ].z` : 'getLight( 0 )'}, ${at}, normal, max( facing, 0.5 ) );
        finalColor += ${data}[ 1 ].xyz * lit * albedo * ${v3}( 1.10, 1.0, 0.42 ) * INV_PI * ( max( dot( normal, away ), 0.0 ) * 0.45 + pow( max( dot( viewDir, away ), 0.0 ), 3.0 ) * 1.5 ); }` }) };
    return { name: `sunlight${through ? '_through' : ''}${seesDetail ? '' : '_own'}`, bindings: { material: { cloudsAir: 'vec3<f32>' } }, ...(!seesDetail && { textures: ['detail'] }), ...(wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } }) };
  }
  /** Adds the drift of the clouds to the values that a material hands to its shader. */
  const withClouds = (it) => ({ ...it, fields: { ...it.fields, cloudsAir: { type: 'vec3<f32>', node: SHARED.uClouds } } });
  return { ROOM, sunBit, withClouds };
}
