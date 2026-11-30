// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Shared by every route's test.js. A test runs twice on the same marked
// bundle, once with the routes installed and once without (where every
// marked function runs its original body), and the two outputs must be
// identical: so a test only prints what it observes, as bit patterns.
"use strict";
const __dv = new DataView(new ArrayBuffer(8));
function bits(x) {
  if (typeof x !== "number") return typeof x + ":" + String(x);
  // Every NaN is the same JavaScript value, and the spec lets a NaN stored
  // into a typed array take any NaN bit pattern (SetValueInBuffer): x86
  // makes NaNs with the sign bit set, and which operand's NaN an operation
  // returns follows the instruction's operand order. So NaN is compared as
  // NaN; every other bit (-0, infinities, the last bit) exactly.
  if (x !== x) return "NaN";
  __dv.setFloat64(0, x);
  return __dv.getUint32(0).toString(16).padStart(8, "0") + __dv.getUint32(4).toString(16).padStart(8, "0");
}
let __seed = 12345;
function rnd() { __seed = (__seed * 1103515245 + 12345) & 0x7fffffff; return __seed / 0x7fffffff; }
const SPECIALS = [0, -0, 1, -1, 0.1, 1e308, -1e308, 5e-324, NaN, Infinity, -Infinity, 2 ** 53, 2 ** 31, -(2 ** 31), 3];
// kind 0: random doubles, 1: small integers, 2: special values.
function value(kind) {
  if (kind === 0) return rnd() * 200 - 100;
  if (kind === 1) return Math.floor(rnd() * 20) - 10;
  return SPECIALS[Math.floor(rnd() * SPECIALS.length)];
}
function out(label, ...xs) { print(label + " " + xs.map((x) => Array.isArray(x) || ArrayBuffer.isView(x) ? Array.from(x).map(bits).join(",") : bits(x)).join(" ")); }
// Runs f, printing what it returned (by identity against `self`) or threw.
function observe(label, f, self) {
  try { const r = f(); print(label + " returned " + (r === self ? "this" : typeof r)); }
  catch (e) { print(label + " threw " + String(e)); }
}
