// Soft edges for leaves. PixiJS 3D 0.2.1 cuts a masked material off sharply, so thin leaves in front of something bright come out too dark and flicker as they move. Graphics cards can turn
// the alpha of a pixel into how many of its samples are covered, which PixiJS has no option for. This turns it on for the materials whose code holds `SOFT`, and for no others.
// It reaches into the renderer, so with another version it steps aside: edges are sharp then.
export const SOFT = 'soft edges';
const done = new WeakSet();
/** Call it once a renderer exists. Answers whether it could. */
export function softenEdges(renderer) {
  if (done.has(renderer)) return true; const { gl } = renderer;
  if (gl) {
    const system = renderer.shader; if (typeof system?._setProgram !== 'function') return false; const set = system._setProgram; let on = false; const known = new WeakMap(), isSoft = (program) => { let is = known.get(program); if (is === undefined) known.set(program, is = program.fragment.includes(SOFT)); return is; };
    system._setProgram = function (program) { const soft = isSoft(program); if (soft !== on) { on = soft; const now = renderer.gl; now[soft ? 'enable' : 'disable'](now.SAMPLE_ALPHA_TO_COVERAGE); } return set.call(this, program); };
    renderer.runners.contextChange.add({ contextChange() { on = false; } });
  } else {
    const system = renderer.pipeline, device = system?._gpu?.device; if (typeof system?._createPipeline !== 'function' || !device) return false; const make = system._createPipeline;
    system._createPipeline = function (geometry, program, ...rest) {
      const { device: d } = this._gpu; if (!program.fragment.source.includes(SOFT)) return make.call(this, geometry, program, ...rest); const create = d.createRenderPipeline;
      d.createRenderPipeline = (it) => create.call(d, it.multisample?.count > 1 && it.fragment?.targets.length ? { ...it, multisample: { ...it.multisample, alphaToCoverageEnabled: true } } : it);
      try { return make.call(this, geometry, program, ...rest); } finally { delete d.createRenderPipeline; }
    };
  }
  done.add(renderer); return true;
}
