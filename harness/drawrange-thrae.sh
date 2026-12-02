#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The drawrange frame (thrae.js's sae-port/drawrange/profile.js: the
# example's loop, connectParticles, then AeRenderer.render with a stand-in
# gfx) on thrae.js's own bundle of the drawrange page, after
# harness/thrae.sh, at the example's 500 particles and its most, 1,000,
# three ways:
#   unrouted   the bundle as written, no routes
#   routed     marked with thrae.js's own routes: the loop one kernel
#   node       the bundle as written under Node's V8 (NODE=node)
# The hash line (every frame's connections, lines, particles and batch) must
# be the same all three ways. Each runs R times (default 5), a process
# each; the table gives the median of the R processes' medians, ms a frame:
# the loop, and the loop with the render.
#   R=5 NODE=node harness/drawrange-thrae.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
FRAMES=${FRAMES:-200}
R=${R:-5}
COUNTS=${COUNTS:-500 1000}
P=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/drawrange/profile.js
ways="unrouted routed"
[ -n "${NODE:-}" ] && command -v "$NODE" > /dev/null && ways="$ways node"
: > target/dr-times.txt
for n in $COUNTS; do
  for v in plain loop; do
    { echo "var DRAWRANGE_FRAMES = $FRAMES, DRAWRANGE_COUNT = $n;"; cat "target/thrae-dr-$v.js" "$P"; } > "target/dr-$v-$n.js"
  done
  first=""
  for w in $ways; do
    r=1
    while [ $r -le "$R" ]; do
      case $w in
        unrouted) target/run_js_loop --no-routes "target/dr-plain-$n.js" > target/dr-out.txt ;;
        routed) target/run_js_loop --stats "target/dr-loop-$n.js" > target/dr-out.txt ;;
        node) { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat "target/dr-plain-$n.js"; } > target/dr-node.js
              "$NODE" target/dr-node.js > target/dr-out.txt ;;
      esac
      h=$(grep '^drawrange hash' target/dr-out.txt)
      if [ -z "$first" ]; then first=$h; echo "$h"; elif [ "$h" != "$first" ]; then echo "hash line DIFFERENT for $w at $n:"; echo "  $h"; exit 1; fi
      grep '^{' target/dr-out.txt | sed "s/^/$n $w /" >> target/dr-times.txt
      r=$((r + 1))
    done
  done
  echo "hash line at $n: identical, $(echo $ways | wc -w | tr -d ' ') ways x $R runs"
done
python3 - target/dr-times.txt <<'PY'
import sys, json, statistics
rows = {}
for l in open(sys.argv[1]):
    n, w, js = l.split(' ', 2)
    rows.setdefault((int(n), w), []).append(json.loads(js))
print("%-6s %-9s %10s %10s %s" % ("count", "way", "loop ms", "frame ms", "(each run's frame median)"))
for (n, w), xs in rows.items():
    print("%-6d %-9s %10.3f %10.3f %s" % (n, w, statistics.median(x['loop'] for x in xs), statistics.median(x['frame'] for x in xs), " ".join("%.3f" % x['frame'] for x in xs)))
PY
