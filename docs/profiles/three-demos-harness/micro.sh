#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# micro.js on three's core + ImprovedNoise from THRAE (unmarked), on RUN_JS
# --no-routes (sae's engine) and, with NODE, under Node.
#   THRAE=... WORK=... RUN_JS=... ESBUILD=... [NODE=node] micro.sh
set -eu
H=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$WORK/micro"
printf "export * from '%s/src/Three.Core.js';\nexport { ImprovedNoise } from '%s/examples/jsm/math/ImprovedNoise.js';\n" "$THRAE" "$THRAE" > "$WORK/micro/entry.js"
"$ESBUILD" "$WORK/micro/entry.js" --bundle --format=iife --global-name=THREE --target=es2020 --log-level=error \
    --alias:three="$THRAE/src/Three.Core.js" --outfile="$WORK/micro/core.js"
cat "$WORK/micro/core.js" "$H/micro.js" > "$WORK/micro/micro.js"
echo "sae's engine (QuickJS):"; "$RUN_JS" --no-routes "$WORK/micro/micro.js"
if [ -n "${NODE:-}" ]; then echo "Node (V8):"; "$NODE" "$WORK/micro/micro.js"; fi
