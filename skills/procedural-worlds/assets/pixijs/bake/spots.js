// Where the camera stands for the pictures, and at what moment.
import * as THREE from 'three/webgpu';
import { whaleAt, whaleEvents } from '@engine/world/whale.js';

const MOMENT = 12;
export const SPOTS = {
  street({ world }) { const h = world.buildings[0], a = h.angle + 0.5; return { from: [h.x + Math.sin(a) * 15, h.y + 3.2, h.z + Math.cos(a) * 15], to: [h.x, h.y + 2.2, h.z], walking: true }; },
  window({ view }) { const { at, into } = view.rooms[0].door; return { from: [at.x - into.x * 4.2 + into.z * 2.2, at.y + 1.5, at.z - into.z * 4.2 - into.x * 2.2], to: [at.x + into.x * 3, at.y + 1.1, at.z + into.z * 3], walking: true }; },
  inside({ view }) { const { at, into } = view.rooms[0].door; return { from: [at.x + into.x * 0.9, at.y + 1.6, at.z + into.z * 0.9], to: [at.x + into.x * 4 + into.z * 1.5, at.y + 1.1, at.z + into.z * 4 - into.x * 1.5], walking: true, indoors: true }; },
  far({ world: { center: c } }) { return { from: [c.x + 60, c.y + 22, c.z + 45], to: [c.x, c.y + 5, c.z] }; },
  /** From the sea, low over the water, towards the island. */
  shore({ world: { center: c, radius: r } }) { const a = 0.9; return { from: [c.x + Math.cos(a) * (r + 14), 3, c.z + Math.sin(a) * (r + 14)], to: [c.x + Math.cos(a) * r * 0.5, 3, c.z + Math.sin(a) * r * 0.5] }; },
  /** From where the sun stands, towards a tree: whatever is seen from there is lit. */
  sun({ atmosphere: { sunDirection: d } }) { const [x, y, z] = [47, 7.8, 1.8]; return { from: [x + d.x * 14, y + d.y * 14, z + d.z * 14], to: [x, y, z], walking: true }; },
  /** Beside the whale while it leaps. */
  whale(all) { return beside(all, 'leap', 1.6); }, land(all) { return beside(all, 'land', 0.9); }, blow(all) { return beside(all, 'blow', 0.9); },
};
function beside({ world }, kind, after) {
  const seconds = whaleEvents(MOMENT, MOMENT + 200).find((e) => e.kind === kind).time + after, { x, z } = whaleAt(world.whale, seconds), away = Math.hypot(x, z) || 1;
  return { from: [x + (x / away) * 17 + (z / away) * 8, 8, z + (z / away) * 17 - (x / away) * 8], to: [x, 1.2, z], seconds };
}
export function stand(name, all) {
  if (!SPOTS[name]) throw new Error(`no place called ${name}`); const { seconds = MOMENT, walking = false, indoors = false, from, to } = SPOTS[name](all), { field, radius } = all.world;
  if (!indoors) from[1] = Math.max(from[1], field.heightAt(from[0], from[2]) + 1.8); const position = new THREE.Vector3(...from), target = new THREE.Vector3(...to);
  return { position, target, seconds, walking, indoors, reach: walking ? 24 : THREE.MathUtils.clamp(position.distanceTo(target) * 0.9, 16, radius * 1.25) };
}
