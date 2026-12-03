#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Builds target/engine/qjsx: the toolchain's contrib.quickjs, unchanged, with
# one public function appended to its amalgamation (runtime/engine/
# fast-array.c): JS_GetFastArray, quickjs-ng's own js_get_fast_array made
# callable. It is the engine change routes need (docs/route-abi.md, "What
# the engine must give"); until contrib.quickjs has it, the harnesses import
# this copy as `qjsx` instead of `contrib.quickjs`. Nothing here is
# committed: it is regenerated from whichever toolchain AETHER_HOME names.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
# The contrib.quickjs of the `ae` on PATH (the one that compiles): the prefix
# it is installed under (~/.aether/versions/vX, /usr/local), else AETHER_HOME,
# else ~/.aether/current.
src=""
for home in "$(cd "$(dirname "$(readlink -f "$(command -v ae)")")/.." 2>/dev/null && pwd)" ${AETHER_HOME:-} "$HOME/.aether/current"; do
  [ -n "$home" ] || continue
  for c in "$home/share/aether/contrib/quickjs" "$home/contrib/quickjs"; do
    if [ -z "$src" ] && [ -f "$c/amalgamation/quickjs-amalgam.c" ]; then src=$c; fi
  done
done
[ -n "$src" ] || { echo "build-engine: no contrib/quickjs amalgamation for the ae on PATH (set AETHER_HOME)" >&2; exit 1; }
out="$root/target/engine/qjsx"
rm -rf "$out"
mkdir -p "$out/amalgamation"
cp "$src/aether_quickjs.c" "$out/"
# 0.964.0 and later: the raw host functions and engine readers' header (aether#3970)
[ -f "$src/aether_quickjs.h" ] && cp "$src/aether_quickjs.h" "$out/"
cp "$src/amalgamation/quickjs.h" "$out/amalgamation/"
# fast-array.c's engine readers are contrib.quickjs's own from Aether
# 0.964.0 (aether#3970, in aether_quickjs.c): appended only to an older one.
if grep -q 'JS_GetFastArray(JSContext' "$src/aether_quickjs.c"; then
  cp "$src/amalgamation/quickjs-amalgam.c" "$out/amalgamation/quickjs-amalgam.c"
else
  cat "$src/amalgamation/quickjs-amalgam.c" "$here/fast-array.c" > "$out/amalgamation/quickjs-amalgam.c"
fi
# The module itself, renamed: contrib.quickjs's module.ae as module qjsx.
cp "$src/module.ae" "$out/module.ae"
cp "$src/amalgamation/quickjs.h" "$root/runtime/quickjs.h"
echo "target/engine/qjsx from $src"
