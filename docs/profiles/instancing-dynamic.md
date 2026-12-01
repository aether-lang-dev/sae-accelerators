<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Profile: three's webgl_instancing_dynamic on sae's engine

Measured 2026-12-01. Question: where does the example's per-frame
JavaScript go on QuickJS, and how much of it can routes take?

## Headline

1. **The frame is 10,000 small library calls deep, not one hot function.**
   Each instance is read back (`getMatrixAt`, `decompose`), moved
   (`updateMatrix`, `setMatrixAt`) and, while the colour tween runs,
   recoloured (`Color.set`, `multiply`, `setColorAt`); then
   `computeBoundingSphere` goes over all 10,000 again. 44 ms a frame on the
   Mac as published; Node's V8 takes 1.05 ms.
2. **`decompose` (30 %) and `computeBoundingSphere` (19 %) lead.** A third
   of `decompose` is not its own: setting an Object3D's quaternion calls
   the object's callback, which sets its rotation
   (`Euler.setFromQuaternion`: a matrix from the quaternion, then asin and
   atan2).
3. **Routed, 44 ms becomes 15 ms** (2.9x), every frame's instance
   matrices, colours and sphere byte-identical. `computeBoundingSphere` is
   one call a frame and goes from 8.3 ms to 0.04 ms. The rest are per
   instance, and there the interpreter's call costs bound the gain.
4. **What was left was the page's loop.** About ten calls an instance,
   each 50 to 150 ns on QuickJS even when all it does is hand over to a
   kernel. Routed whole (thrae.js's `moveInstances`, below), the frame is
   0.49 ms on the Mac, Node's V8 1.11 ms: under half of V8's.

## How

`harness/instancing.js`: the example's frame, line for line, on three's
core (r187) as published and as marked, headless on sae's engine
(`harness/run_js`, quickjs-ng). Math.random is a fixed LCG; the colour
tween is its own curve on a 1/60 s frame clock, starting at 0 s so the
recolouring runs from the first cycle (two seconds of every three). After
each frame, untimed, the instance matrices, the instance colours and the
bounding sphere go into one FNV-1a hash: identical routed and not, and
under Node. The render is not in it: that is AeRenderer's, the page's
other half.

`PROFILE=1` then times each piece of the loop alone, 10,000 calls, the
median of 9. The pieces add up to 80 % of the frame as published and 95 %
routed; the rest is the loop's own property reads (`mesh.count`,
`dummy.matrix`, `colors[...]`).

## Where the frame goes (Mac, M6; ms for 10,000 calls)

| piece | as published | routed | Node |
|---|--:|--:|--:|
| `decompose` (and its quaternion callback) | 13.2 | 5.65 | 0.28 |
| `computeBoundingSphere` (one call) | 8.30 | 0.043 | 0.14 |
| `color.set(hex)` | 3.77 | 2.47 | 0.22 |
| `getMatrixAt` | 3.03 | 0.93 | 0.14 |
| `updateMatrix` (`compose`, routed already) | 2.61 | 1.59 | 0.08 |
| `setMatrixAt` | 2.09 | 0.89 | 0.08 |
| `setColorAt` (not routed) | 0.86 | 0.91 | 0.05 |
| `position.length` | 0.58 | 0.60 | 0.02 |
| `position.y = abs(sin(...))` | 0.51 | 0.52 | 0.11 |
| `color.multiply` | 0.46 | 0.43 | 0.04 |
| the empty loop | 0.17 | 0.18 | 0.02 |
| whole frame, recolouring | 43.7 | 15.0 | 1.05 |

Inside `decompose`, as published: its own arithmetic and stores 8.3 ms
(of which `setFromRotationMatrix` 1.3), the Object3D callback's
`Euler.setFromQuaternion` 4.9.

## The routes

All in `packs/github.com/mrdoob/three.js`, each a shell route: three's own
body, with the work offered to a kernel first.

- `InstancedMesh.computeBoundingSphere`: the whole loop (each instance's
  matrix, the geometry's sphere moved by it, `Sphere.union` with its
  `expandByPoint`, `setLength` and `Math.max`). 38 checks, every method
  the loop would call down to Vector3's.
- `Matrix4.decompose`: the determinant, the scales and the module's
  scratch matrix scaled to a rotation; the stores and
  `quaternion.setFromRotationMatrix` stay JavaScript, in three's order.
- `Euler.setFromQuaternion`: the scratch matrix and the angles for all six
  orders; the stores in `setFromRotationMatrix`'s order for each, and the
  callback, stay JavaScript.
- `InstancedMesh.getMatrixAt`, `setMatrixAt`: the 16 floats, when
  `fromArray` / `toArray` are the originals.
- `Color.set`: the number case, `setHex` and ColorManagement's sRGB to
  linear in its default set-up (on, off, or a working space of sRGB).

They needed four additions to the kernel spec (docs/route-abi.md): paths
deeper than one name, `numarr:w` (a fast Array the kernel writes,
`matrix.elements`), `distinct` and `enum`; and reading own data
properties from the object's shape rather than through a descriptor
(15.6 to 14.6 ms of the frame).

## Not routed

- `setColorAt` was routed and measured: 0.86 ms against 0.91 routed. Three
  stores do not pay for a crossing. Not kept.
- `updateMatrix` is `compose` (routed already) and a flag.
- `Vector3.length`, `Color.multiply`, `Math.sin`: 40 to 60 ns a call.
  Nothing for a route to take.

## The loop, routed whole (2026-12-01)

The loop is thrae.js's `moveInstances` (its `sae-port/instancing/
instances.js`: the example's loop as a function, its free variables its
parameters), which the page calls, and thrae.js routes it from its own
`sae-port/accel`: one kernel for every instance, the matrices and colours
written in place, and the dummy and colour the loop leaves stored once by
the shell (docs/design.md, "A loop of library calls: routed whole").
`harness/instancing-thrae.sh`: the same frame on thrae.js's own bundle,
unrouted, with the library routes above (this repository's packs, which
apply to thrae.js through `fork-of`), and with the loop's route too; the
hash line identical all four ways, Node's included. ms a frame, the median
of 5 runs (each run's own median of 180 frames):

| machine | unrouted | library functions routed | loop routed | Node (V8 JIT) |
|---|--:|--:|--:|--:|
| Mac (M6) | 43.9 ms | 16.9 ms | 0.49 ms | 1.11 ms |
| ghostbsd (i3-8109U, FreeBSD) | 163 ms | 62.5 ms | 3.40 ms | 5.19 ms |
| cachyos (N100) | 155 ms | 58.0 ms | 2.04 ms | 3.46 ms |
| ae-x64 (VM) | 223 ms | 89.3 ms | 2.41 ms | - |

All idle, 2026-12-01; the hash line `845ca468` on every machine, every way.
The three lab hosts' "functions" column is from before Math's checks were
added to the library routes (on the Mac they cost about 1 ms of it: 15.9
before, 16.9 after). ae-x64 has no Node.

What the frame is now, on the Mac (`PROFILE=1`): 0.49 ms while the sweep
runs, 0.31 ms while it does not; of it `computeBoundingSphere` is 0.05 ms,
the rest the loop's one kernel call (its 80-odd checks included) and the
camera's few calls.
