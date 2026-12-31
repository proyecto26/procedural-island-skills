#!/bin/bash
# session.sh: gives back the iPad's old automation session, if there is one, and asks for a new one. One window at a time.
cd "$(dirname "$0")/.." || exit 1
S=$(python3 -I -c "import json;print(json.load(open('out/ipad-session.json'))['value'].get('sessionId',''))" 2>/dev/null)
[ -n "$S" ] && curl -s -m 10 -X DELETE "http://localhost:5697/session/$S" > /dev/null
pgrep -f "safaridriver -p 5697" > /dev/null || { nohup safaridriver -p 5697 > out/safaridriver.log 2>&1 & sleep 3; }
for i in 1 2 3; do
  curl -s -m 60 -X POST http://localhost:5697/session -H 'content-type: application/json' -d '{"capabilities":{"alwaysMatch":{"browserName":"Safari","platformName":"iOS","safari:useSimulator":false,"safari:deviceType":"iPad"}}}' > out/ipad-session.json
  grep -q sessionId out/ipad-session.json && { echo "session $i"; exit 0; }; cut -c1-160 out/ipad-session.json; echo; sleep 8
done; exit 1
