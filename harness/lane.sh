#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Every test and every bench, on this machine, from prebuilt bundles (so a
# lab host needs ae and a C compiler, not esbuild or Node). Tests must
# pass; each bench runs in R separate processes (default 5), each taking
# its own best of 5 or 7, so harness/lane-summary.py can give a median and
# the spread across processes.
#   harness/lane.sh <out.txt>      (after the prebuilt files are in target/)
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
R=${R:-5}
out=${1:-target/lane.txt}
B='target/build/github.com/mrdoob/three.js'
S='target/src/github.com/mrdoob/three.js@r187'
LUCY=${LUCY:-target/Lucy100k.ply}
: > "$out"
say() { echo "$*" | tee -a "$out"; }
say "host $(uname -sm) $(hostname) cc $(cc --version 2>/dev/null | head -1)"
say "ae $(ae version 2>&1 | head -1)"
fails=0
step() { label=$1; shift; if "$@" > target/step.txt 2>&1; then say "PASS $label"; else say "FAIL $label"; sed 's/^/    /' target/step.txt | tail -15 | tee -a "$out"; fails=$((fails+1)); fi; }

# Build here, with this host's compiler.
step "engine" runtime/engine/build-engine.sh
step "accel" ae build tools/accel.ae -o target/accel
step "run_js" env AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib target/engine:target/build:runtime:. harness/run_js.ae -o target/run_js
step "bench_mat4" env AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib target/engine:target/build:runtime harness/bench_mat4.ae -o target/bench_mat4

# Tests.
step "hash" tools/test_hash.sh
for t in $(find packs -name test.js | sort); do step "$t" harness/difftest.sh "$t"; done
step "crc template" harness/crctest.sh
cat target/crc-marked/crc.min.js harness/difflib.js templates/5cec346b40f6/test.js > target/crctest-min.js
step "crc template, minified marked bundle" sh -c 'target/run_js target/crctest-min.js | cmp -s - target/crctest-plain.txt'
step "mat4 cases" sh -c 'target/bench_mat4 | grep -q "cases 9013, failures 0"'
target/run_js --no-routes "$S/bench.js" > target/bench-plain.jsonl 2>&1
target/run_js "$B/bench.js" > target/bench-routed.jsonl 2>&1
step "three bench check line" sh -c '[ "$(head -1 target/bench-plain.jsonl)" = "$(head -1 target/bench-routed.jsonl)" ]'
for t in "$B" "$S"; do { echo "var LUCY_PLY = '$LUCY';"; cat "$t/core.js" harness/lucy.js; } > "$t/lucy.js"; done
step "lucy normals identical" sh -c '[ "$(target/run_js "'"$B"'/lucy.js" | head -1)" = "$(target/run_js --no-routes "'"$S"'/lucy.js" | head -1)" ]'
for v in plain marked; do { echo "var FRAMES = 200, PROFILE = 0;"; cat "$([ $v = plain ] && echo "$S" || echo "$B")/core.js" harness/instancing.js; } > target/instancing-$v.js; done
target/run_js --no-routes target/instancing-plain.js > target/instancing-plain.txt 2>&1
target/run_js target/instancing-marked.js > target/instancing-marked.txt 2>&1
step "instancing frames identical" sh -c '[ "$(head -1 target/instancing-plain.txt)" = "$(head -1 target/instancing-marked.txt)" ]'
say "tests: $fails failed"

# Benches: R processes each.
for s in plain marked min; do f=target/crc-$s/crc.js; [ $s = min ] && f=target/crc-marked/crc.min.js; cat "$f" harness/crcbench.js > target/crcbench-$s.js; done
r=1
while [ $r -le "$R" ]; do
  target/run_js --no-routes "$S/bench.js" | tail -n +2 | sed "s/^/bench plain $r /" >> "$out"
  target/run_js "$B/bench.js" | tail -n +2 | sed "s/^/bench routed $r /" >> "$out"
  target/bench_mat4 | grep 'ns a call' | sed "s/^/mat4 $r /" >> "$out"
  target/run_js --no-routes "$S/lucy.js" | grep '^#' | sed "s/^/lucy plain $r /" >> "$out"
  target/run_js "$B/lucy.js" | grep '^# computeVertexNormals' | sed "s/^/lucy routed $r /" >> "$out"
  target/run_js --no-routes target/crcbench-plain.js | grep '^#' | sed "s/^/crc plain $r /" >> "$out"
  target/run_js target/crcbench-marked.js | grep '^#' | sed "s/^/crc routed $r /" >> "$out"
  target/run_js target/crcbench-min.js | grep '^#' | sed "s/^/crc routed-min $r /" >> "$out"
  target/run_js --no-routes target/instancing-plain.js | grep '^#' | sed "s/^/instancing plain $r /" >> "$out"
  target/run_js target/instancing-marked.js | grep '^#' | sed "s/^/instancing routed $r /" >> "$out"
  if command -v node > /dev/null; then
    { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat target/instancing-plain.js; } > target/instancing-node.js
    node target/instancing-node.js | grep '^#' | sed "s/^/instancing node $r /" >> "$out"
  fi
  r=$((r + 1))
done
say "done"
[ $fails -eq 0 ]
