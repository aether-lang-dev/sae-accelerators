#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The marching cubes frame (thrae.js's sae-port/marchingcubes/profile.js:
# the example's updateCubes on a fixed clock, MarchingCubes' reset, addBall
# a blob, addPlaneY and update, then AeRenderer.render with a stand-in gfx)
# on thrae.js's own bundle of the marching cubes page, after
# harness/thrae.sh, at the example's resolution, 28, and at 56, three ways:
#   unrouted   the bundle as written, no routes
#   routed     marked with the routes (this collection's three.js pack:
#              MarchingCubes' reset, addBall, addPlaneX/Y/Z and update,
#              each a kernel)
#   node       the bundle as written under Node's V8 (NODE=node)
# The hash line (every frame's vertex count, positions, normals, field,
# normal cache, palette and batch) must be the same unrouted and routed.
# Node's is printed, not held to it: V8's Math.sin and Math.cos (its own
# fdlibm port) differ from QuickJS's (the C library's) in the last bit for
# some of the blobs' places, so its field differs from the start. Each way
# runs R times (default 5), a process each; the table gives the median of
# the R processes' medians, ms a frame: updateCubes, and it with the render.
#   R=5 NODE=node harness/marchingcubes-thrae.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
FRAMES=${FRAMES:-200}
R=${R:-5}
RESES=${RESES:-28 56}
P=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/marchingcubes/profile.js
ways="unrouted routed"
[ -n "${NODE:-}" ] && command -v "$NODE" > /dev/null && ways="$ways node"
: > target/mc-times.txt
for n in $RESES; do
  for v in plain loop; do
    { echo "var MCUBES_FRAMES = $FRAMES, MCUBES_RES = $n;"; cat "target/thrae-mc-$v.js" "$P"; } > "target/mc-$v-$n.js"
  done
  first=""
  for w in $ways; do
    r=1
    while [ $r -le "$R" ]; do
      case $w in
        unrouted) target/run_js_loop --no-routes "target/mc-plain-$n.js" > target/mc-out.txt ;;
        routed) target/run_js_loop --stats "target/mc-loop-$n.js" > target/mc-out.txt ;;
        node) { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat "target/mc-plain-$n.js"; } > target/mc-node.js
              "$NODE" target/mc-node.js > target/mc-out.txt ;;
      esac
      h=$(grep '^marchingcubes hash' target/mc-out.txt)
      if [ "$w" = node ]; then
        [ $r -eq 1 ] && echo "node: $h"
      elif [ -z "$first" ]; then first=$h; echo "$h"
      elif [ "$h" != "$first" ]; then echo "hash line DIFFERENT for $w at $n:"; echo "  $h"; exit 1; fi
      grep '^{' target/mc-out.txt | sed "s/^/$n $w /" >> target/mc-times.txt
      r=$((r + 1))
    done
  done
  echo "hash line at $n: identical unrouted and routed, $R runs each"
done
python3 - target/mc-times.txt <<'PY'
import sys, json, statistics
rows = {}
for l in open(sys.argv[1]):
    n, w, js = l.split(' ', 2)
    rows.setdefault((int(n), w), []).append(json.loads(js))
print("%-5s %-9s %10s %10s %s" % ("res", "way", "cubes ms", "frame ms", "(each run's frame median)"))
for (n, w), xs in rows.items():
    print("%-5d %-9s %10.3f %10.3f %s" % (n, w, statistics.median(x['cubes'] for x in xs), statistics.median(x['frame'] for x in xs), " ".join("%.3f" % x['frame'] for x in xs)))
PY
