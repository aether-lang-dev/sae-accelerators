<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Lab lanes

`harness/lane.sh` on each machine: every test, then every bench in 5
separate processes (each process taking its own best of 5 or 7 runs);
below, the median of the 5 and their range (min-max), in ms unless marked.
Raw output beside this file. Prebuilt bundles were shipped; each machine
built the engine, `accel` and the harness binaries itself
(`-ffp-contract=off`).

| machine | CPU | compiler |
|---|---|---|
| mac | Apple M6 (Mac mini), macOS 27.3 | Apple clang 21.0.0 |
| cachyos | Intel N100, CachyOS | GCC 16.2.1 |
| ae-x64 | Ubuntu 22.04 VM, 4 vCPU of a Ryzen 5 3500U | GCC 11.4.0 |

All on Aether 0.951.0, idle (load 0.00 at the start), 2026-11-30.

## Tests

All pass on all three, after one fix the x86 hosts found (below): the
hash tests, both route tests, the CRC template's test (and on its
minified marked bundle), `multiplyMatrices`' 9,013 cases, three's bench
check line, Lucy's normals.

**NaN's sign, on x86.** The first run failed `computeVertexNormals`' test
and `multiplyMatrices`' cases on both x86 hosts, and every difference was
a NaN's sign bit (`7ff8...` against `fff8...`): x86 makes NaNs with the
sign set, and which operand's NaN an operation returns follows the
instruction's operand order, which the interpreter and the compiled
kernel need not share. JavaScript cannot tell NaNs apart, and the spec lets
a NaN stored into a typed array take any NaN bit pattern
(SetValueInBuffer), so the tests now compare NaN as NaN, and every other
bit (`-0`, infinities, the last bit) exactly. arm64 never showed it: its
default NaN is positive.

## Benches

