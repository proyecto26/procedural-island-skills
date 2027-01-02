import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, Discard, dot, exp, float, floor, Fn, fract, If, length, max, min, mix, normalize, positionGeometry, pow, sin, smoothstep, sqrt, step, varying, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { stream } from '../core/random.js';
import { placeOn, whaleAt, whaleEvents } from '../world/whale.js';
import { cloudShade, fbmWith, grainOf, shared } from './detail.js';
import { ebb, islandHash } from './noise.js';
import { airUniforms } from './sky.js';

const TAU = Math.PI * 2;

/**
 * What a whale throws into the air. For each thing that whaleEvents names: how many puffs, and for how many seconds one can see them.
 * `jets` and `jet`: water flies up in fingers. That many are thrown, each with a direction of its own, and every puff belongs to one.
 * `make` gets a random stream, the puff's share of the way through the list, `on` with functions that give a place on the body some seconds after the event and how fast it moves, and its jet.
 * It gives its birth, place, speed, seconds of life, first and last size, how hard the air holds it, its weight, whether it is water (true) or mist, and how dense it is.
 */
const KINDS = {
  /** Its breath: a bushy cloud from both blowholes at once, with a few heavy drops. */
  blow: { count: 120, lasts: 5, make(r, share, on) {
    const after = 0.7 * share * share, water = r.chance(0.3), p = on.body(after, 2.5, r.around(0.07), 0.78), a = r.range(0, TAU), wide = r.next() ** 0.6 * (water ? 2.2 : 1.7), up = (water ? r.range(4, 8) : r.range(6, 12)) * (1 - 0.35 * share);
    return { after, p, v: [p.vx * 0.6 + Math.cos(a) * wide, up, p.vz * 0.6 + Math.sin(a) * wide], life: water ? r.range(0.9, 1.5) : r.range(1.8, 4.2), size: water ? [0.14, 0.5] : [0.16, r.range(0.9, 1.7)], hold: water ? 0.7 : 2.6, weight: water ? 9.8 : 0.25, water, dense: water ? 0.8 : 0.26 };
  } },
  /** Its flukes shed water in the air: a curtain that falls from their back edge. */
  flukes: { count: 170, lasts: 4, make(r, share, on) {
    const after = 2.2 * share ** 1.4, p = on.body(after, r.range(12.7, 13.3), r.around(2.1), 0.02), thin = 1 - 0.6 * share;
    return { after, p, v: [p.vx * 0.7 + r.around(0.25), p.vy * 0.6 + r.around(0.2), p.vz * 0.7 + r.around(0.25)], life: r.range(0.5, 1.1), size: [0.14 * thin, 0.42 * thin], hold: 0.35, weight: 9.8, water: true, dense: 0.8 };
  } },
  /** It breaks through the surface: fingers of water around its body, and streams that run off its chin and its flippers on the way up. */
  leap: { count: 420, lasts: 4.2, jets: 30, jet: (r) => ({ a: r.range(0, TAU), after: 1.0 * r.next() ** 1.3, out: r.range(0.9, 3.4), up: r.range(3.0, 7.6) }), make(r, share, on, jet) {
    if (share < 0.55) {
      const root = r.next(), p = on.collar(jet.after + root * 0.22, 1.35, jet.a + r.around(0.10)), slow = 1 - 0.6 * root;
      return { after: jet.after + root * 0.22, p, v: [p.ox * jet.out * slow + r.around(0.25), jet.up * slow, p.oz * jet.out * slow + r.around(0.25)], life: r.range(0.8, 1.5), size: [0.26 + 0.20 * root, 0.60 + 0.60 * root], hold: 0.45, weight: 9.8, water: true, dense: 1 };
    }
    const after = 0.25 + 1.9 * r.next(), chin = r.chance(0.4), side = r.pick([-1, 1]), p = chin ? on.body(after, r.range(0.3, 6), side * r.range(0.3, 1.0), -0.85) : on.flipper(after, side, r.range(0.4, 4.2));
    return { after, p, v: [p.vx * 0.8 + r.around(0.3), p.vy * 0.7 + r.around(0.3), p.vz * 0.8 + r.around(0.3)], life: r.range(0.6, 1.3), size: [0.10, r.range(0.28, 0.5)], hold: 0.4, weight: 9.8, water: true, dense: p.y > 0.3 ? 0.75 : 0 };
  } },
  /** It falls back on its side: fingers of water fly up on both sides along its whole length, and mist hangs over the place. */
  land: { count: 860, lasts: 7, jets: 62, jet(r) {
    const d = 5.2 + r.around(6), strong = 1 - 0.55 * ((d - 5.2) / 6) ** 2;
    return { d, side: r.pick([-1, 1]), after: 0.05 + Math.abs(d - 4) * 0.045 + 0.25 * r.next() ** 2, out: r.range(1.0, 7.4) * strong, up: r.range(4.6, 12.6) * strong, along: r.around(1.9) };
  }, make(r, share, on, jet) {
    const mist = share > 0.80, root = r.next(), after = jet.after + root * (mist ? 0.9 : 0.16), p = on.body(after, jet.d + r.around(0.25), 0, 0), c = Math.cos(p.heading), s = Math.sin(p.heading), slow = mist ? 0.45 : 1 - 0.72 * root, out = jet.side * jet.out * slow, off = jet.side * (0.7 + 0.7 * r.next());
    const place = { ...p, x: p.x + c * off, y: 0.05, z: p.z - s * off }, v = [c * out + s * jet.along * slow + r.around(0.35), jet.up * slow + r.around(0.4), -s * out + c * jet.along * slow + r.around(0.35)];
    return mist ? { after, p: place, v, life: r.range(2.4, 5), size: [0.6, r.range(2.0, 3.4)], hold: 1.5, weight: 0.5, water: false, dense: 0.20 } : { after, p: place, v, life: r.range(1.1, 2.1), size: [0.30 + 0.34 * root, 0.75 + 1.05 * root], hold: 0.40, weight: 9.8, water: true, dense: 1 };
  } },
};
const NAMES = Object.keys(KINDS), ALL = NAMES.reduce((sum, name) => sum + KINDS[name].count, 0);

