// Switches for the island, by changing its text while it is bundled: ?without=water,post,bloom,shadow,batches,soft,early,aa and ?scale=0.5. The app itself has none of this.
import { readFile } from 'node:fs/promises';
const EDITS = {
  'app.js': [
    ['const app = new Application();', `const LAB = globalThis.LAB = new Set((params.get('without') ?? '').split(',')); const STATE = globalThis.STATE = { pictures: 0, lost: null, ready: false, errors: [], began: performance.now() }; const app = new Application();`],
    ['resolution: ratio,', `resolution: ratio * Number(params.get('scale') ?? 1),`],
    ['antialias: QUALITY[quality].samples > 0,', `antialias: QUALITY[quality].samples > 0 && !LAB.has('aa'),`],
    ['function startAgain() {', `function startAgain() { STATE.lost ??= { after: Math.round(performance.now() - STATE.began), pictures: STATE.pictures }; STATE.api = api; return;`],
    ["let lost = false;", `let lost = false; STATE.api = app.renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl'; STATE.size = app.canvas.width + 'x' + app.canvas.height; { const draw = app.render.bind(app); app.render = () => { STATE.pictures++; return draw(); }; } app.renderer.gpu?.device.addEventListener('uncapturederror', (e) => STATE.errors.push(e.error.message)); { const d = app.renderer.gpu?.device; STATE.asked = 0; STATE.made = 0; STATE.took = []; STATE.sync = 0; if (d) { const later = d.createRenderPipelineAsync.bind(d), now = d.createRenderPipeline.bind(d); d.createRenderPipelineAsync = async (it) => { STATE.asked++; const t = performance.now(), p = await later(it); STATE.made++; STATE.took.push([it.label ?? '', it.fragment?.targets.length ?? 0, Math.round(performance.now() - t)]); return p; }; d.createRenderPipeline = (it) => { STATE.sync++; return now(it); }; } if (params.get('fresh')) { const m = d.createShaderModule.bind(d); d.createShaderModule = (it) => m({ ...it, code: it.code + ' const FRESH' + params.get('fresh') + ' = 1.0; ' }); } }`],
    ['window.__WORLD__ = {', `STATE.ready = true; STATE.grown = Math.round(performance.now() - STATE.began); window.__WORLD__ = {`],
    ['await prepare(app.renderer, () => app.render());', `if (!LAB.has('early')) await prepare(app.renderer, () => app.render());`],
  ],
  'island.js': [
    ['new WaterPass(), ...(plain ?', `...(LAB.has('water') ? [] : [new WaterPass()]), ...(plain || LAB.has('post') ?`],
    ['...(Q.bloom ?', `...(Q.bloom && !LAB.has('bloom') ?`],
    ['const sun = new DirectionalLight({ castShadow: true,', `const sun = new DirectionalLight({ castShadow: !LAB.has('shadow'),`],
    ['if (source.room) options.extraBits.push(ROOM.bit);', `if (source.room && !LAB.has('roombit')) options.extraBits.push(ROOM.bit);`],
    ['if (source.room) all = {', `if (source.room && !LAB.has('roombit')) all = {`],
    ['softEdges = softenEdges(renderer)', `softEdges = !LAB.has('soft') && softenEdges(renderer)`],
    ['batch.visible = parts.some((t) => t.shown);', `batch.visible = !LAB.has('batches') && parts.some((t) => t.shown);`],
    // ?skip=leaves|cover (a regular expression) leaves out the copies whose material has such a key; ?without=plain gives all copies one plain material.
    ['const list = copies.filter(pick),', `const skip = new RegExp(new URLSearchParams(location.search).get('skip') || '^$'), turn = (LAB.turn = ((LAB.turn ?? -1) + 1) % 3), list = copies.filter(pick).filter((o) => !skip.test(String(o.material.key)) && !LAB.has('b' + turn)),`],
    ['made = plain ? casterOf(source) : materialOf(', `made = LAB.has('plain') ? (LAB.one ??= { material: new Material3D({ baseColor: 0x88aa66, doubleSided: true }), drawn: 0 }) : plain ? casterOf(source) : materialOf(`],
  ],
  'shade.js': [
    ['sampleEnvironment( up, 1.0 ) - sampleEnvironment( normal, 1.0 )', '${globalThis.LAB?.has("roomaround") ? "vec3<f32>( 0.0 )" : "sampleEnvironment( up, 1.0 ) - sampleEnvironment( normal, 1.0 )"}'],
    ['+ albedo * roomGlow( ${at}, normal ).xyz', '${globalThis.LAB?.has("roomglow") ? "" : `+ albedo * roomGlow( ${at}, normal ).xyz`}'],
  ],
};
export const switches = { name: 'switches', setup(b) { b.onLoad({ filter: /trial-pixi\/src\/(app|island|shade)\.js$/ }, async ({ path }) => { let text = await readFile(path, 'utf8'); for (const [from, to] of EDITS[path.split('/').pop()]) { if (text.split(from).length !== 2) throw new Error(`not there once: ${from}`); text = text.replace(from, () => to); } return { contents: text, loader: 'js' }; }); } };