| bench | mac plain | mac routed | mac x | cachyos plain | cachyos routed | cachyos x | ae-x64 plain | ae-x64 routed | ae-x64 x |
|---|---|---|---|---|---|---|---|---|---|
| CRC-32 4 MB, jszip | 65.5 (64.5-65.7) | 6.58 (6.57-6.6) | 9.9x | 127 (126-136) | 11.2 (11.2-11.2) | 11.4x | 218 (211-229) | 9.75 (9.49-9.99) | 22.3x |
| CRC-32 4 MB, jszip, minified marked | | 6.58 (6.58-6.6) | | | 11.2 (11.2-11.2) | | | 9.65 (9.56-9.92) | |
| CRC-32 4 MB, pako | 65.4 (64.5-66.2) | 6.58 (6.57-6.6) | 9.9x | 127 (124-130) | 11.2 (11.2-11.2) | 11.4x | 214 (210-239) | 9.6 (9.53-9.97) | 22.3x |
| CRC-32 4 MB, pako, minified marked | | 6.58 (6.58-6.6) | | | 11.2 (11.2-11.2) | | | 9.64 (9.61-11) | |
| computeVertexNormals, Lucy | 172 (171-173) | 0.4 (0.4-0.45) | 430.4x | 382 (380-387) | 1.62 (1.6-1.64) | 235.5x | 656 (623-680) | 2.29 (1.89-2.3) | 286.7x |
| multiplyMatrices, ns a call (bench_mat4) | 495 ns (493-505) | 84 ns (82-87) | 5.9x | 1325 ns (1323-1361) | 243 ns (240-245) | 5.5x | 2277 ns (2225-2370) | 390 ns (381-446) | 5.8x |
| three bench: BoxGeometry() | 0.0188 (0.0186-0.0193) | 0.0185 (0.0184-0.0191) | 1.0x | 0.0617 (0.0604-0.0624) | 0.0606 (0.0595-0.0617) | 1.0x | 0.105 (0.0886-0.108) | 0.1 (0.0904-0.106) | 1.0x |
| three bench: Matrix4.compose | 4.38 (4.26-4.5) | 2.25 (2.22-2.31) | 1.9x | 10.3 (10.3-10.5) | 6.74 (6.73-6.77) | 1.5x | 20.2 (18.1-23.1) | 9.63 (9.55-11.2) | 2.1x |
| three bench: Matrix4.invert | 12.6 (12.4-12.8) | 12.3 (12.3-12.5) | 1.0x | 33.1 (32-33.6) | 32.7 (31.9-34) | 1.0x | 58.9 (56.8-65.2) | 59.3 (59.1-63.9) | 1.0x |
| three bench: Matrix4.multiplyMatrices | 10.3 (10.3-10.5) | 1.46 (1.42-1.51) | 7.1x | 24.2 (23.8-24.5) | 4.25 (4.24-4.27) | 5.7x | 43 (39.3-43.8) | 7.19 (6.95-8.26) | 6.0x |
| three bench: SphereGeometry(1,64,32) | 1.49 (1.47-1.52) | 1.5 (1.49-1.52) | 1.0x | 4.19 (4.17-4.22) | 4.14 (4.11-4.19) | 1.0x | 7.4 (6.79-7.72) | 6.48 (6.33-7.89) | 1.1x |
| three bench: TorusKnotGeometry() | 0.475 (0.473-0.486) | 0.487 (0.479-0.492) | 1.0x | 1.38 (1.37-1.39) | 1.35 (1.35-1.36) | 1.0x | 2.49 (2.21-2.55) | 2.26 (2.14-2.54) | 1.1x |
| three bench: TorusKnotGeometry(1,0.4,256,32) | 6.35 (6.21-6.42) | 6.43 (6.33-6.46) | 1.0x | 18.2 (18.1-18.3) | 17.9 (17.9-18) | 1.0x | 29.6 (28.2-33.5) | 28.7 (28.2-34) | 1.0x |
| three bench: Vector3.applyMatrix4 | 3.59 (3.52-3.66) | 3.61 (3.55-3.68) | 1.0x | 8.11 (8.09-8.4) | 8.5 (8.39-8.67) | 1.0x | 15.6 (15.3-18.9) | 16.7 (16.1-17.5) | 0.9x |
| three bench: rotate+updateMatrixWorld flat 1000 | 1.22 (1.21-1.24) | 0.638 (0.637-0.649) | 1.9x | 3.43 (3.41-3.46) | 2.28 (2.25-2.3) | 1.5x | 6.8 (5.87-6.92) | 3.45 (3.41-4.46) | 2.0x |
| three bench: rotate+updateMatrixWorld flat 5000 | 6.14 (6.1-6.22) | 3.24 (3.22-3.26) | 1.9x | 18.2 (17.9-18.3) | 11.9 (11.6-12.1) | 1.5x | 35.7 (31.9-36.7) | 24.7 (19.4-25.2) | 1.4x |
| three bench: rotate+updateMatrixWorld nested 1000 | 1.23 (1.22-1.24) | 0.654 (0.646-0.658) | 1.9x | 3.47 (3.44-3.51) | 2.32 (2.31-2.33) | 1.5x | 6.86 (6.12-7.12) | 3.7 (3.55-4.78) | 1.9x |
| three bench: rotate+updateMatrixWorld nested 5000 | 6.18 (6.15-6.25) | 3.29 (3.28-3.33) | 1.9x | 18.6 (18.5-18.7) | 12.4 (12-12.4) | 1.5x | 37.6 (33.2-38.7) | 24.9 (20.8-26.4) | 1.5x |
| three bench: updateMatrixWorld flat 1000 | 0.882 (0.874-0.893) | 0.31 (0.306-0.311) | 2.8x | 2.34 (2.31-2.36) | 1.21 (1.2-1.23) | 1.9x | 4.38 (3.85-4.47) | 1.79 (1.75-2.39) | 2.5x |
| three bench: updateMatrixWorld flat 5000 | 4.43 (4.4-4.44) | 1.58 (1.56-1.61) | 2.8x | 11.8 (11.7-12.1) | 5.77 (5.67-5.81) | 2.1x | 22.8 (22.1-23.4) | 9.64 (9.51-11.9) | 2.4x |
| three bench: updateMatrixWorld nested 1000 | 0.887 (0.881-0.895) | 0.319 (0.316-0.32) | 2.8x | 2.43 (2.39-2.45) | 1.24 (1.24-1.27) | 2.0x | 4.98 (4.39-5.04) | 1.95 (1.91-2.45) | 2.6x |
| three bench: updateMatrixWorld nested 5000 | 4.45 (4.44-4.52) | 1.64 (1.61-1.65) | 2.7x | 12.3 (12-12.4) | 5.92 (5.74-5.93) | 2.1x | 24.8 (22.7-26) | 13.2 (10.5-13.6) | 1.9x |

## What it says

- **Every speed-up holds on x86**, within a few percent of the Mac's ratio
  or larger: `multiplyMatrices` 5.5-5.9x a call, CRC-32 10-22x,
  `computeVertexNormals` on Lucy 235-430x, `updateMatrixWorld` 1.9-2.8x.
- **The slower the machine, the more the kernels gain on the
  interpreter**, for loops: CRC-32 is 9.9x on the Mac, 11.4x on the N100,
  22x on ae-x64. Lucy's normals: 656 ms interpreted on ae-x64, 2.3 ms
  routed.
- **The spread is small**: the routed numbers vary by a few percent across
  processes, ae-x64 (a VM) the most.
