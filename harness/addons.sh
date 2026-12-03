#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The addons three ships beside its core (examples/jsm/..., npm
# three/addons/...) that packs here cover, bundled with the core as one
# classic script (THREE global), from upstream's own tree, for those packs'
# tests:
#   target/src/github.com/mrdoob/three.js@<REF>  git archive of the three.js
#                          checkout's REF (default dev: upstream's dev, which
#                          thrae.js's sae-port is based on; r187's
#                          MarchingCubes hashes differently: its packs'
#                          meta.txt)
#   target/addons-plain.js  that tree as published
#   target/addons-marked.js and as `accel build` marked it with every pack
#                          here (target/build-addons), linked as
#                          target/run_js_addons
# Needs target/accel and target/engine (README, "Run it") and esbuild.
#   THREE_GIT=../three.js ESBUILD=/path/to/esbuild harness/addons.sh
#   BUNDLE=target/addons-marked.js RUN_JS=target/run_js_addons harness/difftest.sh <an addon pack's test.js>
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
THREE_GIT=${THREE_GIT:-../three.js}
REF=${REF:-dev}
ESBUILD=${ESBUILD:-esbuild}
S=target/src/github.com/mrdoob/three.js@$REF
rm -rf "$S"
mkdir -p "$S"
git -C "$THREE_GIT" archive "$REF" src examples/jsm/objects/MarchingCubes.js examples/jsm/math/ImprovedNoise.js \
    package.json LICENSE | tar xf - -C "$S"
printf 'github.com/mrdoob/three.js %s %s\n' "$REF" "$S" > target/deps-addons.txt
rm -rf target/build-addons
target/accel build --deps target/deps-addons.txt --out target/build-addons $(find packs -name meta.txt) > /dev/null
bundle() {   # tree, out
  t=$(cd "$1" && pwd)
  cat > "$t/addons-entry.js" <<'JS'
export * from './src/Three.Core.js';
export { MarchingCubes } from './examples/jsm/objects/MarchingCubes.js';
export { ImprovedNoise } from './examples/jsm/math/ImprovedNoise.js';
JS
  "$ESBUILD" "$t/addons-entry.js" --bundle --format=iife --global-name=THREE --target=es2020 \
      --log-level=warning --alias:three="$t/src/Three.Core.js" --outfile="$2"
}
bundle "$S" target/addons-plain.js
bundle target/build-addons/github.com/mrdoob/three.js target/addons-marked.js
AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib "target/engine:target/build-addons:runtime:." harness/run_js.ae \
    -o target/run_js_addons > target/run_js_addons.log 2>&1 || { tail -20 target/run_js_addons.log; exit 1; }
grep -h '^applied' target/build-addons/report.txt | sed 's/ (route [0-9a-f]*)//'
