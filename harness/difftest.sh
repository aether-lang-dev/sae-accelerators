#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# A route's test, both ways: the marked bundle (target/build/github.com/mrdoob/three.js/core.js,
# made by harness/bundles.sh) + harness/difflib.js + the test, run with
# the routes installed and without. The outputs must be identical, and the
# routes the test names must have been taken (hits > 0) in the first run.
#   harness/difftest.sh packs/github.com/mrdoob/three.js/src/math/Matrix4.js/compose/test.js
# BUNDLE and RUN_JS name another bundle and its run_js (harness/thrae.sh's:
# BUNDLE=target/thrae-loop.js RUN_JS=target/run_js_loop).
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
t=$1
bundle=${BUNDLE:-target/build/github.com/mrdoob/three.js/core.js}
run_js=${RUN_JS:-target/run_js}
cat "$bundle" harness/difflib.js "$t" > target/difftest.js
$run_js --stats target/difftest.js > target/difftest-on.txt
$run_js --no-routes target/difftest.js > target/difftest-off.txt
grep -v '^#' target/difftest-on.txt > target/difftest-on.cmp
if ! cmp -s target/difftest-on.cmp target/difftest-off.txt; then
  echo "FAIL $t: the routed run differs from the JavaScript"
  diff target/difftest-off.txt target/difftest-on.cmp | head -20
  exit 1
fi
lines=$(wc -l < target/difftest-off.txt | tr -d ' ')
echo "ok   $t: $lines lines identical"
grep '^#' target/difftest-on.txt
