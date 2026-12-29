import { buildBuilding } from '../src/build/buildings.js';
import { Kit } from '../src/build/kit.js';
import { footprint, planBuilding } from '../src/build/plans.js';
import { roomOf } from '../src/build/rooms.js';
import { STYLES } from '../src/build/styles.js';
import { createRiverGeometry } from '../src/render/water.js';
import { generateWorld, reviveWorld } from '../src/world/generate.js';
import { validateWorld } from '../src/world/validate.js';

export const village = generateWorld('village', 26);
/** What the validator says about village 26 with one thing changed. Copies one world instead of making it each time. */
export const broken = (edit) => { const w = reviveWorld(structuredClone(village)); edit(w); return validateWorld(w).join(); };
/** A function that gives the height of the drawn water over a place, read from the triangles of the mesh, or null beside it. */
export function drawnWater(world) {
  const g = createRiverGeometry(world), at = g.attributes.position, size = world.field.step / 2, cells = new Map(), key = (x, z) => `${Math.floor(x / size)},${Math.floor(z / size)}`, points = [];
  for (let i = 0; i < g.drawRange.count; i += 3) {
    const t = [0, 1, 2].map((k) => { const v = g.index.getX(i + k); return [at.getX(v), at.getY(v), at.getZ(v)]; }), lo = [0, 2].map((a) => Math.min(...t.map((p) => p[a]))), hi = [0, 2].map((a) => Math.max(...t.map((p) => p[a]))), seen = new Set();
    for (const x of [lo[0], hi[0]]) for (const z of [lo[1], hi[1]]) seen.add(key(x, z));
    for (const k of seen) (cells.get(k) ?? cells.set(k, []).get(k)).push(t);
    points.push(t);
  }
  const height = (x, z) => {
    for (const [a, b, c] of cells.get(key(x, z)) ?? []) {
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]), u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
      if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) return a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
    }
    return null;
  };
  return { height, triangles: points, geometry: g };
}
export const partsOf = (plan) => { const kit = new Kit(); buildBuilding(kit, plan); return kit; };
/** Every kind and style of building that can be entered. */
export const kinds = [...Object.keys(STYLES).filter((s) => s !== 'town').map((style) => ({ kind: 'house', style })), { kind: 'town', style: 'town' }];
/** The first `count` plans of each of them. */
export const plans = (count) => kinds.flatMap((k) => Array.from({ length: count }, (_, seed) => planBuilding(seed * 31 + 7, k)));
/** A building at a place, as a world has it. */
export const standing = (plan, at = { x: 0, y: 0, z: 0, angle: 0 }) => ({ ...at, plan, reach: Math.max(...footprint(plan).map((f) => Math.hypot(f.x, f.z) + (f.r ?? Math.hypot(f.w, f.d) / 2))) });
/** Every storey of a plan, as [its number, its room, a name for messages]. */
export const storeys = (plan) => Array.from({ length: plan.floors }, (_, k) => [k, roomOf(plan, k), `${plan.style} ${plan.seed}, storey ${k}`]);

