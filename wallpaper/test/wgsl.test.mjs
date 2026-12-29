import assert from 'node:assert/strict';
import test from 'node:test';
import { plainer } from '../app/wgsl.js';

test('levels of textures', () => {
  assert.equal(plainer('a = textureLoad( t, vec2<u32>( b ), u32( 0.0 ) );'), 'a = textureLoad( t, vec2<u32>( b ), 0i );');
  assert.equal(plainer('a = textureSampleLevel( t, s, ( p * vec2<f32>( 0.09, 0 ) ), 0 ).x + textureSampleLevel( t, s, textureSampleLevel( u, s, q, 0 ).xy, 2 ).y;'), 'a = textureSampleLevel( t, s, ( p * vec2<f32>( 0.09, 0 ) ), 0.0 ).x + textureSampleLevel( t, s, textureSampleLevel( u, s, q, 0.0 ).xy, 2.0 ).y;');
  for (const same of ['textureSampleLevel( t, s, p, 0.0 )', 'textureSampleLevel( t, s, p, v )', 'u32( x )', 'textureSample( t, s, vec2( 0, 0 ) )']) assert.equal(plainer(same), same);
});
