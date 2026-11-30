#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Bundles three's core (src/Three.Core.js: everything but the renderers) as
# one classic script, THREE global, from both trees: as published
# (target/src/github.com/mrdoob/three.js@r187/core.js) and as `accel build`
# marked it (target/build/github.com/mrdoob/three.js/core.js). The routes'
# tests run on the marked one.
#   ESBUILD=/path/to/esbuild harness/bundles.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
ESBUILD=${ESBUILD:-esbuild}
for tree in "target/src/github.com/mrdoob/three.js@r187" "target/build/github.com/mrdoob/three.js"; do
  "$ESBUILD" "$tree/src/Three.Core.js" --bundle --format=iife --global-name=THREE \
      --target=es2020 --log-level=warning --outfile="$tree/core.js"
done
wc -c "target/src/github.com/mrdoob/three.js@r187/core.js" "target/build/github.com/mrdoob/three.js/core.js"
