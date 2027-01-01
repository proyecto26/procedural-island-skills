# What to finish for PixiJS 3D before Babylon.js

Fourth version, 2026-12-31, after three reviews by Codex (all: major revision; the third is at the end). The second agreed with leaving Safari 27 out and with step 1 first, and what it missed is written in below. PLAN.md holds the goal and the limits; IPAD.md what was measured on the iPad.

## Rule for the selector, unchanged
PixiJS is offered only where it equals three.js. So the public page does not offer it in Safari 27 (iPad, iPhone, Mac), where it is not equal: WebGPU loses the graphics card, and WebGL 2 gives about 21 pictures a second at medium against 60 of three.js with WebGPU. Visitors there keep three.js as today. No lower limit is made for Safari. This takes the iPad out of the way of the release; it comes back when Safari or PixiJS changes, or if step 5 finds the cost. The package still works there with WebGL 2, and its documentation says how fast.

**Offered at first**, each only after it passes step 7, and nothing else: Chrome and Edge on a computer, WebGPU and WebGL 2, high and medium; Chrome on Android with WebGL 2 at low, if the Note 9 passes. Everything else gets three.js, also by a direct link and after a change of API or quality: Safari, every browser of an iPad or iPhone, Firefox, until somebody measures them. If nothing passes, the package can still be released without the selector.

## Order
1. **Package that does not break a game.** Each fault gets a check in `game.mjs` that fails first, in both APIs:
   a. a plain material of PixiJS in a `BatchedMesh3D`, in sight while `prepare` works and while another island is shown;
   b. a start that fails leaves nothing behind: the renderer is free, what the game drew itself still shows, and a second try works. Cases: a shader missing in a good file (thrown inside `createIsland`, after `busy` holds the renderer), `prepare` that rejects at the start, and `prepare` that rejects in `show()`, where the old island is already gone;
   c. the example takes WebGL 2 in Safari 27 and the quality of the public page (low on phones, medium on tablets), by a function that the package exports; who handles the loss of the graphics card is written down and shown in the example.
   **Done 2026-12-31**, all in `game.mjs`, each seen to fail first except the choice for the device. Found on the way, with WebGPU only:
   - a batch of the game that was in sight while `prepare` worked never came back, as PixiJS 3D had kept its empty bundle;
   - `prepare` left out the table for reflections, which PixiJS 3D draws once, so everything lit from around was darker for good (109.9 against 114.8 in the test view). The 92 pictures could not see it: their page does not use `prepare`. **So step 7 has to compare pictures of the app and the package too, not only of `index.html`;**
   - after a start at high quality, one at low or medium was black: PixiJS knows a group of uniforms by names and types and not by the length of its lists (`UniformGroup._signature`, 8.24.0). Worked round in `passes.js`; to be reported to pixijs/pixijs if the owner agrees.
2. **Tools that cannot pass by mistake.** `speed.mjs`: high and medium quality, with the same work for both engines, checked before any time counts: plants (three.js always got all of them in `reference.js`, PixiJS 0.7 at medium; the results so far were at high, where both have all), quality of the passes, size, camera, clock; also a room, three runs of which the worst counts, median 16.7 ms and 95 % under 20 ms, and no frame over 33 ms as the day goes on. `phone-mem.mjs`: a missing sample or a closed browser is a failure; limit 1.2 GB.
   **Reopened 2026-12-31 after the third review, see the end.** `speed.mjs` compares the work first and refuses its old mistake (`fault`: 127 983 against 155 859 copies). `phone.mjs` takes the place of `phone-mem.mjs`: both whole apps in turn, with start, air, walk, whale, and memory with what the driver holds. `start.mjs`: cold and warm openings.
3. **Measure everything once, before mending.** Mac (quiet) with both APIs, and Note 9 with WebGL at low quality, both engines. Unit tests whole on the quiet Mac. Time to the first usable picture, cold and warm, on what will be offered. Count which programs are really different.
   **First results 2026-12-31**, below; to be taken again with the mended tools.
