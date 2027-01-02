import * as THREE from 'three/webgpu';
import { attribute, cos, fract, Fn, min, normalGeometry, positionGeometry, sin, smoothstep, transformNormalToView, varying, vec3 } from 'three/tsl';
import { stream } from '../core/random.js';
import { insideBuilding } from '../build/plans.js';
import { SHARED } from './detail.js';
import { WIND } from './leaves.js';
import { WorldLight, WorldMaterial } from './material.js';

/** How far a leaf flies in metres, how many seconds it takes, how many ways there are at most, and how many leaves fly on each. */
const FAR = 20, LIFE = 8, MOST = 5000, EACH = 6, STEPS = 40;
const PETALS = ['#f3c4cb', '#f7dadd', '#e9a9b6'], COLORS = { cherry: PETALS, maple: ['#c25a28', '#d88a35', '#a03a24'], birch: ['#d9b64a', '#c9b45a'], oak: ['#8f9a3c', '#a8923a'], willow: ['#a9b85e', '#c2bd62'], flower: ['#f7dadd', '#f4efe2', '#e8c75a'] };

/** Where leaves fly: { x, y, z } of the start, `fall` to the end, `lift` in the middle. Each way is clear of the ground and of houses. */
export function driftOf(world) {
  const { field, trees, flowers, buildings } = world, r = stream(world.seed, 'drift'), starts = [], ways = [];
  for (const [name, spots] of Object.entries(trees)) if (COLORS[name]) for (const t of spots) for (let i = name === 'cherry' ? 90 : name === 'maple' ? 40 : 16; i > 0; i--) starts.push({ name, x: t.x + r.around(1.8) * t.scale, z: t.z + r.around(1.8) * t.scale, up: r.range(2.4, 5.2) * t.scale });
  for (let i = 0; i < flowers.length; i += 5 * 3) starts.push({ name: 'flower', x: flowers[i], z: flowers[i + 2], up: r.range(0.3, 0.6) });
  for (let i = starts.length - 1; i > 0; i--) { const j = r.int(0, i); [starts[i], starts[j]] = [starts[j], starts[i]]; }
  for (const { name, x, z, up } of starts) {
    if (ways.length === MOST) break;
    const ground = (t) => Math.max(0, field.heightAt(x + WIND.x * FAR * t, z + WIND.z * FAR * t)), y = ground(0) + up, fall = ground(1) + 0.1 - y; let lift = r.range(0.4, 1.8), clear = true;
    for (let k = 0; k <= STEPS && clear; k++) {
      const t = k / STEPS; if (k && k < STEPS) lift = Math.max(lift, (ground(t) + 0.3 - y - fall * t) / (4 * t * (1 - t)));
      clear = !buildings.some((b) => insideBuilding(b, x + WIND.x * FAR * t, z + WIND.z * FAR * t, 1.2));
    }
    if (clear && lift < 9) ways.push({ x, y, z, fall, lift, name });
  }
  return ways;
}

/** Petals and leaves in the air. There are none in the usual wind, 1, and all of them from 3 on. Nothing is made before the first time that it blows harder. */
export function createDrift(world) {
  const geometry = new THREE.InstancedBufferGeometry(), mesh = Object.assign(new THREE.Mesh(geometry, look()), { name: 'drift', frustumCulled: false, visible: false, receiveShadow: true }); let count = 0;
  function fill() {
    const ways = driftOf(world), r = stream(world.seed, 'leaves'), color = new THREE.Color(), source = [], way = [], tone = [];
    // Pointed at the stalk, round at the other end, and hollow like a spoon.
    const rim = [[-0.5, 0], [-0.2, 0.2], [0.15, 0.3], [0.42, 0.17], [0.5, 0], [0.42, -0.17], [0.15, -0.3], [-0.2, -0.2]].flatMap(([x, z]) => [x, (x * x + z * z) * 0.7, z]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(rim, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(rim.map((v, i) => (i % 3 === 1 ? 1 : -v * 0.8)), 3)); geometry.setIndex([1, 2, 3, 4, 5, 6].flatMap((i) => [0, i, i + 1]));
    for (let k = 0; k < EACH; k++) for (const w of ways) { const aside = r.around(0.6); source.push(w.x - WIND.z * aside, w.y, w.z + WIND.x * aside, r.next()); way.push(w.fall, w.lift, (w.name === 'flower' || w.name === 'cherry' ? 0.065 : 0.1) * r.range(0.75, 1.25)); tone.push(...color.set(r.pick(COLORS[w.name])).toArray()); }
    for (const [name, data, size] of [['source', source, 4], ['way', way, 3], ['tone', tone, 3]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(data), size));
    return ways.length * EACH;
  }
  return { mesh, update(wind) { if (wind > 1) count ||= fill(); geometry.instanceCount = Math.round(count * THREE.MathUtils.clamp((wind - 1) / 2, 0, 1)); mesh.visible = geometry.instanceCount > 0; } };
}

function look() {
  const { uTime } = SHARED, source = attribute('source', 'vec4'), way = attribute('way', 'vec3'), luck = source.w, material = new WorldMaterial({ key: 'drift', side: THREE.DoubleSide, roughness: 0.8, light: () => new WorldLight(true) });
  // A leaf turns over and over as it flies.
  const turned = (v) => { const a = uTime.mul(luck.mul(3).add(2.5)).add(luck.mul(40)), b = uTime.mul(luck.mul(2).add(1.5)).add(luck.mul(90)), x = v.x.mul(cos(a)).sub(v.y.mul(sin(a))), y = v.x.mul(sin(a)).add(v.y.mul(cos(a))); return vec3(x, y.mul(cos(b)).sub(v.z.mul(sin(b))), y.mul(sin(b)).add(v.z.mul(cos(b)))); };
  material.positionNode = Fn(() => {
    const t = fract(uTime.div(LIFE).add(luck.mul(61.7))).toVar(), swing = sin(uTime.mul(1.7).add(luck.mul(50))).mul(0.35).mul(min(t.mul(4), 1)), size = way.z.mul(smoothstep(0, 0.06, t)).mul(smoothstep(0.94, 1, t).oneMinus());
    return source.xyz.add(vec3(WIND.x, 0, WIND.z).mul(t.mul(FAR))).add(vec3(swing.mul(-WIND.z), way.x.mul(t).add(way.y.mul(4).mul(t).mul(t.oneMinus())), swing.mul(WIND.x))).add(turned(positionGeometry).mul(size));
  })();
  return Object.assign(material, { normalNode: varying(transformNormalToView(turned(normalGeometry))).normalize(), colorNode: varying(attribute('tone', 'vec3')) });
}
