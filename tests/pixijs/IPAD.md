# PixiJS 3D with WebGPU on an iPad: evidence, plan and open doubts

The tools named here (`repro/`, `ipad*.mjs`, `submits.mjs`, `tiny.mjs`) served once and are in the history at `db63c72`, in `trial-pixi/`.

Device: iPad Pro 12.9 (6th generation, M2), iPadOS 27.2.1, Safari 27.2, driven by safaridriver in one window. pixi.js 8.24.0, @pixi/3d 0.2.1. Same page address for both engines, canvas 1988x1383 (medium) and 2385x1659 (high).

## Measured
1. three.js r188 `WebGPURenderer`, medium: stays with WebGPU and draws 60 frames a second (street, far, walking). High: 1 to 22 frames a second.
2. PixiJS, WebGPU, low (no MSAA, no mist, no bloom, 91 MB of textures): stays, 60 frames a second, 2 of 2.
3. PixiJS, WebGPU, medium and high: the graphics process of Safari ends in many of the openings, 3.3 to 5 s after the page starts, about 0.3 s after the first real picture, once before it. `device.lost` says `destroyed` with an empty message, for both devices of the page. No uncaptured WebGPU error comes before. The app then starts again with WebGL 2, as planned, and draws 16 to 24 frames a second there.
4. When it stays (some openings) it draws only 11 (medium) and 8 (high) frames a second, whereas three.js draws 60 in medium. JavaScript takes 1.3 ms of that at most.
5. Medium with `samples: 0`: stayed 2 of 2 at first (lost later, see below). The 60 and 39 frames a second counted animation callbacks, not pictures, so they prove nothing about speed. With `tileBasedGpu: false`: lost once of 2, once stayed. Few repetitions, because Safari closes the automation session after some losses.
6. One crash report of `com.apple.WebKit.GPU` (20:07): `WebGPU::crashGPUProcess<9u>` in the completion handler of `Queue::commitMTLCommandBuffer`; in WebKit's source 9 is `kIOGPUCommandBufferCallbackErrorInvalidResource`. The other losses left no report. WebKit main also ends the process when a command buffer takes over 3 s (`scheduleCommandBufferWatchdog`); whether 27.2 has that is not known.
7. pixijs/pixijs#12344: Safari 27.2 loses the device with `antialias: true` since pixi 8.22, because WebKit 27 fills textures of a pass that was not submitted yet when something else is submitted. pixi 8.23 stopped asking for transient textures there and made its own per-frame submit a `writeBuffer`.

## Changed so far
- `src/prepare.js`: all pipelines are made with `createRenderPipelineAsync` in a picture that draws nothing; afterwards everything is drawn. Did not cure it.
- `src/island.js`, `CAREFUL` (Safari 27): culling by the processor, since `ComputeSystemGpu.renderEnd` of @pixi/3d submits in every picture while the pass is open; textures are sent before a picture begins; no smaller sizes are drawn of a texture that is still empty. `submits.mjs` counts submits during an open pass in Chrome: 409 before, 0 now, in a whole visit. Published, and the iPad still lost the device in 5 of 8 openings, and is as slow.
- The app starts again with WebGL 2 on every loss of the device that it did not cause.

- A loss while the shaders are made left the app waiting for ever, as Safari tells of it only when it is asked for something. `prepare` now asks once a second, and the app goes on with WebGL 2. `stuck.mjs` plays such a loss in Chrome.
- One more round after that, `out/ipad-repeat.mjs`: usual lost 1 of 1, without MSAA (`samples: 0`) lost 1 of 1. So without MSAA is no cure either: 1 loss in 3 openings. Safari then closed the automation session.

## Choice for now
The app starts with WebGL 2 in Safari 27, and `?api=webgpu` still asks for WebGPU. It is a precaution, not a cure: WebGL 2 draws 16 to 24 frames a second there, below the 60 that PLAN.md asks for. The package takes the renderer that the game made, so there the game chooses.
Codex (request_major_revision, 0.97) asks for: a set number of openings and a loss rate that is good enough, frames counted from real pictures with the API checked, and the look compared for each choice. None of this is done yet, so PixiJS stays out of `main` and of the selector.

## A small scene without the island (2026-12-31; its files are in the history at `db63c72`, `trial-pixi/repro/`)
All on the same iPad, Safari 27.2. Every opening is in `out/repro-ipad.jsonl`.
1. `cull: 'gpu'` submits once in every picture while a pass is open (195 of 195 in Chrome), yet boxes stayed in every opening: 400 to 100 000 copies, up to 640 shapes, shadows, bloom, MSAA. So those submits alone do not lose the card, and there is nothing to report to PixiJS 3D about them.
2. Safari needs about 0.85 s for every new program of PixiJS 3D: 5 materials 4.2 s, 10 materials 8.4 to 9.0 s, 30 materials 16 s and more, with the page frozen all that time. The same 10 again: 53 ms. With WebGL: 2.8 s. Chrome on the Mac: 1.5 s.
3. Without any library (`tiny.mjs`): a pipeline takes 5 ms, and 310 ms as soon as its shader reads a texture (`textureSample`, `textureSampleLevel`, `textureSampleGrad`, `textureLoad`). Eight textures 351 ms, so it is a price for each pipeline. Eight pipelines at once take as long as one after the other. The same shader again: 1 ms. So this is Safari, not PixiJS.
4. The whole island with programs that no cache had: 85 pipelines asked for, none ready after 31 s, page frozen for 47 s, and then the card was lost.

So there are two failures. A: making many new shaders freezes Safari until the page or the card goes. B: with all shaders in the cache the card was still lost, after 3 pictures (00:29, error 9). The cause of B is not known.
**Correction:** the screening of the island by parts (batches, then what is indoors) told little about B: every part left out changed the shaders, so most openings met A. Do not use it to blame a material.
The numbers for WebGPU above, and all openings with it, were taken with a `prepare` that left out two draws that PixiJS makes only once (see NEXT.md, step 1). That does not explain a loss of the card, but WebGPU was not opened on the iPad again since.

## Doubts
A. What makes the graphics process end now? Which experiment, in few openings, tells best between: an invalid or freed resource (textures or buffers that are destroyed while a submitted command buffer uses them: `createCube` destroys its target, `TexturePool`, resizing, `refresh()` making the cube twice), depth-stencil MSAA (`depth24plus-stencil8` x4 with usage 20, sampled or copied), the 3 s watchdog, and memory?
B. Why is PixiJS 5 times slower than three.js with WebGPU in Safari, but only 1.2 to 1.5 times on the Mac in Chrome? The passes and sizes are the same by design.
C. If it cannot be cured from outside PixiJS: is WebGPU without MSAA plus an own smoothing pass, or WebGL 2, the honest choice for Safari 27 until Safari 28, and which should be the default?

## Limits
Native objects, materials, lights and shadows of PixiJS only; official extension points; no change inside node_modules. Equal detail to three.js. One Safari window; few openings.
