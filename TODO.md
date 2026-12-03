<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# TODO

Open questions and known gaps. Nothing here is decided: each item says what
is known, and the case for and against doing it (or for each way of doing
it), so it can be weighed before anyone commits to it.

## Coverage

### Are TypeScript sources covered?

sae pages are written in a TypeScript dialect, lowered to JavaScript
in-process (sae's `lower/`), and npm packages increasingly ship TypeScript
beside, or instead of, their JavaScript. Everything here hashes and marks
JavaScript, parsed by acorn. Open: is a function's identity its TypeScript
or the JavaScript it lowers to? Does marking happen before or after
lowering, and does the marked call survive lowering as it survives bundling
and minifying? For a package whose published JavaScript is a compiler's
output of its TypeScript, hash the shipped JavaScript (what runs)?

- **Hash the lowered JavaScript.** For: one parser, one hash, and it is what
  actually runs; two TypeScript spellings that lower alike share a route.
  Against: the hash then depends on the lowerer's version, and a lowerer
  change silently stops routes applying.
- **Hash the TypeScript.** For: identity matches what authors write and
  review. Against: a second parser (a TypeScript one) in the build, and
  types that change nothing at run time would split hashes.
- **Mark after lowering, in the build.** For: the marker stays JavaScript-
  only. Against: for sae pages, lowering happens in sae at load time, after
  any build, so pages could not be marked at all.

### The hash across modules

An imported name counts as its module path and exported name, not the
imported module's content: a change in another module of the package is
not seen (docs/design.md, "What the hash covers").

- For closing it: a route cannot survive a change in a helper it depends on
  in another module. Against: hashing across modules means resolving
  imports the way the bundler will (exports maps, conditions), which is
  much of a bundler's work; meanwhile the differential tests stand guard.

### A reference from another module

A shell route's `ref` lines are evaluated at the end of its own module, so
they can name only what that module has in scope. Box3.setFromBufferAttribute
(the loop of three's computeBoundingBox: 34 ms a 100,000-vertex mesh on
the Mac) calls the attribute's getX, getY and getZ, but Box3.js does not
import BufferAttribute, so a route there has no original to `same` them
against. computeBoundingSphere carries that loop itself, from
BufferGeometry's module, which imports both (docs/profiles/three-demos.md).

- **The build injects an import** for a ref naming another module of the
  package (`ref src/core/BufferAttribute.js BufferAttribute.prototype.getX`).
  For: any method of the package can be checked from anywhere. Against:
  marking adds an import edge the module did not have (an import cycle in
  some packages), and bundlers must keep it.
- **Check by content, not identity**: a kernel's `same` compared with a
  function whose source hashes as the covered one. For: no reference
  needed. Against: a hash at run time (Function.prototype.toString, which
  a page can patch), and two functions with the same text are not the same
  closure.

### Constructors

The marker cannot take a constructor (docs/design.md, "What can be
marked"). PlaneGeometry's is now most of the terrain example's geometry
(10 ms of its 73 ms routed start-up on the Mac, 100 ms of 283 on an N100):
its loops push vertices onto plain Arrays, then hand them to
Float32BufferAttribute.

- For: geometry constructors (Plane, Box, Sphere, Torus...) are where
  start-up time goes once the transforms are routed. Against: a shell in a
  constructor must keep `super()` and field initialisers in their places,
  and the loop's results are Arrays the kernel would build (numarr:w of a
  growing Array is not a thing yet).

### One function, one hash, one pack

A pack names one hash. three's computeBoundingSphere changed between r187
and upstream's dev only in its morph-target branch (a scratch vector
became _min and _max), outside anything the route touches, yet the
pack (made for dev, which thrae.js runs) cannot serve r187 too: a second
release needs its own shell (the body differs) and so its own pack.

- **A directory per hash** (`computeBoundingSphere/r187/`,
  `.../dev-6c4e631a1f/`). For: each release's shell reviewed as it is.
  Against: near-identical shells and tests to keep in step.
- **Templates without shells** (below) would make this moot for loops.

### Templates: enclosing scopes

