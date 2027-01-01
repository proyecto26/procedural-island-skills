// What the engine hands over, as every port has to read it: what kind of thing an object is, which code it shares with others, and which part of its shape is drawn.
import * as THREE from 'three/webgpu';
import { property } from 'three/tsl';

/** How dense the grass stands, by quality. */
export const GRASS = { low: 0.35, medium: 0.7, high: 1 };

/** What an object of a world is, or null if it is nothing to draw. */
export function kindOf(o) {
  if (!o.isMesh || !o.material.isNodeMaterial) return null;
  if (o.isSkinnedMesh) return 'whale';
  if (o.isInstancedMesh) return 'copies';
  // Petals and leaves in the air have no shape before the wind first blows harder.
  if (o.name === 'drift') return 'petals';
  if (o.geometry.isInstancedBufferGeometry) return o.geometry.instanceCount ? 'puffs' : null;
  return 'one';
}

/** Whether a material of the engine is of one colour, and so needs no code. */
export const isPlain = (source) => !source.look && !source.shape && !source.positionNode && !source.fragmentNode && !source.colorNode;
/** One name for all that shares its code: what it is, whether it has copies, and which numbers its corners carry. The parts of houses do not read `uv`, which only some of their shapes have. */
export function idOf(source, { attributes }, copies) {
  const numbers = Object.entries(attributes).filter(([n]) => n !== 'uv' || !attributes.floorY).map(([n, a]) => `${n}${a.itemSize}${a.isInstancedBufferAttribute ? 'i' : ''}`);
  return [[...new Set([source.key, source.name])].filter(Boolean).join('/'), copies ? 'copies' : 'one', ...numbers.sort()].join('|');
}
/** How to read the value of a field: of the whole, of one in a list, or by a way of its own. */
export const valueOf = ({ node, i, get }) => get ?? (i === undefined ? () => node.value : () => (node.array ?? node.value)[i]);

/** Which parts of the index are drawn in the picture and in the shadows. What lies far away needs less. */
export const rangesOf = (o, camera) => o.userData.ranges?.(camera) ?? { picture: [o.geometry.drawRange.start, o.geometry.drawRange.count] };
export const sameRange = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
/** Gives each object a number of its own, so that what many share can be known by it. */
export function numbering() {
  const numbers = new WeakMap(); let last = 0;
  return (thing) => { if (!numbers.has(thing)) numbers.set(thing, ++last); return numbers.get(thing); };
}

/** The material of smoke, flames and spray, whose own one three.js alone can draw. */
export const puffsOf = ({ name, material: { fragmentNode, userData: { shape, values } } }) => ({ name, key: name, side: THREE.DoubleSide, fragmentNode, positionNode: shape, userData: { values } });

/** The name of their code, which was translated from shapes whose corners are all written out, each with a normal. */
export const idOfPuffs = (source, { attributes }) => idOf(source, { attributes: Object.fromEntries([...Object.entries(attributes), ['normal', { itemSize: 3 }]].map(([name, { itemSize }]) => [name, { itemSize }])) });

// Stands for the picture of the island without the water, which each port takes by itself.
const BEHIND = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter);
/** Gives sea and river the ground and the whale of a world. */
export function fillWater(water, world, view, mirror) {
  water.setGround({ texture: view.groundMap, size: world.field.size, seabed: -9, river: view.river, whale: view.whale });
  water.setBehind(BEHIND, mirror, { open: property('float', 'SUNOPEN') });
}
/** The sea and the river of a world, as far as it has them. */
export const watersOf = (water) => water.group.children.filter((o) => ['sea', 'river'].includes(o.name) && o.visible);
/** The shape and the material of a water, and which textures its code calls by which name. */
export function waterOf(o, view, mirror) {
  const geometry = o.geometry.clone().translate(...o.position.toArray()), up = (_, i) => +(i % 3 === 1);
  if (!geometry.attributes.normal) geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from({ length: geometry.attributes.position.count * 3 }, up), 3));
  const source = { name: o.name, key: `${o.name}:${mirror}`, side: THREE.DoubleSide, wet: true, fragmentNode: o.material.fragmentNode, positionNode: o.userData.shape, userData: { values: o.material.userData.values } };
  return { geometry, source, known: new Map([[BEHIND, 'Behind'], [view.groundMap, 'Ground']]) };
}
