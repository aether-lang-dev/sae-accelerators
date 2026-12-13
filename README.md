<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# sae-accelerators

Native Aether replacements, **routes**, for hot JavaScript functions in npm
packages that sae apps use as published. A route takes over one function,
found by a content hash of its source, and falls back to the JavaScript
whenever its assumptions do not hold. No JIT and no code generated at run
time: routes are ordinary Aether, reviewed and checked in, linked into the
app when it is built.

This repository is the public collection, the way DefinitelyTyped is the
public collection of `@types`. A package's owner can carry routes itself
(thrae.js will), and a team keeps routes for its own code in its own
repository; the format and the tools are the same.

**Status: a working prototype** (2026-11-30). An owner's routes: thrae.js
carries four for its AeRenderer (in its own `sae-port/accel`), and the
morph-target horse's whole JavaScript frame goes from 0.96 ms to 0.052 ms
on the Mac (Node's V8: 0.041 ms), and from 2.31 ms to 0.163 ms on an N100,
level with V8 there (0.167 ms), every batch byte-identical. Templates: one Aether kernel
for zlib's CRC-32 loop is found and applied, with no pack written for
either package, at seven sites in pako and jszip (their own modules and
their prebuilt bundles): 4 MB in 6.6 ms instead of 66.4 ms (Node's V8:
8.1 ms). And four routes in three 0.187.0 run end to end: hashed, marked in three's own source, bundled with
esbuild, linked, and held to the JavaScript bit for bit. Two are plain
routes (`Matrix4.multiplyMatrices`, `Matrix4.compose`); two are **shell
routes** (`BufferGeometry.computeVertexNormals`, `normalizeNormals`): the
function's own JavaScript, its hot loops handed to Aether kernels that work
on the typed arrays in place. On sae's engine (an Apple M-series Mac):

| | interpreted | routed |
|---|--:|--:|
| `computeVertexNormals` on Lucy (100,000 triangles; the spotlight demo's worker) | 163 ms | 0.46 ms |
| `multiplyMatrices`, 20,000 calls | 10.4 ms | 1.48 ms |
| `compose`, 20,000 calls | 4.40 ms | 2.16 ms |
| three's bench, `updateMatrixWorld`, 1,000 objects | 0.90 ms | 0.30 ms |
| three's bench, `rotate+updateMatrixWorld`, 1,000 objects | 1.21 ms | 0.63 ms |

three's bench's correctness line (every result to 1e-6) is byte-identical
with the routes and without, and so are Lucy's normals (and they match
Node's). For scale, Node's V8 JIT takes 3.3 ms for Lucy's normals. It needs an engine change, not yet upstream
(`JS_GetFastArray`, `JS_GetTypedArrayData`, `JS_GetOwnDataPropertyFast`:
docs/route-abi.md); until then the harnesses build a local copy of
`contrib.quickjs` with it.

three's webgl_instancing_dynamic is the first frame here made of library
calls rather than one loop: 10,000 instances, each read back, moved and
recoloured, then a bounding sphere over them all
(docs/profiles/instancing-dynamic.md). Six more shell routes
(`Matrix4.decompose`, `Euler.setFromQuaternion`, `Color.set`,
`InstancedMesh.getMatrixAt`, `setMatrixAt`, `computeBoundingSphere`) take
its JavaScript frame from 44 ms to 15 ms on the Mac, every frame's
instance matrices, colours and sphere byte-identical
(`harness/instancing.sh`, median of 5 runs):

| machine | as it was | routed | Node (V8 JIT) |
|---|--:|--:|--:|
| Mac (M6) | 44.4 ms | 15.0 ms | 1.08 ms |
| ghostbsd (i3-8109U, FreeBSD) | 165 ms | 62.0 ms | 5.16 ms |
| ae-x64 (VM, shared at the time) | 279 ms | 108 ms | - |
| cachyos (N100, under load) | 240 ms | 76 ms | 4.16 ms |

What was left was the page's own loop, ten interpreted calls an instance.
So the loop became a function of thrae.js's (`moveInstances`, the example's
loop line for line, which the page now calls), and thrae.js routes it
whole: one kernel does all 10,000 instances, and the shell stores what the
loop leaves in its dummy and colour. It needed five more kinds of check
(a closure made by a known function's code, writable stores, a global as
code finds it, a property that is absent, an Array element at an index
argument), the build checking the hashes of every function the kernel
transcribes (`covers`), and forks taking their upstream's packs
(docs/design.md, "A loop of library calls: routed whole"). The frame on
thrae.js's own bundle (`harness/instancing-thrae.sh`, median of 5 runs,
the hash line identical all four ways, Node's too):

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

Every planted bug (`harness/planted-instancing.sh`: twelve in the kernel,
one in each of the dispatcher's new checks) fails the route's test.

three's webgl_buffergeometry_drawrange is the next frame (thrae.js's
`sae-port/drawrange/`): 500 particles (1,000 at most), every pair's
distance each frame, the lines' positions and colours written and counted;
an O(n²) loop, no library calls in it but `Math.sqrt`. Its loop is thrae.js's
`connectParticles`, routed whole; its particles' velocities and counts are
an Array of small objects, so it needed one more kind, **`objarr:w`**: each
element's named fields gathered as doubles (own writable data properties
holding Numbers, no slot twice, none read elsewhere by name), stored back
where the kernel changed them (docs/route-abi.md). The frame
(`harness/drawrange-thrae.sh`: the loop, then AeRenderer.render with a
stand-in gfx, 200 frames, the median of 5 runs, ms; the hash line identical
all three ways and on sae's saejs):

| ms a frame (loop / loop + render) | unrouted | the loop routed | Node (V8 JIT) |
|---|--:|--:|--:|
| Mac (M6), 500 particles | 12.1 / 12.3 | 0.25 / 0.40 | 0.19 / 0.36 |
| Mac (M6), 1,000 particles | 48.1 / 48.3 | 0.72 / 0.88 | 0.78 / 0.95 |
| cachyos (N100), 500 particles | 26.0 / 27.4 | 0.82 / 1.98 | 0.61 / 1.82 |
| cachyos (N100), 1,000 particles | 106.7 / 108.2 | 2.39 / 3.74 | 2.40 / 3.69 |

All idle, 2026-12-02 (cachyos's load average 0.07 when it began); the hash
lines `9a433f95` (500) and `d8aa7d35` (1,000) on both machines, every way,
and on sae's saejs. At 500 particles the routed loop is 48 (Mac) and 32
(cachyos) times quicker than QuickJS's, and within a third of V8's; at
1,000 it is level with V8. The render (the batch written: the drawn parts
copied into it) is what is left of the frame, and on the N100 it is now
more than the loop.

Every planted bug (`harness/planted-drawrange.sh`: eight in the kernel,
four in objarr:w's checks and its store back) fails the route's test.

three's webgl_marchingcubes is the next (thrae.js's
`sae-port/marchingcubes/`): metaballs, a 3D field filled and polygonized
every frame in JavaScript by the examples' `MarchingCubes` (reset, ten
`addBall`s, `addPlaneY`, `update`: polygonize, compNorm, VIntX/Y/Z and
posnormtriv over every cell). MarchingCubes makes its methods in its
constructor (`this.update = function () {...}`, closures over its tables
and scratch lists), so the marker learned one more form: a function a
top-level class's constructor makes as a statement of its body, named
`MarchingCubes.this.update`, hashed with the constructor around it, and
marked only as a shell route, whose shell can name the closure's
variables (docs/route-abi.md, "Functions a constructor makes"). Six of
them are routed (reset, addBall, addPlaneX/Y/Z, update), each its loop as
a kernel, with only spec words sae's own dispatcher already has (no new
word). Written for thrae.js, they are in this collection since 2026-12-03
(`packs/github.com/mrdoob/three.js/examples/jsm/objects/MarchingCubes.js/`):
MarchingCubes is an addon three ships (npm `three/addons/objects/
MarchingCubes.js`), so any three.js app whose MarchingCubes hashes as
upstream's takes them. Upstream's since its dev of 2026-11 does (thrae.js
is based on it); r187's, which counts its vertices in `this.count`, does
not (`versions *`: the hash decides). Their test runs on upstream's own
tree (`harness/addons.sh`: the core and the addons with packs here, as
published and marked), the test carrying the example's updateCubes. The frame (`harness/marchingcubes-thrae.sh`: the example's
updateCubes on a fixed clock, then AeRenderer.render with a stand-in gfx,
200 frames, the median of 5 runs; the hash line identical unrouted and
routed, ms):