`accel loops` keeps a name declared in an enclosing function (not the
loop's own, not module level) as a literal, as if it were a global: it
should be a slot. Seen on minified bundles.

- For fixing it: templates then match loops inside closures, common in
  bundled and modern code. Against: none worth the name; it is a bug.

### Templates: variants

Independent copies of one loop differ harmlessly (an XOR's operands
swapped, `n < buf.length` for `i < end`, `let` for `var`): one kernel,
several template hashes, a slot mapping each.

- For: real-world copies (buffer-crc32's, pngjs's) would share a kernel
  that exists already. Against: each variant is another shape to review
  and test, and a mapping that is wrong is a quiet way to get wrong
  answers.
- **Or normalise instead** (sort commutative operands where one side is a
  plain local, `let`/`var` in a loop head). For: no variant lists. Against:
  normalisation rules are subtle, and every one must be shown not to change
  what is observable.

### Templates without shells

`computeVertexNormals`' loops as templates, so r182 and r184 (same loops,
function changed outside them) get the kernels. Needs method-identity
checks the build resolves from the site's module (by content hash),
property write-backs (`_vector.x`), and liveness per site.

- For: no copied package text in this repository (the GPL point), and a
  release that changes a function outside its loops costs nothing.
  Against: templates stop being purely structural and depend on module
  identity; three mechanisms to build before the first win.

### Workers

Lucy's normals are computed in a worker: every runtime needs its routes
installed. Nothing has been run in a worker runtime.

- For: loads (parsers, normals, bounding spheres) often run in workers, so
  that is where much of the gain is. Against: sae's worker runtimes are
  set up by sae; this is integration work in sae, not here.

### Real lockfiles and package layouts

`deps.txt` is hand-written. Reading `package-lock.json` or pnpm's lockfile,
and deciding which file of a dual CJS/ESM package with an `exports` map is
the one the app bundles, are still to do.

- For: a team cannot use this without it. Against: lockfile formats and
  `exports` resolution change; doing it right means following a bundler's
  resolution exactly, or asking the bundler (a plugin) instead.
- **Or a bundler plugin** (esbuild's `onLoad`) marks modules as the bundler
  resolves them. For: no resolution of our own, the right file by
  construction. Against: one plugin per bundler.

### Marked modules, no bundle

`accel build` marks the package's source and then bundles. A corporate
pipeline may serve modules unbundled from its own origin (sae's README,
"Where sae fits": not bundling costs less where the pipeline is the
organisation's own), and sae's module loader fetches each import on its
own. That needs `accel build` to write the marked modules themselves, one
per source module, with each module carrying the route table's key (sae's
docs/accelerator-routes.md, decision condition 1).

- For: the corporate setting is one of the two sae is for; matching is
  already per module (the hash is of the unbundled source). Against: a
  second output to test beside the bundle, and the key check moves from
  one bundle to every marked module.

### Bundlers beyond esbuild

Marking was shown to survive esbuild's bundling and minifying only.

- For checking rollup, webpack and terser: the claim "any bundler" is in
  the design. Against: little; it is a test matrix to keep.

### Source maps

Marking adds a line at the top of each module and moves function bodies,
so a package's own source maps and stack-trace line numbers shift.

- **Emit a source map for the marking.** For: stack traces and debuggers
  stay right. Against: chaining maps through marking, then bundling, is
  fiddly, and bundlers differ in how they consume input maps.
- **Keep line numbers instead** (the prelude on the module's first line,
  fallbacks at the end). For: cheap. Against: columns still move, and
  shells change bodies.

## Safety

### A kernel that never returns

No time budget for kernels yet.

- For: a looping kernel hangs the page and sae's interrupt cannot reach
  native code. Against: polling a deadline inside kernels costs time in
  every loop; the scan and review should catch unbounded loops, but cannot
  prove termination.

### Fuzzing the facade and the dispatcher

`accel_io.h` and `accel_route.c` are the trusted C everything rests on, so
far held only to hand-written adversarial cases. Fuzz them under ASan and
UBSan (random specs, arrays, lengths, types, aliasing).

- For: a bug there is a bug in every kernel's protection. Against: a fuzz
  harness to build and keep running; findings may need quickjs-ng
  internals to explain.

### Each contrib.quickjs upgrade

The dispatcher relies on quickjs-ng internals: fast-array semantics, which
errors are uncatchable, typed-array storage. Every engine bump should rerun
the adversarial tests.

- For: an engine change could make a check unsound with nothing failing
  loudly. Against: little; it is a CI step, once the code lives where the
  engine is bumped.

### Signing

Commits, selections and store entries are unsigned.

- For: a store, or a team's selection, can be trusted only as far as who
  wrote it can be checked. Against: key management, and reproducible builds
  already let any store be checked by rebuilding.

### `reuse lint`

The REUSE tool has not been run: not installed here, and installing it is
a download. `tools/check_spdx.py` checks the same rule.

- For: the standard checker, and it knows edge cases ours does not.
  Against: one more tool to install in CI; ours already covers the rule.

## Workflow

### The LLM drafting loop

The design says an LLM drafts `aot.ae` and the harness judges it; every
route so far was written by hand.

- For: whether this scales rests on it; a trial shows what the LLM gets
  wrong and whether the harness catches it. Against: needs care to keep the
  harness the judge (an LLM-written test proves little about an LLM-written
  kernel), and costs model time per route.

### sae's profiler mode

Finding hot paths, by package identity, is step 1 of the workflow, and it
does not exist: the five-demos harness was an ad hoc stand-in.

- For: teams cannot find what to accelerate without it, and it is useful
  without accelerators too. Against: sampling profilers in an interpreter
  cost overhead, and wrapping functions (what the stand-in did) distorts
  small ones.

### The selection file

A team's curated, pinned list of routes is not implemented: `accel build`
applies every manifest it is given.

- For: the design's review point; an app takes only what someone chose.
  Against: one more file to keep current; "every route that applies" is a
  simpler default for a first adopter.

### Scan speed at app scale

`accel build` took about 7 s for three packages; a real `node_modules` has
thousands of files. Cache hashes by file content.

- For: a build step people will wait on every time. Against: a cache to
  invalidate correctly (acorn's version and the hash rules are part of the
  key).

## Performance

### Small routes' entry cost

`multiplyMatrices` costs about 73 ns a call against V8's 9: mostly the
crossing (an interpreted call to the stub, the dispatcher, three property
lookups).

- **A cheaper entry** (fewer checks for routes whose spec is all fast
  Arrays, caching a shape per call site). For: small hot methods become
  worth routing. Against: complexity in the trusted dispatcher.
- **"Route big pieces of work" as the rule.** For: true already (CRC, Lucy,
  the horse), and nothing to build. Against: leaves `updateMatrixWorld`-style
  wins (many small calls) on the table.

Measured on three's webgl_interactive_cubes (2026-12-03, 2,000 meshes a
frame, Mac): a route's checks are now what decides whether a per-object
library route pays.

