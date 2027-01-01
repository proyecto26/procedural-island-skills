// The light from all around is a picture of the sky that an engine filters, which takes longer than a picture of the game may. So while the hour goes on slowly, as in a game with days,
// `around` makes up for how much brighter or darker the sky has become, and that picture is only made again now and then. When, is for each port to say: these are the limits.
import * as THREE from 'three/webgpu';

/** It is made again after LONG hours, when it is OFF by more than this, or when the hour has stood still for REST milliseconds. */
export const LONG = 0.5, REST = 1500;
const OFF = 0.08;
/** How many hours lie between two. */
export const apart = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

export function createAround(surroundings, atmosphere) {
  const now = new THREE.Vector3(1, 1, 1), then = new THREE.Vector3(1, 1, 1);
  /** About how strong the light from around is now, for red, green and blue. */
  const strong = (to = new THREE.Vector3()) => {
    const { top, horizon } = surroundings.update().air;
    return to.set(top.r, top.g, top.b).multiplyScalar(0.4).add({ x: horizon.r * 0.6, y: horizon.g * 0.6, z: horizon.b * 0.6 }).multiplyScalar(atmosphere.ambient);
  };
  return {
    /** What a surface multiplies the light from around with. */
    value: now, strong,
    /** Takes note of how strong the light was for which the picture now in use was made: from now on there is only the difference to that one to make up for. */
    made(strength) { then.copy(strength); this.follow(); },
    /** Brings `value` up to date. */
    follow() { strong(now).divide(then); },
    even() { now.set(1, 1, 1); },
    get off() { return now.toArray().some((v) => Math.abs(v - 1) > OFF); },
  };
}
