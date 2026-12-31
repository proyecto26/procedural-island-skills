// The letters of cover.js, as three.js draws them. Those of PixiJS are in trial-pixi/site/letters.js on the branch feat/pixi.
import * as THREE from 'three/webgpu';
import { Discard, Fn, mix, smoothstep, texture, uniform, uv, vec4 } from 'three/tsl';

/** `canvas` has the letters in red and the air around them in green. */
export function createLetters({ scene }, { canvas, atmosphere }) {
  const map = new THREE.CanvasTexture(canvas); map.anisotropy = 8;
  const word = texture(map), colour = uniform(new THREE.Color()), air = uniform(atmosphere.horizon), sky = uniform(atmosphere.top), seen = uniform(1);
  const paint = (fragmentNode, options) => Object.assign(new THREE.NodeMaterial(), { fragmentNode, transparent: true, fog: false, ...options });
  // Haze is added to the finished picture, by distance. An edge that let the bare mountains through would get a dark line, so edges fade into the colour of the air instead.
  const letters = paint(Fn(() => { const a = word.r.toVar(); Discard(a.lessThan(0.3)); return vec4(mix(air, colour, smoothstep(0.3, 0.9, a).mul(mix(0.72, 1, smoothstep(0.1, 0.6, uv().y)))), seen); })());
  // Bluer air around them, or white letters would be lost in a white cloud.
  const around = paint(vec4(mix(air, sky, 0.75), word.g.mul(0.42).mul(seen)), { depthWrite: false });
  const shape = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), group = new THREE.Group(), back = new THREE.Mesh(shape, around); back.position.z = -1; back.renderOrder = 4; group.add(back, new THREE.Mesh(shape, letters)); group.children[1].renderOrder = 5; scene.add(group);
  return {
    /** The canvas holds another name, and may have another size. */
    renew() { map.dispose(); map.needsUpdate = true; },
    hide() { group.visible = false; },
    place({ x, y, z, turn, width, height, shown, tint }) { group.visible = true; group.position.set(x, y, z); group.rotation.y = turn; group.scale.set(width, height, 1); seen.value = shown; colour.value.copy(tint); },
  };
}