/** What a page has and Node has not, as far as the engine asks for it. Nothing is painted on its canvas. */
export function pretendPage() {
  const paint = new Proxy({}, { get: (_, key) => (key === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
  Object.assign(globalThis, { self: globalThis, devicePixelRatio: 1, document: { createElement: () => ({ getContext: () => paint }) }, requestAnimationFrame: (draw) => setTimeout(draw), cancelAnimationFrame: clearTimeout });
  for (const name of ['ImageBitmap', 'HTMLImageElement', 'HTMLVideoElement', 'VideoFrame', 'OffscreenCanvas', 'GPURenderBundleEncoder', 'GPUTextureUsage', 'GPUBufferUsage', 'GPUMapMode']) globalThis[name] ??= class {};
}
/**
 * Where a shader reads a picture inside an `if` that only some pixels enter. A graphics card cannot tell there how fine the picture must be, and WebGPU
 * forbids it. An `if` that asks for uniforms alone is the same for every pixel, and a picture that is compared with a depth has one size only.
 */
export function blindReads(shader) {
  if (/gl_Position|@vertex/.test(shader)) return [];
  const compared = new Set([...shader.matchAll(/ \w*sampler\w*Shadow (\w+);/g)].map(([, name]) => name)), open = [], found = []; let reads = /\W(?:texture\( (\w+)|textureSample(?:Bias)?\(|dFd[xy]\(|dpd[xy]\(|fwidth\()/g, inside, closed = false;
  for (const line of shader.split('\n')) {
    // A function that reads one does so wherever it is called.
    if (!open.length) [, inside] = /^\s*(?:fn|\w+) (\w+)\s*\(.*\{\s*$/.exec(line) ?? [];
    if ([...line.matchAll(reads)].some(([, picture]) => !compared.has(picture))) { if (open.includes(true)) found.push(line.trim().slice(0, 90)); if (inside) reads = new RegExp(`${reads.source}|\\W${inside}\\(`, 'g'); }
    const [, when] = /\bif \((.*)\) \{/.exec(line) ?? []; for (const c of line) if (c === '}') closed = open.pop(); else if (c === '{') open.push(when ? /[a-z]\w*/i.test(when.replace(/\b(?:\w+\.)?nodeUniform\d+\b/g, '')) : /\belse\b/.test(line) && closed);
  }
  return found;
}
/** Something of WebGPU that does nothing: each of its methods gives another one. */
export const idle = (own = {}) => new Proxy(own, { get: (_, name) => own[name] ?? (/^(begin|configure|copy|create|destroy|draw|end|execute|finish|get|push|set|submit|unmap|write)/.test(String(name)) ? () => idle() : undefined) });
/** The `navigator.gpu` of a browser whose WebGPU draws nothing and finds no fault. It puts the text of each shader into `shaders`, and what is to be made of them into `pipelines`. `own` replaces parts of its device. */
export function pretendGpu(shaders, pipelines = [], own = {}) {
  const make = ({ label, depthStencil }) => { if (depthStencil && !depthStencil.format) throw new TypeError(`${label} has a depthStencil without its format`); pipelines.push(label); return idle(); }, device = idle({
    features: new Set(['core-features-and-limits', 'float32-filterable']), limits: { maxUniformBufferBindingSize: 65536 }, lost: new Promise(() => {}), queue: idle(), popErrorScope: async () => null, createShaderModule: ({ code }) => { shaders.push(code); return idle({ getCompilationInfo: async () => ({ messages: [] }) }); },
    createRenderPipeline: make, createRenderPipelineAsync: async (what) => make(what), createBuffer: ({ size }) => idle({ size, mapAsync: async () => {}, getMappedRange: () => new ArrayBuffer(size) }), ...own,
  });
  return { device, getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => ({ features: device.features, requestDevice: async () => device }) };
}
/** A canvas whose WebGL 2 is of the same kind. */
export function pretendCanvas(shaders) {
  const own = {
    getParameter: (name) => (/VERSION/.test(name) ? 'WebGL 2.0' : /BOX|VIEWPORT/.test(name) ? [0, 0, 64, 64] : 16384), getExtension: (name) => (/multisampled|indexed|multi_draw/.test(name) ? null : {}), getSupportedExtensions: () => [], getContextAttributes: () => ({}), isContextLost: () => false,
    getProgramParameter: () => true, getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '', getUniformBlockIndex: () => 0, getAttribLocation: () => 0, checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE', shaderSource: (_, text) => shaders.push(text),
  };
  // The name of a constant stands for its number.
  const gl = new Proxy(own, { get: (_, name) => own[name] ?? (typeof name === 'string' && name === name.toUpperCase() ? name : () => ({})) });
  return { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: (kind) => (kind === 'webgpu' ? idle() : gl) };
}