/** Round drops, at most one in each cell of a grid and one in some of them. From afar, where a pixel is `coarse` cells wide, only their average is left. */
function beads(p, share, coarse) {
  const id = floor(p).toVar(), luck = islandHash(id).toVar(), wide = fract(luck.mul(31)).mul(0.26).add(0.16).mul(smoothstep(0, 0.10, share.sub(luck))).toVar();
  const one = ebb(wide.add(0.001), wide.mul(0.45), length(p.sub(id).sub(0.5).sub(vec2(fract(luck.mul(13)), fract(luck.mul(57))).sub(0.5).mul(wide.mul(2).oneMinus()))));
  return mix(one, share.mul(0.16), smoothstep(0.5, 1.2, coarse));
}

// What each puff knows. source: place and time of birth. way: speed at first, seconds of life. look: size at first and at last, how hard the air holds it, weight. sort: water (1) or mist (0), how dense, a number of its own.
const source = attribute('source', 'vec4'), way = attribute('way', 'vec4'), look = attribute('look', 'vec4'), sort = attribute('sort', 'vec3');
/** What it hands to its pixels: where they are on its square, there in metres, and in the world. */
const at = varying(positionGeometry.xy), kind = varying(sort), metres = varyingProperty('vec2', 'vMetres'), place = varyingProperty('vec3', 'vPlace');

/** Where each corner of a puff lies in the world. A puff that is not in the air has all of them in one place, so nothing of it is drawn. */
function spraySquare(now) {
  return Fn(() => {
    const seconds = now.sub(source.w).toVar(), age = seconds.div(max(way.w, 0.01)).toVar(), corner = vec3(0).toVar(); metres.assign(vec2(0)); place.assign(vec3(0));
    If(seconds.greaterThanEqual(0).and(age.lessThanEqual(1)).and(sort.y.greaterThan(0)), () => {
      // Pulled down by its weight, held by the air, and mist is taken along by the wind.
      const end = vec3(0.8, 0, 0.55).mul(0.9).mul(sort.x.oneMinus()).sub(vec3(0, look.w.div(look.z), 0)).toVar(), left = exp(look.z.mul(seconds).negate()).toVar();
      const to = source.xyz.add(end.mul(seconds)).add(way.xyz.sub(end).mul(left.oneMinus()).div(look.z)).toVar(), speed = end.add(way.xyz.sub(end).mul(left));
      const size = mix(look.x, look.y, age.oneMinus().mul(age.oneMinus()).oneMinus()).toVar(), turn = sort.z.add(seconds.mul(0.25).mul(fract(sort.z).sub(0.5))).toVar();
      // Water is drawn out along the way it flies.
      const along = cameraViewMatrix.mul(vec4(speed, 0)).xy.toVar(), axis = mix(vec2(cos(turn), sin(turn)), along.div(max(length(along), 0.01)), step(0.5, sort.x)).toVar(), off = positionGeometry.xy.mul(size).mul(vec2(sort.x.mul(min(length(along).mul(0.12), 0.9)).add(1), 1)).toVar();
      const shift = axis.mul(off.x).add(vec2(axis.y.negate(), axis.x).mul(off.y)).toVar(), v = cameraViewMatrix; metres.assign(positionGeometry.xy.mul(size));
      // The rows of the view matrix are the right and the up of the camera.
      place.assign(to.add(vec3(v[0].x, v[1].x, v[2].x).mul(shift.x)).add(vec3(v[0].y, v[1].y, v[2].y).mul(shift.y))); corner.assign(place);
    });
    return corner;
  })();
}

