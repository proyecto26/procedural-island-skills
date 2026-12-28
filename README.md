# Procedural islands: the page

This branch is the page at **https://proyecto26.com/procedural-island-skills/**, where anyone can visit the islands of Procedural Island Skills. The skill and its engine live on the [`main`](https://github.com/proyecto26/procedural-island-skills) branch.

There is no build step. GitHub Pages serves the files as they are here:

| Files | What they do |
|---|---|
| `index.html`, `style.css` | The page and its looks |
| `page.js` | What the controls do, and how one island gives way to the next |
| `viewer.js` | Shows an island and moves the camera: from the air, on foot or beside the whale |
| `cover.js` | The name of the island that stands in the sea behind it |
| `worker.js` | Makes islands beside the page, so that the page does not stand still meanwhile |
| `stick.js` | The thumb-stick for touch screens |
| `skill.js` | The window that tells how to get the skill |
| `engine/` | A copy of the engine from `main`. Do not change it here |
| `three/`, `fonts/` | [three.js](https://threejs.org) 0.170.0 and the typeface [Grenze](https://github.com/Omnibus-Type/Grenze) |
| `pictures/` | Photos to look at while an island grows, and the card for shared links |

## Run it on your computer

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Addresses

`?world=alpine&seed=17&hour=21.5` opens that island at that hour. `world` is `village`, `town`, `alpine` or `volcanic`, and `seed` a whole number up to 4294967295. Add `quality=high`, `medium` or `low` to choose it yourself. Without it, the page starts with what suits the device and draws plainer pictures if they come too slowly.

## Change it

- **After a new version of the engine:** `node tools/update.mjs` copies it from `main` and renews the list of files in `index.html`. Then take new photos.
- **After adding or removing an `import`:** `node tools/update.mjs --list` renews only the list.
- **When islands look different:** `bash tools/photos.sh 8000` takes new photos from the page on your computer. It needs [agent-browser](https://www.npmjs.com/package/agent-browser) and `cwebp`, and runs on macOS.

Browsers keep the files of GitHub Pages for ten minutes. Somebody who comes back within that time after a change may get old and new files together, until they load the page again a little later.

## License

[MIT](LICENSE), like the skill. three.js is MIT too ([license](three/LICENSE)), and Grenze is under the SIL Open Font License ([license](fonts/OFL.txt)).
