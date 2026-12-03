#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Each piece of the raycasting routes broken on purpose (Mesh.raycast's
# bounding sphere kernel, Mesh._computeIntersections' triangle kernels and
# its shell, Matrix4.invert): their tests must catch every one
# (harness/planted.sh). After the three.js packs' build (README, "Run it").
#   ESBUILD=/path/to/esbuild harness/planted-raycast.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
M=packs/github.com/mrdoob/three.js/src/objects/Mesh.js
S=$M/raycast/aot.ae
C=$M/_computeIntersections/aot.ae
I=packs/github.com/mrdoob/three.js/src/math/Matrix4.js/invert/aot.ae
TR=$M/raycast/test.js
TC=$M/_computeIntersections/test.js
TI=packs/github.com/mrdoob/three.js/src/math/Matrix4.js/invert/test.js
fails=0
p() { out=$(harness/planted.sh "$1" "$2" "$3" 2>&1 | tail -1); echo "$out"; case "$out" in caught*) ;; *) fails=$((fails + 1)) ;; esac; }
# The sphere test: w, the scale, the recast, an empty sphere, a miss to the
# side, the hit used, the far test, a sign. (Its Math.max's NaN rule cannot
# be seen here: a NaN scale is a NaN centre too.)
p $S 's/    sx = (e0 \* cx + e4 \* cy + e8 \* cz + e12) \* w/    sx = (e0 * cx + e4 * cy + e8 * cz + e12)/' $TR
p $S 's/math.sqrt(jsmax(jsmax(scaleXSq, scaleYSq), scaleZSq))/math.sqrt(jsmax(scaleYSq, scaleZSq))/' $TR
p $S 's/    ox = io.num(h, 4) + dx \* near/    ox = io.num(h, 4)/' $TR
p $S 's/        if radius < 0.0 {/        if radius < -1.0 {/' $TR
p $S 's/            if d2 > radius2 {/            if d2 >= radius2 * 0.999 {/' $TR
p $S 's/                    if t0 < 0.0 { t = t1 }/                    t = t1/' $TR
p $S 's/ > math.pow(far - near, 2.0) / > far - near /' $TR
p $S 's/            vx = sx - ox/            vx = ox - sx/' $TR
# The triangles: the sides, the edge rule, the determinant, the ray's
# direction, near, the world point's w, an index, the drawRange, a
# fractional start, a corner past the positions, more met than the answer
# holds. Each makes the kernel miss a triangle the ray meets: the shell
# makes every triangle the kernel reports through three's own JavaScript
# (checkGeometryIntersection), so one it reports wrongly is not pushed, and
# a bug that only loosens the test (a determinant of 0 let through, a
# triangle behind, one nearer than near) costs time, not a wrong answer,
# and no test can see it.
p $C 's/    if side == 1.0 {/    if side == 2.0 {/' $TC
p $C 's/    if culled == 1 {/    if culled == 0 {/' $TC
p $C 's/        if (u < 0.0 || v < 0.0 || w < 0.0) \&\& (u > 0.0 || v > 0.0 || w > 0.0) { return 0 }/        if u < 0.0 || v < 0.0 || w < 0.0 { return 0 }/' $TC
p $C 's/    if det == 0.0 { return 0 }/    if det <= 0.0 { return 0 }/' $TC
p $C 's/        if tScaled < 0.0 { return 0 }/        if tScaled > 0.0 { return 0 }/' $TC
p $C 's/    if distance < io.num(h, 7) || distance > io.num(h, 8) { return 0 }/    if distance < io.num(h, 7) + 1.0 || distance > io.num(h, 8) { return 0 }/' $TC
p $C 's/    ww = 1.0 \/ (e3 \* ix + e7 \* iy + e11 \* iz + e15)/    ww = 1.0/' $TC
p $C 's/            kb = io.integer(h, ix, (li + 1) \* iitem) as float/            kb = io.integer(h, ix, (li + 2) * iitem) as float/' $TC
p $C 's/        end = jsmin(io.num(h, 16), ds + dc)/        end = io.num(h, 16)/' $TC
p $C 's/        if (s as float) != start { return -1 }/        if s < 0 { return -1 }/' $TC
p $C 's/    if kk \* item + 2 >= io.len(h, 1) { return 0 }/    if kk * item >= io.len(h, 1) { return 0 }/' $TC
p $C 's/    if n < 0 || n + 1 > io.len(h, 3) { return 1 }/    if n < 0 { return 1 }/' $TC
p $C 's/    if n < 0 || n + 1 > io.len(h, 2) { return 1 }/    if n < 0 || n > io.len(h, 2) { return 1 }/' $TC
# The shell: the faceIndex, and the triangles met.
export CORE=1
p $M/_computeIntersections/shell.js '/const met = __AE_REFS/,/return;/s/Math.floor( i \/ 3 )/Math.floor( i \/ 3 ) + 1/' $TC
p $M/_computeIntersections/shell.js 's/for ( let k = 1, kl = met\[ 0 \]; k <= kl; k ++ ) {/for ( let k = 1, kl = met[ 0 ]; k < kl; k ++ ) {/' $TC
unset CORE
# invert: a sign, the zero determinant, an operand order, an element's place.
p $I 's/    t5 = n21 \* n42 - n41 \* n22/    t5 = n21 * n42 + n41 * n22/' $TI
p $I 's/    if det == 0.0 { return 1 }/    if det != det { return 1 }/' $TI
p $I 's/    io.set_f64(h, 1, 0, (n22 \* t12 - n32 \* t11 + n42 \* t10) \* detInv)/    io.set_f64(h, 1, 0, (n22 * t12 - (n32 * t11 - n42 * t10)) * detInv)/' $TI
p $I 's/    io.set_f64(h, 1, 3, (n33/    io.set_f64(h, 1, 7, (n33/' $TI
echo "planted: $fails not caught"
[ $fails -eq 0 ]
