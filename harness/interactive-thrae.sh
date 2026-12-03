#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The interactive cubes frame (thrae.js's sae-port/interactive/profile.js:
# the example's render() with the pointer held, its camera turning a tenth
# of a degree a frame: the ray cast through 2,000 cubes by three's
# Raycaster.intersectObjects, the nearest lit; then scene.updateMatrixWorld
# over the 2,000; then AeRenderer.render with a stand-in gfx, 2,000 draws
# written) on thrae.js's own bundle of the page, after harness/thrae.sh,
# three ways:
#   unrouted   the bundle as written, no routes
#   marked     the marked bundle with no routes installed, each marked
#              function falling back to its JavaScript (sae today)
#   routed     marked with this repository's three.js packs (the page's hot
#              code is three's own library: Mesh.raycast, the triangles'
#              intersections, Object3D.updateMatrixWorld, compose,
#              multiplyMatrices, Matrix4.invert)
#   node       the bundle as written under Node's V8 (NODE=node)
# The hash line (every frame's intersections, the cube picked, every world
# matrix and the batch) must be the same all three ways on sae's engine. Node's is
# printed, not held to it: the camera's place comes from Math.sin and
# Math.cos, which V8 takes from its own fdlibm and QuickJS from the C
# library. Each way runs R times (default 5), a process each; the table
# gives the median of the R processes' medians, ms a frame: the picking,
# the world matrices, the batch, and the three.
#   R=5 NODE=node harness/interactive-thrae.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
FRAMES=${FRAMES:-200}
R=${R:-5}
P=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/interactive/profile.js
ways="unrouted marked routed"
[ -n "${NODE:-}" ] && command -v "$NODE" > /dev/null && ways="$ways node"
: > target/ia-times.txt
for v in plain fn; do
  { echo "var CUBES_FRAMES = $FRAMES;"; cat "target/thrae-ia-$v.js" "$P"; } > "target/ia-$v.js"
done
first=""
for w in $ways; do
  r=1
  while [ $r -le "$R" ]; do
    case $w in
      unrouted) target/run_js_fn --no-routes target/ia-plain.js > target/ia-out.txt ;;
      marked) target/run_js_fn --no-routes target/ia-fn.js > target/ia-out.txt ;;
      routed) target/run_js_fn --stats target/ia-fn.js > target/ia-out.txt ;;
      node) { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat target/ia-plain.js; } > target/ia-node.js
            "$NODE" target/ia-node.js > target/ia-out.txt ;;
    esac
    h=$(grep '^interactive hash' target/ia-out.txt)
    if [ "$w" = node ]; then
      [ $r -eq 1 ] && echo "node: $h"
    elif [ -z "$first" ]; then first=$h; echo "$h"
    elif [ "$h" != "$first" ]; then echo "hash line DIFFERENT for $w:"; echo "  $h"; exit 1; fi
    [ "$w" = routed ] && [ $r -eq 1 ] && { grep -v '^interactive hash\|^{' target/ia-out.txt | head -40 > target/ia-stats.txt || true; }
    grep '^{' target/ia-out.txt | sed "s/^/$w /" >> target/ia-times.txt
    r=$((r + 1))
  done
done
echo "hash line: identical unrouted, marked and routed, $R runs each"
python3 - target/ia-times.txt <<'PY'
import sys, json, statistics
rows = {}
for l in open(sys.argv[1]):
    w, js = l.split(' ', 1)
    rows.setdefault(w, []).append(json.loads(js))
print("%-9s %10s %10s %10s %10s %s" % ("way", "picking", "matrices", "batch", "frame ms", "(each run's frame median)"))
for w, xs in rows.items():
    print("%-9s %10.3f %10.3f %10.3f %10.3f %s" % (w, statistics.median(x['picking'] for x in xs), statistics.median(x['matrices'] for x in xs),
          statistics.median(x['render'] for x in xs), statistics.median(x['frame'] for x in xs), " ".join("%.3f" % x['frame'] for x in xs)))
PY
