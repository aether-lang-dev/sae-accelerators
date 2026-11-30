<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Prior art

None of the parts is new. As far as we know (no formal search yet), the
combination is.

- **HotSpot intrinsics** (and GraalVM's method substitutions, Android
  ART's intrinsics): a fixed list of methods, by class, name and
  signature, with hand-written fast versions swapped in. The closest
  ancestor, about 2000. Theirs are the platform's own methods; ours are
  third-party functions, found by content.
- **V8's builtins**: native versions of `Array.prototype.map` and the
  like, for the engine's own functions only.
- **Idiom recognition** in compilers (LLVM turning a copy loop into
  `memcpy`).
- **Python speedups modules** (simplejson, msgpack, aiohttp) and **mypyc**:
  a package's author ships a native version of its hot parts. Like an
  owner-carried pack (thrae.js).
- **DefinitelyTyped**: one curated repository adding something (types) to
  packages whose authors are not involved, one directory per package.
- **patch-package**: per-package, per-version changes to `node_modules`,
  kept in the app's repository.
- **Unison**: code named by the hash of its syntax tree and of what it
  depends on. Our function hash is the same idea.
- **CPython 3.11's specialising interpreter**: guarded fast paths with a
  fallback, no JIT.
- **Bun**: popular packages' functionality reimplemented natively, in the
  runtime.
- **LLM-written kernels held to a reference** (KernelBench, AlphaEvolve-
  style loops), and LLM translation with differential testing.
- **go-quickjs** (`docs/jit-design.md`) and **quickjs-jit** (Longbridge's
  rquickjs with Cranelift): JITs for QuickJS, read for their ideas on
  feedback, deoptimisation and copy-and-patch, and as the road not taken.

What we have not seen together: native replacements for third-party
functions, found by a Merkle content hash of their source, curated in a git
repository with deleted versions kept reachable, applied at build time
before bundling through explicit markers, guarded by an assumption
vocabulary the engine owns, written by LLMs and admitted by bit-exact
differential tests, for an embedded JavaScript engine with no JIT.
