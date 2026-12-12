#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# What a kernel may not do, each refused, and by which layer:
#   the scan (accel vet's first verdict), the seal (the compiler, on the
#   sealed text), the capability-empty compile; and at run time, io (a
#   kernel reaching outside its arrays, or declining after writing: the
#   call throws, the route is disabled, later calls run the JavaScript).
#   tools/test_kernel_rules.sh   (after ae build tools/accel.ae -o target/accel, and harness/crc-bundles.sh)
set -u
cd "$(dirname "$0")/.."
t=target/kernel-rules
rm -rf $t && mkdir -p $t
fails=0
refused() {   # name, expected layer word, kernel source (given a licence header unless it is the case)
  if [ "$2" = "no SPDX" ]; then printf '%s\n' "$3" > $t/k.ae
  else { printf '// SPDX-FileCopyrightText: 2026 Aether language developers and contributors\n// SPDX-License-Identifier: MIT\n'; printf '%s\n' "$3"; } > $t/k.ae; fi
  out=$(target/accel vet $t/k.ae 2>&1)
  if [ $? -eq 0 ]; then echo "FAIL $1: accepted"; fails=$((fails+1)); return; fi
  if printf '%s' "$out" | grep -q "$2"; then echo "ok   $1 ($2)"; else echo "FAIL $1: refused, but not by '$2':"; printf '%s\n' "$out" | head -4; fails=$((fails+1)); fi
}
refused "imports std.fs" "imports std.fs" 'import io
import std.fs
k(h: io.Io) -> int { _w = fs.write("/tmp/x", "y"); return 0 }'
refused "declares an extern" "declares an extern" 'import io
extern system(cmd: string) -> int
k(h: io.Io) -> int { return system("true") }'
refused "names ptr" "names ptr" 'import io
k(h: io.Io) -> int { p = h as ptr; return 0 }'
refused "uses std.mem" "std.mem" 'import io
import std.mem
k(h: io.Io) -> int { return 0 }'
refused "a C include" "annotation" 'import io
@c_include("stdio.h")
k(h: io.Io) -> int { return 0 }'
refused "an aliased import" "imports std.math as m" 'import io
import std.math as m
k(h: io.Io) -> int { return 0 }'
refused "calls println" "'println' is hidden in this scope" 'import io
k(h: io.Io) -> int { println("hi"); return 0 }'
refused "calls exit" "exit" 'import io
k(h: io.Io) -> int { exit(1); return 0 }'
refused "no licence header" "no SPDX" 'import io
k(h: io.Io) -> int { return 0 }'

# At run time: the CRC template with a kernel that breaks io's contract.
run_broken() {   # name, sed expression on the kernel, expected message
  rm -rf $t/tpl && mkdir -p $t/tpl && cp -R templates/5cec346b40f6 $t/tpl/
  sed -i.bak "$2" $t/tpl/5cec346b40f6/aot.ae
  target/accel build --deps target/deps.txt --out $t/build --templates $t/tpl $(find packs -name meta.txt) > $t/build.log 2>&1 || { echo "FAIL $1: build: $(tail -3 $t/build.log)"; fails=$((fails+1)); return; }
  AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib target/engine:$t/build:runtime:. harness/run_js.ae -o $t/run_js > $t/cc.log 2>&1 || { echo "FAIL $1: compile"; fails=$((fails+1)); return; }
  # Two entries into JavaScript, as a page's two events: the first meets the
  # broken kernel, whose error (an InternalError: quickjs-ng makes every one
  # thrown from C uncatchable, so no page code can swallow it) ends that
  # entry; the second runs the JavaScript, the route disabled.
  { cat target/crc-marked/crc.js; cat <<'JS'
const b = new Uint8Array([1, 2, 3, 4, 5]);
try { CRC.pako(0, b, 5, 0); print("first: returned"); } catch (e) { print("first: caught " + e); }
JS
  } > $t/first.js
  printf '%s\n' 'print("second: " + (CRC.pako(0, new Uint8Array([1, 2, 3, 4, 5]), 5, 0) >>> 0).toString(16));' > $t/second.js
  out=$($t/run_js --stats --keep-going $t/first.js $t/second.js 2>&1)
  if printf '%s' "$out" | grep -q "first.js: InternalError: accelerator template crc32-table-loop $3; disabled" &&
     ! printf '%s' "$out" | grep -q "first: " &&
     printf '%s' "$out" | grep -q "second: 470b99f4" && printf '%s' "$out" | grep '^# route' | tail -1 | grep -q ": 0 taken"; then
    echo "ok   $1 (the entry ends, uncatchable; the route is disabled; the next entry runs the JavaScript)"
  else echo "FAIL $1:"; printf '%s\n' "$out" | grep -v '^# route' | head -8; fails=$((fails+1)); fi
}
run_broken "a read past the bytes" 's/        long b = io.integer(h, 2, i)/        long b = io.integer(h, 2, i + 1000000)/' "reached outside the arrays it was given"
run_broken "a decline after writing" 's/    io.set_f64(h, 0, 1, end)\n    return 0/X/; s/^    io.set_f64(h, 0, 1, end)$/    io.set_f64(h, 0, 1, end)\n    return 1/' "declined after writing"
echo "$fails failure(s)"
[ $fails -eq 0 ]
