// What our light does beyond that of PixiJS 3D, as shader bits for its own materials: clouds that dim the sun, leaves it shines through, rooms lit by their windows, fires and lamps, a whale
// that is half under water, and water that sees what is behind it.
import { cloudsOf, roomsOf } from '@ports/light.js';

const BEHIND = { name: 'waterBehind', gpu: { header: `
fn pixelsBehind() -> vec2<f32> { return camera.uViewportUVScale * vec2<f32>(textureDimensions(uOpaqueDepthTexture)); }
fn sampleBehindDirect(uv: vec2<f32>) -> vec4<f32> {
  let at = clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)) * camera.uViewportUVScale; let size = vec2<f32>(textureDimensions(uOpaqueDepthTexture));
  let d = textureLoad(uOpaqueDepthTexture, min(vec2<i32>(at * size), vec2<i32>(camera.uViewportUVScale * size) - 1), 0);
  return vec4<f32>(decodeToLinear(textureSampleLevel(uOpaqueColorTexture, uBrdfLutSampler, at, 0.0).rgb), camera.uProjectionMatrix[3].z / (d + camera.uProjectionMatrix[2].z));
}
fn sampleBehind(uv: vec2<f32>) -> vec4<f32> { return sampleBehindDirect(uv); }` }, gl: { fragment: { header: `
float rowOf(float y) { return uProjectionMatrix[1].y > 0.0 ? 1.0 - y : y; }
mat4 uprightProjection() { mat4 m = uProjectionMatrix; float up = sign(m[1].y); for (int i = 0; i < 4; i++) m[i].y *= up; return m; }
vec2 pixelsBehind() { return uViewportUVScale * vec2(textureSize(uOpaqueDepthTexture, 0)); }
vec4 sampleBehindDirect(vec2 uv) {
  vec2 at = clamp(vec2(uv.x, rowOf(uv.y)), 0.0, 1.0) * uViewportUVScale, size = vec2(textureSize(uOpaqueDepthTexture, 0));
  float d = texelFetch(uOpaqueDepthTexture, min(ivec2(at * size), ivec2(uViewportUVScale * size) - 1), 0).r * 2.0 - 1.0;
  return vec4(decodeToLinear(textureLod(uOpaqueColorTexture, at, 0.0).rgb), uProjectionMatrix[3].z / (d + uProjectionMatrix[2].z));
}
vec4 sampleBehind(vec2 uv) { return sampleBehindDirect(uv); }` } } };
/** How much of the sun reaches the water. As with three.js, there are no shadows on it where nobody has the picture that the sun sees of the whole island, which is that of the second light. */
function openWater(wgsl, whole) {
  if (!whole) return '1.0';
  return wgsl ? 'calculateShadow( global.uLightData[ 7 ].y, global.uLightData[ 7 ].z, input.vPosition, vec3<f32>( 0.0, 1.0, 0.0 ), 1.0 )' : 'calculateShadow( getLight( 1 ), vPosition, vec3( 0.0, 1.0, 0.0 ), 1.0 )';
}

