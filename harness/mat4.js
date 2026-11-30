// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Differential test and bench of the multiplyMatrices route, on three's own
// Matrix4 (target/three-core.js, the bundle sae-port/bench builds). The
// routed method is exactly what the marker writes: the original kept as the
// fallback, the method a stub calling __ae_route.
"use strict";
const M = THREE.Matrix4;
const orig = M.prototype.multiplyMatrices;
function routed(a, b) { return __ae_route(__MAT4, this, orig, a, b); }  // __MAT4: the route's index, set by the harness

const dv = new DataView(new ArrayBuffer(8));
function bits(x) {
  if (typeof x !== "number") return typeof x + ":" + String(x);
  // Every NaN is the same JavaScript value, and the spec lets a NaN stored
  // into a typed array take any NaN bit pattern (SetValueInBuffer): x86
  // makes NaNs with the sign bit set, and which operand's NaN an operation
  // returns follows the instruction's operand order. So NaN is compared as
  // NaN; every other bit (-0, infinities, the last bit) exactly.
  if (x !== x) return "NaN";
  dv.setFloat64(0, x);
  return dv.getUint32(0).toString(16) + dv.getUint32(4).toString(16);
}
function same(xs, ys) {
  if (xs.length !== ys.length) return false;
  for (let i = 0; i < xs.length; i++) if (bits(xs[i]) !== bits(ys[i])) return false;
  return true;
}
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const specials = [0, -0, 1, -1, 0.1, 1e308, -1e308, 5e-324, NaN, Infinity, -Infinity, 2 ** 53, 3];
function value(kind) {
  if (kind === 0) return rnd() * 200 - 100;
  if (kind === 1) return Math.floor(rnd() * 20) - 10;
  return specials[Math.floor(rnd() * specials.length)];
}
function mat(kind) { const m = new M(); for (let i = 0; i < 16; i++) m.elements[i] = value(kind); return m; }
function clone(m) { const c = new M(); c.elements = m.elements.slice(); return c; }

let fails = 0, cases = 0;
let protoLog = null;
function check(label, ok) { cases++; if (!ok) { fails++; print("FAIL " + label); } }

// 1. Plain matrices, random, integer and special values, and aliasing.
for (let n = 0; n < 3000; n++) {
  const kind = n % 3;
  const a = mat(kind), b = mat(kind), t = mat(kind);
  const r1 = clone(t), r2 = clone(t);
  const x1 = orig.call(r1, clone(a), clone(b)), x2 = routed.call(r2, clone(a), clone(b));
  check("plain " + n, same(r1.elements, r2.elements) && x1 === r1 && x2 === r2);
  const s1 = clone(a), s2 = clone(a), o = clone(b);
  orig.call(s1, s1, o); routed.call(s2, s2, o);
  check("alias this=a " + n, same(s1.elements, s2.elements));
  const u1 = clone(a), u2 = clone(a);
  orig.call(u1, u1, u1); routed.call(u2, u2, u2);
  check("alias all " + n, same(u1.elements, u2.elements));
}

// 2. Values the route must not take: each runs the original, so the
// observable effects (getter calls, exceptions, results) are the same.
function both(label, setup) {
  const log1 = [], log2 = [];
  const s0 = seed;
  const [t1, a1, b1] = setup(log1);
  seed = s0;
  const [t2, a2, b2] = setup(log2);
  let e1 = null, e2 = null, r1, r2;
  protoLog = log1;
  try { r1 = orig.call(t1, a1, b1); } catch (e) { e1 = String(e); }
  protoLog = log2;
  try { r2 = routed.call(t2, a2, b2); } catch (e) { e2 = String(e); }
  const el = (t) => (t && Array.isArray(t.elements)) ? Array.from(t.elements) : [];
  check(label, e1 === e2 && log1.join() === log2.join() && same(el(t1), el(t2)) && (r1 === t1) === (r2 === t2));
}
both("getter on a.elements", (log) => {
  const a = mat(0), b = mat(0), t = mat(0); const e = a.elements;
  Object.defineProperty(a, "elements", { get() { log.push("get"); return e; } });
  return [t, a, b];
});
both("getter on an element", (log) => {
  const a = mat(0), b = mat(0), t = mat(0);
  Object.defineProperty(a.elements, 5, { get() { log.push("el5"); return 2; } });
  return [t, a, b];
});
both("proxy elements", (log) => {
  const a = mat(0), b = mat(0), t = mat(0);
  a.elements = new Proxy(a.elements, { get(o, k) { log.push("p" + String(k)); return o[k]; } });
  return [t, a, b];
});
both("string element", () => { const a = mat(0); a.elements[3] = "2"; return [mat(0), a, mat(0)]; });
both("object element with valueOf", (log) => {
  const a = mat(0); a.elements[7] = { valueOf() { log.push("v"); return 4; } }; return [mat(0), a, mat(0)];
});
both("hole", () => { const a = mat(0); delete a.elements[9]; return [mat(0), a, mat(0)]; });
both("short array", () => { const a = mat(0); a.elements.length = 10; return [mat(0), a, mat(0)]; });
both("frozen target", () => { const t = mat(0); Object.freeze(t.elements); return [t, mat(0), mat(0)]; });
both("setter on a target element", (log) => {
  const t = mat(0);
  Object.defineProperty(t.elements, 2, { get() { return 0; }, set(v) { log.push("set" + v); } });
  return [t, mat(0), mat(0)];
});
both("Float64Array elements", () => { const a = mat(0); a.elements = Float64Array.from(a.elements); return [mat(0), a, mat(0)]; });
both("missing b", () => [mat(0), mat(0), undefined]);
both("elements on the prototype", () => {
  const a = Object.create({ elements: mat(0).elements }); return [mat(0), a, mat(0)];
});
// One getter on the shared prototype; both() points protoLog at the run that is on.
Object.defineProperty(Array.prototype, 4, { get() { protoLog.push("proto4"); return 1; }, configurable: true });
both("index getter on Array.prototype with a hole", (log) => {
  const a = mat(0); delete a.elements[4];
  return [mat(0), a, mat(0)];
});
delete Array.prototype[4];

print(`cases ${cases}, failures ${fails}`);

function benchOrig(n) { const a = mat(0), b = mat(0), t = new M(); for (let i = 0; i < n; i++) orig.call(t, a, b); }
function benchRouted(n) { const a = mat(0), b = mat(0), t = new M(); for (let i = 0; i < n; i++) routed.call(t, a, b); }
// What a page really calls: the method on the prototype.
function benchMethod(n) { const a = mat(0), b = mat(0), t = new M(); for (let i = 0; i < n; i++) t.multiplyMatrices(a, b); }
