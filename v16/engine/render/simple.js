import * as THREE from 'three/webgpu';

const eye = new THREE.Vector3(), middle = new THREE.Vector3(), edge = new THREE.Vector3();
/** The camera of the last picture. Shadows are drawn from the sun, but only as fine as they look from here. */
let viewer = null;
/** Three calls onBeforeRender in both passes: this tells them apart. */
const shades = (scene) => scene.overrideMaterial?.isShadowPassMaterial === true;

/** Puts a simpler version of a shape behind it, in the same lists. Both need the same attributes, and both an index or neither. */
export function withSimple(shape, simple) {
  const corners = shape.attributes.position.count, [full, less] = [shape, simple].map((g) => (g.index ?? g.attributes.position).count);
  if (shape.index) shape.setIndex([...shape.index.array, ...Array.from(simple.index.array, (i) => i + corners)]);
  for (const [name, a] of Object.entries(shape.attributes)) {
    const b = simple.attributes[name].array, both = new Float32Array(a.array.length + b.length); both.set(a.array); both.set(b, a.array.length);
    shape.setAttribute(name, new THREE.BufferAttribute(both, a.itemSize));
  }
  shape.userData.ranges = { full: [0, full], simple: [full, less] };
  return shape;
}

/**
 * Draws a mesh with less detail the farther away it is. `levels` goes from near to far: { far, picture, shadow }, where the last
 * two say which part of its index to draw, as [first, count]. A renderer that is not of three.js asks `userData.ranges(camera)` for them. `far` is a distance for a lens of 90 degrees: longer ones see details
 * from farther. Except while it is being drawn the mesh has its nearest level, which is what a Raycaster hits.
 */
export function drawLevels(mesh, levels) {
  // It may get another geometry later, so ask for it every time.
  const sphere = () => { const sized = mesh.isInstancedMesh ? mesh : mesh.geometry; if (!sized.boundingSphere) sized.computeBoundingSphere(); return sized.boundingSphere; }, use = (range) => mesh.geometry.setDrawRange(...range), [near] = levels;
  const at = (camera) => {
    // In metres of the mesh, even if the whole world has been made larger or smaller.
    const { center, radius } = sphere(), { matrixWorld } = mesh, metre = edge.setFromMatrixColumn(matrixWorld, 0).length();
    const away = (eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(middle.copy(center).applyMatrix4(matrixWorld)) / metre - radius) / camera.projectionMatrix.elements[5];
    let level = near; for (const next of levels) if (away > next.far) level = next; return level;
  };
  sphere(); use(near.picture); mesh.userData.ranges = (camera) => { const { picture, shadow } = at(camera); return { picture, shadow }; };
  mesh.onBeforeRender = (_, scene, camera) => {
    if (shades(scene)) return use((viewer ? at(viewer) : near).shadow);
    if (!scene.overrideMaterial) viewer = camera;
    use(at(camera).picture);
  };
  mesh.onAfterRender = () => use(near.picture);
}

/** Draws the simple version of a shape in shadows, and in the picture when it is too far away to tell. `ranges` are those of `withSimple`. */
export function drawSimply(mesh, { full, simple }, far = 16) { drawLevels(mesh, [{ far: 0, picture: full, shadow: simple }, { far, picture: simple, shadow: simple }]); }

/**
 * The same for copies that stand far from each other, like trees: each is drawn in full or simply by its own distance, and all of
 * them simply in shadows. Add `group` to the scene instead of the mesh, and call `update` before every picture with the place of
 * the camera and `projectionMatrix.elements[5]`, its lens.
 */
export function byDistance(mesh, { full, simple }, far) {
  const { geometry, count } = mesh, parts = { picture: full, shadow: simple }, plain = { picture: simple, shadow: simple }, at = mesh.instanceMatrix.array.slice(), colors = mesh.instanceColor?.array.slice(), away = new Uint8Array(count), rest = new THREE.InstancedMesh(geometry, mesh.material, count), group = new THREE.Group();
  if (colors) rest.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(colors.length), 3);
  mesh.computeBoundingSphere(); for (const k of ['boundingSphere', 'name', 'castShadow', 'receiveShadow']) rest[k] = mesh[k];
  // They share one shape. Whenever nothing is being drawn it shows the full one.
  const use = (range) => geometry.setDrawRange(...range); use(full); mesh.userData.ranges = () => parts; rest.userData.ranges = () => plain;
  mesh.onBeforeRender = (_, scene) => use(shades(scene) ? simple : full); rest.onBeforeRender = () => use(simple); mesh.onAfterRender = rest.onAfterRender = () => use(full);
  const sort = () => {
    const n = [0, 0]; for (let i = 0; i < count; i++) { const to = away[i] ? rest : mesh, j = n[away[i]]++; to.instanceMatrix.array.set(at.subarray(i * 16, i * 16 + 16), j * 16); if (colors) to.instanceColor.array.set(colors.subarray(i * 3, i * 3 + 3), j * 3); }
    [mesh, rest].forEach((m, k) => { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true; if (colors) m.instanceColor.needsUpdate = true; });
  };
  sort(); group.add(mesh, rest);
  return {
    group,
    update(eye, lens) {
      let moved = false;
      // A copy that has just changed must come a little nearer to change back, or it would flicker.
      for (let i = 0; i < count; i++) { const k = i * 16 + 12, is = Number(Math.hypot(at[k] - eye.x, at[k + 1] - eye.y, at[k + 2] - eye.z) > far * lens * (away[i] ? 0.94 : 1)); if (is !== away[i]) { away[i] = is; moved = true; } }
      if (moved) sort();
    },
  };
}
