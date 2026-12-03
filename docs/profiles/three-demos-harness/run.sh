#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The eleven thrae.js demo pages on sae's engine, headless, unrouted and with
# every current route (sae-accelerators' three.js packs and thrae.js's own
# sae-port/accel), each run `pure` (nothing wrapped: the times) and `fine`
# (every three.js function wrapped: calls and self time), then the tables.
#   SA=<sae-accelerators> THRAE=<thrae.js checkout, branch sae-port>
#   WORK=<a scratch directory> ESBUILD=<esbuild> [DEMOS="cube ..."] [R=3]
#   [STEPS="build bundle run tables micro"] [NODE=node: micro.js under V8 too] docs/profiles/three-demos-harness/run.sh
# Needs Aether 0.964.0 (`ae`) and node (bundling and the tables only: the
# runs themselves are on QuickJS).
set -eu
H=$(cd "$(dirname "$0")" && pwd)
SA=$(cd "${SA:?SA: a sae-accelerators checkout}" && pwd)
THRAE=$(cd "${THRAE:?THRAE: thrae.js at sae-port}" && pwd)
WORK=${WORK:?WORK: a scratch directory}
mkdir -p "$WORK"; WORK=$(cd "$WORK" && pwd)
DEMOS=${DEMOS:-cube crate horse spotlight hemisphere pointlight instancing helmet drawrange marchingcubes terrain}
STEPS=${STEPS:-build bundle run tables micro}
R=${R:-3}
export H WORK THRAE
export RUN_JS=$WORK/run_js
for step in $STEPS; do case $step in
build)
  # The tree the routes mark: thrae.js's src, its examples' modules and the
  # pages (no models or textures), marked as harness/thrae.sh marks it.
  T=$WORK/thrae
  rm -rf "$T" && mkdir -p "$T/examples"
  cp -R "$THRAE/src" "$T/" && cp -R "$THRAE/examples/jsm" "$T/examples/"
  (cd "$THRAE" && tar cf - --exclude dist --exclude reference --exclude screenshots --exclude out \
      --exclude 'sae-port/*/page/models' --exclude 'sae-port/*/page/textures' sae-port) | tar xf - -C "$T"
  (cd "$SA" && runtime/engine/build-engine.sh > "$WORK/engine.log" 2>&1 && ae build tools/accel.ae -o target/accel > "$WORK/accel-build.log" 2>&1)
  printf 'github.com/aether-lang-dev/thrae.js sae-port %s fork-of github.com/mrdoob/three.js@r187\n' "$T" > "$WORK/deps.txt"
  rm -rf "$WORK/marked"
  (cd "$SA" && target/accel build --deps "$WORK/deps.txt" --out "$WORK/marked" $(find packs "$T/sae-port/accel" -name meta.txt) > "$WORK/accel.log")
  grep -c '^applied' "$WORK/marked/report.txt" | sed 's/$/ routes applied/'
  (cd "$SA" && AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib "target/engine:$WORK/marked:runtime:." harness/run_js.ae -o "$RUN_JS" > "$WORK/run_js.log" 2>&1) ;;
bundle)
  mkdir -p "$WORK/plain" "$WORK/marked"
  for d in $DEMOS; do
    node "$H/bundle.mjs" "$THRAE" "$d" "$WORK/plain/$d.js"
    node "$H/bundle.mjs" "$WORK/marked/github.com/aether-lang-dev/thrae.js" "$d" "$WORK/marked/$d.js"
  done ;;
run)
  mkdir -p "$WORK/out"
  for d in $DEMOS; do
    warm=30; [ "$d" = cube ] && warm=400   # the cube page holds two poses first
    for w in plain marked; do
      r=1; while [ $r -le "$R" ]; do
        WARM=$warm "$H/run-one.sh" "$d" "$w" pure > "$WORK/out/$d.$w.pure.$r.txt" 2>&1 || echo "FAIL $d $w pure"
        r=$((r + 1))
      done
      WARM=$warm "$H/run-one.sh" "$d" "$w" fine > "$WORK/out/$d.$w.fine.txt" 2>&1 || echo "FAIL $d $w fine"
    done
    echo "$d done"
  done ;;
tables)
  node "$H/tables.mjs" "$WORK/out" $DEMOS > "$WORK/tables.md"
  echo "$WORK/tables.md" ;;
micro)
  "$H/micro.sh" > "$WORK/micro.txt" && cat "$WORK/micro.txt" ;;
esac; done
