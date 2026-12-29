#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

test -s index.html
test -s CNAME
test -f .nojekyll
for file in main.js stats.js download-gate.js portfolio-count.js andrum/assets/js/*.js; do
  node --check "$file"
done
node .github/verify.mjs
