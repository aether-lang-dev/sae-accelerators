#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The drawrange loop's route (thrae.js's connectParticles) and objarr:w's
# checks, broken on purpose one at a time: thrae.js's drawrange test
# (sae-port/accel/drawrange-test.js) must catch every one
# (harness/planted.sh). After harness/thrae.sh.
#   THRAE=../three.js harness/planted-drawrange.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
THRAE=${THRAE:-../three.js}
T=$THRAE/sae-port/accel/drawrange-test.js
K=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/accel/sae-port/drawrange/particles.js/connectParticles/aot.ae
R=runtime/accel_route.c
export BUNDLE=target/thrae-dr-loop.js
fails=0
p() { out=$(harness/planted.sh "$1" "$2" "$T" 2>&1 | tail -1); echo "$out"; case "$out" in caught*) ;; *) fails=$((fails + 1)) ;; esac; }
# The kernel: a comparison, a formula, a store, a count, a reset, a turn.
p $K 's/                    if dist < mind {/                    if dist <= mind {/'
p $K 's/                        alpha = 1.0 - dist \/ mind/                        alpha = 1.0 - mind \/ dist/'
p $K 's/io.set_f32(h, 1, vertexpos + 5, zj)/io.set_f32(h, 1, vertexpos + 5, z)/'
p $K 's/        n = math.ceil(pc) as long/        n = math.floor(pc) as long/'
p $K 's/        io.set_f64(h, 3, i \* 4 + 3, 0.0)/        io.set_f64(h, 3, i * 4 + 3, io.f64(h, 3, i * 4 + 3))/'
p $K 's/        if y < lo || y > rHalf { io.set_f64(h, 3, d + 1, -io.f64(h, 3, d + 1)) }/        if y < lo { io.set_f64(h, 3, d + 1, -io.f64(h, 3, d + 1)) }/'
p $K 's/                if !(limit \&\& io.f64(h, 3, e + 3) >= maxc) {/                if !(limit \&\& io.f64(h, 3, e + 3) > maxc) {/'
p $K 's/                        io.set_f64(h, 3, e + 3, io.f64(h, 3, e + 3) + 1.0)/                        io.set_f64(h, 3, d + 3, io.f64(h, 3, d + 3) + 1.0)/'
# objarr:w: each check alone is what refuses a case, and the store back.
p $R 's/                        if (slot_cmp_(\&oa->keys\[i - 1\], \&oa->keys\[i\]) == 0) ok = 0;/                        (void)0;/'
p $R 's/                        if (!num || !wr) { JS_FreeValue(ctx, holder); ok = 0; break; }/                        if (!num) { JS_FreeValue(ctx, holder); ok = 0; break; }/'
p $R 's/                if (memcmp(\&ob\[a\].d\[i\], \&ob\[a\].sl\[i\].was, sizeof(double)) != 0)/                if (0)/'
p $R 's/                    if (!JS_IsObject(e)) { ok = 0; break; }/                    if (!JS_IsObject(e)) { continue; }/'
echo "planted: $fails not caught"
[ $fails -eq 0 ]
