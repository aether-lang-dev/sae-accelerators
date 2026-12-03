<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Profile: the eleven thrae.js demo pages on sae's engine

Measured 2026-12-03 on the Mac (Apple M6, macOS 27.3, Aether 0.964.0;
load average 2 to 4 from other work on the machine). Question: which
three.js functions (its core, `src/`, and the addons it ships,
`examples/jsm/`; not the pages' own code, not AeRenderer or AeCanvas) take
the time in the demos, unrouted and with every route there is now, and
which of them are worth a route. It extends `five-demos.md` (cube, crate,
horse, hemisphere, spotlight) to all eleven pages: those five, pointlight,
instancing, helmet, drawrange, marchingcubes and terrain.

## Headline

1. **Unrouted, the hot three.js code is in four places**: MarchingCubes'
   closures (the marching cubes frame, 12.9 ms), the instancing loop's
   math (Matrix4, Quaternion, Euler, Sphere, Vector3: the instancing frame,
   37 ms), ImprovedNoise.noise (terrain's start-up, 231 ms) and the
   bounding-volume loops (`BufferGeometry.computeBoundingSphere` through
   `Box3.setFromBufferAttribute`, `Box3.expandByPoint`, `Vector3.min/max`
   and `BufferAttribute.getX/Y/Z`: drawrange's start-up and spotlight's
   worker). Every other demo's frame is under 0.1 ms of three.js, or is
   AeRenderer's (horse, hemisphere: five-demos.md).
2. **Routed, the first three are done** (the marching cubes frame 12.9 ->
   0.31 ms, the instancing frame 37.2 -> 0.33 ms, terrain's start-up 878 ->
   125 ms; the batches byte-identical routed and not, every demo). **What
   is left is start-up, and it is the bounding volumes and the vertex
   transforms**:
   - `BufferGeometry.computeBoundingSphere`: **544 ms** for drawrange's lines
     (1,000,000 vertices, preallocated, all zero when the page computes
     it: 97% of the page's 558 ms start-up; Node 7.2 ms); 54 ms for a
     100,000-vertex mesh (Lucy in spotlight's worker, three calls there).
   - `BufferAttribute.applyMatrix4` and `applyNormalMatrix` (rotateX:
     terrain's 52 ms of the routed 125; `scale`: 17 ms in spotlight's worker).
   - `PlaneGeometry`'s constructor (28 ms in terrain): a constructor, which
     the marker cannot take.
   - `PLYLoader.parse` (48 ms of spotlight's worker) and
     `UltraHDRLoader.parse` (9.6 ms, helmet): parsers, not arithmetic.
3. **Per frame, nothing else is worth a route.** The remaining frames
   (cube, crate, pointlight, spotlight, helmet, terrain: 12 to 60 us; horse
   and hemisphere routed: 60 and 82 us) are Matrix4/Quaternion/Object3D
   churn at 0.1 to 1 us a call, a few dozen calls a frame:
   `multiplyMatrices` routed already saves 0.5 us a call; the rest would
   save less than a route's entry costs (README, "Small routes' entry
   cost"). `Object3D.updateMatrixWorld` is being routed by the
   interactive-cubes work.

4. **Routed after this profile** (the same day, README "Library routes";
   the four packs' meta.txt): `ImprovedNoise.noise`,
   `BufferAttribute.applyMatrix4` and `applyNormalMatrix`, and
   `BufferGeometry.computeBoundingSphere`. With them the start-ups go from
   210.6 to 108.9 ms (spotlight), 575.3 to 27.7 ms (drawrange) and 124.6
   to 73.2 ms (terrain): "After the library routes", below.

## What was measured, and how

`three-demos-harness/` (run.sh; nothing opens a window). Each page is
bundled from its own `sae-port/<demo>/page/index.ts` with esbuild (types
erased, `three-sae.js` as written; terrain's `dom.js` injected), so each
run does exactly what the page does, its init and its animation loop,
with sae's host stood in for: ui and vg draw nothing, gfx keeps the
batch's size, `http.get` answers with the file's bytes on a later turn,
`Worker` runs the worker's own bundle (spotlight's ply-worker.js) in the
same runtime with its messages on later turns, and timers and
requestAnimationFrame run on a virtual 60 Hz clock that Date.now and
performance.now read. The engine is sae-accelerators' `harness/run_js`
(contrib.quickjs with the engine readers, as in sae), linked with the
route table of one `accel build` over sae-accelerators' packs and thrae.js's
own (`sae-port/accel`), as harness/thrae.sh marks it (fork-of r187, 25
routes): **unrouted** is the bundle as written with `--no-routes`,
**routed** the marked bundle with the routes. Each file is its own entry,
and the engine runs every promise job between them, as sae does.

- **Load** is from the start of the page's script to three event-loop
  turns with nothing to do (the http answers, the worker's messages, the
  GLTF parse's promises), less the host's file reads. It includes
  evaluating the bundle's modules (6 ms for the smallest page). **First
  frame** is the first animation frame (the first batch: terrain's 7.9 MB,
  helmet's 3.9 MB). **Start-up** is the two together. **Frame** is the
  median of 200 frames after 30 (cube: 400, the page holds two poses first).
- **pure** runs (3 a way) give the times: nothing wrapped. **fine** runs
  wrap every prototype method and static of every class in the bundle,
  every top-level function longer than 300 characters (shorter helpers,
  such as ImprovedNoise's fade and grad, are their callers'), every class's
  constructor where the class's binding is reached (a Proxy's construct;
  `new X` inside X's own body and super calls stay the caller's), and the
  functions a constructor leaves on its object (MarchingCubes'
  `this.update` and the others): calls, and self time (span less the
  children's spans) less the wrapper's own cost, calibrated as
  five-demos.md does (0.09 us a call inside, 0.33 us a child outside, on
  the Mac). A function with many wrapped children can come out below 0;
  it counts as 0. Each phase's self times are then scaled to the pure run:
  the pure time, less what no wrapper covers (the wrapped run's time
  outside its top-level wrapped calls), shared in proportion. The
  inflation (wrapped over pure, frames) is 1.0x for the frames made of
  one or two big calls (horse, drawrange, marching cubes) and 1.4 to 1.75x
  for frames of many small calls (cube, instancing): the small calls'
  self times are the least sure (an upper bound per call, as in
  five-demos.md), so the candidates below are also timed alone (micro.js).
- **In the routed fine runs, no function a route's references hold is
  wrapped** (a shell route's kernel checks each is the very function, and
  would decline): those (Matrix4.compose, getX, fromBufferAttribute, ...)
  show as "a route's reference: its caller's", their time in their
  callers'. Everything else was wrapped in both ways, and the routes were
  taken as in the pure runs (`--stats`).
- The batches (the first one's bytes, the number sent, the last one's
  bytes) are the same unrouted and routed for every demo.
- Not measured: the GPU helper (gfx.submit keeps nothing), sae's page host
  (its TextDecoder, TextEncoder and http are this harness's JavaScript),
  JPEG/PNG/HDR decoding (the helper's), and GC separately. Helmet's
  textures and Ultra HDR pixels are the helper's: only their JavaScript
  (UltraHDRLoader.parse, GLTFLoader) is here.

## Reproduce

```sh
# sae-accelerators at main, thrae.js at sae-port, Aether 0.964.0, node, esbuild
SA=$PWD THRAE=../three.js WORK=/path/to/scratch ESBUILD=/path/to/esbuild NODE=node \
    docs/profiles/three-demos-harness/run.sh        # build, bundle, run (R=3), tables, micro
node docs/profiles/three-demos-harness/show.mjs $WORK/out/terrain.plain.fine.txt load 30
```

## The candidates, timed alone (micro.js: unwrapped, median of 7, ms)

| | sae's engine (QuickJS) | Node (V8) |
|--|--:|--:|
| BufferGeometry.computeBoundingSphere, 1,000,000 vertices (drawrange) | 560.0 | 7.28 |
| BufferGeometry.computeBoundingSphere, 100,000 vertices (Lucy-sized) | 56.2 | 0.67 |
| BufferGeometry.computeBoundingBox, 100,000 vertices | 34.4 | 0.25 |
| PlaneGeometry constructor, 256 x 256 vertices (terrain) | 28.6 | 2.14 |
| BufferGeometry.rotateX on it (terrain) | 53.4 | 0.71 |
| BufferAttribute.applyMatrix4, 65,536 vertices | 23.4 | 0.22 |
| BufferAttribute.applyNormalMatrix, 65,536 vertices | 29.2 | 0.29 |
| BufferAttribute.applyMatrix4, 50,000 vertices (spotlight scale) | 17.0 | 0.26 |
| ImprovedNoise.noise, 262,144 calls (terrain heightmap) | 233.8 | 8.91 |

## Which are worth a route

Worth it (hot, arithmetic, typed arrays), in order:

1. **`BufferGeometry.computeBoundingSphere`** (and with it
   **`computeBoundingBox`**, the same first loop). 560 ms of drawrange's
   start-up, 56 ms a 100,000-vertex mesh, three calls in spotlight's
   worker; Node 7.3 ms. Two loops over the position attribute's
   Float32Array (min/max per axis, then the largest squared distance from
   the centre), through `getX/Y/Z` (`fromBufferAttribute`), `Box3.expandByPoint`,
   `Vector3.min/max/distanceToSquared` and `Math.max/sqrt`, all overridable:
   a shell route like `InstancedMesh.computeBoundingSphere`'s (already in
   the pack), the loops kernels with `same` on each method and `covers` on
   Box3's and Vector3's; morph targets and interleaved or normalized
   attributes left to the JavaScript. It sits beside the interactive-cubes
   work (Box3, Sphere intersection, Mesh.raycast, which calls
   computeBoundingSphere): routed at BufferGeometry's level, transcribing
   Box3.setFromBufferAttribute/expandByPoint without a Box3 pack, so no pack
   directory of theirs is touched.
2. **`BufferAttribute.applyMatrix4` / `applyNormalMatrix`** (routed: below):
   23 + 29 ms in terrain's rotateX (53 ms of its routed 125 ms start-up),
   17 ms for spotlight's `scale`; Node 0.2 to 0.3 ms.
3. **`ImprovedNoise.noise`** (routed: below): 0.89 us a call, 234 ms for the
   heightmap's 262,144 calls; for a page that calls it itself (terrain
   routes generateHeight whole).

Skipped:

- **PlaneGeometry's constructor** (28 ms, terrain): a constructor, which the
  marker cannot take (docs/design.md, "What can be marked"); its loops push
  onto plain Arrays then `new Float32Array(array)` (Float32BufferAttribute's
  constructor, another 9.5 ms). Worth it only if the marker learns
  constructors.
- **`PLYLoader.parse`** (48 ms of spotlight's worker, unrouted; 70 ms
  routed, with its references' calls in it): a parser of closures over a
  DataView, one function a property type, the header as text; a big
  transcription for a worker's one-off load.
- **`UltraHDRLoader.parse`** (9.6 ms once, helmet): scanning JPEG markers and
  XMP text; small and once.
- **The per-frame matrix churn** (`Matrix4.invert`, `lookAt`,
  `makeRotationFromEuler`, `Quaternion.setFromEuler/setFromRotationMatrix`,
  `Color.getRGB`, `Object3D.updateMatrix/updateWorldMatrix/traverseVisible`):
  0.1 to 1 us a call, 1 to 8 us a frame per demo; a route's crossing is
  50 to 70 ns plus its checks, so the gain is a few us a frame at best.
  `Object3D.updateMatrixWorld` is the interactive-cubes work's.
- **The instancing frame's and marching cubes' functions** in the unrouted
  ranking: already routed whole (`moveInstances`, InstancedMesh's,
  MarchingCubes' six).


## What was routed, and how

- **`BufferGeometry.computeBoundingSphere`**: routed at BufferGeometry's
  level, as proposed: with no morph targets, one kernel does the box
  (Box3.setFromBufferAttribute, expandByPoint, Vector3's min and max), its
  centre (getCenter) and the radius loop, and the shell stores the centre.
  Made for upstream's dev, which thrae.js runs: r187's function differs in
  its morph-target branch and hashes differently. `computeBoundingBox`
  (34 ms a 100,000-vertex mesh) is not routed: its loop is
  `Box3.setFromBufferAttribute`, and a route made in Box3's own module
  cannot name BufferAttribute's methods to check them (Box3.js does not
  import BufferAttribute, and a route's `ref` lines are evaluated in its
  module: TODO.md, "A reference from another module"); BufferGeometry's
  module can, so computeBoundingSphere carries that loop itself.
- **`BufferAttribute.applyMatrix4` / `applyNormalMatrix`**: a kernel each,
  Float32Array attributes not normalized; terrain's rotateX 53 -> 0.27 ms.
- **`ImprovedNoise.noise`**: a kernel per call (0.87 -> 0.13 us a call).

## After the library routes (2026-12-03, the three pages they touch)

`STEPS="build bundle run tables" DEMOS="spotlight drawrange terrain"
run.sh`, the same harness, the marked tree now with the four routes (29
routes applied), the Mac's load average 5 to 10 from other work; the
batches the same unrouted and routed, every page:

| demo | load, unrouted | load, routed before | load, routed now | first frame, routed now | frame, routed now |
|--|--:|--:|--:|--:|--:|
| spotlight | 369.1 | 210.6 | 108.9 | 1.682 | 0.046 |
| drawrange | 560.6 | 575.3 | 27.7 | 0.373 | 0.298 |
| terrain | 885.6 | 124.6 | 73.2 | 0.506 | 0.022 |

What is left in three.js (routed, these three pages; the wrapped run's
self times, scaled to the pure run):

| # | function | where | routed now | calls | self us/call |
|--:|--|--|--:|--:|--:|
| 1 | `PLYLoader.parse` (worker) | spotlight start-up | 73.2 ms | 1 | 73,236 |
| 2 | `PlaneGeometry` constructor | terrain start-up | 10.1 ms | 1 | 10,097 |
| 3 | `Float32BufferAttribute` constructor | terrain start-up | 9.3 ms | 3 | 3,116 |
| 4 | `BufferGeometry.computeBoundingSphere` | drawrange start-up | 8.3 ms | 3 | 2,770 |
| 5 | `Uint32BufferAttribute` constructor | terrain start-up | 6.9 ms | 1 | 6,907 |
| 6 | `Uint16BufferAttribute` constructor (worker) | spotlight start-up | 5.6 ms | 1 | 5,610 |
| 7 | `BufferGeometry.setIndex` (worker) | spotlight start-up | 3.0 ms | 1 | 2,970 |
| 8 | `Float32BufferAttribute` constructor (worker) | spotlight start-up | 2.8 ms | 1 | 2,820 |
| 9 | `BufferGeometry.computeVertexNormals` (worker) | spotlight start-up | 0.6 ms | 1 | 578 |
| 10 | `BufferGeometry.computeBoundingSphere` (worker) | spotlight start-up | 0.4 ms | 3 | 138 |

(PLYLoader.parse's routed self time includes the calls into its
references, which a routed run leaves unwrapped: "What was measured".) The
typed arrays' constructors copy plain Arrays (`new Float32Array(array)`):
native already. What stays is the loaders' parsing and PlaneGeometry's
constructor, neither a route as things are; per frame, nothing on these
pages is over 2.3 us.

## The tables (tables.mjs)

### Times (pure runs, the median of each run's median frame; load and the first frame, ms)

| demo | load, unrouted | load, routed | first frame, unrouted | routed | frame, unrouted | frame, routed | wrapper inflation (frame), unrouted / routed |
|--|--:|--:|--:|--:|--:|--:|--:|
| cube | 6.1 | 6.0 | 0.058 | 0.053 | 0.014 | 0.012 | 1.58x / 1.37x |
| crate | 6.4 | 7.4 | 0.059 | 0.051 | 0.017 | 0.013 | 1.43x / 1.60x |
| horse | 11.5 | 11.6 | 0.800 | 0.087 | 0.812 | 0.060 | 1.01x / 1.19x |
| spotlight | 356.1 | 210.6 | 1.737 | 1.685 | 0.060 | 0.046 | 1.43x / 1.37x |
| hemisphere | 12.8 | 12.9 | 0.546 | 0.159 | 0.496 | 0.082 | 1.04x / 1.27x |
| pointlight | 8.2 | 9.1 | 0.124 | 0.115 | 0.049 | 0.041 | 1.41x / 1.38x |
| instancing | 39.3 | 37.0 | 37.070 | 0.438 | 37.171 | 0.330 | 1.75x / 1.17x |
| helmet | 27.4 | 26.3 | 0.507 | 0.515 | 0.037 | 0.030 | 1.36x / 1.47x |
| drawrange | 558.3 | 575.3 | 12.168 | 1.000 | 11.806 | 0.294 | 1.01x / 1.05x |
| marchingcubes | 9.3 | 10.4 | 12.982 | 0.455 | 12.872 | 0.313 | 1.00x / 1.05x |
| terrain | 877.5 | 124.6 | 0.558 | 0.496 | 0.027 | 0.022 | 1.57x / 1.50x |

### cube

frame: 14.0 us unrouted, 12.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 2.0 | 0.403 | 0.8 | 5.8% | 0.2 |
| `Matrix4.compose` | src/math/Matrix4.js | 3.0 | 0.210 | 0.6 | 4.5% | a route's reference: its caller's |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.297 | 0.6 | 4.2% | 0.6 |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 3.0 | 0.179 | 0.5 | 3.8% | 0.7 |
| `Matrix4.decompose` | src/math/Matrix4.js | 1.0 | 0.513 | 0.5 | 3.7% | 0.3 |
| `Quaternion.setFromEuler` | src/math/Quaternion.js | 2.0 | 0.230 | 0.5 | 3.3% | 0.4 |
| `Matrix4.invert` | src/math/Matrix4.js | 1.0 | 0.377 | 0.4 | 2.7% | 0.4 |
| `Matrix4.copy` | src/math/Matrix4.js | 4.0 | 0.084 | 0.3 | 2.4% | a route's reference: its caller's |

start-up (load and first frame): 6.1 ms unrouted, 6.1 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `BoxGeometry.constructor` | src/geometries/BoxGeometry.js | 1.0 | 15.381 | 0.02 | 0.3% | 0.02 |
| `PerspectiveCamera.constructor` | src/cameras/PerspectiveCamera.js | 1.0 | 11.325 | 0.01 | 0.2% | 0.01 |
| `Float32BufferAttribute.constructor` | src/core/BufferAttribute.js | 3.0 | 2.926 | 0.01 | 0.1% | 0.01 |
| `Scene.constructor` | src/scenes/Scene.js | 1.0 | 6.001 | 0.01 | 0.1% | 0.00 |
| `generateUUID` | src/math/MathUtils.js | 5.0 | 0.916 | 0.00 | 0.1% | 0.01 |
| `MeshNormalMaterial.constructor` | src/materials/MeshNormalMaterial.js | 1.0 | 3.944 | 0.00 | 0.1% | 0.00 |
| `Uint16BufferAttribute.constructor` | src/core/BufferAttribute.js | 1.0 | 3.592 | 0.00 | 0.1% | 0.00 |
| `Matrix4.decompose` | src/math/Matrix4.js | 1.0 | 2.799 | 0.00 | 0.0% | 0.00 |


### crate

frame: 17.0 us unrouted, 13.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 2.0 | 0.429 | 0.9 | 5.0% | 0.1 |
| `Matrix4.compose` | src/math/Matrix4.js | 3.0 | 0.243 | 0.7 | 4.3% | a route's reference: its caller's |
| `Matrix4.decompose` | src/math/Matrix4.js | 1.0 | 0.684 | 0.7 | 4.0% | 0.3 |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.301 | 0.6 | 3.5% | 0.5 |
| `Matrix4.copy` | src/math/Matrix4.js | 4.0 | 0.122 | 0.5 | 2.9% | a route's reference: its caller's |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 3.0 | 0.158 | 0.5 | 2.8% | 0.7 |
| `Quaternion.setFromEuler` | src/math/Quaternion.js | 2.0 | 0.219 | 0.4 | 2.6% | 0.4 |
| `Matrix4.invert` | src/math/Matrix4.js | 1.0 | 0.436 | 0.4 | 2.6% | 0.3 |

start-up (load and first frame): 6.5 ms unrouted, 7.4 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `BoxGeometry.constructor` | src/geometries/BoxGeometry.js | 1.0 | 16.395 | 0.02 | 0.3% | 0.01 |
| `PerspectiveCamera.constructor` | src/cameras/PerspectiveCamera.js | 1.0 | 11.329 | 0.01 | 0.2% | 0.01 |
| `Float32BufferAttribute.constructor` | src/core/BufferAttribute.js | 3.0 | 2.918 | 0.01 | 0.1% | 0.01 |
| `Scene.constructor` | src/scenes/Scene.js | 1.0 | 6.007 | 0.01 | 0.1% | 0.00 |
| `generateUUID` | src/math/MathUtils.js | 7.0 | 0.764 | 0.01 | 0.1% | 0.01 |
| `MeshBasicMaterial.constructor` | src/materials/MeshBasicMaterial.js | 1.0 | 4.296 | 0.00 | 0.1% | 0.01 |
| `Texture.constructor` | src/textures/Texture.js | 1.0 | 4.263 | 0.00 | 0.1% | 0.00 |
| `Uint16BufferAttribute.constructor` | src/core/BufferAttribute.js | 1.0 | 3.585 | 0.00 | 0.1% | 0.00 |


### horse

frame: 812.0 us unrouted, 60.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.compose` | src/math/Matrix4.js | 7.7 | 0.393 | 3.0 | 0.4% | a route's reference: its caller's |
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 4.0 | 0.665 | 2.7 | 0.3% | 0.4 |
| `Matrix4.decompose` | src/math/Matrix4.js | 2.0 | 1.164 | 2.3 | 0.3% | 0.9 |
| `Matrix4.invert` | src/math/Matrix4.js | 2.0 | 0.858 | 1.7 | 0.2% | 1.2 |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 5.0 | 0.328 | 1.6 | 0.2% | 1.4 |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.657 | 1.3 | 0.2% | 0.9 |
| `Color.getRGB` | src/math/Color.js | 1.0 | 1.070 | 1.1 | 0.1% | 0.7 |
| `Object3D.updateMatrix` | src/core/Object3D.js | 6.0 | 0.177 | 1.1 | 0.1% | 1.1 |

start-up (load and first frame): 12.3 ms unrouted, 11.7 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `GLTFBinaryExtension.constructor` | examples/jsm/loaders/GLTFLoader.js | 1.0 | 74.915 | 0.07 | 0.6% | 0.08 |
| `GLTFLoader.parse` | examples/jsm/loaders/GLTFLoader.js | 1.0 | 45.971 | 0.05 | 0.4% | 0.04 |
| `GLTFParser._invokeOne` | examples/jsm/loaders/GLTFLoader.js | 27 | 1.406 | 0.04 | 0.3% | 0.04 |
| `GLTFParser.getDependency` | examples/jsm/loaders/GLTFLoader.js | 69 | 0.419 | 0.03 | 0.2% | 0.03 |
| `GLTFParser.loadAccessor` | examples/jsm/loaders/GLTFLoader.js | 21 | 0.835 | 0.02 | 0.1% | 0.02 |
| `BufferAttribute.constructor` | src/core/BufferAttribute.js | 21 | 0.740 | 0.02 | 0.1% | 0.01 |
| `GLTFParser._invokeAll` | examples/jsm/loaders/GLTFLoader.js | 5.0 | 2.762 | 0.01 | 0.1% | 0.01 |
| `PerspectiveCamera.constructor` | src/cameras/PerspectiveCamera.js | 1.0 | 12.373 | 0.01 | 0.1% | 0.01 |


### spotlight

frame: 60.0 us unrouted, 46.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 15 | 0.410 | 6.2 | 10.3% | 1.5 |
| `Matrix4.compose` | src/math/Matrix4.js | 20 | 0.223 | 4.5 | 7.5% | a route's reference: its caller's |
| `Matrix4.invert` | src/math/Matrix4.js | 4.0 | 0.529 | 2.1 | 3.5% | 1.9 |
| `Matrix4.decompose` | src/math/Matrix4.js | 3.0 | 0.653 | 2.0 | 3.3% | 1.0 |
| `Object3D.updateWorldMatrix` | src/core/Object3D.js | 8.0 | 0.244 | 2.0 | 3.3% | 2.4 |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 10 | 0.190 | 1.9 | 3.2% | 2.0 |
| `Quaternion.setFromRotationMatrix` | src/math/Quaternion.js | 6.0 | 0.254 | 1.5 | 2.5% | 1.2 |
| `Object3D.updateMatrix` | src/core/Object3D.js | 15 | 0.100 | 1.5 | 2.5% | 2.2 |

start-up (load and first frame): 357.9 ms unrouted, 212.3 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `w:BufferAttribute.getZ` | src/core/BufferAttribute.js | 1000016 | 0.050 | 49.59 | 13.9% | a route's reference: its caller's |
| `w:BufferAttribute.getX` | src/core/BufferAttribute.js | 1300016 | 0.038 | 49.12 | 13.7% | a route's reference: its caller's |
| `w:PLYLoader.parse` | examples/jsm/loaders/PLYLoader.js | 1.0 | 47012.707 | 47.01 | 13.1% | 70.40 |
| `w:BufferGeometry.computeVertexNormals` | src/core/BufferGeometry.js | 1.0 | 34915.458 | 34.92 | 9.8% | 0.55 |
| `w:Vector3.fromBufferAttribute` | src/math/Vector3.js | 1000016 | 0.021 | 21.04 | 5.9% | a route's reference: its caller's |
| `w:BufferAttribute.getY` | src/core/BufferAttribute.js | 1000016 | 0.020 | 20.48 | 5.7% | a route's reference: its caller's |
| `w:BufferAttribute.setXYZ` | src/core/BufferAttribute.js | 400004 | 0.035 | 14.16 | 4.0% | a route's reference: its caller's |
| `w:Vector3.min` | src/math/Vector3.js | 150006 | 0.094 | 14.12 | 3.9% | 9.31 |


### hemisphere

frame: 496.0 us unrouted, 82.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 14 | 0.590 | 8.3 | 1.7% | 1.2 |
| `Matrix4.compose` | src/math/Matrix4.js | 15 | 0.321 | 4.8 | 1.0% | a route's reference: its caller's |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 13 | 0.304 | 4.0 | 0.8% | 3.0 |
| `Matrix4.decompose` | src/math/Matrix4.js | 3.0 | 1.013 | 3.0 | 0.6% | 1.1 |
| `Object3D.traverseVisible` | src/core/Object3D.js | 11 | 0.213 | 2.3 | 0.5% | 2.0 |
| `Matrix4.invert` | src/math/Matrix4.js | 3.0 | 0.736 | 2.2 | 0.4% | 1.7 |
| `Color.getRGB` | src/math/Color.js | 2.0 | 0.788 | 1.6 | 0.3% | 1.1 |
| `Object3D.updateMatrix` | src/core/Object3D.js | 12 | 0.125 | 1.5 | 0.3% | 2.3 |

start-up (load and first frame): 13.3 ms unrouted, 13.1 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `SphereGeometry.constructor` | src/geometries/SphereGeometry.js | 1.0 | 179.211 | 0.18 | 1.3% | 0.23 |
| `Float32BufferAttribute.constructor` | src/core/BufferAttribute.js | 11 | 11.305 | 0.12 | 0.9% | 0.11 |
| `GLTFBinaryExtension.constructor` | examples/jsm/loaders/GLTFLoader.js | 1.0 | 75.905 | 0.08 | 0.6% | 0.07 |
| `Vector3.divideScalar` | src/math/Vector3.js | 617 | 0.116 | 0.07 | 0.5% | a route's reference: its caller's |
| `Vector3.length` | src/math/Vector3.js | 634 | 0.099 | 0.06 | 0.5% | a route's reference: its caller's |
| `Uint16BufferAttribute.constructor` | src/core/BufferAttribute.js | 2.0 | 31.078 | 0.06 | 0.5% | 0.06 |
| `OctahedronGeometry.constructor` | src/geometries/OctahedronGeometry.js | 1.0 | 55.874 | 0.06 | 0.4% | 0.05 |
| `Vector3.normalize` | src/math/Vector3.js | 609 | 0.086 | 0.05 | 0.4% | a route's reference: its caller's |


### pointlight

frame: 49.0 us unrouted, 41.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 9.0 | 0.430 | 3.9 | 7.9% | 0.8 |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 10 | 0.229 | 2.3 | 4.7% | 2.2 |
| `Matrix4.compose` | src/math/Matrix4.js | 10 | 0.213 | 2.1 | 4.4% | a route's reference: its caller's |
| `Object3D.traverseVisible` | src/core/Object3D.js | 9.0 | 0.172 | 1.6 | 3.2% | 1.4 |
| `Matrix4.decompose` | src/math/Matrix4.js | 1.0 | 1.079 | 1.1 | 2.2% | 0.4 |
| `Object3D.updateMatrix` | src/core/Object3D.js | 10 | 0.107 | 1.1 | 2.2% | 1.6 |
| `Quaternion.setFromEuler` | src/math/Quaternion.js | 4.0 | 0.248 | 1.0 | 2.0% | 0.8 |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.395 | 0.8 | 1.6% | 0.9 |

start-up (load and first frame): 8.3 ms unrouted, 9.2 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `SphereGeometry.constructor` | src/geometries/SphereGeometry.js | 4.0 | 77.011 | 0.31 | 3.7% | 0.34 |
| `Float32BufferAttribute.constructor` | src/core/BufferAttribute.js | 15 | 9.862 | 0.15 | 1.8% | 0.15 |
| `Uint16BufferAttribute.constructor` | src/core/BufferAttribute.js | 5.0 | 16.595 | 0.08 | 1.0% | 0.08 |
| `Vector3.length` | src/math/Vector3.js | 791 | 0.092 | 0.07 | 0.9% | a route's reference: its caller's |
| `Vector3.divideScalar` | src/math/Vector3.js | 782 | 0.075 | 0.06 | 0.7% | a route's reference: its caller's |
| `BufferGeometry.setIndex` | src/core/BufferGeometry.js | 5.0 | 7.995 | 0.04 | 0.5% | 0.04 |
| `Vector3.normalize` | src/math/Vector3.js | 780 | 0.044 | 0.03 | 0.4% | a route's reference: its caller's |
| `Vector3.multiplyScalar` | src/math/Vector3.js | 784 | 0.043 | 0.03 | 0.4% | a route's reference: its caller's |


### instancing

frame: 37171.0 us unrouted, 330.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.decompose` | src/math/Matrix4.js | 10002 | 0.418 | 4181.1 | 11.2% | a route's reference: its caller's |
| `Matrix4.fromArray` | src/math/Matrix4.js | 20000 | 0.184 | 3676.4 | 9.9% | a route's reference: its caller's |
| `Sphere.union` | src/math/Sphere.js | 10000 | 0.305 | 3049.6 | 8.2% | a route's reference: its caller's |
| `Matrix4.compose` | src/math/Matrix4.js | 20006 | 0.142 | 2847.7 | 7.7% | a route's reference: its caller's |
| `InstancedMesh.computeBoundingSphere` | src/objects/InstancedMesh.js | 1.0 | 1600.461 | 1600.5 | 4.3% | 63.0 |
| `Quaternion.setFromRotationMatrix` | src/math/Quaternion.js | 10003 | 0.160 | 1597.0 | 4.3% | a route's reference: its caller's |
| `Euler.setFromRotationMatrix` | src/math/Euler.js | 10001 | 0.157 | 1574.0 | 4.2% | a route's reference: its caller's |
| `Sphere.applyMatrix4` | src/math/Sphere.js | 10000 | 0.138 | 1380.5 | 3.7% | a route's reference: its caller's |

start-up (load and first frame): 76.4 ms unrouted, 37.4 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `Color.getHex` | src/math/Color.js | 10000 | 0.621 | 6.21 | 8.1% | 5.49 |
| `Matrix4.compose` | src/math/Matrix4.js | 30025 | 0.198 | 5.94 | 7.8% | a route's reference: its caller's |
| `Matrix4.toArray` | src/math/Matrix4.js | 30012 | 0.168 | 5.03 | 6.6% | a route's reference: its caller's |
| `Color.setHSL` | src/math/Color.js | 10000 | 0.424 | 4.24 | 5.6% | 4.19 |
| `Matrix4.decompose` | src/math/Matrix4.js | 10003 | 0.415 | 4.15 | 5.4% | a route's reference: its caller's |
| `Matrix4.fromArray` | src/math/Matrix4.js | 20000 | 0.174 | 3.47 | 4.5% | a route's reference: its caller's |
| `Sphere.union` | src/math/Sphere.js | 10000 | 0.338 | 3.38 | 4.4% | a route's reference: its caller's |
| `InstancedMesh.setMatrixAt` | src/objects/InstancedMesh.js | 30012 | 0.082 | 2.45 | 3.2% | a route's reference: its caller's |


### helmet

frame: 37.0 us unrouted, 30.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.compose` | src/math/Matrix4.js | 8.0 | 0.259 | 2.1 | 5.6% | a route's reference: its caller's |
| `Matrix3.setUvTransform` | src/math/Matrix3.js | 8.0 | 0.191 | 1.5 | 4.1% | 1.4 |
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 3.0 | 0.501 | 1.5 | 4.1% | 0.3 |
| `OrbitControls.update` | examples/jsm/controls/OrbitControls.js | 1.0 | 1.457 | 1.5 | 3.9% | 1.5 |
| `Matrix4.decompose` | src/math/Matrix4.js | 2.0 | 0.628 | 1.3 | 3.4% | 0.6 |
| `Matrix4.invert` | src/math/Matrix4.js | 2.0 | 0.534 | 1.1 | 2.9% | 0.9 |
| `Texture.updateMatrix` | src/textures/Texture.js | 8.0 | 0.121 | 1.0 | 2.6% | 0.9 |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.420 | 0.8 | 2.3% | 0.7 |

start-up (load and first frame): 27.9 ms unrouted, 26.8 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `UltraHDRLoader.parse` | examples/jsm/loaders/UltraHDRLoader.js | 1.0 | 9557.845 | 9.56 | 34.2% | 8.33 |
| `GLTFBinaryExtension.constructor` | examples/jsm/loaders/GLTFLoader.js | 1.0 | 27.466 | 0.03 | 0.1% | 0.02 |
| `OrbitControls.update` | examples/jsm/controls/OrbitControls.js | 5.0 | 3.154 | 0.02 | 0.1% | 0.02 |
| `GLTFLoader.parse` | examples/jsm/loaders/GLTFLoader.js | 1.0 | 15.752 | 0.02 | 0.1% | 0.02 |
| `GLTFParser._invokeOne` | examples/jsm/loaders/GLTFLoader.js | 14 | 0.894 | 0.01 | 0.0% | 0.01 |
| `GLTFParser.getDependency` | examples/jsm/loaders/GLTFLoader.js | 22 | 0.564 | 0.01 | 0.0% | 0.01 |
| `OrbitControls.constructor` | examples/jsm/controls/OrbitControls.js | 1.0 | 11.381 | 0.01 | 0.0% | 0.01 |
| `generateUUID` | src/math/MathUtils.js | 19 | 0.522 | 0.01 | 0.0% | 0.01 |


### drawrange

frame: 11806.0 us unrouted, 294.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 5.0 | 0.717 | 3.6 | 0.0% | 0.5 |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 6.0 | 0.453 | 2.7 | 0.0% | 2.4 |
| `Matrix4.compose` | src/math/Matrix4.js | 5.0 | 0.487 | 2.4 | 0.0% | a route's reference: its caller's |
| `Matrix4.decompose` | src/math/Matrix4.js | 1.0 | 1.617 | 1.6 | 0.0% | 0.6 |
| `Object3D.traverseVisible` | src/core/Object3D.js | 5.0 | 0.311 | 1.6 | 0.0% | 1.3 |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.742 | 1.5 | 0.0% | 1.1 |
| `Vector4.applyMatrix4` | src/math/Vector4.js | 6.0 | 0.229 | 1.4 | 0.0% | 1.1 |
| `Color.getRGB` | src/math/Color.js | 1.0 | 1.082 | 1.1 | 0.0% | 0.7 |

start-up (load and first frame): 570.5 ms unrouted, 576.3 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `BufferAttribute.getZ` | src/core/BufferAttribute.js | 2002040 | 0.046 | 92.73 | 16.3% | a route's reference: its caller's |
| `Vector3.min` | src/math/Vector3.js | 1001041 | 0.089 | 88.72 | 15.6% | 48.73 |
| `Box3.setFromBufferAttribute` | src/math/Box3.js | 4.0 | 19940.360 | 79.76 | 14.0% | 132.29 |
| `Vector3.max` | src/math/Vector3.js | 1001041 | 0.075 | 75.31 | 13.2% | 85.59 |
| `BufferAttribute.getX` | src/core/BufferAttribute.js | 2002040 | 0.035 | 70.36 | 12.3% | a route's reference: its caller's |
| `BufferAttribute.getY` | src/core/BufferAttribute.js | 2002040 | 0.033 | 65.92 | 11.6% | a route's reference: its caller's |
| `BufferGeometry.computeBoundingSphere` | src/core/BufferGeometry.js | 3.0 | 13635.319 | 40.91 | 7.2% | 172.68 |
| `Vector3.distanceToSquared` | src/math/Vector3.js | 1001009 | 0.018 | 17.93 | 3.1% | 21.56 |


### marchingcubes

frame: 12872.0 us unrouted, 313.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `MarchingCubes.this.update` | examples/jsm/objects/MarchingCubes.js | 1.0 | 8541.359 | 8541.4 | 66.4% | 145.2 |
| `MarchingCubes.this.addBall` | examples/jsm/objects/MarchingCubes.js | 10 | 303.843 | 3038.4 | 23.6% | 76.9 |
| `MarchingCubes.this.reset` | examples/jsm/objects/MarchingCubes.js | 1.0 | 1021.985 | 1022.0 | 7.9% | 27.5 |
| `MarchingCubes.this.addPlaneY` | examples/jsm/objects/MarchingCubes.js | 1.0 | 188.993 | 189.0 | 1.5% | 7.7 |
| `Color.constructor` | src/math/Color.js | 17 | 0.255 | 4.3 | 0.0% | 3.7 |
| `Color.setHex` | src/math/Color.js | 7.0 | 0.531 | 3.7 | 0.0% | a route's reference: its caller's |
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 5.0 | 0.650 | 3.2 | 0.0% | 0.6 |
| `Matrix4.compose` | src/math/Matrix4.js | 7.0 | 0.399 | 2.8 | 0.0% | a route's reference: its caller's |

start-up (load and first frame): 22.3 ms unrouted, 10.9 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `MarchingCubes.this.update` | examples/jsm/objects/MarchingCubes.js | 1.0 | 8479.511 | 8.48 | 38.1% | 0.17 |
| `MarchingCubes.this.addBall` | examples/jsm/objects/MarchingCubes.js | 10 | 315.037 | 3.15 | 14.1% | 0.09 |
| `MarchingCubes.this.reset` | examples/jsm/objects/MarchingCubes.js | 1.0 | 1032.968 | 1.03 | 4.6% | 0.05 |
| `MarchingCubes.constructor` | examples/jsm/objects/MarchingCubes.js | 1.0 | 358.857 | 0.36 | 1.6% | 0.40 |
| `MarchingCubes.this.addPlaneY` | examples/jsm/objects/MarchingCubes.js | 1.0 | 184.420 | 0.18 | 0.8% | 0.01 |
| `Color.setHex` | src/math/Color.js | 30 | 0.640 | 0.02 | 0.1% | a route's reference: its caller's |
| `PerspectiveCamera.constructor` | src/cameras/PerspectiveCamera.js | 2.0 | 9.345 | 0.02 | 0.1% | 0.02 |
| `OrbitControls.constructor` | examples/jsm/controls/OrbitControls.js | 1.0 | 11.383 | 0.01 | 0.1% | 0.01 |


### terrain

frame: 27.0 us unrouted, 22.0 routed

| function | module | calls | self us/call | us a frame, unrouted | share | us a frame, routed |
|--|--|--:|--:|--:|--:|--:|
| `Matrix4.compose` | src/math/Matrix4.js | 7.0 | 0.209 | 1.5 | 5.4% | a route's reference: its caller's |
| `Matrix4.decompose` | src/math/Matrix4.js | 2.0 | 0.714 | 1.4 | 5.3% | 0.5 |
| `FirstPersonControls.update` | examples/jsm/controls/FirstPersonControls.js | 1.0 | 0.960 | 1.0 | 3.6% | 1.0 |
| `Matrix4.multiplyMatrices` | src/math/Matrix4.js | 2.0 | 0.433 | 0.9 | 3.2% | 0.3 |
| `Matrix4.invert` | src/math/Matrix4.js | 2.0 | 0.419 | 0.8 | 3.1% | 0.8 |
| `Color.getRGB` | src/math/Color.js | 2.0 | 0.396 | 0.8 | 2.9% | 0.8 |
| `Matrix4.makeRotationFromEuler` | src/math/Matrix4.js | 2.0 | 0.336 | 0.7 | 2.5% | 0.6 |
| `Object3D.updateMatrixWorld` | src/core/Object3D.js | 3.0 | 0.193 | 0.6 | 2.1% | 0.7 |

start-up (load and first frame): 878.1 ms unrouted, 125.1 routed

| function | module | calls | self us/call | ms, unrouted | share | ms, routed |
|--|--|--:|--:|--:|--:|--:|
| `ImprovedNoise.noise` | examples/jsm/math/ImprovedNoise.js | 262144 | 0.763 | 199.89 | 22.8% | a route's reference: its caller's |
| `Vector3.normalize` | src/math/Vector3.js | 131077 | 0.104 | 13.65 | 1.6% | a route's reference: its caller's |
| `Vector3.fromBufferAttribute` | src/math/Vector3.js | 131072 | 0.095 | 12.49 | 1.4% | a route's reference: its caller's |
| `Vector3.applyMatrix4` | src/math/Vector3.js | 65536 | 0.175 | 11.45 | 1.3% | a route's reference: its caller's |
| `PlaneGeometry.constructor` | src/geometries/PlaneGeometry.js | 1.0 | 10744.753 | 10.74 | 1.2% | 10.03 |
| `BufferAttribute.applyNormalMatrix` | src/core/BufferAttribute.js | 1.0 | 10101.990 | 10.10 | 1.2% | 17.42 |
| `Vector3.applyMatrix3` | src/math/Vector3.js | 65536 | 0.145 | 9.48 | 1.1% | 4.67 |
| `Float32BufferAttribute.constructor` | src/core/BufferAttribute.js | 3.0 | 3153.999 | 9.46 | 1.1% | 9.27 |


### Combined ranking (unrouted; each function at its worst place)

| # | function | module | where | unrouted | share there | calls | self us/call | routed | also hot in |
|--:|--|--|--|--:|--:|--:|--:|--:|--|
| 1 | `MarchingCubes.this.update` | examples/jsm/objects/MarchingCubes.js | marchingcubes frame | 8541.4 us/frame | 66.4% | 1.0 | 8541.359 | 145.2 us/frame |  |
| 2 | `Matrix4.decompose` | src/math/Matrix4.js | instancing frame | 4181.1 us/frame | 11.2% | 10002 | 0.418 | a route's reference: its caller's |  |
| 3 | `Matrix4.fromArray` | src/math/Matrix4.js | instancing frame | 3676.4 us/frame | 9.9% | 20000 | 0.184 | a route's reference: its caller's |  |
| 4 | `ImprovedNoise.noise` | examples/jsm/math/ImprovedNoise.js | terrain start-up | 199.9 ms | 22.8% | 262144 | 0.763 | a route's reference: its caller's |  |
| 5 | `Sphere.union` | src/math/Sphere.js | instancing frame | 3049.6 us/frame | 8.2% | 10000 | 0.305 | a route's reference: its caller's |  |
| 6 | `MarchingCubes.this.addBall` | examples/jsm/objects/MarchingCubes.js | marchingcubes frame | 3038.4 us/frame | 23.6% | 10 | 303.843 | 76.9 us/frame |  |
| 7 | `Matrix4.compose` | src/math/Matrix4.js | instancing frame | 2847.7 us/frame | 7.7% | 20006 | 0.142 | a route's reference: its caller's |  |
| 8 | `InstancedMesh.computeBoundingSphere` | src/objects/InstancedMesh.js | instancing frame | 1600.5 us/frame | 4.3% | 1.0 | 1600.461 | 63.0 us/frame |  |
| 9 | `Quaternion.setFromRotationMatrix` | src/math/Quaternion.js | instancing frame | 1597.0 us/frame | 4.3% | 10003 | 0.160 | a route's reference: its caller's |  |
| 10 | `Euler.setFromRotationMatrix` | src/math/Euler.js | instancing frame | 1574.0 us/frame | 4.2% | 10001 | 0.157 | a route's reference: its caller's |  |
| 11 | `BufferAttribute.getZ` | src/core/BufferAttribute.js | drawrange start-up | 92.7 ms | 16.3% | 2002040 | 0.046 | a route's reference: its caller's | terrain |
| 12 | `Vector3.min` | src/math/Vector3.js | drawrange start-up | 88.7 ms | 15.6% | 1001041 | 0.089 | 48.7 ms |  |
| 13 | `Sphere.applyMatrix4` | src/math/Sphere.js | instancing frame | 1380.5 us/frame | 3.7% | 10000 | 0.138 | a route's reference: its caller's |  |
| 14 | `Matrix4.toArray` | src/math/Matrix4.js | instancing frame | 1372.2 us/frame | 3.7% | 10000 | 0.137 | a route's reference: its caller's |  |
| 15 | `Box3.setFromBufferAttribute` | src/math/Box3.js | drawrange start-up | 79.8 ms | 14.0% | 4.0 | 19940.360 | 132.3 ms |  |
| 16 | `Vector3.max` | src/math/Vector3.js | drawrange start-up | 75.3 ms | 13.2% | 1001041 | 0.075 | 85.6 ms |  |
| 17 | `BufferAttribute.getX` | src/core/BufferAttribute.js | drawrange start-up | 70.4 ms | 12.3% | 2002040 | 0.035 | a route's reference: its caller's | terrain |
| 18 | `BufferAttribute.getY` | src/core/BufferAttribute.js | drawrange start-up | 65.9 ms | 11.6% | 2002040 | 0.033 | a route's reference: its caller's |  |
| 19 | `Vector3.subVectors` | src/math/Vector3.js | instancing frame | 1049.6 us/frame | 2.8% | 29998 | 0.035 | a route's reference: its caller's |  |
| 20 | `MarchingCubes.this.reset` | examples/jsm/objects/MarchingCubes.js | marchingcubes frame | 1022.0 us/frame | 7.9% | 1.0 | 1021.985 | 27.5 us/frame |  |
| 21 | `Vector3.set` | src/math/Vector3.js | instancing frame | 944.0 us/frame | 2.5% | 30008 | 0.031 | a route's reference: its caller's |  |
| 22 | `Vector3.lengthSq` | src/math/Vector3.js | instancing frame | 896.5 us/frame | 2.4% | 20000 | 0.045 | a route's reference: its caller's |  |
| 23 | `Vector3.normalize` | src/math/Vector3.js | instancing frame | 867.9 us/frame | 2.3% | 10001 | 0.087 | a route's reference: its caller's | terrain |
| 24 | `w:BufferAttribute.getZ` | src/core/BufferAttribute.js | spotlight start-up | 49.6 ms | 13.9% | 1000016 | 0.050 | a route's reference: its caller's |  |
| 25 | `w:BufferAttribute.getX` | src/core/BufferAttribute.js | spotlight start-up | 49.1 ms | 13.7% | 1300016 | 0.038 | a route's reference: its caller's |  |

### Combined ranking (routed; what is left)

| # | function | module | where | routed | share there | calls | self us/call |
|--:|--|--|--|--:|--:|--:|--:|
| 1 | `BufferGeometry.computeBoundingSphere` | src/core/BufferGeometry.js | drawrange start-up | 172.7 ms | 30.0% | 3.0 | 57558.653 |
| 2 | `Box3.setFromBufferAttribute` | src/math/Box3.js | drawrange start-up | 132.3 ms | 23.0% | 4.0 | 33072.494 |
| 3 | `Box3.expandByPoint` | src/math/Box3.js | drawrange start-up | 87.0 ms | 15.1% | 1001040 | 0.087 |
| 4 | `Vector3.max` | src/math/Vector3.js | drawrange start-up | 85.6 ms | 14.9% | 1001041 | 0.086 |
| 5 | `w:PLYLoader.parse` | examples/jsm/loaders/PLYLoader.js | spotlight start-up | 70.4 ms | 33.2% | 1.0 | 70404.350 |
| 6 | `Vector3.min` | src/math/Vector3.js | drawrange start-up | 48.7 ms | 8.5% | 1001041 | 0.049 |
| 7 | `w:BufferGeometry.computeBoundingSphere` | src/core/BufferGeometry.js | spotlight start-up | 25.4 ms | 12.0% | 3.0 | 8475.757 |
| 8 | `w:Box3.setFromBufferAttribute` | src/math/Box3.js | spotlight start-up | 23.5 ms | 11.0% | 3.0 | 7818.311 |
| 9 | `Vector3.distanceToSquared` | src/math/Vector3.js | drawrange start-up | 21.6 ms | 3.7% | 1001009 | 0.022 |
| 10 | `BufferAttribute.applyMatrix4` | src/core/BufferAttribute.js | terrain start-up | 21.2 ms | 16.9% | 1.0 | 21164.963 |
| 11 | `BufferAttribute.applyNormalMatrix` | src/core/BufferAttribute.js | terrain start-up | 17.4 ms | 13.9% | 1.0 | 17418.551 |
| 12 | `w:BufferAttribute.applyMatrix4` | src/core/BufferAttribute.js | spotlight start-up | 14.8 ms | 7.0% | 1.0 | 14809.169 |
| 13 | `w:Box3.expandByPoint` | src/math/Box3.js | spotlight start-up | 14.1 ms | 6.6% | 150006 | 0.094 |
| 14 | `w:Vector3.max` | src/math/Vector3.js | spotlight start-up | 11.1 ms | 5.2% | 150006 | 0.074 |
| 15 | `PlaneGeometry.constructor` | src/geometries/PlaneGeometry.js | terrain start-up | 10.0 ms | 8.0% | 1.0 | 10029.943 |
| 16 | `w:Vector3.min` | src/math/Vector3.js | spotlight start-up | 9.3 ms | 4.4% | 150006 | 0.062 |
| 17 | `Float32BufferAttribute.constructor` | src/core/BufferAttribute.js | terrain start-up | 9.3 ms | 7.4% | 3.0 | 3091.133 |
| 18 | `MarchingCubes.this.update` | examples/jsm/objects/MarchingCubes.js | marchingcubes frame | 145.2 us/frame | 46.4% | 1.0 | 145.249 |
| 19 | `UltraHDRLoader.parse` | examples/jsm/loaders/UltraHDRLoader.js | helmet start-up | 8.3 ms | 31.0% | 1.0 | 8330.739 |
| 20 | `Vector3.applyNormalMatrix` | src/math/Vector3.js | terrain start-up | 8.1 ms | 6.5% | 65536 | 0.124 |
