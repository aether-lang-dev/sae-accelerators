<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Profile: the five three.js demos on sae (cube, crate, horse, hemisphere, spotlight)

Measured 2026-11-30. Not committed. Question: which three.js (or AeRenderer)
functions are hot enough, and of the right shape (a pure function over
numbers), to be worth a route.

## Headline

1. **Only two of the five demos have a frame that is worth speeding up, and
   the cost is in `AeRenderer`, not in three.js.** horse and hemisphere resend
   a morphed, flat-shaded mesh every frame; `AeRenderer._mesh` (its `blend`
   and its flat-shading "unshare" loops) is **96 % of the horse frame and 89 %
   of the hemisphere frame**. Everything else in those frames is under 5 %.
2. cube, crate and spotlight are 9, 10 and 49 us a frame on an M-series Mac
   (0.04 / 0.04 / 0.15 ms on the N100, 0.05 / 0.05 / 0.24 ms on ae-x64): there
   is nothing to win per frame. What is left in them is the Matrix4 /
   Object3D matrix churn (46 to 60 % of those tiny frames).
3. The one big *load-time* cost is spotlight's Lucy PLY: 364 ms on the Mac
   (871 ms N100, 1544 ms ae-x64) in the worker, of which `computeVertexNormals`
   is 46 %, `PLYLoader.parse` ~26 %, three `computeBoundingSphere` calls 24 %,
   `scale` 5 %. The two GLB loads (horse, flamingo) are 0.6 ms (Mac) each:
   nothing to do.
4. The per-vertex helpers three.js gives (`BufferAttribute.getX/getY/getZ`,
   4,700 calls a frame in horse) are too cheap per call (about 0.04 us) for a
   route to pay for itself; they go away if `blend` is the route.

## What was measured, and how

No window was opened anywhere. The demos are run **headless on sae's own
engine** (`contrib.quickjs`, quickjs-ng): a copy of sae's `tools/saejs.ae`
plus one host function, `__now()` (ms, from `quickjs.now_ns()`, 1 us
resolution, 110 ns a call), built as `profjs` (see `five-demos-harness/`).

- Each demo's page bundle is `sae-port/<demo>/dist/three-sae.js` (the exact
  ESM sae's pages import, three.js and AeRenderer unmodified), turned into a
  script with its `export {...}` replaced by a global.
- `scenes.js` reproduces each page's `init()` and its per-frame function
  line for line from `page/index.ts` (scene, lights, helpers, camera, mixer,
  `renderer.setAnimationLoop`), minus the `ui`/`vg` chrome. `gfx` is a stub
  that keeps the batch's size (`submit` is a no-op: the GPU helper and the
  host-side copy of the batch are NOT in these numbers). Models and textures
  are embedded bytes (Horse.glb, Flamingo.glb, Lucy100k.ply, crate.gif,
  disturb.jpg). The load runs the page's own code: `GLTFLoader.parse` on the
  bytes, `PLYLoader` via `ply-worker.js`'s own `onmessage`.
- The clock is virtual 60 Hz (`Date.now()` and the rAF time step 16.67 ms), so
  mixers advance as in a real run. 40 warm-up frames, then 300 frames timed
  with no instrumentation (the **pure** frame time), then 300 profiled.
- **Two profiling modes.** *coarse*: only 7 methods wrapped (AeRenderer
  render/_mesh/_write/_versions, Object3D updateMatrixWorld/traverseVisible,
  AnimationMixer.update): a handful of wrapper calls a frame, so the stage
  split is trustworthy. *fine*: every prototype method of every class in the
  bundle and every top-level function (about 140 free functions and 250
  classes, 2,000 methods) wrapped with call counts and self time.
- **Correcting the inflation of the fine mode.** The wrapper keeps a stack and
  charges a child's whole span to its parent, so self time is span minus
  children. What remains is the wrapper's own cost: calibrated by wrapping a
  no-op inside a wrapped loop: **0.067 us inside the timed window and 0.23 us
  outside it, per call (M-series)**, subtracted per call and per child call.
  Check against truth: the sum of corrected self times over all functions is
  1.08 to 1.12x the unwrapped frame for cube, crate, horse, hemisphere, 1.26x
  for spotlight (a 49 us frame of ~270 wrapped calls). So **the fine tables
  rank correctly and are scaled below to the unwrapped frame (share of sum x
  pure frame time); tiny per-call figures (< 0.1 us) are upper bounds** and are
  replaced by isolated micro-benchmarks (`micro.js`: 100k calls in a loop, best
  median of 7, loop overhead 0.006 us) where I quote a us/call.
