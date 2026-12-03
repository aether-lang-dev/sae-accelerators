#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The terrain routes (thrae.js's generateHeight, generateTexture and
# AeCanvas's drawScaled) and io.set_int, broken on purpose one at a time:
# thrae.js's terrain test (sae-port/accel/terrain-test.js) must catch every
# one (harness/planted.sh). After harness/thrae.sh.
#   THRAE=../three.js ESBUILD=/path/to/esbuild harness/planted-terrain.sh
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
THRAE=${THRAE:-../three.js}
T=$THRAE/sae-port/accel/terrain-test.js
D=target/src/github.com/aether-lang-dev/thrae.js@work/sae-port/accel
H=$D/sae-port/terrain/terrain.js/generateHeight/aot.ae
X=$D/sae-port/terrain/terrain.js/generateTexture/aot.ae
S=$D/src/renderers/sae/AeCanvas.js/drawScaled/aot.ae
export BUNDLE=target/thrae-tr-loop.js PAGE=terrain
fails=0
p() { out=$(harness/planted.sh "$1" "$2" "$T" 2>&1 | tail -1); echo "$out"; case "$out" in caught*) ;; *) fails=$((fails + 1)) ;; esac; }
# heights: fade, lerp, grad's two choices, the table, a floor's byte (seen
# only where x / quality passes 127: the test's 700-wide heights), y,
# the octaves' quality, Math.abs, the store.
p $H 's/t \* 6.0 - 15.0/t * 6.0 - 16.0/'
p $H 's/    return (1.0 - t) \* x + t \* y/    return (1.0 - t) * y + t * x/'
p $H 's/    if h < 8 { u = x }/    if h < 7 { u = x }/'
p $H 's/    } else if h == 12 || h == 14 {/    } else if h == 12 {/'
p $H 's/^    151, 160, 137/    152, 160, 137/'
p $H 's/    return n \& 255/    return n \& 127/'
p $H 's/            y = (i \/ w) as float/            y = (i % w) as float/'
p $H 's/        quality = quality \* 5.0/        quality = quality * 4.0/'
p $H 's/            if a < 0.0 { a = 0.0 - a }//'
p $H 's/            io.set_int(h, 0, i, d + a)/            io.set_int(h, 0, i, a)/'
# shade: a height outside the array, the slope's z, red, green.
p $X 's/    return 0.0 \/ 0.0/    return 0.0/'
p $X 's/        vz = height(h, jf - w2) - height(h, jf + w2)/        vz = height(h, jf - width) - height(h, jf + width)/'
p $X 's/(96.0 + sh \* 128.0)/(96.0 + sh * 127.0)/'
p $X 's/(32.0 + sh \* 96.0) \* (0.5 + c \* 0.007)/(32.0 + sh * 96.0) * (0.5 + c * 0.0007)/'
# noise: the seed's step, the sine's scale, ~~, the seed left, blue.
p $X 's/        seed = s + 1.0/        seed = s + 2.0/'
p $X 's/        x = math.sin(s) \* 10000.0/        x = math.sin(s) * 1000.0/'
p $X 's/    long n = x as long/    long n = (x + 0.5) as long/'
p $X 's/    io.set_f64(h, 1, 0, seed)/    io.set_f64(h, 1, 0, seed - 1.0)/'
p $X 's/        if i + 2 < l { _b = put(h, i + 2, (io.integer(h, 0, i + 2) as float) + v) }//'
# drawScaled: a weight, the edge's hold, the rounding, the opaque check.
# (Its overlap check is not planted: the kernel goes through the pixels in
# the loop's own order, so a canvas drawn onto itself comes out the same
# either way; the check stays, as the ABI asks.)
p $S 's/            fy = fv - iy/            fy = 0.0/'
p $S 's/    if hi < m { m = hi }//'
p $S 's/                _p = put(h, o + q, math.floor(c + 0.5))/                _p = put(h, o + q, math.floor(c))/'
p $S 's/        if io.integer(h, 0, k \* 4 + 3) != 255 { return 1 }//'
# generateTexture's shell: the seed stored back.
p $D/sae-port/terrain/terrain.js/generateTexture/shell.js 's/		random.seed = __AE_REFS\[ 10 \]\[ 0 \];/		random.seed = __AE_REFS[ 10 ][ 0 ] + 1;/'
# io.set_int: a clamped store truncated, a byte's store rounded.
p runtime/io/accel_io.h 's/v >= 255 ? 255 : (uint8_t)lrint(v)/v >= 255 ? 255 : (uint8_t)v/'
p runtime/io/accel_io.h 's/((uint8_t \*)t->p\[k\])\[i\] = (uint8_t)accel_io_uint32_of(v)/((uint8_t *)t->p[k])[i] = (uint8_t)lrint(v)/'
echo "planted: $fails not caught"
[ $fails -eq 0 ]
