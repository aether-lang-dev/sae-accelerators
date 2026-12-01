#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The dynamic instancing frame (harness/instancing.js, LOOP = 1: the loop as
# thrae.js's moveInstances) on thrae.js's own bundle, four ways, after
# harness/thrae.sh:
#   unrouted   the bundle as written, no routes
#   functions  this repository's three.js packs (decompose, getMatrixAt, ...)
#   loop       those and thrae.js's own routes: the whole loop one kernel
#   node       the bundle as written under Node's V8 (NODE=node)
# The hash line (every frame's matrices, colours and sphere) must be the
# same for all four. Each runs R times (default 5), a process each; the
# table gives the median of the R processes' medians, ms a frame.
#   R=5 NODE=node harness/instancing-thrae.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
FRAMES=${FRAMES:-200}
R=${R:-5}
for v in plain fn loop; do
  { echo "var FRAMES = $FRAMES, PROFILE = 0, LOOP = 1;"; cat "target/thrae-$v.js" harness/instancing.js; } > "target/inst-$v.js"
done
run() {   # way -> one run's output
  case $1 in
    unrouted) target/run_js_loop --no-routes target/inst-plain.js ;;
    functions) target/run_js_fn target/inst-fn.js ;;
    loop) target/run_js_loop target/inst-loop.js ;;
    node) { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat target/inst-plain.js; } > target/inst-node.js
          "$NODE" target/inst-node.js ;;
  esac
}
ways="unrouted functions loop"
[ -n "${NODE:-}" ] && command -v "$NODE" > /dev/null && ways="$ways node"
first=""
: > target/inst-times.txt
for w in $ways; do
  r=1
  while [ $r -le "$R" ]; do
    run $w > target/inst-out.txt
    h=$(head -1 target/inst-out.txt)
    if [ -z "$first" ]; then first=$h; echo "$h"; elif [ "$h" != "$first" ]; then echo "hash line DIFFERENT for $w:"; echo "  $h"; exit 1; fi
    sed -n 's/^# whole frame, ms after 20: median \([0-9.]*\),.*recolouring \([0-9.]*\) .*/\1 \2/p' target/inst-out.txt | sed "s/^/$w /" >> target/inst-times.txt
    r=$((r + 1))
  done
done
echo "hash line: identical, $(echo $ways | wc -w | tr -d ' ') ways x $R runs"
python3 - target/inst-times.txt <<'PY'
import sys, statistics
rows = {}
for l in open(sys.argv[1]):
    w, a, lit = l.split()
    rows.setdefault(w, []).append((float(a), float(lit)))
print("%-10s %12s %12s %s" % ("way", "frame ms", "recolouring", "(each run's median)"))
for w, xs in rows.items():
    print("%-10s %12.3f %12.3f %s" % (w, statistics.median(x[0] for x in xs), statistics.median(x[1] for x in xs), " ".join("%.3f" % x[0] for x in xs)))
PY