- Hosts: **mac** = Apple M-series (macOS 27.3), **cachyos** = Intel N100,
  **ae-x64** = Ubuntu 22.04 VM (Ryzen 5 3500U class, idle: load 0.6). Same
  `profjs` built on each with Aether 0.951.0. Fine-mode profiles were taken on
  the Mac only; coarse and micro on all three.
- Not measured / limits: sae's browser-mode coarsened clocks do not apply
  (saejs has full-resolution time); no GPU helper, no `gfx.submit` marshalling,
  no sae page host (my `TextDecoder` is a JS polyfill, `AbortController` a stub:
  sae's are native, so the horse/hemisphere GLB parse is slightly overstated);
  texture decode is in the helper; frame-to-frame GC is included in the pure
  numbers, not separated.

### Frame and load times (pure, unwrapped)

| | mac | cachyos (N100) | ae-x64 |
|--|--:|--:|--:|
| cube frame | 0.0086 ms | 0.038 ms | 0.054 ms |
| crate frame | 0.0097 ms | 0.043 ms | 0.054 ms |
| horse frame | **0.951 ms** | 2.349 ms | 4.376 ms |
| hemisphere frame | **0.541 ms** | 1.350 ms | 2.321 ms |
| spotlight frame | 0.049 ms | 0.154 ms | 0.235 ms |
| horse frame, share of a 16.7 ms budget | 5.7 % | 14 % | 26 % |
| horse first frame | 0.97 ms | 2.42 ms | 4.13 ms |
| spotlight first frame (Lucy sent: `_write` 1.6 ms) | 1.7 ms | 5.1 ms | 7.5 ms |
| horse `GLTFLoader.parse` (load) | 0.58 ms | 1.48 ms | 2.17 ms |
| flamingo `GLTFLoader.parse` (load) | 0.59 ms | 1.32 ms | 2.01 ms |
| spotlight Lucy worker (parse + normals + bounds) | 364 ms | 871 ms | 1544 ms |

Micro, `AeRenderer._mesh` whole for the horse mesh: 924 us mac, 2302 us
cachyos, 4284 us ae-x64 (the frame is that, plus ~25 us).

## Per demo

"calls/frame" for `traverseVisible` and `updateMatrixWorld` are per node
visited (they are recursive methods).

### cube (`cube/page/index.ts`)

Per frame: `pose(t)` sets `mesh.rotation.x/.y` (a Euler setter that
recomputes the quaternion and runs its `_onChange` callback), then
`renderer.render`: `scene.updateMatrixWorld()` (the cube's `updateMatrix` ->
`Matrix4.compose`, `multiplyMatrices` with the parent), `camera.updateMatrixWorld`
(compose, `copy`, `invert`), `traverseVisible` with a closure (3 nodes), the
mesh's geometry is already sent (version string compared) so only the draw
record is written: `_write` builds a 356-byte batch (camera matrices copied
with `f.set`, one draw with `matrixWorld` `f.set`), `gfx.submit(new
Uint8Array(batch))`. No geometry is rebuilt.

Pure frame 8.6 us (mac). Corrected shares (fine mode, scaled to 8.6 us):

| rank | function | calls/frame | self us/call | us/frame | share |
|--|--|--:|--:|--:|--:|
| 1 | `AeRenderer._write` | 1 | 1.5 | 1.4 | 16 % |
| 2 | `Object3D.traverseVisible` | 2 | 0.49 | 0.9 | 10 % |
| 3 | `AeRenderer.render` (self) | 1 | 0.93 | 0.8 | 10 % |
| 4 | `Matrix4.compose` | 3 | 0.26 | 0.7 | 8 % |
| 5 | `Object3D.updateMatrixWorld` | 3 | 0.21 | 0.6 | 7 % |
| 6 | `Matrix4.decompose` | 1 | 0.63 | 0.6 | 7 % |
| 7 | `Matrix4.multiplyMatrices` | 1 | 0.59 | 0.5 | 6 % |
| 8 | `Quaternion.setFromEuler` | 2 | 0.28 | 0.5 | 6 % |

Categories: math classes 49 %, AeRenderer render/_write 27 %, Object3D
matrix updates 13 %, scene walk 10 %. Nothing here is worth a route on its
own: the whole frame is 0.05 % of a 16.7 ms budget.

### crate (`crate/page/index.ts`)

The cube plus a `MeshBasicMaterial` with a map: per frame `rotation.x += ...`,
render as above plus `AeRenderer._map` (texture version compare, and
`texture.updateMatrix()` -> `Matrix3.setUvTransform` since
`matrixAutoUpdate`), `_mapsWarned` (10 property reads), and the draw record's
uv matrix. The GIF's 67 KB are copied into the batch once (first frame:
0.19 ms on ae-x64), never again. Frame 9.7 us (mac); same profile as cube
(math 46 %, AeRenderer 31 %, walk 12 %, Object3D 11 %, `_mapsWarned` 3 %).

