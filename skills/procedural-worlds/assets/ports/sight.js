// What of an island is in sight and what throws a shadow into it, for ports whose engine is not left to find that out.
import * as THREE from 'three/webgpu';

/** `camera` and `atmosphere` are those of the engine. Shadows are looked for `spare` times as far as they are asked for. */
export function createSight({ camera, atmosphere, spare = 1 }) {
  // What the engine shows is what is visible and in nothing that is not.
  const SHOWN = Symbol('shown'); let turn = 0; const isShown = (o) => o[SHOWN] === turn;
  function mark(o, everything) { if (!everything && !o.visible) return; o[SHOWN] = turn; for (let i = 0; i < o.children.length; i++) mark(o.children[i], everything); }
  const sight = new THREE.Frustum(), looking = new THREE.Matrix4(), away = new THREE.Vector3(), aside = new THREE.Vector3(), aloft = new THREE.Vector3();
  return {
    /**
     * Brings all things of a view to this moment, and says in `seen` which are in sight, in `far` how far away those are, and in `shades` which throw a shadow into the box around `target`.
     * `shared` are the shadows that many things throw together. `everything` shows also what is hidden, and `wholly` has all of them throw their shadow.
     */
    sort(view, things, shared, { target, reach, everything, wholly }) {
      turn++; mark(view.root, everything); if (view.whale) mark(view.whale.spray, everything);
      sight.setFromProjectionMatrix(looking.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const d = atmosphere.sunDirection; aside.set(d.z, 0, -d.x).normalize(); aloft.crossVectors(d, aside);
      const lies = (ball) => { if (wholly) return true; away.subVectors(ball.center, target); const edge = reach * spare + ball.radius; return Math.abs(away.dot(aside)) < edge && Math.abs(away.dot(aloft)) < edge; };
      for (const shadow of shared) { shadow.sync(isShown); shadow.shades = shadow.seen && lies(shadow.ball); }
      for (const thing of things) {
        const { o } = thing; thing.sync(isShown(o), everything ? 1 : 0); thing.far = 0; if (everything || !o.frustumCulled || !(thing.seen || thing.shades)) continue;
        if (!thing.ball || thing.moves) { const own = o.isInstancedMesh || o.isSkinnedMesh ? o : o.geometry; if (!own.boundingSphere) continue; (thing.ball ??= new THREE.Sphere()).copy(own.boundingSphere).applyMatrix4(o.matrixWorld); }
        const { ball } = thing; thing.seen &&= sight.intersectsSphere(ball); thing.shades &&= lies(ball); if (thing.seen) thing.far = Math.max(0, ball.center.distanceTo(camera.position) - ball.radius);
      }
    },
  };
}
