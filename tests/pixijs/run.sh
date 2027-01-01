#!/bin/zsh
# run.sh "query name" ...: every picture at the same time. Ends with 1 if one of them went wrong.
cd ${0:a:h}/../../skills/procedural-worlds/assets/pixijs; node ../../../../tests/pixijs/build.mjs || exit 1; all=("$@"); bad=0
for q in $all; do w=(${=q}); rm -f out/$w[2].code; (node tools.mjs shot "$w[1]" $w[2] > out/$w[2].log 2>&1; echo $? > out/$w[2].code) & done; wait
for q in $all; do w=(${=q}); if [[ $(<out/$w[2].code) == 0 ]]; then r=ok; else r=WRONG; bad=1; fi; echo "== $w[2] $r"; grep -v "console.groupEnd\|click to view\|^$" out/$w[2].log | cut -c1-${WIDE:-420} | head -${LINES_MAX:-28}; done; exit $bad
