// The light of the day in PixiJS 3D: the sun with its shadows, and the light from all around.
import * as THREE from 'three/webgpu';
import { property, vec4 } from 'three/tsl';
import { Box, DirectionalLight, Vector3 } from '@pixi/3d';
import { details } from '@engine/render/detail.js';
import { createSurroundings } from '@engine/render/sky.js';
import { apart, createAround, LONG, REST } from '@ports/around.js';
import { createCube } from './cube.js';
import { everywhere } from './shapes.js';

const srgb = (c) => c.clone().convertLinearToSRGB().toArray().map((v) => Math.min(1, v));
/** How many hours the sun goes on before the shadows of the whole island follow it. */
const STEP = 0.1;
/** A new cube is made no sooner than so many pictures after the last, as PixiJS filters it with 1024 looks for each of its pixels. */
const PICTURES = 6;

/** With `whole` there is a second light, which holds the shadows of the whole island, for the shafts of light in the haze and for the sea. It shines on nothing: see `onlyShadow` in careful.js. */
export function createDaylight(renderer, { coder, atmosphere, textures, view3d, whole }) {
  const shadow = () => ({ bounds: everywhere(), bias: 0.0001, normalBias: 0.04 }), surroundings = createSurroundings(atmosphere), around = createAround(surroundings, atmosphere);
  const sun = new DirectionalLight({ castShadow: true, shadow: shadow() }), wide = whole ? new DirectionalLight({ color: 0, intensity: 0, castShadow: true, shadow: { ...shadow(), update: 'manual' } }) : null;
  view3d.root.addChild(sun); if (wide) view3d.root.addChild(wide);
  /** It has no strength of its own in PixiJS 3D, so that is in the picture. */
  const AROUND = coder.pass('around', vec4(surroundings.along(property('vec3', 'PLACE')).rgb, 1), {}, surroundings.values), tint = new THREE.Color(), pictureOf = (name) => textures.of(details()[name.toLowerCase()]);
  let last = null, moved = 0, since = 0, litFor = null, castFor = null, made = null, taking = false;

  const turn = (light) => { const { x, y, z } = atmosphere.sunDirection; light.position.set(x * 100, y * 100, z * 100); light.lookAt({ x: 0, y: 0, z: 0 }); };
  const take = () => { wide?.refreshShadows(); taking = true; };
  function cast() { castFor = atmosphere.hour; if (wide) { turn(wide); take(); } }
  function make() {
    litFor = atmosphere.hour; since = 0; made?.cube.destroy(true);
    made = { strong: around.strong(), cube: createCube(renderer, AROUND, pictureOf, { ground: (down) => surroundings.ground(down, tint).toArray(), strength: atmosphere.ambient }) };
  }
  function use() { const old = view3d.environment; view3d.environment = made.cube; around.made(made.strong); made = null; old?.destroy(true); }

  return {
    around, sun, wide,
    /** Whether the shadows of the whole island are taken with the next picture. */
    get taking() { return taking; },
    taken() { taking = false; },
    /** Has all of it made again with the next `update`. */
    refresh() { litFor = null; take(); },
    /** Has the shadows of the whole island fit a world. */
    fit({ radius }) { if (!wide) return; const side = radius * 1.3; wide.shadow.bounds = new Box(new Vector3(-side, -12, -side), new Vector3(side, 60, side)); take(); },
    /** The sharp shadows lie `reach` metres around `target`. PixiJS turns the box towards the sun and adds a tenth: these sides come out as exactly `reach`. It lies further from the sun, to hold all that they fall on. */
    aim(target, reach) {
      const { x, y, z } = atmosphere.sunDirection, flat = Math.max(0.01, Math.hypot(x, z)), r = reach / 1.1, side = (r * flat * 2) / (Math.abs(x) + Math.abs(z) || 0.01), high = (r * 2 * (1 - Math.abs(y))) / flat;
      sun.shadow.bounds = Box.fromCenterSize(new Vector3(target.x - x * reach * 2, target.y - y * reach * 2, target.z - z * reach * 2), new Vector3(side, high, side));
    },
    /** Brings the light to the hour. A jump gets all of it at once, as `atOnce` does. Otherwise one of these in a picture: the colours are drawn, PixiJS filters them, the shadows are taken. */
    update(atOnce) {
      const { hour } = atmosphere, now = performance.now(); if (hour !== last) moved = now; last = hour; since++; if (litFor === hour && castFor === hour && !made) return;
      const still = now - moved > REST, far = litFor === null ? Infinity : apart(hour, litFor);
      sun.color = srgb(atmosphere.sunColor); sun.intensity = atmosphere.strength; turn(sun); around.follow();
      if (atOnce || far >= 1) { if (litFor !== hour) make(); if (made) use(); cast(); }
      else if (made) use();
      else if (since >= PICTURES && ((still && far) || far >= LONG || around.off)) make();
      else if (apart(hour, castFor) >= (still ? 1e-9 : STEP)) cast();
      around.follow();
    },
    dispose() { made?.cube.destroy(true); view3d.environment?.destroy(true); },
  };
}
