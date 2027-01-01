// What our light does beyond that of Babylon.js, as code for its PBRMaterial: clouds that dim the sun, leaves it shines through, rooms lit by their windows, fires and lamps, and a whale
// that is half under water.
import { cloudsOf, roomsOf } from '@ports/light.js';
import { SAME } from './surface.js';

/** A line of Babylon.js's own shader, as the pattern by which a plugin finds it. */
const line = (text) => `!${text.replace(/[()[\].*+]/g, '\\$&').replace(/ /g, '\\s+')}`;

/** Gives the code for a kind of light: 'plain', 'through', 'room' or 'whale'. */
export function createShade(wgsl, coder) {
  const v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4', l1 = wgsl ? 'let' : 'float', l3 = wgsl ? 'let' : 'vec3', l4 = wgsl ? 'let' : 'vec4';
  const at = wgsl ? 'fragmentInputs.vPositionW' : 'vPositionW', facing = wgsl ? 'fragmentInputs.vNormalW' : 'vNormalW', held = (n) => (wgsl ? `uniforms.${n}` : n);
  const clouds = cloudsOf(coder, wgsl), rooms = roomsOf(coder, wgsl, { held, nameOf: (node) => SAME.get(node) });
  const START = wgsl ? 'var diffuseBase: vec3f=vec3f(0.,0.,0.);' : 'vec3 diffuseBase=vec3(0.,0.,0.);', HALF = wgsl ? 'let NdotH: f32=dot(normalW,preInfo.H);' : 'float NdotH=dot(normalW,preInfo.H);';
  const SPECULAR = '!(info\\.specular=computeSpecularLighting\\(preInfo,[^;]*diffuse0\\.rgb\\);)';

  // How much of its surroundings a surface mirrors, as WorldLight in the engine has it.
  const mirrored = `{
    ${l1} sleek = 1.0 - roughness; ${l1} low = min(sleek * sleek, exp2(clamp(dot(normalW, viewDirectionW), 0.0, 1.0) * -9.28)) * sleek - roughness * 0.0275 + 0.0425;
    ${l1} partA = 1.04 - low * 1.04 - roughness * 0.572; ${l1} partB = low * 1.04 + roughness * 0.022 - 0.04; ${l1} left = 1.0 - partA - partB;
    ${l3} f0 = clearcoatOut.specularEnvironmentR0; ${l3} once = f0 * partA + partB; ${l3} lost = ((1.0 - f0) * 0.047619 + f0) * left;
    colorSpecularEnvironmentReflectance = once + once * lost / (1.0 - lost);
    ${l1} bare = 0.04 * partA + partB; ${l1} gone = (0.96 * 0.047619 + 0.04) * left;
    baseSpecularEnvironmentReflectance = ${v3}(bare + bare * gone / (1.0 - gone)); }`;
  const shinesThrough = `{ ${l3} away = -preInfo.L;
    info.diffuse += diffuse0.rgb * ${v3}(1.10, 1.0, 0.42) * 0.318309886 * (max(dot(normalW, away), 0.0) * 0.45 + pow(max(dot(viewDirectionW, away), 0.0), 3.0) * 1.5); }`;
  const dull = (way) => (wgsl ? `textureSampleLevel(irradianceSampler, irradianceSamplerSampler, ${way}, 0.0).rgb` : `textureLod(irradianceSampler, ${way}, 0.0).rgb`);
  /** What comes last, by kind. */
  const LAST = {
    room: `{ ${rooms.fill} ${l4} shade = roomDay(${at}, normalW); ${l3} up = normalize(mix(normalW * 0.35 + ${v3}(0.0, 1.0, 0.0), normalW, shade.w));
      finalIrradiance += (${dull('up')} - ${dull('normalW')}) * ${held('aroundNow')} * surfaceAlbedo; finalIrradiance *= shade.xyz; finalRadianceScaled *= shade.xyz;
      finalEmissive += islandPaint * roomGlow(${at}, normalW).xyz; ROOMOUT = shade.w; }`,
    // As WhaleLight has it: nothing shines under water, and what light comes from below comes from the sea, not from land.
    whale: `{ ${l1} dry = smoothstep(-0.35, 0.12, ${at}.y); ${l3} sea = mix(${v3}(1.0), ${v3}(0.42, 0.86, 1.30), 1.0 - smoothstep(-0.6, 0.15, normalize(${facing}).y));
      finalSpecularScaled *= dry; finalRadianceScaled *= dry; finalIrradiance *= sea; }`,
  };
  const make = (kind) => ({
    header: kind === 'room' ? `${clouds}\n${wgsl ? 'var<private> ROOMOUT: f32;' : 'float ROOMOUT;'}\n${rooms.header}` : clouds,
    fields: { cloudsAir: 'vec3<f32>', aroundNow: 'vec3<f32>', ...(kind === 'room' && rooms.fields) },
    fragment: {
      // The sun is the first light: see `renderPriority` in daylight.js.
      CUSTOM_LIGHT0_COLOR: `diffuse0 = ${v4}(diffuse0.rgb * cloudAt(${at}, ${held('cloudsAir')}), diffuse0.a);`,
      [line(START)]: `${mirrored}\n${START}`, [line(HALF)]: HALF.replace(/dot\(.*\)/, 'preInfo.VdotH'), ...(kind === 'through' && { [SPECULAR]: `$1\n${shinesThrough}` }),
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `finalIrradiance *= ${held('aroundNow')}; finalRadianceScaled *= ${held('aroundNow')};
        finalSpecularScaled *= 1.0 + clearcoatOut.specularEnvironmentR0 * (1.0 / max(environmentBrdf.y, 0.01) - 1.0); ${LAST[kind] ?? ''}`,
    },
  });
  const made = new Map(), get = (kind) => { if (!made.has(kind)) made.set(kind, make(kind)); return made.get(kind); };
  return Object.assign(get, { room: rooms.of });
}