function sprayLook(now, { uSunDir, uSunColor, uSkyTop, uHorizon }, uStrength, uAmbient) {
  const age = varying(now.sub(source.w).div(max(way.w, 0.01)));
  return Fn(() => {
    const r = length(at).toVar(), a = float(0).toVar(), m = metres.add(kind.z.mul(7)).toVar(), grain = grainOf(m), wide = grainOf(at), coarse = length(abs(grain[0]).add(abs(grain[1]))).toVar();
    If(kind.x.greaterThan(0.5), () => {
      // Water tears as it flies: white froth first, then strings and drops.
      const froth = fbmWith(m.mul(3.1), grain, 3.1).mul(0.55).add(fbmWith(m.mul(9).add(3), grain, 9).mul(0.45)), share = mix(0.95, 0.10, smoothstep(0, 0.9, age)).toVar();
      a.assign(max(smoothstep(0, 0.20, froth.sub(0.30).sub(age.mul(0.62))).mul(0.92), max(beads(m.mul(11), share.mul(0.75), coarse.mul(11)), beads(m.mul(27), share, coarse.mul(27)).mul(0.8))));
      a.mulAssign(ebb(1, 0.25, r.add(fbmWith(at.mul(1.6).add(kind.z), wide, 1.6).sub(0.5).mul(0.9))).mul(smoothstep(0, 0.05, age)).mul(ebb(1, 0.7, age)));
    }).Else(() => {
      a.assign(smoothstep(0.10, 1, r.add(fbmWith(at.mul(1.5).add(kind.z.mul(3)).add(now.mul(0.06)), wide, 1.5).sub(0.5).mul(1.5))).oneMinus().mul(smoothstep(0, 0.05, age)).mul(pow(max(age.oneMinus(), 0), 1.5)));
    });
    a.mulAssign(kind.y.mul(smoothstep(-0.10, 0.45, place.y))); Discard(a.lessThan(0.004));
    // Each puff is lit like a ball, and those near the water lie in the shade of the others. Against the sun fine drops glow.
    const facing = dot(vec3(at, sqrt(max(r.mul(r).oneMinus(), 0))), cameraViewMatrix.mul(vec4(uSunDir, 0)).xyz), lit = facing.mul(0.5).add(0.5).mul(mix(0.50, 1, smoothstep(0, 2.6, place.y))).mul(fract(kind.z.mul(3.7)).mul(0.42).add(0.72)).toVar(), through = pow(max(dot(normalize(place.sub(cameraPosition)), uSunDir), 0), 5);
    const light = uSunColor.mul(uStrength).mul(cloudShade(place)).mul(lit.mul(0.190).add(through.mul(0.28)).add(0.035)).add(mix(uHorizon, uSkyTop, 0.5).mul(uAmbient).mul(lit.mul(0.34).add(0.46)));
    return vec4(vec3(0.88, 0.93, 0.95).mul(light), min(a, 1));
  })();
}

/**
 * All the spray of one whale in a single draw. It hides nothing and lies over the water, so it must be drawn after it: `water.setGround({ …, whale })` sees to that.
 * Where every drop goes follows from the time of the event alone, so it looks the same after a jump in time and on every machine.
 */
