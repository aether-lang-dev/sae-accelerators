<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# The route ABI

Version: `accel-abi 0` (it is part of every route's ID; a change to
anything below bumps it and every pack is updated in the same commit).

## The call

A marked function's body is

```js
return __ae_route(<index>, this, __ae_fallback_<index>, a, b);
```

`__ae_route` is a C function on the runtime's global object
(`runtime/accel_route.c`, installed by `accel.install`). It:

1. finds route `<index>` (a small integer: the build numbers the routes it
   applies, and the route table it writes uses the same numbers);
2. reads the route's inputs as its spec says, checking every assumption;
3. calls the route with two arrays of doubles, `in` and `out`;
4. writes the outputs back and returns what the spec's `ret` says.

If any check fails, or the route returns non-zero (declines), it calls the
fallback with the same `this` and arguments, and returns what that returns.
An exception from the fallback is the fallback's own. Nothing before that
point can be observed by a script.

Measured on an Apple M-series Mac: a call through `__ae_route` to a route
with no inputs costs 20 ns, an empty JavaScript function called with
`.call` 28 ns.

## The route

```
route(h: io.Io) -> int
```

The route reads its inputs as io array 0 (doubles, in the spec's `in`
order, read-only) and writes its outputs to io array 1 (the spec's `out`
order, then, for `ret f64`, the return value). It returns 0, or anything
else to decline, before writing anything. It reaches nothing but `io`
(below): no JavaScript value, no pointer, no global state.

The route table the build writes is one Aether function,
`route_table(idx, inp, out)`, that the dispatcher calls through a plain
function pointer.

## The spec

One `spec` line per item in the pack's `meta.txt`, in this order of meaning:

| Line | Meaning |
|---|---|
| `params a b` | the function's parameters, as written |
| `in a.elements f64xN` | parameter `a` (or `this`) is an object, not a proxy, whose own data property `elements` is a fast Array of at least N elements, each a Number: they are the next N inputs |
| `in s num` | parameter `s` is a Number: the next input |
| `in q._x num` | parameter `q` (or `this`) is an object, not a proxy, whose own data property `_x` is a Number: the next input |
| `out this.elements f64xN` | an own data property holding a fast Array of at least N elements: its first N elements are overwritten with the next N outputs |
| `ret this` / `ret undefined` / `ret f64` | what the call returns |

**Own data property**: found on the object itself (not its prototype),
not a getter or setter, read with `JS_GetOwnProperty`, which runs no
script code for an ordinary object. A proxy is refused before it is
asked.

**Fast Array**: quickjs-ng's own representation of a dense Array whose
elements are all ordinary writable data properties. Defining an accessor
on an element, freezing, sealing, deleting an element or adding a
non-index property makes an Array slow. Reading and writing a fast Array's
storage runs nothing, and storing into it cannot fail. Typed arrays are
not fast Arrays here; they get their own kinds (`f32xN`, `f64arr`) when a
route needs them.

The vocabulary grows by need, each new kind with an adversarial case in
`harness/` that must fall back.

## Shell routes and kernels

Most hot functions are not pure arithmetic: three's
`BufferGeometry.computeVertexNormals` allocates an attribute, calls
`setAttribute` and `normalizeNormals`, and its loop goes through
overridable methods (`getX`, `setXYZ`, `fromBufferAttribute`, `cross`). A
**shell route** keeps all of that as JavaScript and takes over only the
loops:

- **The shell** (`shell.js`) replaces the function's body: the function's
  own code, with each hot loop wrapped as
  `if (!__ae_kernel(__AE_KERNEL_<name>, __AE_REFS, ...)) { <the loop, as written> }`.
  The build substitutes the kernel's index and the name of the module's
  references array. The shell is reviewed like any route; the differential
  test holds it to the original.
