#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# A planted bug must be caught: builds with one deliberate change (a sed
# edit of a kernel's aot.ae, or of the dispatcher, runtime/accel_route.c or
# runtime/engine/fast-array.c), runs a route's test with the routes and
# without, and passes only when the two now differ. The file is restored
# whatever happens.
#   harness/planted.sh <file> <sed expression> <test.js>
# A test under a thrae.js checkout (a path with sae-port/ in it) runs on
# harness/thrae.sh's build (run it first; edit its copies, under
# target/src/github.com/aether-lang-dev/thrae.js@work); any other on the
# three.js packs' (README, "Run it"), but an addon's (a pack under
# examples/jsm/), or any with ON=addons (a pack made for upstream's dev),
# which runs on harness/addons.sh's. BUNDLE: another of harness/thrae.sh's
# bundles (target/thrae-dr-loop.js, the drawrange page's). PAGE (with
# ESBUILD): a planted .js file (a shell) is bundled again, that page's.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
f=$1; expr=$2; t=$3
case "${ON:-}:$t" in
  addons:*|*:packs/*/examples/jsm/*) deps=target/deps-addons.txt; bundle=${BUNDLE:-target/addons-marked.js}; build=target/build-addons
               metas=$(find packs -name meta.txt | sort) ;;
  *:*sae-port/*) deps=target/deps-thrae.txt; bundle=${BUNDLE:-target/thrae-loop.js}; build=target/build-thrae-loop
               metas=$(find packs target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/accel -name meta.txt | sort) ;;
  *)           deps=target/deps.txt; bundle=target/build/github.com/mrdoob/three.js/core.js; build=target/build
               metas=$(find packs -name meta.txt | sort) ;;
esac
P=target/planted
rm -rf $P && mkdir -p $P
cp "$f" $P/orig
restore() { cp $P/orig "$f"; }
trap restore EXIT INT TERM
sed "$expr" $P/orig > "$f"
if cmp -s "$f" $P/orig; then echo "NOT PLANTED: [$expr] changed nothing in $f"; exit 2; fi
case "$f" in
  runtime/engine/*)
    runtime/engine/build-engine.sh > $P/engine.log 2>&1 || { echo "FAIL: engine"; exit 1; }
    lib="target/engine:$build:runtime:." ;;
  runtime/*) lib="target/engine:$build:runtime:." ;;
  *) target/accel build --deps $deps --out $P/build $metas > $P/build.log 2>&1 || { echo "FAIL: build: $(tail -2 $P/build.log)"; exit 1; }
     lib="target/engine:$P/build:runtime:." ;;
esac
if ! AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib "$lib" harness/run_js.ae -o $P/run_js > $P/cc.log 2>&1; then
  echo "caught at compile time: [$expr] $(grep -m1 -i error $P/cc.log)"; exit 0
fi
restore
case "$f" in runtime/engine/*) runtime/engine/build-engine.sh > /dev/null 2>&1 ;; esac
# A planted shell (JavaScript the build marks into the package) is in the
# bundle, not the route table: the page's bundle made again from this
# build (PAGE: its sae-port directory; ESBUILD).
case "$f" in
  *.js) if [ "$build" = target/build-addons ]; then
          T=$(cd $P/build/github.com/mrdoob/three.js && pwd)
          cp target/build-addons/github.com/mrdoob/three.js/addons-entry.js "$T/"
          "${ESBUILD:-esbuild}" "$T/addons-entry.js" --bundle --format=iife --global-name=THREE --target=es2020 \
              --log-level=warning --alias:three="$T/src/Three.Core.js" --outfile=$P/bundle.js || { echo "FAIL: bundle"; exit 1; }
          bundle=$P/bundle.js
        elif [ "$build" = target/build ]; then
          T=$(cd $P/build/github.com/mrdoob/three.js && pwd)
          "${ESBUILD:-esbuild}" "$T/src/Three.Core.js" --bundle --format=iife --global-name=THREE --target=es2020 \
              --log-level=warning --outfile=$P/bundle.js || { echo "FAIL: bundle"; exit 1; }
          bundle=$P/bundle.js
        elif [ -n "${PAGE:-}" ]; then
          T=$P/build/github.com/aether-lang-dev/thrae.js
          inject=""
          [ -f "$T/sae-port/$PAGE/dom.js" ] && inject="--inject:$(cd "$T" && pwd)/sae-port/$PAGE/dom.js"
          "${ESBUILD:-esbuild}" "$T/sae-port/$PAGE/three-sae.js" --bundle --format=iife --global-name=THREE --target=es2020 \
              --log-level=warning --alias:three="$(cd "$T" && pwd)/src/Three.Core.js" $inject --outfile=$P/bundle.js || { echo "FAIL: bundle"; exit 1; }
          bundle=$P/bundle.js
        elif [ -n "${CORE:-}" ]; then
          # three's own core (not thrae.js), marked by this build (CORE=1;
          # ESBUILD), for a planted shell of a three.js pack
          C=$P/build/github.com/mrdoob/three.js
          "${ESBUILD:-esbuild}" "$C/src/Three.Core.js" --bundle --format=iife --global-name=THREE \
              --target=es2020 --log-level=warning --outfile=$P/bundle.js || { echo "FAIL: bundle"; exit 1; }
          bundle=$P/bundle.js
        fi ;;
esac
cat "$bundle" harness/difflib.js "$t" > $P/test.js
$P/run_js $P/test.js 2>&1 | grep -v '^#' > $P/on.txt
$P/run_js --no-routes $P/test.js > $P/off.txt 2>&1
if cmp -s $P/on.txt $P/off.txt; then
  echo "NOT CAUGHT: $f [$expr]"; exit 1
fi
echo "caught: $(basename "$(dirname "$f")")/$(basename "$f") [$expr]: $(diff $P/off.txt $P/on.txt | grep -c '^>') lines differ"