export function createSpray(whale, atmosphere) {
  const geometry = new THREE.InstancedBufferGeometry(), list = (size) => new THREE.InstancedBufferAttribute(new Float32Array(ALL * size), size).setUsage(THREE.DynamicDrawUsage), source = list(4), way = list(4), look = list(4), sort = list(3), shown = {}; let born = 0;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); geometry.setIndex([0, 1, 2, 1, 3, 2]); geometry.instanceCount = ALL;
  Object.entries({ source, way, look, sort }).forEach(([name, a]) => geometry.setAttribute(name, a));
  const uNow = shared(0), uStrength = shared(1), uAmbient = shared(1), sky = airUniforms(atmosphere), shape = spraySquare(uNow), material = Object.assign(new THREE.NodeMaterial(), { transparent: true, depthWrite: false, fog: false, vertexNode: cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(shape, 1))), fragmentNode: sprayLook(uNow, sky, uStrength, uAmbient) });
  Object.assign(material.userData, { shape, values: { ...sky, uNow, uStrength, uAmbient } });
  const mesh = Object.assign(new THREE.Mesh(geometry, material), { name: 'spray', frustumCulled: false, visible: false, renderOrder: 3 });

  /** Writes down where every puff of an event begins. Times count from `born`, or a clock that has run for days would be too coarse for them. */
  function fill(name, event, first) {
    const kind = KINDS[name], r = stream(Math.round(event * 10), name), jets = Array.from({ length: kind.jets ?? 0 }, () => kind.jet(r)), LATER = 0.04, known = new Map();
    /** Its pose, one for every 20 ms: hundreds of puffs begin at almost the same moments. */
    const poseAt = (after) => { const k = Math.round(after / 0.02); return known.get(k) ?? known.set(k, whaleAt(whale, event + k * 0.02)).get(k); };
    /** A place on the body, and its speed. `where` takes a pose and says how far behind the snout, to the side and up it is. */
    const moving = (after, where) => { const pose = poseAt(after), next = poseAt(after + LATER), p = placeOn(pose, ...where(pose)), q = placeOn(next, ...where(next)); return { ...p, vx: (q.x - p.x) / LATER, vy: (q.y - p.y) / LATER, vz: (q.z - p.z) / LATER, heading: pose.heading }; };
    const on = {
      body: (after, d, x, y) => moving(after, () => [d, x, y]),
      /** `u` metres out along a flipper, side 1 for the left one. */
      flipper: (after, side, u) => moving(after, (pose) => { const { sweep, lift } = pose.flippers[side > 0 ? 0 : 1], out = u * Math.cos(lift); return [4.7 + out * Math.sin(sweep), side * (0.8 + out * Math.cos(sweep)), -0.84 + u * Math.sin(lift)]; }),
      /** A ring on the water around the place where its body goes through it. ox, oz: the way out from there. */
      collar(after, wide, a) {
        const pose = poseAt(after); let d = 5.5; for (let i = 0; i < 12; i++) if (pose.joints[i].y > 0 !== pose.joints[i + 1].y > 0) { d = i + pose.joints[i].y / (pose.joints[i].y - pose.joints[i + 1].y); break; }
        const middle = placeOn(pose, d), ox = Math.cos(a), oz = Math.sin(a); return { x: middle.x + ox * wide, y: 0.05, z: middle.z + oz * wide, ox, oz };
      },
    };
    for (let i = 0; i < kind.count; i++) {
      const { after, p, v, life, size, hold, weight, water, dense } = kind.make(r, i / kind.count, on, jets[i % jets.length]), k = first + i;
      source.setXYZW(k, p.x, p.y, p.z, event + after - born); way.setXYZW(k, ...v, life); look.setXYZW(k, ...size, hold, weight); sort.setXYZ(k, water ? 1 : 0, dense, r.range(0, 50));
    }
  }
  return {
    mesh, now: uNow,
    update(time) {
      const now = {}; for (const e of whaleEvents(time - 7, time)) if (KINDS[e.kind] && time - e.time < KINDS[e.kind].lasts) now[e.kind] = e.time;
      mesh.visible = NAMES.some((name) => now[name] !== undefined); uStrength.value = atmosphere.strength; uAmbient.value = atmosphere.ambient;
      if (!mesh.visible) return;
      // Everything is written again when something new happens, from the same moment on, so that times stay small.
      if (NAMES.some((name) => now[name] !== undefined && now[name] !== shown[name])) {
        born = Math.floor(time / 64) * 64; let first = 0;
        for (const name of NAMES) { if (now[name] !== undefined) fill(name, now[name], first); else for (let i = 0; i < KINDS[name].count; i++) sort.setY(first + i, 0); shown[name] = now[name]; first += KINDS[name].count; }
        for (const a of [source, way, look, sort]) a.needsUpdate = true;
      }
      uNow.value = time - born;
    },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
