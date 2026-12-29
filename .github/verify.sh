#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s index.html
test -s CNAME
node --check main.js
node --check download-gate.js
for file in */latest.json; do
  node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$file"
done
