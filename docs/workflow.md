<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# Finding, writing and admitting a route

## 1. Find what is hot

Profile the app, not a guess. What a route is worth is the share of a
frame (or of a load) its function takes, times the speed-up a route gives
it. `docs/profiles/` keeps what was measured, by app.

A good candidate:
- takes a real share of the time, called often (a per-object, per-frame
  function) or for long (a parser loop);
- reads and writes numbers: own number properties, plain Arrays of numbers
  (`Matrix4.elements`), typed arrays;
- calls nothing else, or only things the route can do itself;
- allocates nothing it returns.

`accel hash <module.js>` lists every function the marker could take, with
its hash, and why the others cannot be taken.

## 2. Write it

Usually an LLM drafts it. Give it:
- the function, and the module-level code it uses;
- the argument shapes and types seen while profiling;
- `docs/route-abi.md` and one or two existing routes;
- for a new release of a package: the old function, the new one, and the
  old route.

It drafts `aot.ae`, the `meta.txt` (spec lines from the fixed vocabulary)
and the differential test's cases. A person reviews a small, pure diff.

What the LLM must not decide alone: whether its assumptions are enough.
That is what the spec vocabulary is for (the checks are the engine's) and
what the harness proves.

## 3. What must pass before it is merged

- **Bit for bit**, on the inputs recorded while profiling and on generated
  ones: random doubles, small integers, `-0`, NaN, ±Infinity, the largest
  and smallest doubles, ±2^31 and 2^53, and aliasing (the same object in
  two places, as `m.multiply(m)` does). Results are compared as bit
  patterns, and so is every input the function may have changed.
- **Every adversarial case falls back**, with the same observable effects
  as the JavaScript: a getter on a property it reads or on an element, a
  proxy, a hole, a short array, a non-number element, an object with
  `valueOf`, a frozen output, a setter on an output element, a typed array
  where an Array was expected, a missing argument, a property found on the
  prototype, an index getter on `Array.prototype` under a hole. The
  harness counts the route's hits and fallbacks too.
- **The suite of the package itself**, where it has one that runs on
  sae's engine, unchanged with the route marked in (three: its bench's
  correctness line, byte-identical).
- **A measured gain**, written in `meta.txt`: the call before and after,
  and what it did to something real (a frame, a load).
- `-ffp-contract=off`, which the harness builds with.

`harness/mat4.js` + `harness/bench_mat4.ae` are the first route's; a
route's own test goes beside it in its pack directory as packs grow.

## 4. A new release of the package

The app's build says which routes stopped applying (`report.txt`:
"hashes X here, the route was made for Y"). For each:
- the function changed in a way that does not matter to the route (rare:
  the hash is exact): a new manifest entry with the new hash, after the
  same checks;
- it changed: the LLM gets the old function, the new one and the old
  route; the result goes through step 3.

Old routes stay in history (`index/`), so an app still on the old release
keeps building.