4. **Mend only what 3 shows to be over a limit.** Known candidates: the light of the hour in one frame (22 to 137 ms), late frames with WebGL, the far view. The light may not jump visibly when it is spread over frames. If the Note 9 is over its limits, PixiJS is not offered on phones either, by the same rule.
5. **Fewer programs** only if the start in 3 is over its limit. Limit: from opening to the first picture that answers to a finger, at most 1.3 times three.js, cold and warm, ten openings each, none failed. Otherwise after Babylon.js, with the iPad's speed and the second loss of the card.
6. **The public viewer, on a hidden address.** Selector of engine beside that of the API: keeps island, seed, hour and quality; shared links; adaptive quality; loss of the card; where PixiJS is not offered, and links that ask for it there get three.js; switch off by one line, also for saved links. A change of engine that fails (no file, no start, card lost while shaders are made, card lost twice) ends in three.js with the same island, never in a loop. three.js starts as fast as before: nothing of PixiJS is loaded until it is chosen. `play` and `life` run against this page and not only the trial app.
   **Online 2026-12-31, not hidden, at the owner's request** (`gh-pages`, `v5/`): beside WebGPU / WebGL 2 the page has three.js / PixiJS, in Chrome and those built like it on computers. `node build.mjs site <checkout>` bundles the page's own files with `site/stage.js` and `site/letters.js` in the place of its two that draw. `site.mjs` compares the page with itself: 15 views in both APIs, 30 of 30 within the limits of `compare.mjs`, two views with a wider one for a small patch, for reasons written there (the name on its way in is not mirrored in the sea yet; foam at one mouth of a river at low). `site-play.mjs`: both switches keep the island, hour and quality, no file of the other engine is loaded, a phone gets three.js also by a link, and a missing file or a lost card ends in three.js. So steps 3 to 5 were not all passed before it: seven of 32 speed cases of the Mac are still over 1.3 times three.js, though within 60 pictures a second. Not tried: Edge, a computer without a strong graphics card.
7. **One candidate, everything on it.** Freeze a commit; on it: unit tests, 92 pictures and faults, play, life, leaks, speed, start of the page of step 6, phone, the package installed outside, three.js against its frozen references. Of three.js: up to 75 pixels of 864 000 by 1 of 255 are accepted instead of byte for byte, as the difference comes from rounding. Written with the hash of each file.
8. **Documentation**, last review by Codex, then the owner decides on release 0.3.0 and the selector. Remove the trial folder from the site after that.
9. **Babylon.js.** Begins after the review of 8, with what it will reuse then settled: core without a renderer, names of surfaces and their values, baking, reference scenes, limits. Work of 5 and the Safari questions may go on beside it.

## Results of step 3, 2026-12-31
**Mac (M-series, Chrome 159), `speed.mjs`, 32 cases** (2 APIs, high and medium, street, room, far, whale, clock still and day going on). At 60 Hz, worst of three runs: median 16.7 ms everywhere, 95 % at most 18.6, late frames at most 1.5 %, longest frame 33 ms (WebGL, day going on). Without the limit of the screen PixiJS takes 0.33 to 0.72 times three.js as the day goes on, and with a still clock 1.00 to 1.49 times. **Seven still cases are over the 1.3 of the tool:** WebGPU far 1.33 (high, 6.2 against 4.7 ms) and 1.36 (medium, 5.8 against 4.2); WebGL street 1.39 (5.7 against 4.1) and 1.47 (5.6 against 3.9), room high 1.32 (5.2 against 4.0), far 1.49 (8.2 against 5.5) and 1.45 (7.4 against 5.1).
Where it goes: in WebGL about 1.4 ms of script a frame, `_compact` of PixiJS 3D, which chooses copies in sight for every view, as WebGL 2 cannot do it on the card; in WebGPU waiting for the card, uploads are only 0.45 MB a frame. Tried: `cull: 'off'`. It gains nothing on the Mac (street the same, far 12.5 to 16.9 ms, room 9.1 to 14.8) and makes the Note 9 about 2.5 times slower. Not taken.
**Note 9, Chrome 159, WebGL low, `phone.mjs`, three rounds, warm phone (39 C):** start 24.7 s against 21.8 (1.13 times), mean frame from the air 115 ms against 123, on foot 62 against 147, whale 84 against 84, memory at most 1027 MB against 1033. Before mending the start was 1.49 times: PixiJS makes WebGL programs one by one. `prepare` now gives all of them to the driver first. Neither engine is fluent on this phone: about 9 pictures a second from the air.
**Start on the Mac, `start.mjs`, ten cold and ten warm openings each:** WebGPU 1.06 and 1.07 times three.js (2.9 against 2.7 s), WebGL 1.12 and 1.06. None failed. So step 5 is not needed for the release.
Unit tests 429: 420 passed beside the 92 pictures, 9 ran out of time; the three files alone: 84 of 84. Not yet run whole on the quiet Mac.