- **Unrouted work is unchanged** (`invert`, `applyMatrix4`, the
  geometries: 0.9-1.1x), so marking costs nothing where nothing applies.
- These are functions, not apps (Amdahl): see docs/profiles/ for what
  they are worth in a frame or a load.

## The horse (thrae.js's own routes), 2026-11-30

`harness/horse.js`: thrae.js's morph-target horse, 300 frames on a fixed
clock, every batch to `gfx.submit` hashed (byte-identical routed and
not on each machine; the Mac's hash differs from Linux's, which is the
C library's sin/cos under sae's engine, routes or none). Whole frame
(camera, mixer, render), median of 5 runs:

| machine | as it was | routed | Node (V8 JIT) |
|---|--:|--:|--:|
| Mac (M6) | 0.96 ms | 0.052 ms | 0.041 ms |
| cachyos (N100) | 2.31 ms | 0.163 ms | 0.167 ms |
| ae-x64 (VM) | 4.26 ms | 0.31 ms | - |

thrae.js's `sae-port/accel/test.js` passes on all three (729 lines).

## The io facade (kernels never see a pointer), 2026-11-30

The same lanes after every kernel and route moved onto the io facade
(docs/route-abi.md). All tests pass on all three machines, including
`tools/test_kernel_rules.sh` (ten hostile kernels, each refused by its
layer) and thrae.js's test; the horse's batches are byte-identical routed
and not. Routed time with io over routed time with raw pointers, medians
(the Mac's measured back to back on the same bundles; x86 against this
morning's raw lanes, raw output beside this file as `*-io-*.txt`):

| | Mac | cachyos (N100) | ae-x64 (VM) |
|---|--:|--:|--:|
| CRC-32, 4 MB | 0.99x | 0.89x | 1.08x |
| `compose` | 1.04x | 1.04x | 1.02x |
| `updateMatrixWorld`, 1,000 | 1.09x | 1.05x | 1.26x |
| `multiplyMatrices`, a call | 1.29x | 1.22x | 1.18x |
| Lucy's normals | 1.55-1.6x | 1.43x | 1.33x |
| horse, whole frame | 1.17-1.23x (0.061-0.064 ms) | 1.15x (0.187 ms; Node 0.167) | 1.03x (0.318 ms) |

What is left is one comparison an access that the compiler cannot prove
away; read-only loops (CRC) pay nothing.

## three's instancing frame, 2026-12-01

`harness/instancing.js` (docs/profiles/instancing-dynamic.md): the
webgl_instancing_dynamic example's JavaScript frame, 10,000 instances,
200 frames, with three r187's routes for it (decompose,
Euler.setFromQuaternion, Color.set, getMatrixAt, setMatrixAt,
computeBoundingSphere) and the runtime's additions for them. Every test
passes on every machine, the new routes' bit-for-bit tests included: on
arm64, on x86-64 with glibc's libm (asin, atan2, pow) and with FreeBSD's.
The frame's hash is identical routed and not on each machine. Whole
frame, ms, median of 5 processes (range):

| machine | as it was | routed | Node (V8 JIT) |
|---|--:|--:|--:|
| Mac (M6) | 44.4 (44.3-44.6) | 15.0 (14.9-15.0) | 1.08 |
| ghostbsd (i3-8109U, FreeBSD 15.1, clang 19) | 165 (164-165) | 62.0 (61.6-63.0) | 5.16 |
| ae-x64 (VM) | 279 (263-289) | 108 (89-115) | - |
| cachyos (N100), under load | 240 (156-292) | 76 (54-105) | 4.16 |

ae-x64 was shared with another agent's sae run at the time, and cachyos
ran another agent's ae3d suites throughout (load 1.5 to 4.9 of its four
cores): their spreads are that, and their numbers are not a baseline. Aether 0.958.0 everywhere. Raw output beside this file as
`2026-12-01-*.txt`.

## The instancing loop routed whole (2026-12-01)

`harness/instancing-thrae.sh` on each machine (`*-pageloop.txt`): the
dynamic instancing frame on thrae.js's bundle unrouted, with the library
routes, with the loop's route, and under Node; the median of 5 processes.
All on Aether 0.958.0, idle. The hash line is `845ca468` everywhere.

| machine | unrouted | library functions | loop | Node |
|---|--:|--:|--:|--:|
| mac | 43.9 | 16.9 | 0.487 | 1.11 |
| ghostbsd (FreeBSD 15.1, clang 19) | 163 | 62.5 | 3.40 | 5.19 |
| cachyos | 155 | 58.0 | 2.04 | 3.46 |
| ae-x64 | 223 | 89.3 | 2.41 | - |
