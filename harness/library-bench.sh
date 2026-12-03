#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The library routes the three.js demos' profile picked
# (docs/profiles/three-demos.md), each timed alone (harness/library-bench.js):
# ImprovedNoise.noise and BufferGeometry.computeBoundingSphere on
# harness/addons.sh's bundles (upstream's dev), BufferAttribute's
# applyMatrix4, applyNormalMatrix and rotateX on harness/bundles.sh's
# (r187), unrouted (--no-routes), routed, and under Node (NODE=node). The
# check line must be the same every way. After both harnesses.
#   NODE=node harness/library-bench.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
ways="unrouted routed"
[ -n "${NODE:-}" ] && command -v "$NODE" > /dev/null && ways="$ways node"
for set in addons core; do
  case $set in
    addons) plain=target/addons-plain.js; marked=target/addons-marked.js; run=target/run_js_addons ;;
    core) plain=target/src/github.com/mrdoob/three.js@r187/core.js; marked=target/build/github.com/mrdoob/three.js/core.js; run=target/run_js ;;
  esac
  cat "$plain" harness/library-bench.js > target/lb-plain.js
  cat "$marked" harness/library-bench.js > target/lb-marked.js
  first=""
  for w in $ways; do
    case $w in
      unrouted) $run --no-routes target/lb-plain.js > target/lb-out.txt ;;
      routed) $run target/lb-marked.js > target/lb-out.txt ;;
      node) "$NODE" target/lb-plain.js > target/lb-out.txt ;;
    esac
    c=$(grep '^library check' target/lb-out.txt)
    if [ -z "$first" ]; then first=$c; elif [ "$c" != "$first" ]; then echo "check line DIFFERENT for $w: $c ($first)"; exit 1; fi
    echo "$set $w $(grep '^{' target/lb-out.txt)"
  done
  echo "$set: $first, the same every way"
done
