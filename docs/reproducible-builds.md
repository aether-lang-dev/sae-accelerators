<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Reproducible builds

The same inputs give the same bytes: an `aot.ae` compiled anywhere, by
the same toolchain for the same target, gives an identical object. That is
what lets a store be checked instead of trusted, and lets two
organisations' stores (a parent's and a subsidiary's, each building its
own binaries from the public sources) compare what they built: the same
key (docs/binary-key.md) must mean the same object hash, and a mismatch
says one build farm is misconfigured or compromised.

Nothing compiled is committed to this repository. `aot.ae` is the source;
each machine, or each organisation's store, builds the binaries itself.

## The recipe

From the repository's root, for a pack or template directory `D`:

```sh
target/accel unit D U          # U: the unit (sealed copy, io/, unit.ae, EXPORTS, KEY)
tools/build_unit.sh U          # compiles U/unit.o; prints its SHA-256
```

What makes it reproducible, each one needed:

1. **The unit is self-contained and named by content.** `accel unit`
   copies the sealed kernel to `U/accel_routes/a_<h>.ae` and the facade to
   `U/io/`, and the compile runs inside `U`. The object records the
   source's relative path (`accel_routes/a_<h>.ae`), which is the same
   everywhere; no absolute path reaches the compiler.
2. **The sealed copy names its source by hash, not by path** (its first
   line), and the seal is a pure function of the `aot.ae` and the sealing
   rules' version.
3. **One canonical compile command**, the key's `flags`:
   `ae build --emit=obj --with=extern`, Aether's default `-O2`, and
   `AETHER_CFLAGS_EXTRA="-g0 -ffp-contract=off"` (`-ffp-contract=off` is
   also needed for exactness: docs/route-abi.md, "Numbers"). `--with=extern` admits only the io
   facade's C bindings: the kernel itself already passed the
   capability-empty compile against the facade's stub.
4. **A fixed environment**: `LC_ALL=C`, `TZ=UTC` (build_unit.sh sets both).
5. **No debug information: `-g0`.** Debug information records the build
   directory. Aether's native build has none by default, but `zig cc` (an
   `ae build --target` build) writes DWARF unless told not to: without
   `-g0`, the same unit built in two directories on one machine differed
   in every object. Never use `--quick` or `--profile` (they add `-g`).
6. **An object, not a linked binary.** A Mach-O or ELF object has no build
   ID or UUID and no timestamp; linking adds them, so a store keeps objects
   and each app links its own.
7. **The toolchain pinned**, and named in the key: the Aether release and
   the C compiler. The native C compiler is whatever the machine has, so two
   machines rarely share one; **`zig cc`** (set `ACCEL_TARGET`, an `ae build
   --target` triple: `build_unit.sh` then compiles with `--target`, and the
   key's `cc` is `zig <version>`, its `target` the triple) brings its own
   compiler and C headers in one self-contained directory, which every
   machine of a store can share exactly.

## Verified

`tools/test_repro.sh` builds every pack and template twice, in two
directories of different depth, with separate Aether caches, and compares
the objects byte for byte (2026-11-30):

| Machine | Toolchain | Result |
|---|---|---|
| Mac (Apple M6), macOS 27.3 | Aether 0.951.0, Apple clang 21.0.0 | all 5 identical, and a thrae.js pack |
| cachyos (Intel N100) | Aether 0.951.0, GCC 16.2.1 | all 5 identical |
| cachyos | Aether 0.951.0, zig 0.17.0 (`ACCEL_TARGET=x86_64-linux`) | all 5 identical (after `-g0`) |
| ae-x64 (Ubuntu 22.04 VM, Ryzen) | Aether 0.951.0, zig 0.17.0, the same files | all 5 identical |

**Two machines, one toolchain.** cachyos and ae-x64 share nothing but the
toolchain: another CPU (Intel N100 against a Ryzen VM), another
distribution (rolling CachyOS against Ubuntu 22.04), another native C
compiler (GCC 16 against GCC 11). With the same Aether 0.951.0 (its whole
tree hashing the same on both) and the same zig 0.17.0 directory, copied
from one to the other, every unit has **the same key and the same object
hash on both**:

```
packs/.../computeVertexNormals  key 5ce0e655cbabd61d  object d282721beb61843a
packs/.../normalizeNormals      key 701b887d91ba4c70  object bdf31bedfe00fc58
packs/.../compose               key cd85cdcee772e08c  object de87a7442699419e
packs/.../multiplyMatrices      key 06f704924532388a  object 258e8168e5878b0a
templates/5cec346b40f6          key 07303273d757b253  object a8911ed264bfe6af
```

That is the check two organisations' stores make of each other.

No path of the build directory appears in an object (`strings` finds
none).

## Not yet verified

- **Two Macs.** Apple's toolchain cannot be copied as zig's can; two Macs
  on the same Xcode should agree, untested. A store can also build Mac
  units with zig (`ACCEL_TARGET=aarch64-macos`).
- **Linking units side by side** (docs/binary-key.md, "Open": the
  symbol-scope change in Aether).

## Comparing two stores

Each store publishes, per unit it built, the pair `key object-sha256`.
For every key both have, the hashes must be equal. A store that disagrees
rebuilds that unit from source; if it still disagrees, its toolchain is
not the one its key names. Nothing else need be exchanged: neither store
ever takes the other's binaries.
