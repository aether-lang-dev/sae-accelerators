// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// ImprovedNoise.noise: the value it returns, as bit patterns, for random
// doubles, small and large integers and fractions, every permutation
// index (x, y and z from 0 to 511, past the doubled table, and negative),
// -0, NaN, the infinities, 2^31, 2^32, 2^53 and beyond; the terrain
// example's own samples (its octaves over a small map); then the calls the
// kernel must refuse (not Numbers, Math or its floor patched or replaced),
// each run both ways with a log of what the JavaScript observed. Needs
// THREE with ImprovedNoise: harness/addons.sh's bundle (or
// harness/thrae.sh's terrain page's).
"use strict";
const { ImprovedNoise } = THREE;
const perlin = new ImprovedNoise();
let n = 0;
function show(label, x, y, z) { out(label + " " + n++, perlin.noise(x, y, z)); }
const BIG = [2 ** 31, -(2 ** 31), 2 ** 31 - 0.5, 2 ** 32, 2 ** 32 + 7.25, -(2 ** 32) - 3, 2 ** 52 + 0.5, 2 ** 53, 2 ** 53 + 2, 2 ** 60 + 256, -(2 ** 61) - 512, 2 ** 70, 1e20, -1e20, 1e300, 5e-324, -5e-324, 1 - 2 ** -53, -0.5, -255.75, -256, -257.5];
for (let i = 0; i < 3000; i++) { const k = i % 3; show("v" + k, value(k), value(k), value(k)); }
for (let i = 0; i < 2000; i++) show("r", rnd() * 1000 - 500, rnd() * 1000 - 500, rnd() * 20 - 10);
for (let i = -3; i < 516; i++) { show("x", i + 0.3, 0.6, 0.1); show("y", 0.25, i + 0.75, 0.4); show("z", 0.9, 0.2, i + 0.5); }
for (const b of BIG) { show("big", b, 0.5, 0.5); show("big", 0.5, b, 0.5); show("big", 0.5, 0.5, b); show("big", b, b, b); }
for (const s of SPECIALS) { show("s", s, 0.3, 0.7); show("s", 0.3, s, 0.7); show("s", 0.3, 0.7, s); }
for (const s of [-0, 0, 1, -1]) for (const t of [-0, 0, 255, 256]) show("signed", s, t, -0);
// The terrain example's samples: four octaves over a 16 by 8 map.
const z = Math.PI * 25;
for (let q = 1; q < 1000; q *= 5) for (let i = 0; i < 128; i++) show("terrain " + q, (i % 16) / q, ~~(i / 16) / q, z);

// Must fall back, with what the JavaScript observed.
const log = [];
const cases = {
  "a string x": () => ["1.5", 2.5, 3.5],
  "a valueOf x": () => [{ valueOf() { log.push("valueOf"); return 1.5; } }, 2.5, 3.5],
  "a BigInt-free missing z": () => [1.5, 2.5],
  "no arguments": () => [],
  "null y": () => [1.5, null, 3.5],
  "a Number object": () => [new Number(1.5), 2.5, 3.5],
  "Math.floor patched": () => { const f = Math.floor; Math.floor = function (v) { log.push("floor " + v); return f(v); }; return [1.5, 2.5, 3.5, () => { Math.floor = f; }]; },
  "Math.floor rounding": () => { const f = Math.floor; Math.floor = Math.round; return [1.75, 2.5, 3.5, () => { Math.floor = f; }]; },
  "Math replaced": () => { const M = Math, fake = Object.create(null); for (const k of Object.getOwnPropertyNames(M)) fake[k] = M[k]; fake.floor = (v) => { log.push("fake floor"); return M.floor(v); }; globalThis.Math = fake; return [1.5, 2.5, 3.5, () => { globalThis.Math = M; }]; },
  "Math.floor a getter": () => { const f = Math.floor; Object.defineProperty(Math, "floor", { get() { log.push("get floor"); return f; }, configurable: true }); return [1.5, 2.5, 3.5, () => { Object.defineProperty(Math, "floor", { value: f, writable: true, configurable: true }); }]; },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const args = cases[name]();
  const undo = typeof args[args.length - 1] === "function" ? args.pop() : null;
  let r;
  try { r = perlin.noise(...args); } catch (e) { r = "threw " + e; }
  if (undo) undo();
  out("fallback " + name + " [" + log.join(";") + "]", r);
}
// Called on another object (noise uses no this), and as a plain function.
out("other this", ImprovedNoise.prototype.noise.call({}, 1.25, 2.5, 3.75));
const f = perlin.noise;
out("unbound", f(4.25, 5.5, 6.75));
