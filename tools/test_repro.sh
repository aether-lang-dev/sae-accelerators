#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Every pack's and template's aot.ae, built twice by tools/build_unit.sh in
# two directories of different depth (and with separate Aether caches): the
# two unit.o must be byte-identical. Prints each one's key and object hash,
# the pair a store would record (docs/reproducible-builds.md).
#   tools/test_repro.sh [extra pack dirs...]   (from the repository's root)
set -u
cd "$(dirname "$0")/.."
t=target/repro
rm -rf $t
fails=0
for d in $(find packs templates -name aot.ae -exec dirname {} \; | sort) "$@"; do
  a=$t/a/$(echo "$d" | tr / _)
  b=$t/b/deeper/still/$(echo "$d" | tr / _)
  target/accel unit "$d" "$a" > /dev/null || { echo "FAIL $d: accel unit"; fails=$((fails+1)); continue; }
  target/accel unit "$d" "$b" > /dev/null
  ha=$(AETHER_CACHE_DIR=$PWD/$t/cache-a tools/build_unit.sh "$a") || { echo "FAIL $d: build"; fails=$((fails+1)); continue; }
  hb=$(AETHER_CACHE_DIR=$PWD/$t/cache-b tools/build_unit.sh "$b") || { echo "FAIL $d: build"; fails=$((fails+1)); continue; }
  key=$(tail -1 "$a/KEY" | cut -d' ' -f2)
  if [ "$ha" = "$hb" ]; then echo "ok   $d  key ${key%"${key#????????????????}"}  object ${ha%"${ha#????????????????}"}"
  else echo "FAIL $d: $ha differs from $hb"; fails=$((fails+1)); fi
done
echo "$fails failure(s)"
[ $fails -eq 0 ]