| ms a frame (updateCubes / with render) | unrouted | routed | Node (V8 JIT) |
|---|--:|--:|--:|
| Mac (M6), resolution 28 (the example's) | 12.73 / 12.77 | 0.28 / 0.31 | 0.26 / 0.28 |
| Mac (M6), resolution 56 | 93.1 / 93.2 | 1.89 / 1.94 | 1.82 / 1.87 |
| cachyos (N100), resolution 28 | 33.3 / 33.5 | 1.12 / 1.23 | 0.99 / 1.08 |
| cachyos (N100), resolution 56 | 230.6 / 231.1 | 7.76 / 8.11 | 6.85 / 7.26 |

2026-12-02 (cachyos's load average about 1, another agent's GPU helper
running). The hash lines: `e4ccff6` (28) and `5c4ea522` (56) on the Mac,
and `e4ccff6` on sae's saejs too; `498dd0c0` and `c72bf493` on cachyos;
each identical unrouted and routed. They differ between the two machines,
and from Node's (`3964dbbb`, `6d835b5a`, the same on both), for one
reason: the blobs' places come from Math.sin and Math.cos, which QuickJS
takes from the C library (macOS's and glibc's differ in the last bit for
some arguments) and V8 from its own port of fdlibm. The routes call no
sin or cos (updateCubes does, in JavaScript), so they hold to the engine
they run on. Routed, the frame is about 45 (Mac) and 30 (cachyos) times
quicker than QuickJS's, within 15% of V8's.

Every planted bug (`harness/planted-marchingcubes.sh`: eleven in update's
kernel, one in its shell's own-object check, two in addBall's, four in the
planes', two in reset's) fails the routes' test, on upstream's tree.

three's webgl_geometry_terrain is the next (thrae.js's
`sae-port/terrain/`), and the first whose JavaScript runs once, at start-up,
not each frame: a heightmap of four octaves of ImprovedNoise (262,144
calls), its 65,536 pixels shaded by their slope, a canvas four times the
size drawn between them (the page's AeCanvas, the 2D canvas's stand-in)
and a million pixels lifted by the example's seeded noise. thrae.js routes
generateHeight (its octaves, ImprovedNoise.noise and MathUtils.lerp
transcribed, `covers`), generateTexture (two kernels: the shading, with
Vector3's normalize and dot, and the noise, with the example's generator,
`Math.sin(seed++) * 10000`'s fraction, whose seed the shell stores back)
and AeCanvas's drawScaled (an opaque source magnified). The io facade
gained one accessor, `io.set_int` (a Number stored into a Uint8/
Uint8Clamped/Uint16/Uint32/Int32 element as the typed array's store
converts it: docs/route-abi.md); the spec words are global, same, num,
enum, writable and ta, all in sae's own dispatcher. The start-up
(`harness/terrain-thrae.sh`: thrae.js's profile.js, a process a run, the
median of 5; the hash line `f1f960d2`, the heights, vertices, texture and
first batch, identical unrouted and routed, and the same under Node, on
both machines: the generator's sines agree here), ms:

| ms | heightmap | geometry | texture (its drawImage) | to the first batch |
|---|--:|--:|--:|--:|
| Mac (M6), unrouted | 231.7 | 87.3 | 553.5 (425.1) | 873.6 |
| Mac (M6), routed | 2.8 | 86.4 | 25.3 (12.7) | 115.2 |
| Mac (M6), Node (V8 JIT) | 12.6 | 8.5 | 19.1 (9.6) | 41.7 |
| cachyos (N100), unrouted | 556.0 | 226.8 | 1460.1 (1114.9) | 2239.5 |
| cachyos (N100), routed | 26.0 | 229.2 | 147.4 (85.8) | 407.1 |
| cachyos (N100), Node (V8 JIT) | 35.7 | 31.4 | 70.7 (32.2) | 142.7 |

2026-12-03 (the Mac's load average about 3 from other work, cachyos's
about 2). The geometry (PlaneGeometry's 65,536 vertices made, then
rotateX: BufferAttribute.applyMatrix4 and applyNormalMatrix a vertex at a
time) was not routed then, and was most of what was left: it is now
(below, "Library routes"). In sae itself, a routes build (`sae-accel`) on
cachyos takes the page's first picture from 4.6 s to 1.1 s (thrae.js's
sae-port/terrain/README.md).

`terrain-test.js` (thrae.js's sae-port/accel) runs the three on the
example's sizes and small ones, 184 lines identical routed, unrouted,
unmarked (and under Node but for a RangeError's words); every planted bug
(`harness/planted-terrain.sh`: ten in the heights' kernel, nine in the
texture's two, four in drawScaled's, one in generateTexture's shell, two
in io.set_int) fails it.

**Library routes, chosen by profiling all eleven demo pages**
(2026-12-03, `docs/profiles/three-demos.md`: thrae.js's eleven pages run
headless on sae's engine, every three.js core and addon function ranked
by self time, unrouted and routed). With the pages' loops routed whole,
what was left in three.js itself was at start-up: bounding spheres and
vertex transforms, and ImprovedNoise for a page that calls it itself. Four
routes, all shell routes, with only spec words sae's own dispatcher has
(same, global, false, num, numarr, ta, writable; no objarr:w):

- `ImprovedNoise.noise` (examples/jsm/math/ImprovedNoise.js): one call's
  noise in a kernel, Math and its floor checked.
- `BufferAttribute.applyMatrix4` and `applyNormalMatrix`
  (src/core/BufferAttribute.js): the loop over the items, through
  fromBufferAttribute, getX/Y/Z, Vector3's applyMatrix4 (or applyMatrix3
  and normalize) and setXYZ, every method checked; a Float32Array, not
  normalized. BufferGeometry's applyMatrix4, rotateX/Y/Z, translate, scale
  and lookAt go through them.
- `BufferGeometry.computeBoundingSphere` (src/core/BufferGeometry.js): with
  no morph targets, the box (Box3.setFromBufferAttribute, expandByPoint,
  Vector3's min and max), its centre and the radius loop in one kernel, the
  centre stored by the shell (`writable`). Made for upstream's dev, which
  thrae.js runs (r187's differs in its morph-target branch and hashes
  differently): `versions *`, tested on `harness/addons.sh`'s tree.

Each alone (`harness/library-bench.sh`: the median of 7 in one process,
ms; the check line the same every way):

| ms | Mac (M6): unrouted | routed | Node | cachyos (N100): unrouted | routed | Node |
|---|--:|--:|--:|--:|--:|--:|
| ImprovedNoise.noise, 262,144 calls | 228.7 | 34.3 | 9.2 | 634.8 | 107.4 | 30.7 |
| applyMatrix4, 65,536 vertices | 24.7 | 0.131 | 0.33 | 69.1 | 0.497 | 1.31 |
| applyNormalMatrix, 65,536 normals | 30.2 | 0.141 | 0.41 | 95.0 | 0.600 | 1.76 |
| rotateX of the terrain's plane | 55.0 | 0.275 | 0.75 | 163.7 | 1.17 | 2.31 |
| computeBoundingSphere, 1,000,000 vertices | 566 | 7.75 | 6.97 | 1,681 | 24.5 | 25.5 |
| computeBoundingSphere, 100,489 vertices | 57.0 | 0.435 | 0.71 | 161 | 1.43 | 2.75 |

The terrain start-up, with them (`harness/terrain-thrae.sh`, the median of
5; the hash line `f1f960d2` as before, every way), ms:

| ms | geometry, routed before | routed now | to the first batch, routed before | routed now | Node |
|---|--:|--:|--:|--:|--:|
| Mac (M6) | 88.6 | 36.7 | 118.6 | 66.5 | 42.4 |
| cachyos (N100) | 227.3 | 104.5 | 404.5 | 282.6 | 139.0 |

In sae itself (`sae-accel` built from harness/thrae.sh's
`build-thrae-loop`, the page's bundle marked the same way; cachyos, Xvfb,
llvmpipe): the page's geometry 408 -> 165 ms and its first picture 1,138
-> 929 ms after the page began, `spec_terrain` passing, its pixels as
before. What is left of the geometry is PlaneGeometry's constructor (its
loops push onto Arrays), which the marker cannot take. The noise route costs
about 0.13 us a call against 0.87 interpreted: a page that calls it per
sample gains six times, where terrain's generateHeight, routed whole with
the noise inlined, gains eighty. computeBoundingSphere was 97% of the
drawrange page's start-up (its million-vertex line geometry, all zeros);
routed, it is level with V8. 2026-12-03, the Mac's load average 5 to 10
from other work, cachyos's about 2.

Every planted bug (`harness/planted-library.sh`: nine in noise, seven in
applyMatrix4, four in applyNormalMatrix, eight in computeBoundingSphere,
shells included) fails its pack's test. Two kinds of bug no test of the
JavaScript's own results can see were left out, and said so there: a
double's last bit that the float32 store rounds away, and Math.min's and
max's -0 and NaN rules where the sphere hides them.

The marching cubes page in sae, with the collection's routes: `sae-accel`
built from the routes harness/thrae.sh's `build-thrae-fn` marks (this
collection's packs alone), its bundle marked the same way, on cachyos
(Xvfb, llvmpipe; 2026-12-03): `spec_marchingcubes` passes, the pose's
pixels as before (every pixel within 6/255 of three.js on llvmpipe, the
worst 1/255), and the page's JavaScript a frame goes from 62.2 to 2.8 ms at
resolution 28 and from 444 to 8.6 ms at 56 (every MarchingCubes route
taken, none falling back: `--accel-stats`).

three's webgl_interactive_cubes is the next (thrae.js's
`sae-port/interactive/`), and the first whose hot JavaScript is three's own
library rather than code of the app's: 2,000 meshes, and every frame a
Raycaster through all of them (`Raycaster.intersectObjects`: `Mesh.raycast`
on each, a bounding sphere in world space, then the triangles of the few
the ray comes near) and the renderer's `scene.updateMatrixWorld` over them
all. So its routes are this collection's, in the three.js pack, where any
app that raycasts takes them: `Mesh.raycast` (a shell, its bounding sphere
test a kernel), `Mesh._computeIntersections` (a shell, one material's
triangles a kernel, `indexed` or `flat`: which triangles the ray meets, as
`Ray.intersectTriangle` and `checkIntersection` decide; only those make
their intersections in the JavaScript, in the loop's order) and
`Matrix4.invert` (a plain route), beside `compose` and `multiplyMatrices`,
which the world matrices already took. Mesh.js does not import
BufferAttribute, whose getX the triangles' kernel must prove the original:
a shell's manifest can now name an export of another module of the package
(`refimport`, docs/route-abi.md). Spec words: same, num, numarr, ta, false,
absent, global, in, out and ret, all in sae's own dispatcher (no
`objarr:w`). The frame (`harness/interactive-thrae.sh`: the example's
picking with the pointer held, then scene.updateMatrixWorld, then
AeRenderer.render with a stand-in gfx, 200 frames, the median of 5 runs;
the hash line, every intersection, the cube picked, every world matrix and
the batch, identical unrouted and routed), ms:

| ms a frame (picking / world matrices / batch / frame) | unrouted | routed | Node (V8 JIT) |
|---|--:|--:|--:|
| Mac (M6) | 2.39 / 1.89 / 4.12 / 8.49 | 1.25 / 0.76 / 3.97 / 5.97 | 0.06 / 0.08 / 0.19 / 0.34 |
| cachyos (N100) | 7.40 / 5.07 / 14.18 / 26.65 | 3.92 / 2.69 / 14.40 / 20.99 | 0.21 / 0.34 / 0.82 / 1.37 |

2026-12-03 (cachyos's load average about 1.4). The hash lines: `3cec1876`
on the Mac and `1cda245f` on cachyos, each identical unrouted and routed
(and the bundle marked with no routes installed, as sae runs it today:
8.81 ms on the Mac, the stubs' fallbacks 0.3 ms over the unmarked
bundle); `85558962` under Node on both (the camera's place comes from
Math.sin and Math.cos: the C library's in QuickJS, V8's own in Node). The
picking takes about half the time routed, the world matrices about 40%
(`compose` and `multiplyMatrices` from before, `invert` for the camera).
"routed" is the whole collection, the earlier routes included. What is
left is the batch, thrae.js's AeRenderer walking the scene and writing
its draws (540-odd after its new frustum culling), records rather than
arrays, which no route here covers. In sae itself (`sae-accel`, its route table this
collection's routes, the page's bundle marked from the same build, on
cachyos): the page's JavaScript a frame goes from 57.8 to 33.1 ms
(picking 15.7 to 6.0), the pose's pixels and the cube picked as before,
every route taken, none falling back (`--accel-stats`).

Two more were written and measured and are not kept (TODO.md, "Small
routes' entry cost"): `Object3D.updateMatrixWorld` as one kernel (no
quicker than `compose` and `multiplyMatrices` as plain routes) and
`Frustum.intersectsObject` (its 52 checks cost more than the JavaScript).
A frame of many small objects wants one call for all of them, which sae's
dispatcher cannot gather yet.

`test.js` beside each runs it on three r187's core, routed and not: Mesh.raycast's
17,583 lines identical (intersections through every path: boxes,
spheres, planes, a soup, each side, a computed bounding box, an empty
sphere, a projective row, a singular matrix, rays of every length, near and
far cutting, 29 cases that must refuse), _computeIntersections' 18,778 (drawRanges
partial, fractional and past the end, Uint8/16/32 indices, itemSize 2 and
4, an index past the positions (the JavaScript's NaN intersection), more
triangles met than the kernel's answer holds, the thresholds where each
test flips, 24 cases that must refuse), invert's
3,025; every planted bug (`harness/planted-raycast.sh`: eight in the
sphere test, thirteen in the triangles' kernels, two in their shell, four
in invert) fails its test. A bug that only loosens the triangles' test
cannot be seen: the shell makes every triangle the kernel reports through
three's own JavaScript, which drops one it reported wrongly.

This repository's own tools on Aether 0.964.0: tools/accel.ae's `${'$'}{`
(a literal `${` in a string) is `\${` now (0.964.0 refuses the old
form), and runtime/engine/build-engine.sh no longer appends fast-array.c's
readers to a contrib.quickjs that has them (aether#3970, in 0.964.0) and
copies its aether_quickjs.h.

## Words

- **route**: an Aether function standing in for one JavaScript function.
- **pack**: a package's routes, under its source's canonical location
  (`packs/github.com/mrdoob/three.js/...`), one directory per function.
- **spec**: what a route reads and writes, in a fixed vocabulary the engine
  owns (`in a.elements f64x16`, `out this.elements f64x16`, `ret this`).
- **template**: a loop with its names taken out (`v001`, `v002`, ...); its
  hash finds the same loop in any package, under any names, and one kernel
  serves every **site**.
- **shell route**: the function's own JavaScript (its shell), with each hot
  loop first offered to a **kernel** (Aether, on the typed arrays in place)
  through `__ae_kernel`, which checks that every method the loop would call
  is still the original.

  *"Kernel" and "shell" here are borrowed, not exclusive.* A kernel is
  meant in the numerical and GPU sense (a CUDA kernel, a BLAS kernel, an
  image filter's convolution kernel): the small inner piece of code that
  does the arithmetic over arrays. The shell is the code around it, which
  does the plumbing. Nothing here is an operating-system kernel or a
  command shell, though this family of projects also works close to real
  ones (FreeBSD jails, Capsicum, `std.sandbox`), so the words collide
  there: "a kernel that reaches outside its arrays is disabled" is about an
  Aether function, not the OS.
- **marking**: the build rewriting a function the selection names into a
  stub, `return __ae_route(<index>, this, <fallback>, a, b)`, with the
  original body kept as the fallback.
- **selection**: the routes a team takes, curated in its repository.

Shims (Node's `fs`, `Buffer`, `process` and the like) are a different
thing: they change what is available, where a route must change nothing
but speed. They will live beside routes in a package's companion pack.

## Read next

- `docs/design.md`: the whole design, and why.
- `docs/route-abi.md`: the spec vocabulary, the dispatcher's guarantee,
  and the engine changes it needs.
- `docs/workflow.md`: finding hot paths, writing a route (usually an LLM),
  and what must pass before one is merged.
- `docs/prior-art.md`: what this borrows from, and what is new.
- `index/README.md`: how routes deleted from HEAD stay reachable.
- `TODO.md`: open questions and known gaps (TypeScript sources first).
- `docs/binary-key.md`: what a store files a compiled accelerator under,
  the same in every store.
- `docs/reproducible-builds.md`: how an `aot.ae` compiles to the same
  bytes anywhere, and how two stores check each other.

## Run it

Needs Aether 0.985.0 (`ae`; 0.964.0 is the first with contrib.quickjs's raw host functions, aether#3970), and esbuild for the bundle test.

```sh
runtime/engine/build-engine.sh                        # target/engine/qjsx: contrib.quickjs + the engine change
ae build tools/accel.ae -o target/accel               # the build step
tools/test_hash.sh                                    # the content hash: what changes it, what does not
tools/test_kernel_rules.sh                            # what a kernel may not do (after the CRC bundles below)

# The build: three r187's own src, from the three.js checkout's upstream tag.
S='target/src/github.com/mrdoob/three.js@r187'
mkdir -p "$S" && git -C ../three.js archive r187 src package.json LICENSE | tar xf - -C "$S"
printf 'three 0.187.0 %s\n' "$S" > target/deps.txt   # or: github.com/mrdoob/three.js r187 <root>
target/accel build --deps target/deps.txt --out target/build $(find packs -name meta.txt | sort)
AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib target/engine:target/build:runtime:. harness/run_js.ae -o target/run_js

# Each route's own test, on the marked bundle with routes and without: identical output.
ESBUILD=/path/to/esbuild harness/bundles.sh           # three's core, as published and as marked
for t in $(grep -l '^versions r187' $(find packs -name meta.txt)); do
  [ -f "${t%meta.txt}test.js" ] && harness/difftest.sh "${t%meta.txt}test.js"; done

# Lucy's normals, timed, routed and not (harness/lucy.js).
B='target/build/github.com/mrdoob/three.js'
for t in "$B" "$S"; do { echo "var LUCY_PLY = '$PWD/../three.js/examples/models/ply/binary/Lucy100k.ply';"; cat "$t/core.js" harness/lucy.js; } > "$t/lucy.js"; done
target/run_js --stats "$B/lucy.js"; target/run_js --no-routes "$S/lucy.js"

# Templates: pako and jszip (from servirtium-vcr's node_modules), scanned for known loops.
NM=../servirtium-vcr/javascript/node_modules
P='target/src/github.com/nodeca/pako@1.0.11'; J='target/src/github.com/Stuk/jszip@v3.10.1'
mkdir -p "$P" "$J" && cp -R $NM/pako/. "$P/" && cp -R $NM/jszip/. "$J/" && rm -rf "$P/node_modules" "$J/node_modules"
printf 'github.com/nodeca/pako 1.0.11 %s\ngithub.com/Stuk/jszip 3.10.1 %s\n' "$P" "$J" >> target/deps.txt
printf 'github.com/aether-lang-dev/sae-accelerators/templates/5cec346b40f6/site 0 templates/5cec346b40f6/site\n' >> target/deps.txt
target/accel build --deps target/deps.txt --out target/build --templates templates $(find packs -name meta.txt | sort)
AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib target/engine:target/build:runtime:. harness/run_js.ae -o target/run_js
ESBUILD=/path/to/esbuild harness/crc-bundles.sh && harness/crctest.sh
for s in plain marked; do cat target/crc-$s/crc.js harness/crcbench.js > target/crcbench-$s.js; done
target/run_js target/crcbench-marked.js; target/run_js --no-routes target/crcbench-plain.js
target/accel loops <module.js>                         # any module's loops, with their templates

# three's own bench on both bundles: its check line byte-identical, then the timings.
ESBUILD=/path/to/esbuild harness/three-bench.sh

# three's webgl_instancing_dynamic frame: the hash line identical, then the times
# (NODE=node: V8's too; PROFILE=1: each piece of the frame alone).
NODE=node harness/instancing.sh

# thrae.js (the three.js checkout's sae-port), marked with these packs and with
# its own routes: its routes' tests, the frame four ways, and the planted bugs.
ESBUILD=/path/to/esbuild harness/thrae.sh
for t in ../three.js/sae-port/accel/test.js ../three.js/sae-port/accel/instancing-test.js; do
  BUNDLE=target/thrae-loop.js RUN_JS=target/run_js_loop harness/difftest.sh $t; done
NODE=node harness/instancing-thrae.sh
harness/planted-instancing.sh
BUNDLE=target/thrae-dr-loop.js RUN_JS=target/run_js_loop harness/difftest.sh ../three.js/sae-port/accel/drawrange-test.js
NODE=node harness/drawrange-thrae.sh
harness/planted-drawrange.sh
NODE=node harness/marchingcubes-thrae.sh

# Packs made for upstream's dev (`versions *`: the addons, computeBoundingSphere)
# too, on upstream's own tree (the three.js checkout's dev): their tests, planted bugs.
ESBUILD=/path/to/esbuild harness/addons.sh
for t in $(grep -l '^versions \*' $(find packs -name meta.txt)); do
  [ -f "${t%meta.txt}test.js" ] && BUNDLE=target/addons-marked.js RUN_JS=target/run_js_addons harness/difftest.sh "${t%meta.txt}test.js"; done
ESBUILD=/path/to/esbuild harness/planted-marchingcubes.sh
ESBUILD=/path/to/esbuild harness/planted-library.sh    # noise, applyMatrix4/applyNormalMatrix, computeBoundingSphere
NODE=node harness/library-bench.sh                     # each alone, timed
BUNDLE=target/thrae-tr-loop.js RUN_JS=target/run_js_loop harness/difftest.sh ../three.js/sae-port/accel/terrain-test.js
NODE=node harness/terrain-thrae.sh
ESBUILD=/path/to/esbuild harness/planted-terrain.sh
NODE=node harness/interactive-thrae.sh
ESBUILD=/path/to/esbuild harness/planted-raycast.sh

# The first route on its own: 9,013 cases bit for bit, 13 that must fall back, then timings.
cp ../three.js/sae-port/bench/dist/three-core.js target/
AETHER_CFLAGS_EXTRA=-ffp-contract=off ae build --lib target/engine:target/build:runtime harness/bench_mat4.ae -o target/bench_mat4
target/bench_mat4
```

`-ffp-contract=off` is not optional: without it the C compiler fuses a
multiply and an add into one instruction, and 3,896 of the 9,013 cases
differed from the JavaScript in the last bits (on arm64, measured).

## Naming

A package is named by where its source canonically lives, as Go names
modules, and the path is that place's URL without the scheme. Not by its
npm name: npm's unscoped names are one flat, first-come namespace, a name
can change hands (event-stream, 2018), and a package's `repository` field
is whatever its publisher wrote. The npm name is kept as an alias a
lockfile can match; what makes a route apply is the content hash, so a
different package under the same name simply takes no routes.

- `packs/github.com/mrdoob/three.js/`: three.js, upstream (npm `three`).
- `packs/gitlab.com/<group>/<project>/`: a GitLab-hosted source.
- `packs/npmjs.com/package/<name>/`, `packs/npmjs.com/package/@scope/name/`: a package
  published only to npm, with no public source.
- A team's own code, never published, is named by its repository in the
  team's own pack repository the same way.

Under that, the path is the module's own path in the package, file name and
all (`src/math/Matrix4.js/`), then the function (`multiplyMatrices/`). An
addon a package ships beside its core is named the same way, by its path
in the source, not by an export alias: three's `three/addons/objects/
MarchingCubes.js` is `examples/jsm/objects/MarchingCubes.js/`.
A pack's `meta.txt` says `source` (that same name), `npm` (when it is on npm) and
`versions` (tags and npm versions alike: `r187 0.187.0`), so an app's
lockfile line can name the package either way. Fixtures carry the tag:
`fixtures/github.com/mrdoob/three.js@r187/`. A fork that carries its own
routes (thrae.js, at `github.com/aether-lang-dev/thrae.js`) keeps them in
its own repository, not here.

Source paths are not Aether import paths (`github.com`, `Matrix4.js`), so
`accel build` copies each route's Aether into its output under generated
names (`accel_routes/r3.ae`), and the route table imports those.

## Layout

Every directory under `packs/` and `templates/` holds the same three
things: `orig.js`, what JavaScript is being replaced; `aot.ae`, the Aether
written ahead of time to replace it; `meta.txt`, what ties them together.
`aot.ae` is source: each machine compiles it into its own build cache
(`target/`, ignored by git), keyed by the sources, the flags and the
machine's architecture. Nothing compiled is ever committed.


| Path | What |
|---|---|
| `packs/<source>/<module path>/<function>/` | a route: `meta.txt` (source, npm name, licence, versions, module, function, hash, spec, evidence), `orig.js` (the function as upstream wrote it, which the build checks is still the function), `aot.ae` (the Aether), `shell.js` for a shell route, `test.js` |
| `templates/<hash12>/` | a template: `orig.js` (its loop, the slots as names: it must hash to the directory's name), `meta.txt` (slots, checks, outs), `aot.ae`, `test.js`, `site/` |
| `runtime/` | `__ae_route` and `__ae_kernel`: the dispatcher (`accel_route.c`) and its Aether module; `io/` the facade every kernel reaches its arrays through; `gate/` its signatures alone, for the capability-empty compile; `engine/` builds the engine with `JS_GetFastArray` and `JS_GetTypedArrayData` |
| `tools/accel.ae`, `tools/js/accel.js` | `accel hash`, `accel loops`, `accel vet` and `accel build`: content hashes, templates, matching, marking, the kernel checks (scan, seal, capability-empty compile), the route table |
| `tools/test_kernel_rules.sh` | hostile kernels, each refused by its layer |
| `harness/` | `difftest.sh` + `difflib.js` (a route's `test.js`, run routed and not, outputs compared), `planted.sh` (a deliberate bug, which a test must catch), the first route's own test and timings (`mat4.js`, `bench_mat4.ae`), the end-to-end bench (`three-bench.sh`, `run_js.ae`), thrae.js's builds and frame (`thrae.sh`, `instancing-thrae.sh`), the addons three ships, on upstream's tree (`addons.sh`) |
| `fixtures/<source>@<tag>/` | upstream sources the tests hash (`github.com/mrdoob/three.js@r187`'s `src/math`, MIT) |
| `third_party/acorn/` | acorn 8.15.0, the JavaScript parser the hash uses (MIT) |
| `index/` | target hash → route, append-only (not populated yet) |
| `docs/profiles/` | what is hot in real apps (the five three.js demos first; all eleven of thrae.js's pages, ranked, in `three-demos.md`) |

## Licensing

Every source file says its own licence, in its first lines
(`SPDX-License-Identifier`, with `SPDX-FileCopyrightText`), following
REUSE (https://reuse.software). The few files that cannot carry a header
untouched (unmodified third-party files: three.js's fixtures, acorn; raw
lane outputs) are covered by `REUSE.toml`, and the licence texts are in
`LICENSES/`. `python3 tools/check_spdx.py` holds every tracked file to one
or the other (`reuse lint` checks the same, where it is installed).

- **Our own files** (the tools, the runtime, the harnesses, the docs, every
  kernel and template written here) are MIT, copyright the Aether language
  developers and contributors. The root `LICENSE` says so for GitHub; it
  does not cover files whose header says otherwise.
- **A kernel or route transcribed from a package's code** carries the
  package's copyright beside ours (three.js's: `2010-2025 three.js
  authors`), under the package's licence.
- **Text copied from a package** (a `shell.js`: the package's own function
  body, edited) is stored only under that package's licence: its pack's
  `meta.txt` names it (`license MIT`), the file carries the package's
  copyright, and `accel build` refuses a shell whose pack names none, or
  names `UNLICENSED`. Nothing is copied from a package without a licence.
- **Templates and hashes copy no one's text** (a loop with its names
  taken out is ours), so they are the way to accelerate a copyleft or
  unlicensed package: the build makes its edits in the app's own build,
  beside the package and its licence.
- `accel vet` and `accel build` refuse a kernel or route with no
  `SPDX-License-Identifier`.

This is the project's reading of what copying into this repository asks
for, not legal advice. Whether an accelerator *links* to a package is a
separate question, and it does not: neither the package's JavaScript nor
sae names an accelerator; the build recognises a loop by its content and
inserts a call to a generic host function, as an optimising compiler
replaces a copy loop with `memcpy` (docs/design.md).