### horse (`horse/page/index.ts`) — one of the two that matter

Per frame: `theta += 0.1`; camera position from `Math.sin/cos` of
`MathUtils.degToRad`; `camera.lookAt(0,150,0)` (`Matrix4.lookAt`,
`Quaternion.setFromRotationMatrix`, `Euler`); `mixer.update(dt)`: one action,
**one keyframe track** (the 15 morph weights, `LinearInterpolant`, 15 values),
`PropertyMixer.accumulate/apply` writes `mesh.morphTargetInfluences` (1.7 us in
isolation); `renderer.render`: matrix updates of 5 nodes, `traverseVisible`
over 4 nodes (two directional lights), `_versions(geometry)` for the mesh,
and because the mesh is morphed, its derived id's version string
includes `object.morphTargetInfluences.join(',')`, which changes every frame,
so **the mesh is rebuilt and resent every frame**: `_mesh` -> `floats` x3,
`blend` (2 non-zero of 15 targets, 796 vertices, `getX/getY/getZ` per
vertex per target), then the **flat-shading unshare** (material
`flatShading: true`, 2,952 indices -> 2,952 unshared vertices with position,
uv, colour copied through a closure `at(i)`, then a face normal per triangle
with `Math.hypot`), then `_write` copies 130 KB with `f.set`.

Stage split, unwrapped coarse timing (mac), 951 us a frame:

| stage | us/frame | share |
|--|--:|--:|
| `AeRenderer._mesh` | 909 | 95.6 % |
| `_write` | 7.6 | 0.8 % |
| `updateMatrixWorld` (5 nodes) | 5.1 | 0.5 % |
| `traverseVisible` (4 nodes) | 5.1 | 0.5 % |
| `AeRenderer.render` self (join, bookkeeping) | 5.0 | 0.5 % |
| `AnimationMixer.update` | 3.6 | 0.4 % |
| camera, page, rest | ~15 | 1.6 % |

Inside `_mesh` (isolated copies of the code on the real model, mac / cachyos /
ae-x64, us per frame):

| piece | mac | cachyos | ae-x64 | share of `_mesh` (mac) |
|--|--:|--:|--:|--:|
| flat: unshare copy loop | 387 | 833 | 1569 | 42 % |
| `blend` (getX/Y/Z per vertex) | 266 | 696 | 1216 | 29 % |
| flat: face-normal loop | 256 | 660 | 1259 | 28 % |
| `floats`, allocation, rest | ~15 | | | 1 % |
| (`blend` rewritten to read `.array` directly, still JS) | 142 | 347 | 535 | |

