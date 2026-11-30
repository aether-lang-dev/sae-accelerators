<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# The design

sae is not a web browser for the open web. It hosts apps rolled out in
controlled places, intranets first, whose JavaScript runs on QuickJS: no
JIT, and none wanted (iOS forbids one, a hardened macOS runtime fights
one, and sae's containment is easier to argue without writable code). So
the hot paths a team finds stay interpreted unless something else runs
them. This repository is that something: hand-picked functions, replaced
by Aether that the C compiler optimises, chosen when the app is built.

It is deliberately imperfect. Most of an app stays interpreted; a route
exists only where someone found a hot function and wrote one; a new
release of a package can change a function, and its route then simply
stops applying until someone catches up. Every one of those failures is
slower, never wrong.

## Where things live

- **sae** gets the mechanism only: `__ae_route`, the spec vocabulary, the
  counters, and one switch that turns every route off (for conformance
  runs). Here it lives in `runtime/`, until it moves into sae or
  contrib.quickjs.
- **This repository** holds routes for packages consumed as published,
  one directory per package, like DefinitelyTyped's `types/<package>`.
  One repository rather than one per package, so a change to the route ABI
  lands in every pack in one commit (no compatibility layers).
- **A package's owner** can carry its own routes, as a package ships its
  own `.d.ts`: thrae.js (three.js on sae) will. The build prefers the
  owner's; a pack here then retires.
- **A team** keeps routes for its own code, and its **selection** (which
  routes it takes, from where), in its own repository, reviewed like a
  lockfile.

## What names a package

Where its source canonically lives, as Go names modules:
`packs/github.com/mrdoob/three.js/`, `packs/gitlab.com/<group>/<project>/`,
and `packs/npmjs.com/package/<name>/` for a package published only to npm. The path is
the place's URL without the scheme (npm's own pages are
`npmjs.com/package/<name>`). An npm name is first-come in one flat
namespace, can change hands (event-stream, 2018), points at a source only
by its publisher's say-so (`repository`), and code never published has
none; a source location is unique and readable. Neither name is trusted:
the content hash decides whether a route applies. A pack's `meta.txt`
records the npm name beside it (`npm three`), so a lockfile matches either
way, and its `versions` list holds tags and npm versions alike
(`r187 0.187.0`). Under the package, a route's directory is the module's
path, file name included, then the function:
`src/math/Matrix4.js/multiplyMatrices/`. Those are not Aether import
paths, so the build copies each route's Aether under a generated name.

## What identifies a function

A content hash, not a version range.

- **The syntax tree, not the bytes or the bytecode.** acorn parses the
  module; positions and raw spellings are dropped and keys sorted, so
  formatting, comments and `0x10` versus `16` do not count and everything
  else does. Not bytecode: that changes whenever quickjs-ng's compiler
  does, which would void every route at each engine update.
- **A Merkle hash.** A function's hash covers its tree and the hashes of
  the module-level bindings it names, recursively: change a helper it
  calls, or a constant it reads, and its hash changes. Names are
  over-approximated (a name that is also a module binding counts even if a
  local shadows it): a hash may change more often than it must, never
  less. A binding that refers back to one being hashed (a method naming its
  own class) is cut at the cycle.
