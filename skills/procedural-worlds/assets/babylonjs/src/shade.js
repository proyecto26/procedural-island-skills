// What our light does beyond that of Babylon.js, as code for its PBRMaterial: clouds that dim the sun, and leaves it shines through.
import { property, vec4 } from 'three/tsl';
import { cloudShade } from '@engine/render/detail.js';
import { roomLight, roomShade } from '@engine/render/surfaces.js';
import { SAME } from './surface.js';

/** The body of a translated pass as a function of its own: `given` are lines that come before its first step. */
export function inside(body, given) { const lines = body.split('\n'), at = lines.findIndex((l) => /^\s/.test(l) && l.trim()); lines.splice(at, 0, given); return lines.join('\n'); }

export function createShade(wgsl, coder) {
  const CLOUD = coder.pass('clouds', vec4(cloudShade(property('vec3', 'PLACE')))), v3 = wgsl ? 'vec3f' : 'vec3', l1 = wgsl ? 'let' : 'float', l3 = wgsl ? 'let' : 'vec3', at = wgsl ? 'fragmentInputs.vPositionW' : 'vPositionW', held = (n) => (wgsl ? `uniforms.${n}` : n);
  const header = `${CLOUD.code}\n${wgsl ? 'fn cloudAt(place: vec3f, clouds: vec3f) -> f32' : 'float cloudAt(vec3 place, vec3 clouds)'} {\n${inside(CLOUD.body.replace(/(?:fx\.)?\bu\d+\b/g, 'clouds').replaceAll('seeDetail(', 'sampleDetailDirect('), 'PLACE = place;')}\nreturn RESULT.x;\n}`;
  const escaped = (text) => `!${text.replace(/[()[\].*+]/g, '\\$&').replace(/ /g, '\\s+')}`, START = wgsl ? 'var diffuseBase: vec3f=vec3f(0.,0.,0.);' : 'vec3 diffuseBase=vec3(0.,0.,0.);', HALF = wgsl ? 'let NdotH: f32=dot(normalW,preInfo.H);' : 'float NdotH=dot(normalW,preInfo.H);';
  // A room is lit by its windows, its fire and its lamp: what RoomLight does in three.js, from the same code.
  const ROOM = (() => {
    const s = roomShade(property('vec3', 'PLACE'), property('vec3', 'FACING')), room = roomLight(), same = (node) => Object.keys(room).find((k) => room[k].value === (node.array ?? node.value)), parts = { Day: coder.pass('room:day', vec4(s.day, s.out), { room }, room, same), Glow: coder.pass('room:glow', vec4(s.glow, 0), { room }, room, same) };
    const fields = {}, globals = [], fill = [], seen = new Set(), codes = [];
    for (const part of Object.values(parts)) for (const [n, { type, size, node }] of Object.entries(part.fields)) {
      if (seen.has(n)) continue; seen.add(n); const k = same(node), t = wgsl ? type : { f32: 'float', 'vec4<f32>': 'vec4' }[type];
      if (size) { const names = Array.from({ length: size }, (_, i) => { fields[`${n}_${i}`] = { type: 'vec4<f32>', k, i }; return held(`${n}_${i}`); }); globals.push(wgsl ? `var<private> R_${n}: array<vec4f, ${size}>;` : `vec4 R_${n}[${size}];`); fill.push(...names.map((v, i) => `R_${n}[${i}] = ${v};`)); }
      else { const own = (!k && SAME.get(node)) || n; fields[own] = { type, k, node }; globals.push(wgsl ? `var<private> R_${n}: ${t};` : `${t} R_${n};`); fill.push(`R_${n} = ${held(own)};`); }
    }
    const word = (text) => Object.keys(parts).flatMap((p) => Object.keys(parts[p].fields)).reduce((all, n) => all.replace(new RegExp(`\\b(?:fx\\.)?${n}\\b`, 'g'), `R_${n}`), text);
    for (const part of Object.values(parts)) for (const f of part.code.split(/\n(?=(?:fn|float|vec[234]) \w+ ?\()/)) { const name = f.match(/^(?:fn|float|vec[234]) (\w+)/)?.[1]; if (name && !seen.has(name)) { seen.add(name); codes.push(f); } }
    const fn = (name, part) => `${wgsl ? `fn room${name}(place: vec3f, facing: vec3f) -> vec4f` : `vec4 room${name}(vec3 place, vec3 facing)`} {\n${inside(part.body, 'PLACE = place; FACING = facing;')}\nreturn RESULT;\n}`, l4 = wgsl ? 'let' : 'vec4', dull = (way) => (wgsl ? `textureSampleLevel(irradianceSampler, irradianceSamplerSampler, ${way}, 0.0).rgb` : `textureLod(irradianceSampler, ${way}, 0.0).rgb`);
    // The values of the room of a material, or those that all rooms share: the hour, the time, and how used the eyes are to the dark.
    const four = (v) => (typeof v === 'number' ? v : [...v.toArray(), 0, 0].slice(0, Math.max(4, v.toArray().length)));
    return {
      header: `${word(`${codes.join('\n')}\n${fn('Day', parts.Day)}\n${fn('Glow', parts.Glow)}`)}`.replace(/^/, `${globals.join('\n')}\n${wgsl ? 'var<private> ROOMOUT: f32;' : 'float ROOMOUT;'}\n`), fields: Object.fromEntries(Object.entries(fields).map(([n, { type }]) => [n, type])),
      last: `{ ${fill.join(' ')} ${l4} shade = roomDay(${at}, normalW); ${l3} up = normalize(mix(normalW * 0.35 + ${v3}(0.0, 1.0, 0.0), normalW, shade.w)); finalIrradiance += (${dull('up')} - ${dull('normalW')}) * ${held('aroundNow')} * surfaceAlbedo;
        finalIrradiance *= shade.xyz; finalRadianceScaled *= shade.xyz; finalEmissive += surfaceAlbedo * roomGlow(${at}, normalW).xyz; ROOMOUT = shade.w; }`,
      of: (lit) => Object.fromEntries(Object.entries(fields).map(([n, { k, i, node }]) => [n, k ? () => four(i === undefined ? lit[k].value : lit[k].value[i]) : () => node.value])),
    };
  })();
  // A whale, as WhaleLight has it: nothing shines under water, and what light comes from below comes from the sea, not from land.
  const WHALE = `{ ${l1} dry = smoothstep(-0.35, 0.12, ${at}.y); ${l3} sea = mix(${v3}(1.0), ${v3}(0.42, 0.86, 1.30), 1.0 - smoothstep(-0.6, 0.15, normalize(${wgsl ? 'fragmentInputs.' : ''}vNormalW).y)); finalSpecularScaled *= dry; finalRadianceScaled *= dry; finalIrradiance *= sea; }`;
  const light = (kind) => { const through = kind === 'through', room = kind === 'room'; return {
    header: room ? `${header}\n${ROOM.header}` : header, fields: { cloudsAir: 'vec3<f32>', aroundNow: 'vec3<f32>', ...(room && ROOM.fields) },
    fragment: {
      // The sun is the first light: see `renderPriority` in island.js.
      CUSTOM_LIGHT0_COLOR: `diffuse0 = ${wgsl ? 'vec4f' : 'vec4'}(diffuse0.rgb * cloudAt(${at}, ${held('cloudsAir')}), diffuse0.a);`,
      // How much of its surroundings a surface mirrors, as WorldLight in the engine has it.
      [escaped(START)]: `{ ${l1} sleek = 1.0 - roughness; ${l1} low = min(sleek * sleek, exp2(clamp(dot(normalW, viewDirectionW), 0.0, 1.0) * -9.28)) * sleek - roughness * 0.0275 + 0.0425; ${l1} partA = 1.04 - low * 1.04 - roughness * 0.572; ${l1} partB = low * 1.04 + roughness * 0.022 - 0.04; ${l1} left = 1.0 - partA - partB;
        ${l3} f0 = clearcoatOut.specularEnvironmentR0; ${l3} once = f0 * partA + partB; ${l3} lost = ((1.0 - f0) * 0.047619 + f0) * left; colorSpecularEnvironmentReflectance = once + once * lost / (1.0 - lost);
        ${l1} bare = 0.04 * partA + partB; ${l1} gone = (0.96 * 0.047619 + 0.04) * left; baseSpecularEnvironmentReflectance = ${v3}(bare + bare * gone / (1.0 - gone)); }\n${START}`,
      [escaped(HALF)]: HALF.replace(/dot\(.*\)/, 'preInfo.VdotH'),
      ...(through && { '!(info\\.specular=computeSpecularLighting\\(preInfo,[^;]*diffuse0\\.rgb\\);)': `$1\n{ ${l3} away = -preInfo.L; info.diffuse += diffuse0.rgb * ${v3}(1.10, 1.0, 0.42) * 0.318309886 * (max(dot(normalW, away), 0.0) * 0.45 + pow(max(dot(viewDirectionW, away), 0.0), 3.0) * 1.5); }` }),
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `finalIrradiance *= ${held('aroundNow')}; finalRadianceScaled *= ${held('aroundNow')}; finalSpecularScaled *= 1.0 + clearcoatOut.specularEnvironmentR0 * (1.0 / max(environmentBrdf.y, 0.01) - 1.0); ${room ? ROOM.last : kind === 'whale' ? WHALE : ''}`,
    },
  }; };
  const made = new Map(), get = (kind = 'plain') => { if (!made.has(kind)) made.set(kind, light(kind)); return made.get(kind); }; return Object.assign(get, { room: ROOM.of });
}