- `Mesh.raycast`'s bounding sphere kernel (31 checks: 14 methods the
  originals, 12 numbers, a matrix copied, Math) does about 1.2 us of
  interpreted work for 0.5 us: the picking went from 2.3 to 1.2 ms. Taken.
- `Object3D.updateMatrixWorld` as a shell (compose and multiplyMatrices in
  one kernel: 3 enums, 3 methods, 1 writable, 10 numbers, 3 matrices
  copied, 32 doubles stored back) was no quicker than the body with
  `compose` and `multiplyMatrices` as plain routes (0.76 against 0.73 ms
  for 2,000). Not kept.
- `Frustum.intersectsObject` as a shell (52 checks: six planes, each its
  `distanceToPoint` and `normal.dot` the originals and its four numbers)
  was slower than the JavaScript (the culling 0.2 ms more). Not kept.

Both are kept in this TODO, not the packs. The next step for a frame of
many objects is one call for all of them, not one each: a kernel over
`scene.children` reading each element's fields (`objarr:w` does that for
small records, and sae's dispatcher does not have it yet) and proving each
element's methods once per shape rather than once per object.

### `numarr` copies

Up to 256 doubles a call (CRC's table, a few 4x4 matrices) now come from a
buffer on the dispatcher's stack, so nested calls never share one; only
bigger arrays are still `malloc`ed, every call.

- For a per-runtime buffer for those too. Against: scratch shared across
  calls must never be reachable by two kernels at once (nested calls
  through the fallback), and arrays that size are big pieces of work
  already.

### Page code: when the loop is the cost

Done for three's webgl_instancing_dynamic (2026-12-01): the loop is a
function of thrae.js's (`sae-port/instancing/instances.js`,
`moveInstances`), the page calls it, and thrae.js's `sae-port/accel` routes
it whole. The frame went from 15 ms with the library functions routed to
0.49 ms on the Mac, Node's V8 1.11 ms (README; docs/design.md, "A loop of
library calls: routed whole", has the choice and the checks it needed:
`closure`, `writable`, `global`, `absent`, index steps, `covers`).