Fine-mode ranked table (scaled to the 951 us frame; the fine mode lumps the
two flat loops into `_mesh`'s self time):

| rank | function | calls/frame | self us/call | us/frame | share |
|--|--|--:|--:|--:|--:|
| 1 | `AeRenderer._mesh` self (= flat unshare + normals) | 1 | 651 (corr.) / 643 (isolated) | 598 | 63 % |
| 2 | `blend` self | 1 | 226 | 207 | 22 % |
| 3-5 | `BufferAttribute.getX / getY / getZ` | 1,579 each | 0.025 (isolated 0.04) | 36 each | 11 % together |
| 6 | `AeRenderer._write` | 1 | 7.3 | 6.7 | 0.7 % |
| 7 | `Object3D.traverseVisible` | 4 | 1.2 | 4.4 | 0.5 % |
| 8 | `Matrix4.compose` | 7.6 | 0.38 | 2.6 | 0.3 % |
| 9 | `AeRenderer.render` self | 1 | 2.7 | 2.5 | 0.3 % |
| 10 | `Matrix4.decompose` | 2 | 1.0 | 1.9 | 0.2 % |
| 11 | `Matrix4.multiplyMatrices` | 3 | 0.60 | 1.7 | 0.2 % |
| 12 | `Matrix4.invert` | 2 | 0.87 | 1.6 | 0.2 % |

(blend + its getX/Y/Z = 330 us corrected vs 266 us isolated: the fine mode
overstates `blend` by a quarter; the isolated figure is the one to use.)

Load: `GLTFLoader.parse` of the 182 KB GLB 0.58 ms (mac): `GLTFParser._invokeOne`,
`getDependency`, `loadAccessor`, `computeBounds`, `addMorphTargets`: all
under 0.2 ms each, nothing to do.

### hemisphere (`hemisphere/page/index.ts`) — the other

Per frame: `mixer.update(dt)` (flamingo: one track, 14 morph weights; 1.6 us)
then `render`: a 13-node scene (the scene, two lights and their helpers, ground, sky,
flamingo and the rest of the node count): 13 `updateMatrixWorld` calls (13 `multiplyMatrices`, 15
`compose`), 11 `traverseVisible` visits, the directional light's shadow
(`LightShadow.updateMatrices` -> `_updateMatrix`, `Frustum.setFromProjectionMatrix`,
2 `invert`, `lookAt`), 6 `_versions` / `_mapsWarned`, and the flamingo is
**morphed and flat** again, so resent every frame: `_mesh` -> `blend`
(337 vertices, 2 non-zero targets) and unshare of 1,626 indices. The other 5
meshes (sky sphere, ground, helpers) are not rebuilt (their ids and versions
are stable). `_write`: a 72,968-byte batch.

Stage split, coarse (mac), 541 us a frame: `_mesh` 479 us (89 %),
`traverseVisible` 27 (5 %), `updateMatrixWorld` 13 (2.4 %), `_write` 11.7
(2.2 %), `render` self 6.2, `AnimationMixer.update` 3.7.

Inside `_mesh` (isolated, mac / cachyos / ae-x64 us): flat unshare copy
213 / 458 / 869; face normals 142 / 362 / 682; `blend` 115 / 292 / 460
(`.array`-reading variant 61 / 147 / 230).

Fine-mode table (scaled to 541 us):

| rank | function | calls/frame | self us/call | us/frame | share |
|--|--|--:|--:|--:|--:|
| 1 | `AeRenderer._mesh` self (flat loops) | 1 | 362 | 334 | 62 % |
| 2 | `blend` self | 1 | 94 | 87 | 16 % |
| 3-5 | `BufferAttribute.getX/Y/Z` | 668 each | 0.027 | 17 each | 9 % together |
| 6 | `Object3D.traverseVisible` | 11 | 1.1 | 11.2 | 2.1 % |
| 7 | `AeRenderer._write` | 1 | 10.3 | 9.5 | 1.8 % |
| 8 | `Matrix4.multiplyMatrices` | 13 | 0.60 | 7.2 | 1.3 % |
| 9 | `Matrix4.compose` | 15 | 0.34 | 4.7 | 0.9 % |
| 10 | `AeRenderer.render` self | 1 | 3.4 | 3.1 | 0.6 % |
| 11 | `Object3D.updateMatrixWorld` | 13 | 0.24 | 2.9 | 0.5 % |
| 12 | `Matrix4.decompose` | 3 | 0.87 | 2.4 | 0.4 % |

Load: `GLTFLoader.parse` of the 77 KB GLB 0.59 ms; first frame 0.62 ms (the
other five meshes' geometry sent once; `_write` 31 us).

### spotlight (`spotlight/page/index.ts`)

Per frame: `place(t)` moves the spot light and calls `SpotLightHelper.update`
(`updateWorldMatrix`, `lookAt`, `Matrix4.lookAt`, `Euler`), `render`: 10-node
scene (hemisphere light, spot light with map + shadow, the hidden helpers,
floor, Lucy, and their children): 14 `multiplyMatrices`, 20 `compose`, 4 `invert`, 3 `decompose`,
13 `Matrix4.copy`, `SpotLightShadow.updateMatrices` (`lookAt`, `Frustum`),
`_map` x3 (`texture.updateMatrix`), `_write` of an 848-byte batch.
**Lucy (50,002 vertices, 100,000 triangles) is sent once** (first frame:
`_write` 1.6 ms on mac, a native `f.set` of 3.3 MB; not JS) and never
rebuilt: she does not morph and the material is not flat.

Pure frame 49 us (mac). Scaled fine table (sum overstated 1.26x, so shares
only; per-call figures are upper bounds):

| rank | function | calls/frame | self us/call | us/frame | share |
|--|--|--:|--:|--:|--:|
| 1 | `Matrix4.multiplyMatrices` | 14 | 0.50 (isolated) | 6.1 | 12 % |
| 2 | `Matrix4.compose` | 20 | 0.22 (isolated) | 4.5 | 9 % |
| 3 | `AeRenderer._write` | 1 | 5.0 | 3.9 | 8 % |
| 4 | `Object3D.traverseVisible` | 7 | 0.69 | 3.8 | 8 % |
| 5 | `Matrix4.invert` | 4 | 0.64 | 2.1 | 4.4 % |
| 6 | `Object3D.updateMatrixWorld` | 10 | 0.26 | 2.0 | 4.1 % |
| 7 | `Matrix4.decompose` | 3 | 0.82 | 1.8 | 3.7 % |
| 8 | `Object3D.updateWorldMatrix` | 8 | 0.29 | 1.8 | 3.7 % |
| 9 | `Matrix4.copy` | 12.9 | 0.13 | 1.5 | 3.1 % |
| 10 | `AeRenderer.render` self | 1 | 1.8 | 1.4 | 2.8 % |
| 11 | `Quaternion.setFromRotationMatrix` | 6 | 0.13-0.28 | 1.3 | 2.7 % |
| 12 | `Object3D.updateMatrix` | 15 | 0.11 | 1.3 | 2.6 % |

Categories: Matrix4/Quaternion/Vector3/Euler 60 %, Object3D/camera/shadow
matrix updates 18 %, AeRenderer render/_write 14 %, walk 8 %.

**Load (the Lucy worker, `ply-worker.js`'s `onmessage`)**, unwrapped coarse
timing, 364 ms (mac; 871 ms N100; 1544 ms ae-x64):

| stage | calls | ms (mac) | share |
|--|--:|--:|--:|
| `BufferGeometry.computeVertexNormals` | 1 | 167 | 46 % |
| `PLYLoader.parse` (self; `incl` 122) | 1 | 93 | 26 % |
| `BufferGeometry.computeBoundingSphere` | 3 | 85-89 (29 each) | 24 % |
| `BufferGeometry.scale` (`applyMatrix4` over 50,002 vertices) | 1 | 17.6 | 5 % |

Fine-mode leaf counts for the same load (instrumented, so the times are
inflated 6x; counts are exact): `Vector3.fromBufferAttribute` 1,000,016,
`BufferAttribute.getX` 1,300,016, `getY`/`getZ` 1,000,016 each, `setXYZ`
400,004, `Box3.expandByPoint` 150,006, `Vector3.add` 300,000, `crossVectors`
100,000, `distanceToSquared` 150,006 (isolated: fromBufferAttribute 0.18 us,
getX 0.04, setXYZ 0.10, expandByPoint 0.21). `PLYLoader.parse` is a generic
per-element reader (closures `setPropertyBinaryReaders` / `binaryReadElement`
returning `[element, size]` arrays, `handleElement` pushing into
descriptors): not a loop over numbers as written. In sae this runs in a
worker, so it does not stall frames; it is time until the first picture.

## Ranked route candidates (all five demos)

Route dispatch costs 20 ns empty; `multiplyMatrices` routed measured 79 ns
against 492 ns interpreted (docs/route-abi.md), so a route removes roughly
85 % of a *pure numeric* function's time when its inputs are fast Arrays,
and more per call where it loops over thousands of elements. Estimates below
are mine (labelled E), shares are measured mac shares.

The current ABI (route-abi.md) has Arrays of numbers, numbers and own number
properties; **typed arrays (`f32xN`, `f64arr`) are not there yet**, and
candidates 1 to 5 need them. 6 to 8 fit today.

| # | candidate | file : function | measured share | E: removed | fit |
|--|--|--|--|--|--|
| 1 | **Flat-shading unshare + face normals** | `src/renderers/sae/AeRenderer.js` : the `if ( flat )` block of `_mesh` (extract as `unshareFlat(position, uv, colour, index) -> p, t, c, f`) | horse 68 % of frame (643 us of 951), hemisphere 66 % (355 of 541); 0 % elsewhere | 85-90 % of that: ~58-61 % of both frames. mac: -0.58 ms horse, -0.32 ms hemisphere (N100 -1.4 / -0.8 ms; ae-x64 -2.5 / -1.4 ms) | Float32Array position/uv/colour in, Uint16/32 index, four new Float32Array out: pure arithmetic and `Math.hypot`. Hard: the closure `at(i)`, 4 allocations (route needs a caller-supplied output, ideally the batch buffer), colour optional, index null branch, Uint16 vs Uint32 polymorphism (a route per type, or normalise first). A JS-only alternative: cache the index-expanded uv and colour (they never change), recompute only positions and normals: ~-40 % of the loop, no route |
| 2 | **`blend`** (morph weights over targets) | `AeRenderer.js` : `blend` (top-level function) | horse 28 % (266 us), hemisphere 21 % (115 us); includes the 11 % / 9 % of `getX/Y/Z` calls | 85-90 %: ~25 % horse, ~19 % hemisphere (E) | inputs: influences (plain Array of numbers: fits today), base Float32Array, `targets[t]` BufferAttributes reading `.array` (Float32Array, itemSize 3, not normalized, not interleaved: checkable), `relative` boolean, `count`; output Float32Array. Needs typed array kinds and "array of objects each with an own typed-array `.array`". Hard: it calls `target.getX(i)`: a route must assume the stock `BufferAttribute.getX` (reads `this.array[i*itemSize]`, honours `normalized`): fall back for any other class. Rewriting it to read `.array` is 2x in pure JS (266 -> 142 us) |
| 1+2 fused | **morph blend -> unshare -> normals in one route that writes the batch buffer** | `_mesh` + part of `_write` | horse 96 %, hemisphere 89 % of the frame (`_mesh`) | ~85 % of both frames (E): horse 0.95 -> ~0.15 ms, hemisphere 0.54 -> ~0.09 ms (mac). Avoids the intermediate arrays and `f.set` of 130 KB | the best single route in these demos, and it is a function of ours |
| 3 | **`BufferGeometry.computeVertexNormals`** | `src/core/BufferGeometry.js` : `computeVertexNormals` | load, spotlight: 46 % of a 364 ms worker (167 ms; N100 ~400, ae-x64 ~710) | ~95 % (E): -158 ms mac. Also runs for any indexed geometry a page builds without normals | position Float32Array (+ optional index) in, normal Float32Array out: a 3-vertex gather, cross product, scatter-add, normalize. Hard: it goes through `Vector3.fromBufferAttribute`, `getX`, `setXYZ`, so a route must check stock `BufferAttribute`, `itemSize 3`, not interleaved or normalized, no `drawRange`/groups assumptions; it replaces an existing normal attribute only when the count differs |
| 4 | **`BufferGeometry.computeBoundingSphere`** (+ `Box3.setFromBufferAttribute`) | `BufferGeometry.js` : `computeBoundingSphere` | load, spotlight: 24 % (29 ms x 3 calls; two of the three are repeats: `scale` and the worker's explicit call) | ~90 % (E): -76 ms | position typed array in, 4 numbers out (centre, radius). Hard: it writes `this.boundingSphere` (an object: do it in a JS shell), NaN handling prints an error through `console.error`, `morphTargetsRelative` adds morph positions (decline) |
| 5 | **PLYLoader binary vertex/face reader** | `examples/jsm/loaders/PLYLoader.js` : `parseBinary` | load, spotlight: 26 % (93 ms) | E: ~90 % for the common fixed-width layout | pure over an ArrayBuffer and a parsed header; but as written it is closures per property and a generic `[value, size]` result: needs a specialised fixed-layout fast path (float x,y,z,...; `uchar` list of 3 ints), declining otherwise. The biggest rewrite for 26 % of a load that is off the frame thread |
| 6 | **`Matrix4.multiplyMatrices`** | `src/math/Matrix4.js` | spotlight 12 % (14 a frame), hemisphere 1.3 % (13), horse 0.2 %, cube/crate 6 % | route-abi.md: 492 -> 79 ns; ~0.42 us a call: spotlight -5.9 us (-12 % of a 49 us frame), hemisphere -5.5 us (-1 %), cube -0.4 us (-5 %) (E) | perfect fit (already route 0) |
| 7 | **`Matrix4.compose`, `invert`, `copy`** (and `Object3D.updateMatrix` as the bigger route: compose from `position`, `quaternion._x.._w`, `scale` own properties into `matrix.elements`) | `Matrix4.js`; `src/core/Object3D.js` : `updateMatrix` | spotlight: compose 20 a frame 9 %, invert 4 % , copy 3 %; hemisphere compose 0.9 %, invert 0.4 % | ~0.15 us a call for compose (0.22 -> ~0.08), ~0.5 for `invert` (0.64): spotlight ~-8 us (-16 % of its frame, E) | `compose` reads `quaternion._x` (own data property) and `scale.x`: fits; `invert` has a singular branch (zeros the matrix: decline instead); `updateMatrix` also sets `matrixWorldNeedsUpdate = true` (a boolean: outside the vocabulary; keep it in the JS shell) |
| 8 | **`BufferAttribute.applyMatrix4` / `BufferGeometry.scale`** | `src/core/BufferAttribute.js` : `applyMatrix4` | load, spotlight: 5 % (17.6 ms, 50,002 `applyMatrix4` + `setXYZ`) | ~90 % (E): -16 ms | a typed array, in place, with 16 numbers: fits once typed arrays exist; falls back on interleaved / normalized |

What is deliberately not on the list:

- `BufferAttribute.getX/getY/getZ` / `Vector3.fromBufferAttribute`: 0.04 to 0.18
  us a call; at 20 ns of dispatch plus reading `this.array` and `itemSize` a
  route does not beat them. They are hot only because of `blend` and
  `computeVertexNormals`; a route on those two removes them.
- `Object3D.traverseVisible` (11 visits, 2 % of hemisphere): takes and calls
  a callback; `AeRenderer._write` (7 to 12 us, 1 to 2 %): reads some 60 object
  properties and writes mixed ints and floats into one buffer; `AeRenderer.render`
  (the walk and its closure); `AnimationMixer.update` and the
  `LinearInterpolant`/`PropertyMixer` path (3.6 us, 0.4 % in horse: one
  track; a skinned or many-track model would change this, none of these
  five has one); `Quaternion.setFromRotationMatrix`, `Matrix4.decompose`,
  `Euler.setFromRotationMatrix` (call `_onChangeCallback`, which runs JS).
- `GLTFLoader.parse`: 0.6 ms for both GLBs, no function over 0.2 ms.

## If only one thing is done

Extract `blend` and the flat-shade unshare from `AeRenderer._mesh` into
top-level functions that take typed arrays and return typed arrays (or
write into the batch), then give the route ABI typed-array kinds. That is
candidates 1 and 2 (about 85 % of the two demos that cost anything), and the
same route kinds (typed array in, typed array out) carry 3, 4 and 8 for the
load. Candidates 6 and 7 need nothing new but move spotlight's 49 us frame
by 10 to 20 us, which no one will see; they matter only as the proof of the
mechanism.

## Reproduce

`five-demos-harness/` next to this file: `harness.js` (profiler, polyfills),
`scenes.js` (the five demos' init and frame), `driver.js` (load, first frame,
warm-up, 300 pure, 300 profiled frames), `micro.js` (isolated costs),
`build.mjs` (`node build.mjs <demo> fine|coarse|micro [host]` assembles a script from
`sae-port/<demo>/dist/three-sae.js`), `profjs.ae` (saejs + `__now`), `show.mjs`,
`tables.mjs`. Run: `ae build profjs.ae -o profjs; SAE_TIME_LIMIT=600000
SAE_PAGE_MEM=1073741824 ./profjs out/prof_horse_fine.js`. Raw outputs are in
`/Volumes/Mini3/claude-scratch/accel-profile/out/` (`*.fine.txt`, `*.coarse*.txt`,
`micro.*.txt`); the lab copies are in `~/aether-lab/agents/accel-profile` on
cachyos and ae-x64.