## Third review by Codex, 2026-12-31: major revision, 0.99
Checked against the code and the saved numbers. Decided:
- **The limit of 1.3 stays.** It is in PLAN.md, and it is not moved after seeing the results. So on a computer the far view with WebGPU (1.33 and 1.36) and five still cases with WebGL (1.32 to 1.49) are to be mended, or that API is not offered. WebGPU comes first: it is what Chrome takes by itself.
- **No PixiJS in the selector on phones.** The Note 9 misses the limits of PLAN.md (median 33 ms, 95 % 45 ms) in every view: 50 to 117 and 117 to 234 ms. three.js misses them there too, so this is about the island on that phone, not about PixiJS. `phone.mjs` only compared the engines; now it holds these limits as well. `speed.mjs` holds the 60 Hz limits at every quality, and the longest frame no longer depends on three.js. The saved 32 cases, judged again: the same seven fail, only by the ratio.
- **The whale on the phone was not at the same moment.** The app adds up steps of at most 0.1 s, so the clock that `phone.mjs` moves reaches three.js only. Its 1.01 does not count. In `speed.mjs` the blocks of the two engines follow one another on one clock, so with the day going on they see other hours.

Still to do, in this order:
1. Same clock: both engines replay the same moments, in `speed.mjs` and on the phone, checked during the blocks.
2. Start: an island must be seen and a press must be answered, and a blank page must fail; the engine is checked, not only the API; every opening is kept.
3. A failed `show()` on an island that runs, in both APIs, with the batch of the game still there, and a second try.
4. Pictures of the app and of the package after `prepare`, against three.js, with the thresholds of the 92; missing reflections and a black start must be refused.
5. The far view with WebGPU, then WebGL.
6. For step 6: a table of browser, API and quality; Edge is measured on its own or left out. For step 7: one list with every expected case, hash and raw number. `leaks.mjs` counts programs. The light of the hour gets a check for jumps.

## Decided by the owner, 2026-12-31
0.3.0 is released as code in the repo only, without a package on npm. So the check from outside in step 7 installs from the repo, in the way its documentation says.

## Water on fine screens (2026-12-31)

Found on an iPhone 18 Pro Max: stripes in the river, and things from beside it seen in the water. Every screen with more than one pixel for one of CSS had it, computers too. Our checks of the page used one for one, so they missed it.

- The size of the picture came from `uFrameSize` of PixiJS 3D, which counts pixels of CSS. Now it is the size of the picture itself (`pixelsBehind`).
- With WebGL PixiJS draws into a picture upside down, so light bent the wrong way under water and the limit of the blur of reflections did nothing. Now rows count from the top (`rowOf`, `uprightProjection`).
- At low quality three.js has no shadows on water; PixiJS had. Now neither has.
- `site.mjs` has five more views: `fine`, `fine-walk`, `fine-whale`, `phone`, `river`.

On that iPhone both APIs start with PixiJS (WebGPU 3.0 s, WebGL 2 19.9 s the first time). How fluid they are is not known yet.

## The whale on narrow windows (2026-12-31)

Found on the same iPhone: following the whale showed its spray but not the whale. PixiJS 3D works out the sphere that says whether a shape is in sight once, when the shape is made. We widened only the box afterwards, so PixiJS took the whale to be in the middle of the island and left it out whenever that was not in the picture, as in a narrow window. `endless` in `island.js` now sets the sphere too. `site.mjs` has eight more views in a narrow window: `thin-whale`, `thin-walk` and `turn-0` to `turn-300`; the first one failed before and the others did not.

## Black parts in the sky (2026-12-31)

Found on the Mac, on foot, looking up: black parts of the sky for a picture or two, in other places each time. Only with WebGPU. The sky was put 1e-7 from the far limit of the depth buffer. Rounding on the graphics card took some of its triangles beyond that, and they were not drawn. It is now 7e-7 from it, and `seeDepth` takes what is within 1.5e-6 for sky, as with WebGL.

`look-up.mjs` compares 1500 looks at the sky with three.js: 23 with a hole before, none now, with both APIs and also with two pixels for one (WebGPU). Still pictures did not show this, so run it after any change of depth or sky.

## Before `main` (2026-12-31)

The owner wants all of this in `main` once it is ready.

**Moved.** What a game needs is in `skills/procedural-worlds/assets/pixijs`, with its package in `dist/` and one command to write the shaders again (`npm run bake`; from the new place they came out the same, byte for byte). These tests are in `tests/pixijs` and run from that folder. README, SKILL.md, CHANGELOG and `references/pixijs.md` tell of PixiJS, and the version is 0.3.0. Tools that served once are gone; they are in the history at `db63c72`.

