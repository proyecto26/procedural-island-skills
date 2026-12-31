#!/bin/bash
# publish.sh <pages checkout> <file>...: puts files of out/ in the unlinked trial folder and waits until they are online.
cd "$(dirname "$0")/../out" || exit 1; pages=$1; shift; cp "$@" "$pages/trial-pixi/"; (cd "$pages" && git add trial-pixi && git commit -q -m "chore(gh-pages): update the PixiJS trial folder" && git push -q origin HEAD:gh-pages)
want=$(shasum "$1" | cut -c1-12); for i in $(seq 1 30); do [ "$(curl -s "https://proyecto26.com/procedural-island-skills/trial-pixi/$1?p$want$i" | shasum | cut -c1-12)" = "$want" ] && { echo "online $i"; exit 0; }; sleep 5; done; echo "not online"; exit 1
