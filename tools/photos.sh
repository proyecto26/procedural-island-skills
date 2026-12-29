#!/bin/bash
# Takes the photos that visitors see while an island grows, the small pictures of the band, the card for links and the icon as PNG.
# Run it when the engine, cover.js or the islands in SHOWN change: bash tools/photos.sh [port of a server for this folder]
# It needs agent-browser (npm i -g agent-browser), cwebp and the sips of macOS. If a picture cannot be taken, all the old ones stay.
set -euo pipefail
cd "$(dirname "$0")/.."
port=${1:-8000}; out=$(mktemp -d); trap 'rm -r "$out"' EXIT; export AGENT_BROWSER_DEFAULT_TIMEOUT=60000
shoot() { # name, width, height, address, and what to wait for
  local b="agent-browser --session photo-$1"
  { $b set viewport "$2" "$3" && $b open "http://localhost:$port/$4" && $b wait --fn "$5" && $b wait 700 && $b screenshot "$out/$1.png" && $b wait --fn "$5"; } >"$out/$1.log" 2>&1 || rm -f "$out/$1.png"
  $b close >/dev/null 2>&1 || true
}
# The islands in SHOWN of index.html, as lines like "village 26".
islands=$(sed -n 's/.*const SHOWN = { \(.*\) };.*/\1/p' index.html | tr ',' '\n' | tr -d ' ' | tr ':' ' '); [ -n "$islands" ] || { echo "No SHOWN in index.html" >&2; exit 1; }; worlds=$(cut -d ' ' -f 1 <<< "$islands")
# The whale breathes 5 and 15 seconds after the page began. On a photo that cloud would look like a flaw, so they are taken in between.
grown='window.__READY__ && performance.now() > 9000'
# A photo fills the picture and loses what does not fit. In narrow windows living islands keep the width of the view, and in wide ones its height. So each photo is as tall, or as wide, as its shape can be: see shapeOf in index.html.
# In a window that is narrower still than the tall ones, viewer.js stops widening the angle, and the photo loses a little at the sides.
while read -r world seed; do
  query="world=$world&seed=$seed&quality=high"
  shoot "$world-wide" 1920 800 "?photo&$query" "$grown" & shoot "$world-square" 720 1056 "?photo&$query" "$grown" &
  shoot "$world-tall" 720 1420 "?photo&$query" "$grown" & shoot "$world-small" 1280 800 "?photo=plain&$query" "$grown" & wait
done <<< "$islands"
read -r world seed <<< "$islands"; shoot card 1200 630 "?photo&world=$world&seed=$seed&quality=high" "$grown" & shoot icon 180 180 icon.svg true & wait

names=(card icon); for world in $worlds; do names+=("$world-wide" "$world-square" "$world-tall" "$world-small"); done
for name in "${names[@]}"; do [ -s "$out/$name.png" ] || { echo "No picture of $name:" >&2; cat "$out/$name.log" >&2; exit 1; }; done
mkdir "$out/new"
for world in $worlds; do
  for shape in wide square tall; do cwebp -quiet -q 76 -m 6 "$out/$world-$shape.png" -o "$out/new/$world-$shape.webp"; done
  cwebp -quiet -q 80 -m 6 -resize 256 160 "$out/$world-small.png" -o "$out/new/$world-small.webp"
done
sips -s format jpeg -s formatOptions 70 "$out/card.png" --out "$out/new/card.jpg" >/dev/null
mv "$out"/new/* pictures/; mv "$out/icon.png" icon.png; ls -la pictures icon.png
