#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Bundles pako's and jszip's own crc32 modules (CommonJS, as published), and
# the template's own test site, into one classic script that sets
# globalThis.CRC = {pako, jszip, site}, twice: from
# the packages as published (target/src/...) and as `accel build` marked
# them (target/build/...). jszip's other dependencies resolve from
# NODE_MODULES (servirtium-vcr's javascript/node_modules here).
#   ESBUILD=/path/to/esbuild NODE_MODULES=/path/to/node_modules harness/crc-bundles.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
ESBUILD=${ESBUILD:-esbuild}
NODE_MODULES=${NODE_MODULES:-$root/../servirtium-vcr/javascript/node_modules}
for side in plain marked; do
  if [ $side = plain ]; then pako='target/src/github.com/nodeca/pako@1.0.11'; jszip='target/src/github.com/Stuk/jszip@v3.10.1'
    site='templates/5cec346b40f6/site'
  else pako='target/build/github.com/nodeca/pako'; jszip='target/build/github.com/Stuk/jszip'
    site='target/build/github.com/aether-lang-dev/sae-accelerators/templates/5cec346b40f6/site'; fi
  st="target/crc-$side"
  rm -rf "$st" && mkdir -p "$st/node_modules"
  ln -s "$root/$pako" "$st/node_modules/pako"
  ln -s "$root/$jszip" "$st/node_modules/jszip"
  ln -s "$root/$site" "$st/node_modules/crc-site"
  echo "globalThis.CRC = { pako: require('pako/lib/zlib/crc32'), jszip: require('jszip/lib/crc32'), site: require('crc-site/site.js') };" > "$st/entry.js"
  NODE_PATH="$NODE_MODULES" "$ESBUILD" "$st/entry.js" --bundle --format=iife --platform=browser --external:stream --external:buffer \
      --target=es2020 --log-level=warning --outfile="$st/crc.js"
done
# The marked bundle minified, as an app's build cache would hold it: the
# marked calls must survive minification (docs/design.md).
"$ESBUILD" target/crc-marked/crc.js --minify --target=es2020 --log-level=warning --outfile=target/crc-marked/crc.min.js
wc -c target/crc-plain/crc.js target/crc-marked/crc.js target/crc-marked/crc.min.js
