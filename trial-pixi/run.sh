#!/bin/zsh
# run.sh "query name" ...: every picture at the same time.
cd ${0:h}; node build.mjs || exit 1
all=("$@"); for q in $all; do set -- ${=q}; (node shot.mjs "$1" $2 > out/$2.log 2>&1) & done; wait
for q in $all; do set -- ${=q}; echo "== $2"; grep -v "console.groupEnd\|click to view\|^[0-9]*:\|^ 0:\|^$" out/$2.log | cut -c1-420 | head -${LINES_MAX:-28}; done
