# Island Whale

A live wallpaper for macOS: the camera follows the whale around a procedural island. It is the engine of this repository, drawn with WebGPU by
the desktop host of [ThreeRT](https://github.com/meshy-dev/ThreeRT), without a browser.

## Build

It needs an Apple silicon Mac with macOS 13, Rust 1.85, Node 22, pnpm and the Xcode command-line tools.

```sh
git clone --recursive https://github.com/threert/examples threert-examples && (cd threert-examples && npm ci)
(cd ../skills/procedural-worlds/assets/engine && pnpm install)
node build.mjs threert-examples            # makes dist/Island Whale.app
node build.mjs threert-examples --page     # after a change of JavaScript only
node --test test/*.mjs                     # the camera in twelve worlds, about two minutes
```

Made with commit `88c83d5` of threert/examples. The build applies `host.patch` to that clone and copies `host/` into its apps.
The app is signed for the Mac that built it. To give it to others it needs a developer's signature and notarization.

## Use

```sh
open "dist/Island Whale.app"                                     # the wallpaper, behind the icons of the desktop
osascript -e 'quit app id "com.proyecto26.island-whale"'         # ends it
"dist/Island Whale.app/Contents/MacOS/island-whale" --saver      # covers the screen until a key, a click or the mouse; --idle 300 waits for 300 s without input
"dist/Island Whale.app/Contents/MacOS/island-whale" --window     # in a window, for development; Escape ends it
```

It is a window that lies where the desktop picture is, not a wallpaper or screensaver of System Settings: it has no icon in the Dock, does not
start by itself and covers the main screen only. The first picture takes some seconds.

`--world village|town|alpine|volcanic`, `--seed 26`, `--hour 16.6`, `--rate 30` and `--quality calm|low|medium|high` change what it shows.
With `open`, put them after `--args`.

## What it costs

It draws up to 30 pictures a second, and 15 in Low Power Mode. It stops when windows hide 97 % of the space for windows, or when nothing of it is
to be seen. Then it only looks every three seconds whether that is still so, or not even that.

Measured on an M2 Max with a 4K display, while the Mac was busy with other work: about 0.2 % of one core and no graphics work behind other
windows, and 61 % of one core and half of the graphics card while it shows. It takes about 850 MB of memory. That is a lot for a wallpaper:
`--rate 15` draws half as often. `calm`, the lightest quality, is already the default.

## How it differs from the page

three.js is the 0.188 of our engine, not the 0.187 of the examples. The shader compiler of ThreeRT refuses two forms of WGSL that this version
writes; `app/wgsl.js` rewrites them. The engine itself is unchanged.

ThreeRT, its examples and three.js are under the MIT licence. The app carries their licences in its resources.
