#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The CRC-32 template's test (templates/5cec346b40f6/test.js) on pako's and
# jszip's own crc32, bundled as published and as marked
# (harness/crc-bundles.sh): the marked bundle run with the routes and
# without, and the published bundle without; all three outputs identical.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
t=templates/5cec346b40f6/test.js
for side in plain marked; do cat "target/crc-$side/crc.js" harness/difflib.js "$t" > "target/crctest-$side.js"; done
target/run_js --stats target/crctest-marked.js > target/crctest-on.txt
target/run_js --no-routes target/crctest-marked.js > target/crctest-off.txt
target/run_js --no-routes target/crctest-plain.js > target/crctest-plain.txt
grep -v '^#' target/crctest-on.txt > target/crctest-on.cmp
cmp -s target/crctest-on.cmp target/crctest-off.txt || { echo "FAIL: routed differs from the loop"; diff target/crctest-off.txt target/crctest-on.cmp | head; exit 1; }
cmp -s target/crctest-off.txt target/crctest-plain.txt || { echo "FAIL: marked differs from published"; diff target/crctest-plain.txt target/crctest-off.txt | head; exit 1; }
echo "ok   $t: $(wc -l < target/crctest-plain.txt | tr -d ' ') lines identical (routed, marked unrouted, published)"
grep '^#' target/crctest-on.txt | grep -v ' 0 taken, 0 fell back'
