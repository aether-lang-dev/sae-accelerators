#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# thrae.js (three.js on sae: the three.js checkout's sae-port branch) built
# three ways, for its routes' tests and the instancing frame:
#   target/thrae-plain.js  sae-port/instancing/three-sae.js as written (THREE
#                          global): the core, AeRenderer, the example's loop
#   target/thrae-fn.js     marked with this repository's three.js packs
#                          (fork-of github.com/mrdoob/three.js@r187: each
#                          applies where thrae.js's function still hashes as
#                          r187's), linked as target/run_js_fn
#   target/thrae-loop.js   and thrae.js's own routes (its sae-port/accel,
#                          the loop's among them), linked as target/run_js_loop
#   target/thrae-dr-plain.js, target/thrae-dr-loop.js
#                          the drawrange page's three-sae.js (the core,
#                          AeRenderer, the example's loop as
#                          connectParticles), as written and marked with
#                          those routes (harness/drawrange-thrae.sh)
#   target/thrae-mc-plain.js, target/thrae-mc-loop.js
#                          the marching cubes page's three-sae.js (the core,
#                          AeRenderer, MarchingCubes, the example's
#                          updateCubes), as written and marked with the
#                          routes (this collection's MarchingCubes pack
#                          among them: harness/marchingcubes-thrae.sh)
#   target/thrae-tr-plain.js, target/thrae-tr-loop.js
#                          the terrain page's three-sae.js (the core,
#                          AeRenderer, AeCanvas, ImprovedNoise, the example's
#                          generateHeight and generateTexture), as written
#                          and marked with those routes (harness/terrain-thrae.sh)
#   target/thrae-ia-plain.js, target/thrae-ia-fn.js
#                          the interactive cubes page's three-sae.js (the
#                          core, AeRenderer, the example's cubes and picking),
#                          as written and marked with this repository's packs
#                          alone: its hot code is three's own (Raycaster,
#                          Mesh.raycast, updateMatrixWorld), no thrae.js route
#                          (harness/interactive-thrae.sh)
# Needs target/accel and target/engine (README, "Run it") and esbuild.
#   THRAE=../three.js ESBUILD=/path/to/esbuild harness/thrae.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
THRAE=${THRAE:-../three.js}
ESBUILD=${ESBUILD:-esbuild}
W=target/src/github.com/aether-lang-dev/thrae.js@work
# A copy of what the bundle needs, from the working tree (uncommitted work
# included).
rm -rf "$W"
mkdir -p "$W/sae-port" "$W/examples/jsm/libs" "$W/examples/jsm/environments"
cp -R "$THRAE/src" "$W/"
cp -R "$THRAE/sae-port/instancing" "$THRAE/sae-port/drawrange" "$THRAE/sae-port/marchingcubes" "$THRAE/sae-port/terrain" "$THRAE/sae-port/interactive" "$THRAE/sae-port/accel" "$W/sae-port/"
rm -rf "$W/sae-port/instancing/dist" "$W/sae-port/instancing/reference" "$W/sae-port/instancing/screenshots" "$W/sae-port/instancing/page"
rm -rf "$W/sae-port/drawrange/dist" "$W/sae-port/drawrange/reference" "$W/sae-port/drawrange/screenshots" "$W/sae-port/drawrange/page" "$W/sae-port/drawrange/out"
rm -rf "$W/sae-port/marchingcubes/dist" "$W/sae-port/marchingcubes/reference" "$W/sae-port/marchingcubes/screenshots" "$W/sae-port/marchingcubes/page" "$W/sae-port/marchingcubes/out"
rm -rf "$W/sae-port/terrain/dist" "$W/sae-port/terrain/reference" "$W/sae-port/terrain/screenshots" "$W/sae-port/terrain/page" "$W/sae-port/terrain/out"
rm -rf "$W/sae-port/interactive/dist" "$W/sae-port/interactive/reference" "$W/sae-port/interactive/screenshots" "$W/sae-port/interactive/page" "$W/sae-port/interactive/out"
mkdir -p "$W/examples/jsm/math"
cp "$THRAE/examples/jsm/math/ImprovedNoise.js" "$W/examples/jsm/math/"
mkdir -p "$W/examples/jsm/objects"
cp "$THRAE/examples/jsm/objects/MarchingCubes.js" "$W/examples/jsm/objects/"
mkdir -p "$W/examples/jsm/controls"
cp "$THRAE/examples/jsm/controls/OrbitControls.js" "$THRAE/examples/jsm/controls/FirstPersonControls.js" "$W/examples/jsm/controls/"
cp "$THRAE/examples/jsm/libs/tween.module.js" "$W/examples/jsm/libs/"
cp "$THRAE/examples/jsm/environments/RoomEnvironment.js" "$W/examples/jsm/environments/"
printf 'github.com/aether-lang-dev/thrae.js sae-port %s fork-of github.com/mrdoob/three.js@r187\n' "$W" > target/deps-thrae.txt
bundle() {   # tree, out[, page]
  # the terrain page's FirstPersonControls name window and document: its dom.js's
  inject=""
  [ -f "$1/sae-port/${3:-instancing}/dom.js" ] && inject="--inject:$(cd "$1" && pwd)/sae-port/${3:-instancing}/dom.js"
  "$ESBUILD" "$1/sae-port/${3:-instancing}/three-sae.js" --bundle --format=iife --global-name=THREE --target=es2020 \
      --log-level=warning --alias:three="$(cd "$1" && pwd)/src/Three.Core.js" $inject --outfile="$2"
}
bundle "$W" target/thrae-plain.js
bundle "$W" target/thrae-dr-plain.js drawrange
bundle "$W" target/thrae-mc-plain.js marchingcubes
bundle "$W" target/thrae-tr-plain.js terrain
bundle "$W" target/thrae-ia-plain.js interactive
target/accel build --deps target/deps-thrae.txt --out target/build-thrae-fn $(find packs -name meta.txt | sort) > /dev/null
target/accel build --deps target/deps-thrae.txt --out target/build-thrae-loop $(find packs "$W/sae-port/accel" -name meta.txt | sort) > /dev/null
bundle target/build-thrae-fn/github.com/aether-lang-dev/thrae.js target/thrae-fn.js
bundle target/build-thrae-loop/github.com/aether-lang-dev/thrae.js target/thrae-loop.js
bundle target/build-thrae-loop/github.com/aether-lang-dev/thrae.js target/thrae-dr-loop.js drawrange
bundle target/build-thrae-loop/github.com/aether-lang-dev/thrae.js target/thrae-mc-loop.js marchingcubes
bundle target/build-thrae-loop/github.com/aether-lang-dev/thrae.js target/thrae-tr-loop.js terrain
bundle target/build-thrae-fn/github.com/aether-lang-dev/thrae.js target/thrae-ia-fn.js interactive
for b in fn loop; do
  AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib "target/engine:target/build-thrae-$b:runtime:." harness/run_js.ae -o "target/run_js_$b" > "target/run_js_$b.log" 2>&1 || { tail -20 "target/run_js_$b.log"; exit 1; }
done
grep -h '^applied\|^skipped' target/build-thrae-loop/report.txt | sed 's/ (route [0-9a-f]*)//'
