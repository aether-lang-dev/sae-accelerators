#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Compiles a unit `accel unit` wrote into unit.o, the canonical way
# (docs/reproducible-builds.md), and prints its SHA-256: the bytes a store
# keeps under the unit's KEY.
#   tools/build_unit.sh <unit dir>
set -eu
u=$1
cd "$u"
exp=""
while read -r e; do [ -n "$e" ] && exp="$exp --export=$e"; done < EXPORTS
# ACCEL_TARGET (an `ae build --target` triple) compiles through zig cc with
# zig's own C headers, so two machines with the same zig and Aether have the
# same compiler, whatever their own cc (the key says which: docs/binary-key.md).
tgt=""
[ -n "${ACCEL_TARGET:-}" ] && tgt="--target $ACCEL_TARGET"
# A fixed locale and time zone, and nothing from this checkout's path: the
# unit holds its own copies (accel_routes/, io/), named by content.
env LC_ALL=C TZ=UTC AETHER_CFLAGS_EXTRA="-g0 -ffp-contract=off" \
  ae build --emit=obj --with=extern $tgt $exp unit.ae -o unit.o > build.log 2>&1 || { cat build.log; exit 1; }
if command -v sha256sum > /dev/null; then sha256sum unit.o | cut -d' ' -f1; else shasum -a 256 unit.o | cut -d' ' -f1; fi
