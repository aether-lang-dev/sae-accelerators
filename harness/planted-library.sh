#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The library routes the three.js demos' profile picked (docs/profiles/
# three-demos.md): ImprovedNoise.noise, BufferAttribute.applyMatrix4 and
# applyNormalMatrix, BufferGeometry.computeBoundingSphere, broken on
# purpose one at a time: each pack's test must catch every one
# (harness/planted.sh). noise and computeBoundingSphere run on
# harness/addons.sh's build (upstream's dev), the BufferAttribute ones on
# harness/bundles.sh's (r187). After both, and README's "Run it" build.
#   ESBUILD=/path/to/esbuild harness/planted-library.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
P=packs/github.com/mrdoob/three.js
N=$P/examples/jsm/math/ImprovedNoise.js/noise
A=$P/src/core/BufferAttribute.js/applyMatrix4
M=$P/src/core/BufferAttribute.js/applyNormalMatrix
S=$P/src/core/BufferGeometry.js/computeBoundingSphere
fails=0
p() { out=$(harness/planted.sh "$1" "$2" "$3" 2>&1 | tail -1); echo "$out"; case "$out" in caught*) ;; *) fails=$((fails + 1)) ;; esac; }
# on harness/addons.sh's build (computeBoundingSphere's test is under src/)
pa() { ON=addons; export ON; p "$@"; unset ON; }
# noise: fade, lerp, grad's two choices, the table, a floor's byte, a
# corner's hash, grad's negation (-0), the shell's result.
p $N/aot.ae 's/t \* 6.0 - 15.0/t * 6.0 - 16.0/' $N/test.js
p $N/aot.ae 's/    return (1.0 - t) \* x + t \* y/    return (1.0 - t) * y + t * x/' $N/test.js
p $N/aot.ae 's/    if h < 8 { u = x }/    if h < 7 { u = x }/' $N/test.js
p $N/aot.ae 's/    } else if h == 12 || h == 14 {/    } else if h == 12 {/' $N/test.js
p $N/aot.ae 's/^    151, 160, 137/    152, 160, 137/' $N/test.js
p $N/aot.ae '/^byte_of/,/^}/s/    return n \& 255/    return n \& 127/' $N/test.js
p $N/aot.ae 's/    long AB = perm(A + 1) + Z/    long AB = perm(A) + Z/' $N/test.js
p $N/aot.ae 's/    if (h \& 1) != 0 { a = -u }/    if (h \& 1) != 0 { a = 0.0 - u }/' $N/test.js
p $N/shell.js 's/return __AE_REFS\[ 2 \]\[ 0 \];/return __AE_REFS[ 2 ][ 0 ] + 0;/' $N/test.js
# applyMatrix4: the perspective divide, a translation, a store, a read
# past the end, the items that start before the end, a fractional count,
# the shell's return.
p $A/aot.ae 's/        w = 1.0 \/ (e3 \* x + e7 \* y + e11 \* z + e15)/        w = 1.0 \/ (e3 * x + e7 * y + e11 * z + e14)/' $A/test.js
p $A/aot.ae 's/        nx = (e0 \* x + e4 \* y + e8 \* z + e12) \* w/        nx = (e0 * x + e4 * y + e8 * z + e13) * w/' $A/test.js
p $A/aot.ae 's/        wr(h, b + 2, len, nz)/        wr(h, b + 2, len, ny)/' $A/test.js
p $A/aot.ae 's/    return 0.0 \/ 0.0/    return 0.0/' $A/test.js
p $A/aot.ae 's/    long m = (len + sl - 1) \/ sl/    long m = len \/ sl/' $A/test.js
p $A/aot.ae 's/    long n = math.ceil(count) as long/    long n = math.floor(count) as long/' $A/test.js
p $A/shell.js 's/__AE_REFS, this, m ) ) return this;/__AE_REFS, this, m ) ) return m;/' $A/test.js
# applyNormalMatrix: length's NaN (|| 1), applyMatrix3's row, a component
# not normalized, the item size. (1 / s then times, against a divide by s,
# differs in a double's last bit, which the float32 store rounds away: not
# a bug any test of it can see.)
p $M/aot.ae 's/        if l == 0.0 || l != l { l = 1.0 }/        if l == 0.0 { l = 1.0 }/' $A/test.js
p $M/aot.ae 's/        x1 = e0 \* x + e3 \* y + e6 \* z/        x1 = e0 * x + e3 * y + e7 * z/' $A/test.js
p $M/aot.ae 's/        wr(h, b + 2, len, z1 \* k)/        wr(h, b + 2, len, z1)/' $A/test.js
p $M/aot.ae 's/        long b = i \* s$/        long b = i * 3/' $A/test.js
# computeBoundingSphere: a read past the end, Math.max's NaN, the empty
# box's centre, a centre's axis, items past the end of an empty array, the
# distance's z, the shell's store and its morph-target guard. (Math.min's
# and max's -0 rules cannot be seen through the sphere: a -0 minimum shows
# only in a centre whose maximum is -0 too, so with no +0 for either; nor
# Math.min's NaN: the same axis's maximum is NaN then too.)
pa $S/aot.ae '/^rd/,/^}/s/    return 0.0 \/ 0.0/    return 0.0/' $S/test.js
pa $S/aot.ae '/^jsmax/,/^}/s/    if b != b { return b }//' $S/test.js
pa $S/aot.ae 's/^    cx = 0.0$/    cx = 0.5/' $S/test.js
pa $S/aot.ae 's/        cz = (minz + maxz) \* 0.5/        cz = (miny + maxz) * 0.5/' $S/test.js
pa $S/aot.ae 's/    if past == 1 { r = nan }//' $S/test.js
pa $S/aot.ae 's/        r = jsmax(r, dx \* dx + dy \* dy + dz \* dz)/        r = jsmax(r, dx * dx + dy * dy)/' $S/test.js
pa $S/shell.js 's/center.z = o\[ 2 \];/center.z = o[ 1 ];/' $S/test.js
pa $S/shell.js 's/if ( ! morphAttributesPosition \&\& __ae_kernel/if ( __ae_kernel/' $S/test.js
echo "planted: $fails not caught"
[ $fails -eq 0 ]
