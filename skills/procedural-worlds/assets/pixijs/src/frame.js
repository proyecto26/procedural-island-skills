// What PixiJS 3D does for one picture besides drawing the things: copies for the water, the water itself, and the passes of the engine.
import * as P3 from '@pixi/3d';
import { BloomEffect } from '@pixi/3d/extras';
import { TexturePool } from 'pixi.js';
import { details } from '@engine/render/detail.js';
import { IslandPass } from './passes.js';

const HALF = 'rgba16float';
/** What a thing is, for the lamps: a picture of its own beside the colour. Half of what three.js has in the alpha. */
const markBit = (name, end) => ({ name, outputs: { mark: 'f32' }, gpu: { fragment: { end } }, gl: { fragment: { end } } });
const MARK = { name: 'mark', format: 'r8unorm', clearValue: [0.5, 0, 0, 0], bits: { opaque: markBit('markPlain', 'if ( outputs.mark == 0.0 ) { outputs.mark = 0.5; }') } };
/** For grass and what else covers the ground. */
export const THIN = markBit('markThin', 'outputs.mark = 0.25;');

/**
 * Draws the water once everything else is there: over copies of colour and depth, and into the depth, so that haze knows where the water is.
 * PixiJS 3D would make nine smaller sizes of the copy of the colour in every picture, for glass that is not clear. Water needs none of them, so it has a copy of its own, and PixiJS leaves
 * out the other unless a game has glass.
 */
class Water extends P3.ShadedRenderPass {
  constructor(ctx, copy) {
    super({ renderer: ctx.renderer, name: 'water', description: 'Draws water over copies of the scene.', sort: 'distance', level: 'color' });
    this.copies = { color: copy, depth: ctx.opaqueDepth };
  }
  setup(b) { super.setup(b); b.sample(this.copies.color, b.globalTextureBindings.opaqueColor); b.sample(this.copies.depth, b.globalTextureBindings.opaqueDepth); }
}
class WaterPass extends P3.Pass3D {
  stage = 'afterTransparent';
  constructor(from) { super(); this.from = from; }
  build(graph, ctx) { graph.addPass(new Water(ctx, this.from.copy)); }
}
/** The copy stays with this pass from one picture to the next. The graph gives its own pictures to other passes in between, and WebGPU refuses to draw into one that is still there to be read. */
class CopyPass extends P3.Pass3D {
  stage = 'afterOpaque'; held = null;
  /** `size` is that of the picture, in real pixels. */
  constructor(size) { super(); this.size = size; }
  picture() {
    const width = Math.max(1, Math.round(this.size.width)), height = Math.max(1, Math.round(this.size.height)), frame = this.held?.frame;
    if (frame?.width === width && frame.height === height) return this.held;
    this.dispose(); this.held = TexturePool.getOptimalTexture({ width, height, format: HALF }); this.held.source.label = 'behindWater'; return this.held;
  }
  dispose() { if (this.held) TexturePool.returnTexture(this.held); this.held = null; }
  build(graph, { renderer }) { this.copy = graph.importColor(() => this.picture()); graph.addPass(new P3.CopyOpaquePass({ renderer, opaqueColorHandle: this.copy })); }
}

/** With WebGL PixiJS 3D 0.2.1 copies the depth from a target that has none until something was drawn to it, for the scene itself draws to another one with the marks. This opens it, and draws nothing. */
class Open extends P3.RenderPass {
  constructor(renderer, graph) { super({ renderer, name: 'open', bit: P3.RenderPassBit.NONE }); this.graph = graph; }
  setup(b) { b.writeColor(this.graph.sceneColor); b.writeDepth(this.graph.sceneDepth); }
  render() {}
}
class OpenPass extends P3.Pass3D { stage = 'afterOpaque'; build(graph, ctx) { graph.addPass(new Open(ctx.renderer, graph)); } }

/** `finish` is that of ports/finish.js, and `Q` one of QUALITY in the engine. Gives the `passes` for a View3D. */
export function createFrame({ finish, textures, Q, wgsl }) {
  const { passes, size } = finish; let mist = null;
  // PixiJS 3D makes of light what a screen wants after all its effects, and this pass has done so already.
  const v3 = wgsl ? 'vec3<f32>' : 'vec3', light = `RESULT = ${wgsl ? 'vec4<f32>' : 'vec4'}( pow( max( RESULT.xyz, ${v3}( 0.0 ) ), ${v3}( 2.2 ) ), 1.0 );\n`;
  class Light extends P3.PostEffect {
    requiredOutputs = [MARK];
    constructor() { super({ stage: 'beforeToneMapping' }); }
    build(graph, { renderer, input, output }) {
      const half = () => graph.createColor({ resolutionScale: 0.5, format: HALF }), Depth = graph.sceneDepth;
      const pass = (name, code, from, to = half()) => { graph.addPass(new IslandPass(renderer, name, passes[code], from, to)); return to; };
      const Far = pass('mist', 'mist', { Depth, Detail: textures.of(details().detail), Sun: 1 }), open = pass('ao', 'ao', { Color: input, Depth });
      const soften = (name, map) => pass(`${name}_down`, 'down', { Color: pass(`${name}_across`, 'across', { Color: map, Far }), Far });
      mist = Q.mist ? soften('soft_mist', Far) : Far;
      pass('light', 'light', { Color: input, Depth, Mark: graph.getSceneOutput(MARK), Open: soften('soft_ao', open), Mist: mist }, output);
    }
  }
  class Finish extends P3.PostEffect {
    constructor() { super({ stage: 'beforeToneMapping' }); }
    build(graph, { renderer, input, output }) { graph.addPass(new IslandPass(renderer, 'final', passes.final, { Color: input, Mist: mist }, output, light)); }
  }
  const behind = new CopyPass(size), bloom = Q.bloom ? [new BloomEffect({ intensity: 0.12, radius: 0.6 })] : [];
  return { passes: [...(wgsl ? [] : [new OpenPass()]), behind, new WaterPass(behind), new Light(), ...bloom, new Finish()], dispose: () => behind.dispose() };
}
