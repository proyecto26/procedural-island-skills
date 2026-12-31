// What our light does beyond that of PixiJS 3D, as shader bits for its own materials: clouds that dim the sun, leaves it shines through, and rooms lit
// by their windows, fires and lamps.
import { property, vec4 } from 'three/tsl';
import { cloudShade, SHARED } from '@engine/render/detail.js';
import { roomLight, roomShade } from '@engine/render/surfaces.js';

/** `around` is how much the light from all around has changed since its picture was made, for red, green and blue: `{ value: Vector3 }`. */
export function createShade(api, CODER, around) {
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
        finalColor = ( ambient + ( sampleEnvironment( up, 1.0 ) - sampleEnvironment( normal, 1.0 ) ) * material.aroundNow * albedo * ( 1.0 - metallic ) ) * occlusion * shade.xyz + directLight + emissive + albedo * roomGlow( ${at}, normal ).xyz; R_out = shade.w; }` };
    const types = Object.fromEntries(Object.entries(fields).map(([n, { type }]) => [n, type])), bit = { name: 'roomLight', outputs: { mark: 'f32' }, bindings: { material: types }, ...(wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } }) };
    // The values of the room of a material, or those that all rooms share: the hour, the time, and how used the eyes are to the dark.
    const four = (v) => (typeof v === 'number' ? v : [...v.toArray(), 0, 0].slice(0, Math.max(4, v.toArray().length)));
    const of = (lit) => Object.fromEntries(Object.entries(fields).map(([n, { type, k, i, node }]) => [n, { type, get: k ? () => four(i === undefined ? lit[k].value : lit[k].value[i]) : () => node.value }]));
    return { bit, of, raw: parts };
  })();
  function sunBit(through, seesDetail) {
    const wgsl = api === 'webgpu', v3 = wgsl ? 'vec3<f32>' : 'vec3', let3 = wgsl ? 'let' : 'vec3', let1 = wgsl ? 'let' : 'float', at = wgsl ? 'input.vPosition' : 'vPosition', data = wgsl ? 'global.uLightData' : 'uLightData', body = CLOUD.body.replace(/(?:fx\.)?\bu\d+\b/g, 'clouds').replaceAll('seeDetail(', 'sampleDetailDirect(');
    const header = `${wgsl ? '' : 'vec4 sampleDetailDirect( vec2 uv );'}\n${CLOUD.code}\n${wgsl ? 'fn cloudAt( place: vec3<f32>, clouds: vec3<f32> ) -> f32' : 'float cloudAt( vec3 place, vec3 clouds )'} {\n${body.replace(/(\n(?![^\n]*;)|$)/, '\n$1').replace(/(\n\s*(?!var |vec|float|int|bool|mat))/, '\nPLACE = place;$1')}\nreturn RESULT.x;\n}`;
    const fragment = {
      // How much of the sky a surface mirrors, from the same formula as WorldLight. PixiJS 3D works it out from `fresnelF0`, `f90` and its table, so those are set to what gives
      // that result, and set back before the sun is added.
      material: `${let1} sleek = 1.0 - roughness; ${let1} low = min( sleek * sleek, exp2( clamp( dot( normal, viewDir ), 0.0, 1.0 ) * -9.28 ) ) * sleek - roughness * 0.0275 + 0.0425;
        ${let1} partA = 1.04 - low * 1.04 - roughness * 0.572; ${let1} partB = low * 1.04 + roughness * 0.022 - 0.04; ${let3} once = fresnelF0 * partA + ${v3}( f90 * partB ); ${let3} lost = ( ( ${v3}( 1.0 ) - fresnelF0 ) * 0.047619 + fresnelF0 ) * ( 1.0 - partA - partB );
        ${let3} mirrored = once + once * lost / ( ${v3}( 1.0 ) - lost ); ${let3} ownF0 = fresnelF0; ${let1} ownF90 = f90; f90 = 0.0;
        fresnelF0 = mirrored / max( ${wgsl ? 'textureSampleLevel( uBrdfLutTexture, uBrdfLutSampler, vec2<f32>( max( dot( normal, viewDir ), 0.0 ), roughness ), 0.0 ).r' : 'texture( uBrdfLutTexture, vec2( max( dot( normal, viewDir ), 0.0 ), roughness ) ).r'}, 0.01 );`,
      lobePreLighting: `fresnelF0 = ownF0; f90 = ownF90; ambient *= material.aroundNow; ${let1} cloud = cloudAt( ${at}, material.cloudsAir );`,
      lobePerLight: `if ( light.${wgsl ? 'kind' : 'type'} == LIGHT_DIRECTIONAL ) { directLight -= ( diffuseWeight * albedoOverPI + specular ) * radiance * nDotL * shadow * ( 1.0 - cloud ); }`,
      ...(through && { lobePostLighting: `{ ${let3} away = ${data}[ 2 ].xyz; ${let1} facing = max( dot( normal, -away ), 0.0 ); ${let1} lit = cloud * calculateShadow( ${wgsl ? `${data}[ 3 ].y, ${data}[ 3 ].z` : 'getLight( 0 )'}, ${at}, normal, max( facing, 0.5 ) );
        finalColor += ${data}[ 1 ].xyz * lit * albedo * ${v3}( 1.10, 1.0, 0.42 ) * INV_PI * ( max( dot( normal, away ), 0.0 ) * 0.45 + pow( max( dot( viewDir, away ), 0.0 ), 3.0 ) * 1.5 ); }` }) };
    return { name: `sunlight${through ? '_through' : ''}${seesDetail ? '' : '_own'}`, bindings: { material: { cloudsAir: 'vec3<f32>', aroundNow: 'vec3<f32>' } }, ...(!seesDetail && { textures: ['detail'] }), ...(wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } }) };
  }
  // A whale, as WhaleLight has it: nothing shines under water, and what light comes from below comes from the sea, not from land.
  const WHALE = (() => {
    const wgsl = api === 'webgpu', v3 = wgsl ? 'vec3<f32>' : 'vec3', [f, v] = wgsl ? ['let', 'let'] : ['float', 'vec3'], at = wgsl ? 'input.vPosition' : 'vPosition', facing = wgsl ? 'input.vNormal' : 'vNormal';
    const fragment = { lobePreLighting: `${f} dry = smoothstep( -0.35, 0.12, ${at}.y );`, lobePerLight: `if ( light.${wgsl ? 'kind' : 'type'} == LIGHT_DIRECTIONAL ) { directLight -= specular * radiance * nDotL * shadow * cloud * ( 1.0 - dry ); }`,
      lobePostLighting: `{ ${v} sky = mirrored * sampleEnvironment( reflect( -viewDir, specularNormal ), roughness ) * material.aroundNow;
        ${v} sea = mix( ${v3}( 1.0 ), ${v3}( 0.42, 0.86, 1.30 ), 1.0 - smoothstep( -0.6, 0.15, normalize( ${facing} ).y ) ); finalColor += ( ( ambient - sky ) * ( sea - 1.0 ) - sky * ( 1.0 - dry ) ) * occlusion; }` };
    return { name: 'whaleLight', ...(wgsl ? { gpu: { fragment } } : { gl: { fragment } }) };
  })();
  /** Adds the drift of the clouds, and the light from around, to the values that a material hands to its shader. */
  const withClouds = (it) => ({ ...it, fields: { ...it.fields, cloudsAir: { type: 'vec3<f32>', node: SHARED.uClouds }, aroundNow: { type: 'vec3<f32>', node: around } } });
  return { ROOM, WHALE, sunBit, withClouds };
}
