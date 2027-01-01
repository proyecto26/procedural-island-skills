// Babylon.js asks each mesh of a scene many things in every picture, and an island has a thousand that never move. This leaves those questions out.
import { SmartArray } from '@babylonjs/core/Misc/smartArray.js';

/**
 * In every picture Babylon.js asks each mesh whether it is ready and where it is. Nothing of that changes for what stands still on an island, so it only gets to see the rest.
 * It also asks for each shadow whether its shader is ready: for what the island has, once is enough.
 */
export function askFewer(scene, generators) {
  const usual = scene.getActiveMeshCandidates, living = new SmartArray(256), sure = new Map(); let others = [], counted = -1;
  const recount = () => { counted = -1; }, seenBy = [scene.onNewMeshAddedObservable, scene.onMeshRemovedObservable].map((on) => [on, on.add(recount)]);
  function count() {
    if (counted === scene.meshes.length) return; counted = scene.meshes.length; others = scene.meshes.filter((m) => !m.island);
    living.reset(); for (const m of scene.meshes) if (!m.island || !m.isWorldMatrixFrozen) living.push(m);
  }
  scene.getActiveMeshCandidates = () => { count(); return living; };
  for (const generator of generators) {
    const asks = generator.isReady.bind(generator);
    generator.isReady = (part, copies, clear) => {
      if (sure.get(part) === generator) { generator._opacityTexture = null; return true; }
      const is = asks(part, copies, clear); if (is && part.getMesh().island) sure.set(part, generator); return is;
    };
  }
  return {
    /** The meshes of the game. */
    get others() { count(); return others; },
    /** Has everything asked once more, as after a change of size or of world. */
    forget() { sure.clear(); },
    dispose() { for (const [on, mine] of seenBy) on.remove(mine); scene.getActiveMeshCandidates = usual; },
  };
}
