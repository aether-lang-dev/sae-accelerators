// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Matrix4.invert: the sixteen elements it leaves, as bit patterns, for
// random, integer and special elements, composed transforms (negative and
// zero scales: a zero determinant), singular matrices, -0, NaN and the
// infinities, a camera's world matrix; and every case the route must
// refuse.
"use strict";
const { Matrix4, Vector3, Quaternion, PerspectiveCamera } = THREE;
function matrix(kind) { const m = new Matrix4(); for (let i = 0; i < 16; i++) m.elements[i] = value(kind); return m; }
function trs(kind) {
  const q = new Quaternion(value(0), value(0), value(0), value(0)).normalize();
  return new Matrix4().compose(new Vector3(value(0), value(0), value(0)), q, new Vector3(value(kind), value(kind), value(kind)));
}
function show(label, m) {
  const r = m.invert();
  out(label + (r === m ? " this" : " other"), m.elements);
}
for (let n = 0; n < 1500; n++) {
  const k = n % 3;
  show("raw " + n, matrix(k));
  show("trs " + n, trs(k));
}
show("identity", new Matrix4());
show("zero", new Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0));
show("a zero scale", new Matrix4().makeScale(1, 0, 1));
show("rank one", new Matrix4().set(1, 2, 3, 4, 2, 4, 6, 8, 3, 6, 9, 12, 4, 8, 12, 16));
show("-0 diagonal", new Matrix4().set(-0, 0, 0, 0, 0, -0, 0, 0, 0, 0, -0, 0, 0, 0, 0, -0));
show("NaN", new Matrix4().set(NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
show("infinite", new Matrix4().set(Infinity, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
show("tiny", new Matrix4().makeScale(1e-200, 1e-200, 1e-200));
{ const c = new PerspectiveCamera(70, 1.6, 0.1, 100); c.position.set(3, 4, 5); c.lookAt(0, 0, 0); c.updateMatrixWorld(); out("camera inverse", c.matrixWorldInverse.elements); }
// twice: back where it started, or near it
{ const m = trs(0); const a = m.elements.slice(); m.invert().invert(); out("twice", m.elements, a); }
const cases = {
  "a string element": (m) => { m.elements[5] = "2"; },
  "a Float32Array": (m) => { m.elements = Float32Array.from(m.elements); },
  "a Float64Array": (m) => { m.elements = Float64Array.from(m.elements); },
  "short": (m) => { m.elements.length = 15; },
  "holey": (m) => { delete m.elements[3]; },
  "an element getter": (m) => { let v = m.elements[2]; Object.defineProperty(m.elements, 2, { get() { print("got 2"); return v; }, set(x) { print("set 2 " + x); v = x; } }); },
  "frozen": (m) => { Object.freeze(m.elements); },
  "elements a getter": (m) => { const e = m.elements; Object.defineProperty(m, "elements", { get() { print("elements"); return e; } }); },
  "a proxy": (m) => { m.elements = new Proxy(m.elements, {}); },
  "longer": (m) => { m.elements.push(7); },
};
for (const name of Object.keys(cases)) {
  const m = trs(0);
  cases[name](m);
  try { const r = m.invert(); out(name + (r === m ? " this" : " other"), Array.from(m.elements)); } catch (e) { print(name + " threw " + String(e)); }
}
