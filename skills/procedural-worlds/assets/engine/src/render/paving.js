import * as THREE from 'three/webgpu';
import { createRandom, stream } from '../core/random.js';
import { drawSimply } from './simple.js';
import { surface } from './surfaces.js';

const CELL = 0.5, JOINT = 0.045;

/** Where the stone of a grid cell lies. The same for every caller, so neighbours agree on the joint between them. */
function site(seed, i, j) { const r = createRandom(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ seed); return { x: (i + 0.5 + (r() - 0.5) * 0.74) * CELL, z: (j + 0.5 + (r() - 0.5) * 0.74) * CELL, luck: r() }; }

/** Keeps the side of a polygon where a * x + b * z <= c. */
function clip(shape, a, b, c) {
  const out = [];
  shape.forEach((p, k) => {
    const q = shape[(k + 1) % shape.length], u = a * p[0] + b * p[1] - c, v = a * q[0] + b * q[1] - c;
    if (u <= 0) out.push(p);
    if (u < 0 !== v < 0) { const t = u / (u - v); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}

/**
 * Stones for the paths. Each one is the cell of ground nearest to its middle, less half a joint all around, so they
 * fit together as if laid by hand. They rise a few centimetres and are only to be seen: `walkAt` leaves them out.
 */
export function createPaving(world) {
  const { field, seed } = world, r = stream(seed, 'paving'), squares = new Map(), tint = new THREE.Color(), n = Math.ceil(field.size / 2 / CELL), group = new THREE.Group();
  for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
    if (field.pathAt((i + 0.5) * CELL, (j + 0.5) * CELL) < 0.2) continue;
    const s = site(seed, i, j), paved = field.pathAt(s.x, s.z), slope = field.slopeAt(s.x, s.z);
    // Towards the sides stones go missing, and what is left of them is smaller.
    if (paved < 0.3 + s.luck * 0.45 || slope > 0.75 || field.riverAt(s.x, s.z) > 0.2) continue;
    let shape = [[-CELL, -CELL], [CELL, -CELL], [CELL, CELL], [-CELL, CELL]];
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a || b) { const o = site(seed, i + a, j + b), dx = o.x - s.x, dz = o.z - s.z, l = Math.hypot(dx, dz) || 1; shape = clip(shape, dx / l, dz / l, l / 2 - JOINT / 2); }
    if (shape.length < 3) continue;
    // Cut every corner twice as blunt as a mason would leave it.
    const round = shape.flatMap((p, k) => { const a = shape.at(k - 1), b = shape[(k + 1) % shape.length], c = 0.27; return [[p[0] + (a[0] - p[0]) * c, p[1] + (a[1] - p[1]) * c], [p[0] + (b[0] - p[0]) * c, p[1] + (b[1] - p[1]) * c]]; });
    const key = `${Math.floor(s.x / 40)},${Math.floor(s.z / 40)}`; if (!squares.has(key)) squares.set(key, { position: [], color: [], index: [], simple: [] });
    const { position, color, index, simple } = squares.get(key), e = 0.25, gx = (field.heightAt(s.x + e, s.z) - field.heightAt(s.x - e, s.z)) / (2 * e) + r.around(0.05), gz = (field.heightAt(s.x, s.z + e) - field.heightAt(s.x, s.z - e)) / (2 * e) + r.around(0.05), y = field.heightAt(s.x, s.z), rise = r.range(0.035, 0.075), size = Math.min(1, 0.78 + paved * 0.24), sides = round.length, first = position.length / 3;
    const tone = r.range(0.62, 1.15); tint.set(r.pick(['#8f8778', '#857f76', '#9a8d78', '#7e7a74', '#8c8069']));
    const put = (px, pz, up, light) => { position.push(s.x + px, y + gx * px + gz * pz + up, s.z + pz); color.push(tint.r * tone * light, tint.g * tone * light, tint.b * tone * light); };
    for (const [k, up, light] of [[1, -0.07, 0.5], [0.985, rise * 0.55, 0.95], [0.84, rise, 1.12]]) for (const [px, pz] of round) put(px * k * size, pz * k * size, up, light);
    put(0, 0, rise * 1.1, 1.05);
    for (let ring = 0; ring < 2; ring++) for (let k = 0; k < sides; k++) { const a = first + ring * sides + k, b = first + ring * sides + ((k + 1) % sides); index.push(a, a + sides, b, b, a + sides, b + sides); }
    // From afar a stone is only its face.
    for (let k = 0; k < sides; k++) { const q = (k + 1) % sides, top = first + 3 * sides; index.push(first + 2 * sides + k, top, first + 2 * sides + q); simple.push(first + sides + k, top, first + sides + q); }
  }
  for (const { position, color, index, simple } of squares.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('bevel', new THREE.BufferAttribute(new Float32Array((position.length / 3) * 4), 4)); g.setIndex(index).computeVertexNormals();
    const mesh = new THREE.Mesh(g.setIndex([...index, ...simple]), surface('stone', true)); drawSimply(mesh, { full: [0, index.length], simple: [index.length, simple.length] });
    mesh.name = 'paving'; mesh.receiveShadow = true; group.add(mesh);
  }
  return group;
}
