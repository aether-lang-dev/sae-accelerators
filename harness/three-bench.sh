#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# three.js's own bench (sae-port/bench in the three.js checkout, read-only)
# on two bundles of three's src: as published, and as `accel build` marked
# it. The bench's first line (its correctness check, every result rounded
# to 1e-6) must be byte-identical; then the timings side by side.
#   ESBUILD=/path/to/esbuild harness/three-bench.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
ESBUILD=${ESBUILD:-esbuild}
bench=${THREE_BENCH:-../three.js/sae-port/bench}
for tree in "target/src/github.com/mrdoob/three.js@r187" "target/build/github.com/mrdoob/three.js"; do
  mkdir -p "$tree/x/y"
  cp "$bench/entry.js" "$tree/x/y/entry.js"
  "$ESBUILD" "$tree/x/y/entry.js" --bundle --format=iife --global-name=THREE \
      --target=es2020 --log-level=warning --outfile="$tree/bundle.js"
  cat "$tree/bundle.js" "$bench/bench.js" > "$tree/bench.js"
done
target/run_js --no-routes "target/src/github.com/mrdoob/three.js@r187/bench.js" > target/bench-plain.jsonl
target/run_js "target/build/github.com/mrdoob/three.js/bench.js" > target/bench-routed.jsonl
if [ "$(head -1 target/bench-plain.jsonl)" = "$(head -1 target/bench-routed.jsonl)" ]; then
  echo "check line: identical"
else
  echo "check line: DIFFERENT"; diff <(head -1 target/bench-plain.jsonl) <(head -1 target/bench-routed.jsonl) || true; exit 1
fi
paste -d'\n' target/bench-plain.jsonl target/bench-routed.jsonl | tail -n +3
