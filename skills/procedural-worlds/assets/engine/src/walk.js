import * as THREE from 'three/webgpu';
import { roomAt } from './build/rooms.js';
import { blockedAt, walkAt } from './world/walk.js';

const EYE = 1.62, BODY = 0.27, STEP = 0.4, STEEP = 1.3, WADE = 0.8;
/** Ways past an obstacle, in radians to the left or right of the one wanted: the walker slides along it, the slower the more it is in the way. */
const ASIDE = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.35, -1.35], CLIMB = 1.6;
const KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

/**
 * Walks through a world as somebody in it: W A S D or the arrows move, shift runs, and dragging looks around. On a touch
 * screen a second finger walks on. It shows how a game can use walkAt and blockedAt: both get the height at which the
 * walker is, so stairs lead from one storey to the next. A game brings its own character.
 * `element` is where dragging starts, and `page` what gets the keys.
 */
export function createWalker(camera, element, page = globalThis) {
  const held = new Set(), fingers = new Map(), at = new THREE.Vector3(), usual = {};
  let world = null, yaw = 0, pitch = 0, eye = 0;
  /** Whether one can stand at a place, coming from the height `from`, or from nowhere. */
  const free = (x, z, from) => {
    const y = walkAt(world, x, z, from), { field } = world, ground = field.heightAt(x, z);
    return !blockedAt(world, x, z, BODY, from) && Math.max(0, field.waterAt(x, z) ?? 0) - y < WADE && (from === undefined || (!(y === ground && y > from && field.slopeAt(x, z) > STEEP) && y - from < STEP));
  };
  const listen = { keydown: (e) => { if (world && e.code in KEYS && !/^(INPUT|SELECT)$/.test(e.target.tagName)) e.preventDefault(); held.add(e.code); }, keyup: (e) => held.delete(e.code), blur: () => held.clear() };
  const drag = {
    pointerdown: (e) => fingers.set(e.pointerId, [e.clientX, e.clientY]), pointerup: (e) => fingers.delete(e.pointerId), pointercancel: (e) => fingers.delete(e.pointerId),
    pointermove: (e) => { const from = fingers.get(e.pointerId); if (!from || !world) return; yaw += (e.clientX - from[0]) * 0.0042; pitch = THREE.MathUtils.clamp(pitch + (e.clientY - from[1]) * 0.0036, -1.4, 1.4); fingers.set(e.pointerId, [e.clientX, e.clientY]); },
  };
  for (const [name, does] of Object.entries(listen)) page.addEventListener(name, does); for (const [name, does] of Object.entries(drag)) element.addEventListener(name, does);
  return {
    position: at, get on() { return world !== null; },
    /** Whether the walker is in a room of a house. */
    get indoors() { return world !== null && world.buildings.some((b) => roomAt(b, { x: at.x, y: at.y + EYE, z: at.z }) !== null); },
    /** Starts at the free place nearest to (x, z), looking towards (tx, tz): on the floor of a house that is at the height `y`, or else on the ground or on a ground floor. */
    enter(to, { x, y, z }, { x: tx, z: tz }) {
      if (!world) Object.assign(usual, { fov: camera.fov, near: camera.near }); world = to;
      const place = (from) => { for (let i = 0; i < 4000; i++) { const a = i * 2.39996, r = 0.12 * Math.sqrt(i), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, floor = walkAt(world, px, pz, from); if (free(px, pz, from) && (from === undefined || Math.abs(floor - from) < STEP)) return at.set(px, floor, pz); } };
      if (y === undefined || !place(y)) place(); eye = at.y; held.clear(); yaw = Math.atan2(at.x - tx, at.z - tz); pitch = -0.04; Object.assign(camera, { fov: 62, near: 0.06 }); camera.updateProjectionMatrix();
    },
    leave() { world = null; Object.assign(camera, usual); camera.updateProjectionMatrix(); },
    update(seconds) {
      let ahead = fingers.size > 1 ? 1 : 0, aside = 0; for (const [code, [x, z]] of Object.entries(KEYS)) if (held.has(code)) { aside += x; ahead += z; }
      const long = Math.hypot(ahead, aside); let left = long ? Math.min(seconds, 0.1) * (held.has('ShiftLeft') || held.has('ShiftRight') ? 6.5 : 3.1) : 0;
      const dx = (-Math.sin(yaw) * ahead + Math.cos(yaw) * aside) / (long || 1), dz = (-Math.cos(yaw) * ahead - Math.sin(yaw) * aside) / (long || 1);
      // In short steps, so that nothing thin is jumped over. Climbing takes longer than walking.
      while (left > 1e-4) {
        const s = Math.min(left, 0.08), to = ASIDE.map((a) => { const c = Math.cos(a) * s, d = Math.sin(a) * s, k = Math.cos(a); return [at.x + (dx * c - dz * d) * k, at.z + (dx * d + dz * c) * k]; }).find(([x, z]) => free(x, z, at.y)); if (!to) break;
        const y = walkAt(world, ...to, at.y); left -= Math.hypot(s, (y - at.y) * CLIMB); at.set(to[0], y, to[1]);
      }
      eye += (at.y - eye) * (1 - Math.exp(-seconds * 14)); camera.position.set(at.x, eye + EYE, at.z); camera.rotation.set(pitch, yaw, 0, 'YXZ');
    },
    dispose() { for (const [name, does] of Object.entries(listen)) page.removeEventListener(name, does); for (const [name, does] of Object.entries(drag)) element.removeEventListener(name, does); },
  };
}
