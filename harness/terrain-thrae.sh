#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The terrain example's start-up (thrae.js's sae-port/terrain/profile.js:
# generateHeight, the PlaneGeometry raised to it, generateTexture on
# AeCanvas, then the first AeRenderer.render with a stand-in gfx, the
# batch with the mesh and the texture's 4 MB of pixels) on thrae.js's own
# bundle of the terrain page, after harness/thrae.sh, three ways:
#   unrouted   the bundle as written, no routes
#   routed     marked with thrae.js's own routes (generateHeight's octaves,
#              generateTexture's shading and noise, AeCanvas's drawScaled,
#              each a kernel)
#   node       the bundle as written under Node's V8 (NODE=node)
# The hash line (the heights, the vertices, the texture's pixels, the first
# batch) must be the same unrouted and routed; Node's is printed, not held
# (the example's generator is Math.sin's, V8's own fdlibm there, the C
# library's in QuickJS). Each way runs R times (default 5), a process each,
# the start-up once in each, cold, as a page's; the table gives the median
# of the R runs, ms: the heightmap, the geometry, the texture (of which
# drawImage's magnification), the first render, and the whole start-up to
# the first batch handed over.
#   R=5 NODE=node harness/terrain-thrae.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
R=${R:-5}
P=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/terrain/profile.js
ways="unrouted routed"
[ -n "${NODE:-}" ] && command -v "$NODE" > /dev/null && ways="$ways node"
: > target/tr-times.txt
for v in plain loop; do
  { echo "var TERRAIN_FRAMES = 20;"; cat "target/thrae-tr-$v.js" "$P"; } > "target/tr-$v.js"
done
first=""
for w in $ways; do
  r=1
  while [ $r -le "$R" ]; do
    case $w in
      unrouted) target/run_js_loop --no-routes target/tr-plain.js > target/tr-out.txt ;;
      routed) target/run_js_loop --stats target/tr-loop.js > target/tr-out.txt 2> target/tr-stats.txt ;;
      node) { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat target/tr-plain.js; } > target/tr-node.js
            "$NODE" target/tr-node.js > target/tr-out.txt ;;
    esac
    h=$(grep '^terrain hash' target/tr-out.txt)
    if [ "$w" = node ]; then
      [ $r -eq 1 ] && echo "node: $h"
    elif [ -z "$first" ]; then first=$h; echo "$h"
    elif [ "$h" != "$first" ]; then echo "hash line DIFFERENT for $w:"; echo "  $h"; exit 1; fi
    grep '^{' target/tr-out.txt | sed "s/^/$w /" >> target/tr-times.txt
    r=$((r + 1))
  done
done
echo "hash line: identical unrouted and routed, $R runs each"
python3 - target/tr-times.txt <<'PY'
import sys, json, statistics
rows = {}
for l in open(sys.argv[1]):
    w, js = l.split(' ', 1)
    rows.setdefault(w, []).append(json.loads(js))
keys = ['height', 'geometry', 'texture', 'upscale', 'render', 'start', 'first']
print("%-9s " % "way" + " ".join("%9s" % k for k in keys) + "  (ms, the median of each)")
for w, xs in rows.items():
    print("%-9s " % w + " ".join("%9.2f" % statistics.median(x[k] for x in xs) for k in keys))
PY