- **What the hash covers.** An imported name counts as its module path and
  exported name, not the imported module's content: a change in another
  module of the package is not seen yet. Closing that (hashing an import as
  the export's own hash, across the package) is the next step for the
  hash; until then a route's spec and its differential test are what hold
  it to its function. `tools/test_hash.sh` pins what changes a hash and
  what does not.
- **Where.** The manifest also names the package, the module path and the
  function (`Class.method`), so matching is a lookup, and the hash is the
  check. A route applies to every release in which its function is
  unchanged, with no work; a version list in the manifest only says where
  to look.

## Match, mark, then bundle

The build step (`accel build`, in time a stage of aeb):

1. **Resolve.** Read the app's packages (`name version root`, the
   lockfile's view) and the packs' manifests.
2. **Verify.** Hash the named function in the package's own, unbundled
   module. A mismatch is skipped and reported.
3. **Mark.** Rewrite each verified function into a stub,
   `return __ae_route(<index>, this, __ae_fallback_<index>, a, b);`, and
   move its body, unchanged, into `function __ae_fallback_<index>(a, b)`
   at the end of the module. The module gains one line at its top:
   `__ae_route` is sae's, or, anywhere else, a function that calls the
   fallback, so a marked package still runs in Node.
4. **Bundle and minify**, with anything, into the app's build cache. The
   route's index is a literal argument to an opaque call, so renaming,
   inlining, tree-shaking and minifying cannot lose it. Published minified
   files are never matched; the app minifies the marked source itself.
5. **Link** the route table the build wrote (`routes.ae`), built with the
   same selection as the bundle, so the two cannot disagree.

The build also writes `report.txt`: each route applied or skipped, and
why. That is the per-release list of routes to look at, made by the app's
own build.

What can be marked: a top-level function, or a method of a top-level
class; not async, not a generator, plain parameters, no `arguments`,
`super` or `new.target`. Constructors, getters and setters are out for
now. A marked function's `toString()` shows the stub.

## The engine's half: assumptions and fallback

A route's spec states what it reads and writes in a small vocabulary that
the dispatcher (`runtime/accel_route.c`) implements, so the checks are
written once, by the engine's side, and every route gets them:

- read only **own data properties** of non-proxy objects, so no getter,
  setter or proxy trap runs;
- read and write numbers only in **fast Arrays** (dense, every element an
  ordinary writable data property), so nothing a script defined runs and
  no store can fail;
- check **everything before the route runs**; on any failed check, or
  when the route declines, call the fallback with the same `this` and
  arguments.

So a script cannot observe that a route was tried. docs/route-abi.md has
the details and the engine change this needs.

Most hot functions mix plumbing (allocating, calling other methods) with a
numeric loop. For those a **shell route** keeps the function's own
JavaScript and hands only the loop to an Aether **kernel**, after checking,
unobservably, that every method the loop would call is still the original
(compared with references captured when the module loaded) and that the
data is the typed arrays the kernel expects. The loop as written stays in
the shell, for whenever a check fails. `computeVertexNormals` on Lucy went
from 163 ms to 0.46 ms this way.

Routes are compiled with `-ffp-contract=off`: JavaScript rounds every
multiply and every add, and a fused multiply-add rounds once.

## Templates: one kernel, many packages

The same lines turn up in unrelated packages: zlib's CRC-32 loop is in pako,
in jszip (which took it from pako), and in pako's and jszip's own prebuilt
bundles. Whole-function hashes miss most of those copies, since a single
`crc ^= -1` against `crc = crc ^ (-1)` makes two functions different. A
**template** is a loop with its names taken out: every name the code
declares (a parameter, a local, a module binding) becomes a slot, `v001`,
`v002`, ..., numbered by first appearance in the source, while a name it
does not declare (`Math`, `undefined`) stays, because it is part of what
the loop means. Loops whose templates hash alike do the same thing to
whatever their slots hold, so one Aether kernel serves them all.

- `templates/<hash12>/`: `orig.js` (the template's loop, the slots as
  names; it must hash to the directory's name), `meta.txt` (the slots'
  roles, the kernel's checks, and which slots the loop leaves values in),
  `aot.ae`, `test.js`, and `site/`, a site written for the test so
  every value the loop leaves is read back.
- **Discovery is automatic.** `accel build --templates templates` scans
  every module of every package the app has, hashes every loop, and wraps
  each match:
  `if (__ae_kernel(K, __ae_loop_out, i, pos, end, crc, t, buf)) { crc = __ae_loop_out[0]; i = __ae_loop_out[1]; } else <the loop>`.
  No pack is written for the package: one template finds its own sites.
- **A kernel implements the template, not a guess at its purpose.** The
  CRC-32 kernel does the loop's arithmetic (ToUint32, ToInt32, the table
  lookup) for any table, so CRC-32C's table, or a corrupt one, gives what
  the JavaScript gives. Recognising the IEEE table to use the CPU's CRC
  instructions would be a fast path behind a check.
- **The values a loop leaves** (`crc`, and `i`, a `var`) are written back
  by name. A site where such a name is `const`, an import, or a `let`
  declared inside the loop is skipped, and reported.
- **Calls are part of the template.** jszip's `crc32str` has the same loop
  with `str.charCodeAt(i)` for `buf[i]`: a different template (it would
  need a `same` check that `charCodeAt` is still the original).
- **Minified code is never matched.** A package's published `*.min.js`
  (pako's drops the loop's braces and writes `255&(x)` for `x & 0xFF`)
  is not what the app should consume: like bundling, minifying comes after
  marking, from the unminified source, into the app's build cache. The
  marked call survives it: esbuild's `--minify` turns the site into
  `if(p(5,o,c,m,u,b,g,y))b=o[0],c=o[1];else for(var c=m;...)`, the index
  and the write-backs intact, and the minified marked bundle gives the same
  319 identical lines and the same 6.6 ms. A package that ships only
  minified code is accelerated from its source repository, built by the
  team.

Measured: CRC-32 of 4 MB through pako's and jszip's own `crc32` on sae's
engine, 66.4 ms as published, 6.6 ms through the template (Node's V8:
8.1 ms), the result identical, at seven sites in the two packages.

## The repository is the registry

A git repository, not a package registry:

- HEAD holds the routes for the package versions in use. A route whose
  versions are gone is **deleted from HEAD**, as packages move on.
- `index/` is **append-only**: one small file per target hash naming the
  route, the commit that last had it and its path. A deleted route stays
  reachable through history (`git archive <commit>:<path>`), and a route's
  ID can be git's own tree ID of its directory, a content address for
  free (the prototype uses a SHA-256 of the spec and the route source).
- A team **pins a commit** with its selection, so pruning HEAD never
  breaks its build. Nothing is force-pushed or rewritten: history is the
  archive.
- An intranet **mirrors** it with `git clone --mirror`.

The client is written against two operations, `resolve(target hash)` and
`fetch(route id)`. Git is the first backend; a service can be the second
without changing a selection.

The build queries the repository; sae, at run time, only runs routes
linked into the app. sae never needs to reach this repository.

## Who writes routes

Mostly a frontier LLM, given the function and its dependencies, the
argument shapes recorded while profiling, the route ABI and a few existing
routes. For a new release, it gets the old function, the new one and the
old route. It drafts `aot.ae`, the spec and a test; the harness, not the
LLM, decides whether it is merged (docs/workflow.md). No JavaScript-to-
Aether compiler: a route is a reviewed translation, and the review is
small, pure code.

## Trust

A route is native code in sae's process, outside a page's containment, and
most will be drafted by an LLM. So none is trusted to be careful:

- **It never sees a pointer.** It reaches its arrays only through the io
  facade (docs/route-abi.md), the engine's own small piece of C, reviewed
  once, which checks every access against the arrays the dispatcher
  handed over. A wrong kernel can compute wrong numbers into those arrays;
  it cannot read or write anything else.
- **It can reach nothing else.** The build scans it (no imports but `io`
  and `std.math`, no externs, annotations, pointers or `std.mem`), seals
  every function it compiles (`seal except io, math, <its own names>`,
  enforced by the compiler), and compiles it capability-empty (no fs, net,
  os). A kernel is ordinary Aether; the build imposes the rest.
- **A broken contract is loud.** Reaching outside its arrays, or declining
  after writing, ends the JavaScript entry with an uncatchable error and
  disables the route; later calls run the JavaScript.

What this does not cover: a kernel that loops forever (a time budget for
kernels is not there yet), or one that is wrong in a way its tests miss
(the differential tests and review are what stand there).

## What this is not

- Not a JIT: no code is made at run time.
- Not shims: a shim changes what an API does or provides; a route may
  change nothing but speed.
- Not a fork of the package: the package is consumed as published, and the
  marking is mechanical, from the selection.
