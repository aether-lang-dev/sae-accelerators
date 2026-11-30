<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# The binary key

What a store of compiled accelerators files a binary under: a machine's
own build cache (`target/`), an organisation's Nexus-like store, a
subsidiary's. Every store computes the same key from the same inputs, so
two stores can compare what they built without trusting each other: the
same key must mean the same bytes (docs/reproducible-builds.md).

Version: `accel-binary-key 1`. The reference implementation is
`accel key <pack or template dir>` (tools/accel.ae, `key_text_`).

## What is keyed

One **unit**: one `aot.ae`, sealed, compiled to one object that exports
one C function per kernel, `accel_<h>_<kernel>(void *io) -> int`, where
`<h>` is the first 16 hex digits of the SHA-256 of the `aot.ae`'s bytes.
`accel unit <dir> <out>` writes the unit's sources; `tools/build_unit.sh`
compiles it.

The key covers what decides the object's bytes, and nothing else. In
particular it does **not** cover `meta.txt`, `orig.js` or `shell.js`:
they decide which JavaScript calls the kernel and with what checks, not
the machine code. Two packs whose `aot.ae` are the same file share one
binary.

## The canonical text

Nine lines, in this order, each `name value`, separated by one space,
ending in LF (no CR, no trailing spaces, a final LF after the last line):

| Line | Value |
|---|---|
| `accel-binary-key 1` | the spec's version (no value) |
| `source` | SHA-256 (lowercase hex) of the `aot.ae`'s bytes, exactly as committed |
| `seal` | the sealing rules' version (`accel`'s `SEAL`, now `1`): the scan and the injected `seal except` |
| `io` | SHA-256 of `runtime/io/accel_io.h`, a LF, then `runtime/io/module.ae` (the facade, inlined into every unit) |
| `abi` | the route ABI's version (`accel-abi 0`) |
| `aether` | the Aether release compiling it (`ae version`'s second field, `0.951.0`) |
| `cc` | the C compiler: the first line of `cc --version`, verbatim; or, building with zig (`ACCEL_TARGET` set), `zig <zig version>` |
| `target` | `cc -dumpmachine`, verbatim; or the `ACCEL_TARGET` triple |
| `flags` | the compile command's canonical form: `ae build --emit=obj --with=extern -O2 -g0 -ffp-contract=off`, then ` --target <triple>` with zig |

The **key** is the SHA-256 of that text (64 lowercase hex). A store files
the object under the key, and records with it the object's own SHA-256.

## Why these, and why so strictly

- **When in doubt, a field is included.** A key that splits too finely
  costs a rebuild; one that merges two different builds gives a wrong
  binary. So `cc` and `target` are taken verbatim: `arm64-apple-
  darwin27.3.0` includes the macOS version, and two Macs on different
  releases rebuild rather than share. A later version of this spec may
  normalise them once it is shown which parts never change the bytes.
- **The source, not a path.** Nothing in the key, the unit or the object
  names where the checkout is. The sealed copy's first line names its
  source by hash; the unit's copies sit at `accel_routes/a_<h>.ae` and
  `io/` inside the unit, so even the relative path the object records is
  content-derived.
- **The facade is a source too.** It is inlined into every unit, so a
  change to its header changes every binary, and the key with it.
- **The sealing rules are versioned,** because they rewrite the source
  before it is compiled. Any change to `prepareKernel` that could change
  its output for the same `aot.ae` bumps `SEAL`.
- **The run time is not in the key.** `io.hypot` calls the C library's
  `hypot` through the platform's libm when the program runs, as QuickJS
  does in the same process; the object holds the call, not the result.

## Example

`templates/5cec346b40f6`, the CRC-32 template, on the Mac:

```
accel-binary-key 1
source a9af1ec3235af23cc8d0ac42fa1a2e82814e636d629f2ddfb3be92bc3535e6e5
seal 1
io d614566f4e78242aa7efe01bea2cb6da3bbf778b67da29f29b34e6935e16b66b
abi accel-abi 0
aether 0.951.0
cc Apple clang version 21.0.0 (clang-2100.3.34.2)
target arm64-apple-darwin27.3.0
flags ae build --emit=obj --with=extern -O2 -g0 -ffp-contract=off
```

(key, with `-g0`, recomputed by `accel key`); on cachyos the `cc` line is
`cc (GCC) 16.2.1 20260810` and `target` is `x86_64-pc-linux-gnu`, so it is
another key. Built with zig 0.17.0 for `x86_64-linux`, it is
`07303273d757b253...` on cachyos and on ae-x64 alike, with the same object
(docs/reproducible-builds.md).

## Open

- **Symbol scope.** The object exports the entry points, and also
  Aether's own library symbols (`aether_lib_meta`, `aether_unit_*`, with
  hidden visibility, which still collide between two objects linked into
  one program). Two units cannot yet be linked side by side; today a
  build compiles all its kernels through one generated route table
  instead. The fix belongs in Aether: `--emit=obj` with `--export` keeping
  only the exported names global. When that lands, `abi` or `flags`
  changes, and every key with it.
- **Normalising `cc` and `target`**, once measured.