- **The references** (`ref` lines in `meta.txt`) are JavaScript
  expressions the build evaluates once, at the end of the module
  (`var __ae_refs_<n> = [...]`): the original methods, captured when the
  module has loaded, and anything else the kernel needs (a scratch array).
  A method of a class the module does not import is named through a
  `refimport <Name> <path>` line: the build adds `import { <Name> as
  __ae_import_<Name> } from '<path>';` after the module's own imports (so
  the order its imports are evaluated in is unchanged), and a `ref` names
  `__ae_import_<Name>.prototype.getX` (three's Mesh.js, which reads
  BufferAttribute's getX without importing it).
- **A kernel** (`aot.ae`, `<name>(h: io.Io) -> int`) reaches the
  typed arrays (each `ta:`/`numarr` line, numbered in spec order) and the
  numbers (each `int`/`num` line, likewise) through `io` (below), in place,
  with no copy. It returns 0 when it did the work, anything else to
  decline, and it must decline **before writing anything**: every check
  (counts, indices in range, no overlap between storage it writes and
  storage it reads) comes first. io enforces that.

A kernel's spec (`kspec <name> ...` lines; the first is `params`):

| Line | Meaning |
|---|---|
| `params refs a b` | the arguments after the kernel's index |
| `same a.getX refs.0` | looking `getX` up on `a` the way a call would (own data properties up the prototype chain, no proxy, no getter) finds exactly `refs[0]`: the method is still the original |
| `false a.normalized` | `a`'s own data property is `false` |
| `int a.itemSize` | an own data property holding a whole Number in 0..2^31-1: the next number |
| `num a.count` | an own data property holding a Number: the next number |
| `ta:f32 a.array`, `ta:f32w ...`, `ta:u8\|u16\|u32 ...` | an own data property (or the argument itself, without a dot) holding a typed array of one of those types (`w`: its buffer writable), not detached, out of bounds or shared: the next io array (its length and type through `io.len`, `io.type_of`) |
| `numarr t` | a dense Array of Numbers, or a typed array of numbers (not BigInt, not Float16): its values copied as doubles: the next io array, read-only |
| `numarr:w m.elements` | a fast Array of Numbers, copied as doubles the kernel may write; when the kernel did the work, every element is stored back (a fast Array's elements are ordinary writable data properties, so the stores run nothing and cannot fail). One Array is never copied twice in a call (the kernel would not see its own writes): a second `numarr` of it declines |
| `objarr:w ps velocity.x velocity.y numConnections` | a fast Array of objects (not proxies), each element's fields (paths of names from the element, up to four, every step an own data property of a non-proxy object, the last an own writable data property holding a Number) gathered as doubles, element after element, into the next io array, which the kernel may write; when the kernel did the work, each field whose bits it changed is stored back (an own writable data property of an ordinary object: the store runs nothing and cannot fail). No field slot (an object and a name) is gathered twice, the elements included (two particles sharing a velocity, a particle twice); no `int`/`num`/`enum`/`false`/`writable` line names a slot one gathered; two objarr lines share no slot; and the Array is not also a `numarr`. For a loop over an Array of small records (three.js's drawrange example's particles) |
| `distinct a.x b.y c` | objects none of which is another (a loop that reads one while it writes another), up to eight on a line |
| `enum a.order XYZ YXZ =undefined` | one of a few fixed values, bare words being strings and `=undefined`, `=null`, `=true`, `=false` those values: its position in the list as the next number. A string primitive's characters are compared without running anything |
| `writable a.x a.y` | each an own data property, writable, of a non-proxy object: a store to it runs nothing and cannot fail. For a kernel that leaves the shell to store a loop's last values once (a loop's stores before that cannot be seen), up to eight on a line |
| `global Math refs.30` | the global name as code finds it, `refs[30]`: no global `let`/`const`/`class` of that name shadows it, and the global object's own data property holds that very value |
| `absent n.isColor` | a get of the name, the way `n.isColor` reads it, finds nothing: no property of any kind on the object or along its prototype chain, every object on it ordinary (no proxy, nothing exotic) |
| `closure q._onChangeCallback refs.18 onQuaternionChange rotation=d.rotation quaternion=d.quaternion` | a function made by `refs[18]`'s own code: an ordinary bytecode function (not bound, not native, no proxy) whose bytecode is the function named `onQuaternionChange` in `refs[18]`'s constant pool, so it runs exactly that source; and each variable it captured, by name, holds now the very object the path names. Object3D's quaternion callback is a closure made per object: `same` against one reference cannot hold, this does |

A path may go deeper than one name, `mesh.boundingSphere.center.x`, up to
four steps after its base: every step is an own data property of a
non-proxy object, read the same way, or `[k]`, an element of a fast Array
at the index parameter `k` holds (a whole Number in 0..2^31-1, below the
Array's length): `colors[ci].r`. For `same`, `writable` and `absent` the
last step is a name; it is looked up as a call finds it (`same`), stored
(`writable`) or read (`absent`), and the steps before it are own data
properties or elements.

One rule holds whatever the spec says: a `numarr` copy of a typed array
and a typed array the kernel may write (`ta:...w`) must not share a byte.
The copy is taken before the kernel runs, so it would not see the loop's
own writes to those bytes; the call declines.

Typed-array types: `u8 u8c u16 u32 i32 f32 f64`.

Order matters only for the slot numbers. Everything is checked before the
kernel runs, and none of it can run script code, so a declined kernel
leaves nothing to observe.

## The io facade

A kernel or route never sees a pointer. The dispatcher fills an `AccelIo`
for each call (runtime/io/accel_io.h) and hands it over as an opaque
`io.Io`; the arrays are reached only through these, all inlined:

| | |
|---|---|
| `io.len(h, k)`, `io.type_of(h, k)` | array k's length (elements) and JSTypedArrayEnum |
| `io.num(h, s)` | number s |
| `io.f32(h, k, i)`, `io.set_f32(h, k, i, v)` | a float32 element (a store rounds to float32) |
| `io.f64(h, k, i)`, `io.set_f64(h, k, i, v)` | a double element |
| `io.integer(h, k, i)` | an element of a Uint8/Uint8Clamped/Uint16/Uint32/Int32 array, by its type |
| `io.set_int(h, k, i, v)` | a Number stored into such an element, converted as the typed array's store converts it: a Uint8ClampedArray's ToUint8Clamp (NaN and anything not over 0 is 0, 255 and over 255, else rounded to the nearest, a half to even), the others' low bits of ToInt32 (NaN and the infinities 0) |
| `io.overlap(h, a, b)` | whether two arrays share a byte |
| `io.hypot(x, y)` | the C library's hypot, as quickjs-ng's `Math.hypot` uses it |

Every access is checked with one comparison: the dispatcher computes, per
array, how many elements of each width fit in its bytes (and for writes, 0
unless the spec said `w`), and an index must be below that. So a kernel,
however it is written, touches nothing outside the arrays it was handed.
(An accessor of the wrong width reads inside the array's bytes, wrong
numbers but no further; the spec's declared types keep kernels from it.)

The facade also records whether anything was written. **A kernel that
reaches outside its arrays, or declines after writing**, has broken its
contract: the call throws an `InternalError` (`accelerator <name> reached
outside the arrays it was given; disabled`, or `declined after writing`),
which quickjs-ng makes uncatchable, as it makes every InternalError thrown
from C: no page code can swallow it. The JavaScript entry ends (sae reports
a failed entry), and the route is disabled for the runtime: every later
call runs the JavaScript. A broken accelerator is a bug to find, not to
hide behind its fallback.

The cost, measured against raw pointers on the same bundles (Mac, median
of 5, 2026-11-30): CRC-32 0.99x (a read-only byte loop), `compose` 1.04x,
`updateMatrixWorld` 1.09x, the horse's frame 1.17-1.23x,
`multiplyMatrices` 1.29x, Lucy's normals 1.55-1.6x. The checks the
compiler cannot prove away, one comparison an access, are what is left.

## What a kernel may be

`accel build` (and `accel vet <kernel.ae>`, alone) checks every kernel and
route before compiling it, three ways:

1. **The scan** refuses what a seal cannot express: an import other than
   `io` and `std.math` (an aliased one included), any annotation
   (`@extern`, `@c_include`, ...), `extern`, `ptr`, `std.mem`, a cast to an
   io type, actors, a type declaration.
2. **The seal**: the build opens every function in the copy it compiles
   with `seal except io, math, <the file's own functions and constants>`,
   so the compiler refuses any other name: a built-in such as `println` or
   `exit`, a module reached some way the scan missed. Kernels do not write
   seals; the build imposes them, the same for all.
3. **The capability-empty compile**: the sealed copy is built as a
   library with no `--with` (against runtime/gate's io, signatures with
   no C), so the compiler's own gate refuses fs, net, os, dl, ipc,
   contrib.host and any extern.

`tools/test_kernel_rules.sh` holds each refusal to its layer, and the two
run-time ones (a read past the bytes, a decline after writing) to io.

## Template sites

A loop matching a template (docs/design.md, "Templates") is wrapped as

```js
if (__ae_kernel(K, __ae_loop_out, <each slot's name, in slot order>)) { <name> = __ae_loop_out[0]; ... } else <the loop>
```

A slot declared inside the loop by `let`/`const` is passed as `undefined`.
`__ae_loop_out` is a module-level `var` (`new Float64Array(16)`), so before
the module finishes loading it is `undefined` and every kernel declines.
The kernel writes the values the loop leaves there, in the template
`meta.txt`'s `out` order, and nothing else, and only at its end, so it may decline at
any point.

## Functions a constructor makes

A pack's `function` may name `<Class>.this.<name>`: the function a
top-level class's constructor makes as a statement of its own body,
`this.<name> = function (...) {...}` (docs/design.md, "What can be
marked"). Its hash is the SHA-256 of `closure`, its own hash (as any
function's) and the hash of the constructor it is made in, so a change
anywhere in the constructor skips it; no `covers` line is needed for the
closures it calls there. It can only be a shell route (`accel build`
refuses a plain one: "marked only as a shell route"). Its shell replaces
its body where it stands, so the shell can pass the closure's own
variables to `__ae_kernel` (`if (this === scope && __ae_kernel(K, refs,
scope, vlist, ...)) { vertexCount = refs[0][0]; } else { <the loop> }`)
and set them from the result. `orig.js` keeps it inside a bare
constructor of a bare class (`accel orig` writes that).

## The manifest's `covers` lines

A kernel that does more than its function's own loop transcribes other
functions of the package: the methods the loop calls, which `same` proves
at run time are the originals. `same` proves identity, not content: the
function's hash covers its own module, and an imported name only as its
name. So the manifest lists each function it transcribes, with its hash:

```
covers src/math/Matrix4.js Matrix4.decompose 4b4bb7006dc4af02...
```

and `accel build` hashes each in the package and skips the route, with the
reason in its report, when one has changed. A class's constructor is
`Class.constructor` (Object3D's, for the closures it makes).

## Forks

A deps line may name what the package was forked from, after its root:
`github.com/aether-lang-dev/thrae.js sae-port <root> fork-of
github.com/mrdoob/three.js@r187`. The upstream's packs then apply to the
fork too, each where the fork's function still hashes as upstream's did
(the hash decides, as always), and both mark the one copy of the fork.

## What the engine must give

Five things contrib.quickjs does not have yet. All are small; all belong
upstream (aether's contrib.quickjs, by PR), and this repository uses
stand-ins until then.

1. **A fast Array's storage.** quickjs-ng has it, private:
   `js_get_fast_array(ctx, obj, &values, &count)`. Made public as
   `JS_GetFastArray` (runtime/engine/fast-array.c, appended to the
   amalgamation by runtime/engine/build-engine.sh). Without it the
   dispatcher reads elements with `JS_GetOwnProperty`, safe but about
   10 ns an element: `multiplyMatrices` (32 reads, 16 writes) went from
   492 ns interpreted to 495 ns routed. With it, 79 ns.
2. **A typed array's storage, without throwing.** quickjs-ng's public
   `JS_GetTypedArrayBuffer` throws on a detached or out-of-bounds view,
   and an exception can run script code (quickjs-ng has
   `Error.prepareStackTrace`). `JS_GetTypedArrayData` (also in
   runtime/engine/fast-array.c) answers false instead, and also refuses a
   shared buffer, and says whether the buffer is immutable.
3. **A raw host function.** contrib.quickjs's host functions take
   arguments as handles in an array, for safety; a route's dispatcher
   needs the call's `JSValue`s directly (that path is the 20 ns above).
   `accel_install` reaches the `JSContext` through the first two fields
   of contrib.quickjs's private `AeQjs` struct: a stand-in, marked so in
   the code. Upstream, contrib.quickjs would offer
   `quickjs.install_routes(q, table, n)` itself, with the dispatcher in
   its C.

4. **Own data properties read from the shape.** `JS_GetOwnProperty`
   builds a whole property descriptor (value, getter, setter, flags) to say
   what one property holds. `JS_GetOwnDataPropertyFast` and
   `JS_LookupDataPropertyFast` (runtime/engine/fast-array.c) read an
   ordinary object's shape directly, and answer "ask the slow way" for
   anything exotic (an Array's indices, a typed array, a module binding, a
   lazily made built-in), so they decide nothing differently. A kernel with
   a dozen checks (`InstancedMesh.computeBoundingSphere`'s has 38) spends
   most of a small call in them: the instancing frame went from 15.6 to
   14.6 ms on the Mac with these.

5. **Closures, global lexicals and absences, read without running
   anything.** `JS_IsClosureOf` (a function's bytecode is one its parent's
   code makes, by name), `JS_GetClosureVar` (a closure's captured variable,
   by name), `JS_GlobalLexicalHas` (a global `let`/`const` shadows a
   name), `JS_LookupAbsentFast` (a get finds nothing along a chain of
   ordinary objects) and `JS_GetOwnWritableDataPropertyFast`, all in
   runtime/engine/fast-array.c. Each reads quickjs-ng's own structures
   (a function's bytecode and its variable references, the global lexical
   object, a shape), so each needs the engine's private headers: upstream,
   they belong with the others in contrib.quickjs.

## Numbers

Routes compute in IEEE doubles, as JavaScript does, and must round where
it rounds: every route is compiled with `-ffp-contract=off` (set
`AETHER_CFLAGS_EXTRA=-ffp-contract=off` on `ae build`). With contraction
on, arm64's fused multiply-add made 3,896 of `multiplyMatrices`' 9,013
cases differ in their last bits. A route that calls a math function
(`Math.sin`) must call the same libm quickjs-ng does.

Results are written back with `JS_NewFloat64`; `-0`, NaN and infinities
survive, and the harness compares bit patterns, not values.
