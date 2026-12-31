#!/bin/bash
# turns.sh <rounds> <address part>...: like ipad.mjs, but with a new session after every opening that did not stay, as a loss spoils the next one.
cd "$(dirname "$0")/.." || exit 1; rounds=$1; shift; fresh=1
for ((i = 1; i <= rounds; i++)); do for q in "$@"; do
  [ $fresh = 1 ] && { bash repro/session.sh > /dev/null || { echo "no session"; exit 1; }; }
  said=$(node ipad.mjs repro/ipad.mjs 1 "$q" < /dev/null 2>&1 | head -1 | cut -c1-260); echo "$i ${said#1 }"; case "$said" in *" stayed "*) fresh=0;; *) fresh=1; sleep 4;; esac
done; done
