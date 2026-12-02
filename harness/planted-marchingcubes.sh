#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The marching cubes routes (thrae.js's MarchingCubes.this.reset, addBall,
# addPlaneX/Y/Z and update: the functions MarchingCubes' constructor
# makes), broken on purpose one at a time: thrae.js's marching cubes test
# (sae-port/accel/marchingcubes-test.js) must catch every one
# (harness/planted.sh). After harness/thrae.sh.
#   THRAE=../three.js ESBUILD=/path/to/esbuild harness/planted-marchingcubes.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
THRAE=${THRAE:-../three.js}
T=$THRAE/sae-port/accel/marchingcubes-test.js
D=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/accel/examples/jsm/objects/MarchingCubes.js
U=$D/MarchingCubes.this.update/aot.ae
B=$D/MarchingCubes.this.addBall/aot.ae
export BUNDLE=target/thrae-mc-loop.js PAGE=marchingcubes
fails=0
p() { out=$(harness/planted.sh "$1" "$2" "$T" 2>&1 | tail -1); echo "$out"; case "$out" in caught*) ;; *) fails=$((fails + 1)) ;; esac; }
# update: a corner's bit, a lerp, compNorm's test, an edge's neighbour, flat
# normals, a uv, a store's guard, a corner's place, the vertex count, the
# field's reach, flat shading read, the shell's own-object check.
p $U 's/    if field3 < isol { cubeindex = cubeindex | 4 }/    if field3 < isol { cubeindex = cubeindex | 2 }/'
p $U 's/    io.set_f32(h, 6, offset, a0 + (io.f32(h, 1, q2) - a0) \* mu)/    io.set_f32(h, 6, offset, a0 + (io.f32(h, 1, q2) - a0) * (1.0 - mu))/'
p $U 's/    if io.f32(h, 1, q3) == 0.0 {/    if io.f32(h, 1, q3) != 1.0e30 {/'
p $U 's/        q2 = q + yd \* 3/        q2 = q + zd * 3/'
p $U 's/        ny = (io.f32(h, 6, o1 + 1) + io.f32(h, 6, o2 + 1) + io.f32(h, 6, o3 + 1)) \/ 3.0/        ny = (io.f32(h, 6, o1 + 1) + io.f32(h, 6, o2 + 1) + io.f32(h, 6, o3 + 1)) \/ 2.0/'
p $U 's/        _u = put(h, uv, d + 1, io.f32(h, 5, o1 + 2))/        _u = put(h, uv, d + 1, io.f32(h, 5, o1 + 1))/'
p $U 's/    if i < io.len(h, k) { io.set_f32(h, k, i, v) }/    if i < io.len(h, k) - 1 { io.set_f32(h, k, i, v) }/'
p $U 's/    fy2 = fy + d$/    fy2 = fy - d/'
p $U 's/        vc = vc + 3$/        vc = vc + 2/'
p $U 's/    if qmin - m < 0 || cmax + m >= io.len(h, 0) { return 1 }/    if qmin - m < 0 || cmax >= io.len(h, 0) { return 1 }/'
p $U 's/    if io.num(h, 7) == 1.0 { flat = 1 }/    if io.num(h, 7) == 2.0 { flat = 1 }/'
p $D/MarchingCubes.this.update/shell.js 's/if ( this === scope \&\& /if ( true \&\& /'
# addBall: its colour's falloff, its sign.
p $B 's/ratio \* 6.0 - 15.0/ratio * 6.0 - 16.0/'
p $B 's/                    _a = add(h, 0, i, val \* sign)/                    _a = add(h, 0, i, val)/'
# The planes: a whole index, a turn of the axes, the falloff.
p $D/MarchingCubes.this.addPlaneY/aot.ae 's/    if i >= 0.0 \&\& i < len \&\& i == math.floor(i) {/    if i >= 0.0 \&\& i < len {/'
p $D/MarchingCubes.this.addPlaneY/aot.ae 's/            cy = y \* yd/            cy = y * zd/'
p $D/MarchingCubes.this.addPlaneX/aot.ae 's/        xx = xdiv \* xdiv/        xx = xdiv/'
p $D/MarchingCubes.this.addPlaneZ/aot.ae 's/                cyz = cz + y \* yd/                cyz = cz + y * yd + 1.0/'
# reset: a palette component, the loop's count.
p $D/MarchingCubes.this.reset/aot.ae 's/        if i3 + 1 < lp { io.set_f32(h, 2, i3 + 1, 0.0) }//'
p $D/MarchingCubes.this.reset/aot.ae 's/    if s3 > 0.0 { n = math.ceil(s3) as long }/    if s3 > 0.0 { n = math.floor(s3) as long }/'
echo "planted: $fails not caught"
[ $fails -eq 0 ]
