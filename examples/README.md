<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# examples/: one implementation, several pointers (contrived)

Two made-up packages, each with zlib's CRC-32 loop written its own way
(other names, other spacing, a comment, `255` for `0xFF`), so you can see
how the checkout holds ONE implementation and a pointer per place it
applies. Nothing here is a real package.

```
templates/5cec346b40f6/            the one implementation (repo root, real)
  orig.js                            the loop with its names taken out (it hashes to the directory's name)
  meta.txt                           the slots, the kernel's checks, what the loop leaves
  aot.ae                             the Aether, written and reviewed once; compiled once a machine
  test.js, site/                     the template's own tests

examples/packs/                    pointers: no code in them
  github.com/example-org/zipper/lib/checksum.js/checksum/
    SITE         template 5cec346b40f6   bind v001=j v002=from v003=to v004=sum v005=table v006=data
    aot.ae       -> ../../../../../../../../templates/5cec346b40f6/aot.ae      (a symlink)
    orig.js      -> ../../../../../../../../templates/5cec346b40f6/orig.js     (a symlink)
  gitlab.com/acme/pngtools/src/png/crc.js/updateCrc/
    SITE         template 5cec346b40f6   bind v001=p v002=start v003=stop v004=running v005=lookup v006=bytes
    aot.ae       -> ../../../../../../../../../templates/5cec346b40f6/aot.ae   (a symlink)
    orig.js      -> ../../../../../../../../../templates/5cec346b40f6/orig.js  (a symlink)

examples/sources/                  the two packages, as an app would have them
```

Each pointer's `aot.ae` (and `orig.js`) is a symlink to the one implementation (git
stores it as a link), so plain `find` shows the shape: regular files are
implementations, links are pointers (`target/` is build output, pruned):

```sh
find . -path ./target -prune -o -name aot.ae -type f -print         # implementations
find . -path ./target -prune -o -name aot.ae -type l -print         # pointers
find . -path ./target -prune -o -name aot.ae -type l -exec readlink {} \;       # ... and where they point
rg -l 'template 5cec346b40f6' --glob SITE                          # every site of one template
```

The link is for people; what the build goes by is the template's hash: `accel loops` gives both loops
`5cec346b40f6`, the same as pako's and jszip's. `accel build --templates
templates` over the two packages wires both to one kernel:

```
applied  github.com/example-org/zipper lib/checksum.js checksum loop 0: template crc32-table-loop (v001=j ... v006=data)
applied  gitlab.com/acme/pngtools src/png/crc.js updateCrc loop 0: template crc32-table-loop (v001=p ... v006=bytes)
```

and writes ONE compiled kernel (`accel_routes/t0.ae`); each site calls it
with its own names:

```js
if (__ae_kernel(0, __ae_loop_out, j, from, to, sum, table, data)) { sum = __ae_loop_out[0]; j = __ae_loop_out[1]; } else for ...
if (__ae_kernel(0, __ae_loop_out, p, start, stop, running, lookup, bytes)) { running = __ae_loop_out[0]; p = __ae_loop_out[1]; } else for ...
```

A SITE file is not needed for that (the build finds the loops itself).
It is the record a reviewer reads: where the pointer is, which name fills
which slot, and the notes and evidence for that site. A third package with
the loop adds a third SITE, and no Aether.

```sh
printf 'github.com/example-org/zipper 1.2.0 examples/sources/github.com/example-org/zipper@1.2.0\ngitlab.com/acme/pngtools 0.4.1 examples/sources/gitlab.com/acme/pngtools@0.4.1\n' > target/deps-examples.txt
target/accel build --deps target/deps-examples.txt --out target/build-examples --templates templates
```