Left open:

- **Pages that cannot move their loop into a package.** sae marking page
  code when it loads stays the other way (TypeScript sources, above), with
  its costs.
- **The transcription is long.** The loop's kernel is three's InstancedMesh,
  Matrix4, Quaternion, Euler, Color and ColorManagement methods, written out
  again (`covers` keeps them honest). A second such page would share most of
  it. Kernels cannot import one another yet (the seal allows only `io` and
  `std.math`); a reviewed library of three's math for kernels would be the
  next step if more come.
- **A global `let Math`.** `global` checks it; no test makes one (a page's
  own script would have to declare it, and every test here is one script).

## Platforms

### Windows, FreeBSD, Linux on arm64

Only macOS arm64 and Linux x86_64 have been run.

- For: sae targets Windows and FreeBSD; arm64 Linux is common. Against:
  lab time (win11 is often stopped); the C is portable, but the engine's
  internals and the linker differ by platform.

## Binaries

### Linking units side by side

Needs Aether's `--emit=obj --export` scoping (aether-lang-dev/aether#3913,
open).
Then: a route table that links prebuilt units instead of compiling every
kernel.

- For: binaries from a store, compiled once per key. Against: until a
  store exists, compiling all kernels through one route table works.

### Two Macs, one toolchain

Untested: Apple's toolchain cannot be copied as zig's can.

- **Build Mac units with zig.** For: shown to reproduce across machines on
  Linux. Against: zig's Mac target lags Apple's SDKs, and App Store builds
  want Apple's toolchain.

### Normalising the key's `cc` and `target`

Taken verbatim today (macOS's minor version is in `target`).

- For: fewer rebuilds. Against: a normalisation that is wrong hands out a
  wrong binary; only after measuring which parts never change the bytes.

## Getting into sae

### The engine change upstream

Released in Aether 0.964.0 (2026-12-03: runtime/engine/build-engine.sh now
takes the readers from contrib.quickjs there, and appends fast-array.c only
to an older one; the AeQjsHead stand-in in runtime/accel_route.c is still
to go). Was: aether PR #3970 (2026-12-02) gives contrib.quickjs raw host
functions (`quickjs.raw_function`, with data and a finalizer;
`quickjs.context`) and, in `aether_quickjs.h`, `JS_GetFastArray`,
`JS_GetTypedArrayData` and the shape, closure and global-lexical readers
runtime/engine/fast-array.c holds here. When it is released,
runtime/engine and runtime/accel_route.c's AeQjsHead stand-in can go
(sae's accel/accel_route.c already uses it).

- For: the dispatcher cannot ship on a private struct. Against: a patch to
  quickjs-ng carried in aether until (if) quickjs-ng takes it.

### `__ae_route` and `__ae_kernel` in sae: built, OFF, for review

sae (2026-12-02): a build with `SAE_ACCEL_ROUTES=<accel build dir>` makes
`sae-accel`, with the dispatcher (accel/accel_route.c: this repository's,
on #3970's API, every unexpected input falling back), the two globals as
internal gate-spec entries, and the route table (tools/accel-table.sh) as
a unit of its own compiled -ffp-contract=off: a build of sae per
selection. `--no-accel-routes` is the conformance switch. A default build
compiles none of it (`when defined(SAE_ACCEL_ROUTES)`). Its review note is
sae's docs/accelerator-routes.md; thrae.js's sae-port/instancing/routes.sh
holds it to the JavaScript (adversarial calls, every batch byte-identical,
cachyos frame 259-303 ms vs 3.3-7.6 ms). Turning it on is Paul's and
Nic's decision.

- Open there: a key tying a marked bundle to its table (indices are not
  authenticated at run time), aeb's lack of a define (the -D rides on
  --with=), the in-page loop's 6.3 ms against the harness's 2 ms on cachyos.

### The hemisphere demo

Takes the horse's path; not measured.

- For: a second data point for the `_mesh` routes. Against: little.

## Housekeeping

### Real SITE records for pako and jszip

Beside the contrived examples, so `find` shows real pointers.

- For: the examples then show a real case too. Against: SITE files are not
  yet read by the build, so they are documentation until they are.

### A lawyer's read of the licensing policy

The README's Licensing section is the project's reading.

- For: before community packs for copyleft packages are accepted. Against:
  cost; templates (which copy nothing) sidestep most of it.
