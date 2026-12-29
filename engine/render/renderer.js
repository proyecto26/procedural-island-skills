import * as THREE from 'three/webgpu';

/**
 * A graphics device with all of WebGPU, or nothing. Many phones have only a part of it, which cannot smooth the edges of an HDR
 * picture. WebGL 2 can. Left to itself, three.js would take the part.
 */
async function fullDevice({ powerPreference, requiredLimits }) {
  try {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference }), device = await adapter?.requestDevice({ requiredFeatures: [...adapter.features], requiredLimits });
    // It may be lost from the start.
    return device && !(await Promise.race([device.lost, null])) ? device : undefined;
  } catch { return undefined; }
}

/**
 * The renderer that draws a world. It uses WebGPU where that was found to be faster and WebGL 2 everywhere else, without any other change:
 * `renderer.backend.isWebGPUBackend` tells which of them it is. `prefer` asks for one, 'webgpu' or 'webgl', as a menu of a game may do.
 * Where there is no WebGPU it is WebGL 2 in any case. `onDeviceLost` is called when the graphics card gives up, which it may do at any time. The rest
 * of the options go to three.js, such as `canvas`, or a `device` of WebGPU that the game shares with something else.
 *
 * Chrome, Edge and all that are built like them say 'Google Inc.'. Safari has WebGPU too, and so have all browsers of an iPhone, but version 26.5 takes
 * twice as long to start with it for the first time as with WebGL 2, and up to 2.4 times as long for a picture. That of Firefox was not tried.
 */
export async function createRenderer({ forceWebGL, prefer = forceWebGL || navigator.vendor !== 'Google Inc.' ? 'webgl' : 'webgpu', device: shared, onDeviceLost, powerPreference = 'high-performance', ...options } = {}) {
  const device = shared ?? (prefer === 'webgpu' ? await fullDevice({ powerPreference, ...options }) : undefined);
  const renderer = new THREE.WebGPURenderer({ powerPreference, ...options, device, forceWebGL: !device }), { dispose, onDeviceLost: stop } = renderer;
  // A canvas that something else has drawn on cannot change over to WebGPU.
  if (device && !renderer.domElement.getContext('webgpu')) { if (!shared) device.destroy(); return createRenderer({ powerPreference, ...options, onDeviceLost, prefer: 'webgl' }); }
  // Three.js frees a device only if it has asked for it itself.
  if (device && !shared) renderer.dispose = async () => { await dispose.call(renderer); device.destroy(); };
  renderer.onDeviceLost = (info) => { stop.call(renderer, info); onDeviceLost?.(info); };
  await renderer.init();
  return renderer;
}

/** Makes a renderer ready to draw for the engine, whatever the game has set there, and returns what sets it all as it was. */
export function take(renderer) {
  const was = THREE.RendererUtils.resetRendererState(renderer), { depth, stencil } = renderer, far = renderer.getClearDepth();
  // But the colour that is behind everything stays that of the game.
  renderer.setClearColor(was.clearColor, was.clearAlpha); renderer.setClearDepth(1);
  return () => { THREE.RendererUtils.restoreRendererState(renderer, was); renderer.setClearDepth(far); Object.assign(renderer, { depth, stencil }); };
}
/** Works with a renderer, and leaves it as it was found, whatever happens on the way. */
export const borrow = (renderer, work) => { const back = take(renderer); try { return work(); } finally { back(); } };