**Faster, with the same pictures.** Three things were drawn for nothing: the ground twice in the shadow map, the whale (59 392 triangles) also when out of sight, and a light that is only there for its shadow was worked out for each pixel. Without them the pictures are as near to three.js as before (street 41, far 43, whale 51 dB or more), and `whale.mjs` finds the whale in 72 of 72 looks with each API.

**Speed**, plugged in and with nothing else going on (Mac M2 Max, Chrome, 31 December 2026, commit `b826921`), standing still, times three.js:

| | street | room | far | whale |
|---|---|---|---|---|
| WebGPU, high | 1.04 | 1.24 | 1.28 | 1.04 |
| WebGPU, medium | 0.94 | 1.07 | 1.28 | 1.00 |
| WebGL 2, high | **1.40** | 1.28 | **1.41** | 1.13 |
| WebGL 2, medium | **1.52** | 1.13 | **1.35** | 1.12 |

At 60 Hz none of the sixteen has a late picture while the hour stands still; PixiJS takes 3 to 8 ms of the 16.7. With the day going on it takes 0.36 to 0.71 times as long as three.js. The four in bold are over the limit of 1.3, which was set before and is not moved.

**From opening the public page to a picture that answers**, five openings each, cold and warm: WebGPU 1.03 and 1.17 times, WebGL 2 1.02 and 0.95 times; 2.8 to 3.0 s in all.

**The light while the hour goes on.** `day.mjs` found a step of 6 of 255 at dusk every tenth of an hour, as the light from around was only made again then. Now `around` in `island.js`, a colour that each material multiplies that light by, follows the sky in every picture. The filter of PixiJS for that light takes 20 to 36 ms, so it made pictures late too (2 to 3 in a hundred, the worst 42 ms). It now runs only when the sky has changed by 8 % or after half an hour of the day, apart from the other work. No step is left in 28 of 28 cases, late pictures are at most 1 in a hundred, the worst 26 ms with WebGPU and 27 to 38 ms with WebGL 2, and the brightness stays within 1.5 of three.js.

**Why WebGL 2 is slower.** With WebGL PixiJS reads the place of each copy from textures, 13 reads for each corner, where three.js has them as attributes. The main pass takes 4.5 ms against 3.6. It does not depend on the number of pixels nor on the script: making `_compact` free gained nothing. It is how the engine is made, and replacing it would mean not using its own copies.

**Failures.** Shaders that never come end with an error in both APIs, at the start and in `show()`, and the next try works (`game.mjs`). With WebGL it used to wait for ever. `leaks.mjs` counts programs and pipelines too: after ten rounds nothing grows, with both APIs.

**On one commit** (`b826921` and the page built from it): 92 of 92 in `check.mjs` with every planted fault found, 429 of 429 unit tests, `site.mjs` 56 of 56 (four of them came late at first, on both engines, as the worker did not start within 10 s on a busy computer, and passed twice when repeated), `site-play`, `game`, `life`, `play`, `whale`, `look-up`, `leaks` and `start` with both APIs. After it came the changes of the light and of the review below, and all of it was run again, with the speed of the cases that they touch.

**Review.** Codex had no use left until 5 January 2027, so another agent, which had not seen the work, read the code on 31 December: approve with changes, 0.85. Codex is to read it once it can. What it found, each now with a test that fails on the code before:

- An hour that stood still for a single picture counted as fixed, and all of the light was made again. A clock of 30 steps a second did that 89 times in three seconds. Now an hour counts as fixed after 1.5 s, the work is spread over pictures, and midnight is no jump (`day.mjs`: 0 times).
- A second `show()` while the first prepared its shaders left the drawing of PixiJS changed for good. Now they take turns on each renderer, also after `dispose()` (`inTurn` in `prepare.js`; `game.mjs` with slow shaders, both APIs).
- The guide lacked steps; its commands were followed in an empty folder.

It read the corrections too, found both right and nothing else that should hold the merge back (0.9).

**On one commit** (`93b24c4` and the page built from it): `check.mjs` 92 of 92, `site.mjs` 56 of 56, unit tests 429 of 429, and `site-play`, `game`, `life`, `play`, `whale`, `look-up`, `day` and `leaks` with both APIs.

**Decided by the owner.** WebGL 2 is over the limit in four of eight cases, by the way PixiJS is made, and also has a picture of 34 to 38 ms now and then as the day goes on. It stays on offer, as an exception to the rule, and the guide says so: every case holds 60 pictures a second on the computer measured.
