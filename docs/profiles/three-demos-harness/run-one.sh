#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# One demo, one way, one mode: prints the run's SUMMARY/PROFILE lines.
#   run-one.sh <demo> <plain|marked> <pure|fine>
# Needs (run.sh sets them): H (this directory), WORK (the bundles, from
# bundle.mjs: $WORK/<way>/<demo>.js), RUN_JS (sae-accelerators'
# harness/run_js linked with the marked tree's routes), THRAE (the
# checkout: the pages' files, its examples' models and textures).
set -eu
demo=$1; way=$2; mode=$3
b=$WORK/$way/$demo.js
pre=$WORK/run/$way-$demo-$mode.pre.js
mkdir -p "$WORK/run"
pd="$THRAE/sae-port/$demo/page"
{
  echo "var __DEMO = '$demo', __MODE = '$mode', __FRAMES = ${FRAMES:-200}, __WARM = ${WARM:-30};"
  echo "var __PAGE_DIRS = ['$pd', '$THRAE/examples'];"
  echo "var __WORKERS = { 'ply-worker.js': '$WORK/$way/$demo.worker.js' };"
  cat "$H/harness.js"
} > "$pre"
pumps=""
i=0; while [ $i -lt ${PUMPS:-40} ]; do pumps="$pumps $H/pump.js"; i=$((i + 1)); done
routes=--no-routes
[ "$way" = marked ] && routes="--stats"
# shellcheck disable=SC2086
"$RUN_JS" $routes "$pre" "$b" $pumps "$H/frames.js"
