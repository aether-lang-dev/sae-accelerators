#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# three.js's webgl_instancing_dynamic frame (harness/instancing.js) on three's
# core, as published (no routes) and as marked (routed): the hash line must
# be identical, then the frame times. With NODE set, the published bundle
# under Node too, for scale. PROFILE=1 adds each piece of the frame alone.
#   harness/instancing.sh            (after harness/bundles.sh)
#   FRAMES=200 PROFILE=1 NODE=node harness/instancing.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
B='target/build/github.com/mrdoob/three.js'
S='target/src/github.com/mrdoob/three.js@r187'
FRAMES=${FRAMES:-200}
PROFILE=${PROFILE:-0}
{ echo "var FRAMES = $FRAMES, PROFILE = $PROFILE;"; cat "$S/core.js" harness/instancing.js; } > target/instancing-plain.js
{ echo "var FRAMES = $FRAMES, PROFILE = $PROFILE;"; cat "$B/core.js" harness/instancing.js; } > target/instancing-marked.js
target/run_js --no-routes target/instancing-plain.js > target/instancing-plain.txt
target/run_js --stats target/instancing-marked.js > target/instancing-marked.txt
if [ "$(head -1 target/instancing-plain.txt)" = "$(head -1 target/instancing-marked.txt)" ]; then
  echo "hash line: identical"
else
  echo "hash line: DIFFERENT"; head -1 target/instancing-plain.txt target/instancing-marked.txt; exit 1
fi
echo "-- as published"; cat target/instancing-plain.txt
echo "-- routed"; cat target/instancing-marked.txt
if [ -n "${NODE:-}" ]; then
  { echo "globalThis.print = console.log; globalThis.__nowNs = () => Number(process.hrtime.bigint());"; cat target/instancing-plain.js; } > target/instancing-node.js
  echo "-- Node"; "$NODE" target/instancing-node.js
fi