/** `whole` says whether there is a shadow map of the whole island. */
export function createShade(wgsl, coder, whole) {
  const v3 = wgsl ? 'vec3<f32>' : 'vec3', l1 = wgsl ? 'let' : 'float', l3 = wgsl ? 'let' : 'vec3', l4 = wgsl ? 'let' : 'vec4', at = wgsl ? 'input.vPosition' : 'vPosition', facing = wgsl ? 'input.vNormal' : 'vNormal';
  const stage = (header, fragment) => (wgsl ? { gpu: { header, fragment } } : { gl: { fragment: { header, ...fragment } } });
  const clouds = cloudsOf(coder, wgsl), rooms = roomsOf(coder, wgsl, { held: (n) => `material.${n}` });

  const ROOM = {
    name: 'roomLight', outputs: { mark: 'f32' }, bindings: { material: rooms.fields }, ...stage(`${wgsl ? 'var<private> ROOMOUT: f32;' : 'float ROOMOUT;'}\n${rooms.header}`, {
      end: 'outputs.mark = 1.0 - 0.5 * step( 0.5, ROOMOUT );', lobePreLighting: rooms.fill,
      lobePostLighting: `{ ${l4} shade = roomDay( ${at}, normal ); ${l3} up = normalize( mix( normal * 0.35 + ${v3}( 0.0, 1.0, 0.0 ), normal, shade.w ) );
        finalColor = ( ambient + ( sampleEnvironment( up, 1.0 ) - sampleEnvironment( normal, 1.0 ) ) * material.aroundNow * albedo * ( 1.0 - metallic ) ) * occlusion * shade.xyz + directLight + emissive + albedo * roomGlow( ${at}, normal ).xyz;
        ROOMOUT = shade.w; }`,
    }),
  };

  const data = wgsl ? 'global.uLightData' : 'uLightData', isSun = `light.${wgsl ? 'kind' : 'type'} == LIGHT_DIRECTIONAL`;
  const table = wgsl ? 'textureSampleLevel( uBrdfLutTexture, uBrdfLutSampler, vec2<f32>( max( dot( normal, viewDir ), 0.0 ), roughness ), 0.0 ).r' : 'texture( uBrdfLutTexture, vec2( max( dot( normal, viewDir ), 0.0 ), roughness ) ).r';
  // How much of the sky a surface mirrors, from the same formula as WorldLight. PixiJS 3D works it out from `fresnelF0`, `f90` and its table, so those are set to what gives that result, and
  // set back before the sun is added.
  const mirrored = `${l1} sleek = 1.0 - roughness; ${l1} low = min( sleek * sleek, exp2( clamp( dot( normal, viewDir ), 0.0, 1.0 ) * -9.28 ) ) * sleek - roughness * 0.0275 + 0.0425;
    ${l1} partA = 1.04 - low * 1.04 - roughness * 0.572; ${l1} partB = low * 1.04 + roughness * 0.022 - 0.04; ${l3} once = fresnelF0 * partA + ${v3}( f90 * partB );
    ${l3} lost = ( ( ${v3}( 1.0 ) - fresnelF0 ) * 0.047619 + fresnelF0 ) * ( 1.0 - partA - partB ); ${l3} mirrored = once + once * lost / ( ${v3}( 1.0 ) - lost );
    ${l3} ownF0 = fresnelF0; ${l1} ownF90 = f90; f90 = 0.0; fresnelF0 = mirrored / max( ${table}, 0.01 );`;
  const shinesThrough = `{ ${l3} away = ${data}[ 2 ].xyz; ${l1} facing = max( dot( normal, -away ), 0.0 );
    ${l1} lit = cloud * calculateShadow( ${wgsl ? `${data}[ 3 ].y, ${data}[ 3 ].z` : 'getLight( 0 )'}, ${at}, normal, max( facing, 0.5 ) );
    finalColor += ${data}[ 1 ].xyz * lit * albedo * ${v3}( 1.10, 1.0, 0.42 ) * INV_PI * ( max( dot( normal, away ), 0.0 ) * 0.45 + pow( max( dot( viewDir, away ), 0.0 ), 3.0 ) * 1.5 ); }`;
  /** The sun and the sky on a surface. `through` lets the sun shine through it, and `seesDetail` says that its own code reads that picture already. */
  const sunBit = (through, seesDetail) => ({
    name: `sunlight${through ? '_through' : ''}${seesDetail ? '' : '_own'}`, bindings: { material: { cloudsAir: 'vec3<f32>', aroundNow: 'vec3<f32>' } }, ...(!seesDetail && { textures: ['detail'] }),
    ...stage(`${wgsl ? '' : 'vec4 sampleDetailDirect( vec2 uv );\n'}${clouds}`, {
      material: mirrored, lobePreLighting: `fresnelF0 = ownF0; f90 = ownF90; ambient *= material.aroundNow; ${l1} cloud = cloudAt( ${at}, material.cloudsAir );`,
      lobePerLight: `if ( ${isSun} ) { directLight -= ( diffuseWeight * albedoOverPI + specular ) * radiance * nDotL * shadow * ( 1.0 - cloud ); }`, ...(through && { lobePostLighting: shinesThrough }),
    }),
  });

  // As WhaleLight has it: nothing shines under water, and what light comes from below comes from the sea, not from land.
  const fragment = {
    lobePreLighting: `${l1} dry = smoothstep( -0.35, 0.12, ${at}.y );`, lobePerLight: `if ( ${isSun} ) { directLight -= specular * radiance * nDotL * shadow * cloud * ( 1.0 - dry ); }`,
    lobePostLighting: `{ ${l3} sky = mirrored * sampleEnvironment( reflect( -viewDir, specularNormal ), roughness ) * material.aroundNow;
      ${l3} sea = mix( ${v3}( 1.0 ), ${v3}( 0.42, 0.86, 1.30 ), 1.0 - smoothstep( -0.6, 0.15, normalize( ${facing} ).y ) ); finalColor += ( ( ambient - sky ) * ( sea - 1.0 ) - sky * ( 1.0 - dry ) ) * occlusion; }`,
  };
  const WHALE = { name: 'whaleLight', ...(wgsl ? { gpu: { fragment } } : { gl: { fragment } }) };
  return { ROOM, WHALE, BEHIND, sunBit, roomValues: rooms.of, sunOnWater: openWater(wgsl, whole) };
}
