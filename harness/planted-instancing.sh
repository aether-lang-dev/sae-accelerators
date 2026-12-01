#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Each check the loop route stands on, and each piece of its kernel, broken
# on purpose: thrae.js's moveInstances test (sae-port/accel/instancing-test.js)
# must catch every one (harness/planted.sh). After harness/thrae.sh.
#   THRAE=../three.js harness/planted-instancing.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
THRAE=${THRAE:-../three.js}
T=$THRAE/sae-port/accel/instancing-test.js
K=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/accel/sae-port/instancing/instances.js/moveInstances/aot.ae
R=runtime/accel_route.c
F=runtime/engine/fast-array.c
fails=0
p() { out=$(harness/planted.sh "$1" "$2" "$T" 2>&1 | tail -1); echo "$out"; case "$out" in caught*) ;; *) fails=$((fails + 1)) ;; esac; }
# The kernel: a sign, a branch, a NaN rule, an operand order, a store.
p $K 's/py = math.abs_float(math.sin/py = (math.sin/'
p $K 's/if det < 0.0 { lx = -lx }/if det > 0.0 { lx = -lx }/'
p $K 's/        if det == 0.0 {/        if det == 0.0 \&\& 1.0 \/ det > 0.0 {/'
p $K 's/            if f <= t {/            if f < t {/'
p $K 's/    if v != v { return v }/    if v != v { return 0.0 }/'
p $K 's/            ex = math.asin(-clamp1(r23))/            ex = math.asin(clamp1(r23))/'
p $K 's/                rr = rr \* nr/                rr = rr * cr/'
p $K 's/    m = t - math.floor(t \/ 4294967296.0) \* 4294967296.0/    m = t/'
p $K 's/    return 1.055 \* (math.pow(c, 0.41666)) - 0.055/    return 1.055 * (math.pow(c, 0.41667)) - 0.055/'
p $K 's/io.set_f32(h, 0, o + 15, e15)/io.set_f32(h, 0, o + 15, e14)/'
p $K 's/            } else if m22 > m33 {/            } else if m22 >= m33 {/'
p $K 's/        f = math.sqrt(px \* px + py \* py + pz \* pz) \/ maxd/        f = math.sqrt(px * px + pz * pz + py * py) \/ maxd/'
# The dispatcher's checks: each one alone is what refuses a case.
p $R 's/for (int i = 1; i < o->np \&\& same; i++) {/for (int i = o->np; i < o->np \&\& same; i++) {/'
p $F 's/    if (!b || !pb || b->func_name != name) return 0;/    if (!b || !pb) return 0; return 1;/'
p $R 's/                if (!w) ok = 0;/                (void)w;/'
p $R 's/                    r = own_data_(ctx, g, o->name, \&m, NULL);/                    r = 1; m = JS_DupValue(ctx, rv[o->ref]);/'
p $R 's/            if (JS_LookupAbsentFast(ctx, holder, pa->path\[pa->npath - 1\]) != 1) ok = 0;/            (void)0;/'
p $R 's/            int64_t at = index_arg_(args, nargs, pa->idx\[i\]);/            int64_t at = 0;/'
p $R 's/                    if (JS_VALUE_GET_PTR(vs\[j\]) == JS_VALUE_GET_PTR(vs\[nv\])) ok = 0;/                    (void)j;/'
p $R 's/            if (cp_lo\[i\] < wr_hi\[j\] \&\& wr_lo\[j\] < cp_hi\[i\]) ok = 0;/            (void)j;/'
p $R 's/                else if (k == EN_NULL) { if (JS_IsNull(v)) found = e; }/                else if (k == EN_NULL) { found = e; }/'
echo "planted: $fails not caught"
[ $fails -eq 0 ]
