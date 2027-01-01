// What our light does beyond that of PlayCanvas, as shader chunks: clouds that dim the sun, leaves it shines through, rooms lit by their windows, fires and lamps, a whale that is half under
// water, and how much a surface mirrors, which the engine reckons as three.js does.
import { ShaderChunks } from 'playcanvas';
import { cloudsOf, roomsOf } from '@ports/light.js';
import { SAME } from './surface.js';

/** Gives the code for a kind of light: 'plain', 'through', 'room' or 'whale'. */
export function createShade(device, coder) {
  const wgsl = device.isWebGPU, v3 = wgsl ? 'vec3f' : 'vec3', l1 = wgsl ? 'let' : 'float', l3 = wgsl ? 'let' : 'vec3', l4 = wgsl ? 'let' : 'vec4', held = (n) => (wgsl ? `uniform.${n}` : n);
  const clouds = cloudsOf(coder, wgsl), rooms = roomsOf(coder, wgsl, { held, nameOf: (node) => SAME.get(node) }), theirs = ShaderChunks.get(device, wgsl ? 'wgsl' : 'glsl');
  /** A chunk of PlayCanvas with some of its lines changed. Another version of it may have others, and then this has to be looked at again. */
  const changed = (name, ...changes) => changes.reduce((code, [from, to]) => { if (!code.includes(from)) throw new Error(`This version of PlayCanvas has another ${name}: «${from}» is not in it`); return code.replaceAll(from, to); }, theirs.get(name));

  // How much of its surroundings a surface mirrors, as WorldLight in the engine has it: MIRRORS of what shines, and the rest of what is dull. SPARK makes up for the light that
  // rough surfaces throw to and fro.
  const mirrored = `{
    ${l1} rough = 1.0 - litArgs_gloss; ${l1} low = min(litArgs_gloss * litArgs_gloss, exp2(clamp(dot(litArgs_worldNormal, dViewDirW), 0.0, 1.0) * -9.28)) * litArgs_gloss - rough * 0.0275 + 0.0425;
    ${l1} partA = 1.04 - low * 1.04 - rough * 0.572; ${l1} partB = low * 1.04 + rough * 0.022 - 0.04; ${l1} left = 1.0 - partA - partB;
    ${l3} f0 = litArgs_specularity; ${l3} once = f0 * partA + partB; ${l3} lost = ((1.0 - f0) * 0.047619 + f0) * left; MIRRORS = (once + once * lost / (1.0 - lost)) * ${held('islandAround')};
    ${l1} bare = 0.04 * partA + partB; ${l1} gone = (0.96 * 0.047619 + 0.04) * left; dDiffuseLight = dDiffuseLight * (1.0 - bare - bare * gone / (1.0 - gone));
    SPARK = 1.0 + f0 * (1.0 / max(partA + partB, 0.01) - 1.0); }`;
  /** What comes of the light from around and, in rooms, in its place, by kind. */
  const AROUND = {
    room: `{ ${rooms.fill} ${l4} shade = roomDay(vPositionW, litArgs_worldNormal); ${l3} up = normalize(mix(litArgs_worldNormal * 0.35 + ${v3}(0.0, 1.0, 0.0), litArgs_worldNormal, shade.w));
      ${l3} without = dDiffuseLight; dDiffuseLight = ${v3}(0.0); addAmbient(up); ${l3} above = dDiffuseLight; dDiffuseLight = (without + above - dull) * shade.xyz; MIRRORS *= shade.xyz;
      litArgs_emission += islandPaint * roomGlow(vPositionW, litArgs_worldNormal).xyz; ROOMOUT = shade.w; }`,
    // As WhaleLight has it: nothing shines under water, and what light comes from below comes from the sea, not from land.
    whale: `{ ${l1} dry = smoothstep(-0.35, 0.12, vPositionW.y); ${l3} sea = mix(${v3}(1.0), ${v3}(0.42, 0.86, 1.30), 1.0 - smoothstep(-0.6, 0.15, normalize(vNormalW).y)); SPARK *= dry; MIRRORS *= dry; dDiffuseLight *= sea; }`,
  };
  const ambient = wgsl ? 'dDiffuseLight = dDiffuseLight * litArgs_ambient;' : 'dDiffuseLight *= litArgs_ambient;', shaded = `shadow = mix(1.0, shadow, ${held('light{i}_shadowIntensity')});`;
  const backend = (kind) => changed('litForwardBackendPS', ['dDiffuseLight = dDiffuseLight * (1.0 - litArgs_specularity);', `${l3} dull = dDiffuseLight;\n${mirrored}`], ['#ifdef LIT_SEPARATE_AMBIENT', `${AROUND[kind] ?? ''}\n#ifdef LIT_SEPARATE_AMBIENT`],
    [ambient, `dDiffuseLight *= ${held('islandAround')};`], ['dReflection.rgb * getFresnel(', 'dReflection.rgb * getMirrored('].map((text) => (wgsl ? text : text.replace(' * ', ' *= '))),
    // The atlas of PlayCanvas holds a roughness of 2/11 in each step, where its own shader takes 2/10.
    ['addReflection(dReflDirW, litArgs_gloss);', 'addReflection(dReflDirW, litArgs_gloss * 1.1 - 0.1);']);
  // The sun is the one light with a direction. What a game adds stays as it is.
  const ahead = `dLightDirNormW = ${held('light{i}_direction')};`, sun = (kind) => changed('lightFunctionLightPS', [ahead, `${ahead} lightColor = lightColor * cloudAt(vPositionW, ${held('islandClouds')});`], [shaded, `${shaded}
    ${kind === 'through' ? `#if LIGHT{i}TYPE == DIRECTIONAL
      dDiffuseLight += lightColor * ${v3}(1.10, 1.0, 0.42) * shadow * (max(dot(litArgs_worldNormal, dLightDirNormW), 0.0) * 0.45 + pow(max(dot(dViewDirW, dLightDirNormW), 0.0), 3.0) * 1.5);
    #endif` : ''}`]);
  // three.js looks the sun up from the surface as it is lit, bumps and all, and right there: PlayCanvas would go on towards the sun, by 3 cm here, and leaves would throw less shade on each other.
  const out = changed('lightFunctionShadowPS', ['dVertexNormalW', 'litArgs_worldNormal'], ['saturate(positionInShadowSpace.z) - 0.0001', 'saturate(positionInShadowSpace.z)']);
  // Sparks as three.js has them: GGX, and the share of Schlick. PlayCanvas gives a light π times less than three.js does.
  const sparks = wgsl
    ? `fn getLightSpecular(h: vec3f, reflDir: vec3f, worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f, gloss: f32, tbn: mat3x3f) -> f32 {
  let a = (1.0 - gloss) * (1.0 - gloss); let a2 = a * a; let nl = clamp(dot(worldNormal, -lightDirNorm), 0.0, 1.0); let nv = clamp(dot(worldNormal, viewDir), 0.0, 1.0); let nh = clamp(dot(worldNormal, h), 0.0, 1.0);
  let v = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 0.000001); let d = nh * nh * (a2 - 1.0) + 1.0; return v * a2 / (d * d);
}`
    : `float getLightSpecular(vec3 h, vec3 reflDir, vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm, float gloss, mat3 tbn) {
  float a = (1.0 - gloss) * (1.0 - gloss), a2 = a * a, nl = clamp(dot(worldNormal, -lightDirNorm), 0.0, 1.0), nv = clamp(dot(worldNormal, viewDir), 0.0, 1.0), nh = clamp(dot(worldNormal, h), 0.0, 1.0);
  float v = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 0.000001), d = nh * nh * (a2 - 1.0) + 1.0; return v * a2 / (d * d);
}`;
  const shares = wgsl
    ? 'fn getFresnel(cosTheta: f32, gloss: f32, specularity: vec3f) -> vec3f { let c = clamp(cosTheta, 0.0, 1.0); let f = exp2((-5.55473 * c - 6.98316) * c); return (specularity * (1.0 - f) + f) * SPARK; }\nfn getMirrored(cosTheta: f32, gloss: f32, specularity: vec3f) -> vec3f { return MIRRORS; }'
    : 'vec3 getFresnel(float cosTheta, float gloss, vec3 specularity) { float c = clamp(cosTheta, 0.0, 1.0), f = exp2((-5.55473 * c - 6.98316) * c); return (specularity * (1.0 - f) + f) * SPARK; }\nvec3 getMirrored(float cosTheta, float gloss, vec3 specularity) { return MIRRORS; }';
  // The rougher a surface, the more of what it mirrors lies straight ahead of it, as three.js has it.
  const mirrorsTo = changed('reflDirPS', ['normalize(-reflect(viewDir, worldNormal))', 'normalize(mix(-reflect(viewDir, worldNormal), worldNormal, pow(1.0 - gloss, 4.0)))']);
  const keep = (type, name) => (wgsl ? `var<private> ${name}: ${type};` : `${type === 'f32' ? 'float' : 'vec3'} ${name};`), words = [keep('vec3f', 'MIRRORS'), keep('vec3f', 'SPARK'), clouds].join('\n');
  const make = (kind) => ({
    header: kind === 'room' ? `${words}\n${keep('f32', 'ROOMOUT')}\n${rooms.header}` : words, fields: kind === 'room' ? rooms.fields : {},
    chunks: { litForwardBackendPS: backend(kind), lightFunctionLightPS: sun(kind), lightFunctionShadowPS: out, lightSpecularBlinnPS: sparks, fresnelSchlickPS: shares, reflDirPS: mirrorsTo },
  });
  const made = new Map(), get = (kind) => { if (!made.has(kind)) made.set(kind, make(kind)); return made.get(kind); };
  return Object.assign(get, { room: rooms.of });
}
