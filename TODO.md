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

### `numarr` copies

Up to 256 doubles a call (CRC's table, a few 4x4 matrices) now come from a
buffer on the dispatcher's stack, so nested calls never share one; only
bigger arrays are still `malloc`ed, every call.

- For a per-runtime buffer for those too. Against: scratch shared across
  calls must never be reachable by two kernels at once (nested calls
  through the fallback), and arrays that size are big pieces of work
  already.

### Page code: when the loop is the cost

three's webgl_instancing_dynamic (harness/instancing.js) goes from about
44 ms a frame to about 15 ms on the Mac with its library functions routed
(decompose, getMatrixAt, setMatrixAt, setColorAt, Color.set, Euler's
setFromQuaternion, computeBoundingSphere). Node takes 1.05 ms. What is
left is the page's own loop: ten calls an instance, 10,000 instances, and
each call costs 50 to 150 ns in the interpreter even when all it does is
hand over to a kernel (docs/profiles/instancing-dynamic.md). Only a route
for the loop itself closes that: one kernel for 10,000 instances would be
well under a millisecond.

The loop is page code: sae-port's `instancing` page, TypeScript that sae
lowers when the page loads, after any build. So build-time marking cannot
reach it (see "Are TypeScript sources covered?" above).

- **The page moves its loop into a module of the package.** The loop
  becomes a function in thrae.js's own source (beside AeRenderer), its
  free variables (the mesh, the dummy, the seeds and base colours, the
  palette, the tween's t) passed in, and thrae.js carries its route in
  `sae-port/accel`, as it does AeRenderer's. For: the machinery exists; the
  page stays readable; the route is reviewed with the package. Against:
  every such page is restructured by hand, and the function is the demo's,
  not three's.
- **sae marks lowered page code when it loads.** For: no restructuring.
  Against: sae needs the hashing and marking at load time (acorn's work,
  in the page host), a route's identity then depends on the lowerer's
  version, and it is code transformed at run time, which the design keeps
  out.

Either way the kernel needs what the vocabulary does not have yet:

- **A closure's identity.** Object3D's quaternion callback is a closure
  made per object (`onQuaternionChange`), so `same` against one reference
  cannot hold. A check that a closure is an instance of a known function
  (the same function bytecode) and that it captured this object's own
  rotation, or the kernel declines for any object whose callback is not
  provably Object3D's.
- **Writing many objects' properties.** The loop leaves the dummy's
  position, quaternion, rotation, scale and matrix, and the colour, as the
  last instance's: the shell would store those twenty-odd values once,
  after the kernel, as the Euler and decompose shells do now.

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

`JS_GetFastArray` and `JS_GetTypedArrayData` in aether's contrib.quickjs
(runtime/engine is the stand-in), and a raw host function, so the
dispatcher stops reading contrib.quickjs's private struct.

- For: the dispatcher cannot ship on a private struct. Against: a patch to
  quickjs-ng carried in aether until (if) quickjs-ng takes it.

### `__ae_route` and `__ae_kernel` in sae

With a routes-off switch for conformance runs.

- For: nothing here helps a user until it is. Against: native code in sae's
  process that page containment does not cover; the io facade and the
  build's checks are the answer, and they should be reviewed by sae's
  owners first.

### thrae.js's routes

AeRenderer's refactor into routable functions and its `sae-port/accel`
packs are on thrae.js's `sae-port` (2026-11-30, two commits). What is left
is sae running them: they need `__ae_route`/`__ae_kernel` in sae (above).

- For: the horse's frame within 1.15x of V8, every batch byte-identical.
  Against: nothing to decide here until sae has the dispatcher.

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
