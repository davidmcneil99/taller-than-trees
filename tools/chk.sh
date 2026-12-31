#!/bin/bash
# Parse every module strictly as an ES module (node --check on a .js file can be lenient).
cd "$(dirname "$0")/.."; bad=0
tmp=$(mktemp -d); trap 'rm -f "$tmp/chk.mjs"; rmdir "$tmp"' EXIT
for f in src/r3d/*.js src/lib/*.js src/*.js; do cp "$f" "$tmp/chk.mjs"; out=$(node --check "$tmp/chk.mjs" 2>&1 | head -4); if [ -n "$out" ]; then echo "$f: $out"; bad=1; fi; done
[ $bad = 0 ] && echo "all modules parse"
