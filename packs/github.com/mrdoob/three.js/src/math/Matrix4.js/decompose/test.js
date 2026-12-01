// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Matrix4.decompose: the position, quaternion and scale it leaves (and,
// into an Object3D, the rotation its callback sets), as bit patterns, for
// random, integer and special elements; composed transforms with negative
// and zero scales (a zero or negative determinant); -0 and NaN; aliasing;
// and every case the kernel must refuse.
"use strict";
const { Matrix4, Vector3, Quaternion, Object3D, Euler } = THREE;
function matrix(kind) { const m = new Matrix4(); for (let i = 0; i < 16; i++) m.elements[i] = value(kind); return m; }
function trs(kind) {
  const q = new Quaternion(value(0), value(0), value(0), value(0)).normalize();
  const s = new Vector3(value(kind), value(kind), value(kind));
  return new Matrix4().compose(new Vector3(value(0), value(0), value(0)), q, s);
}
function show(label, m, p, q, s) {
  const r = m.decompose(p, q, s);
  out(label + (r === m ? " this" : " other"), [p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, s.y, s.z]);
}
for (let n = 0; n < 900; n++) {
  const k = n % 3;
  show("raw " + n, matrix(k), new Vector3(), new Quaternion(), new Vector3());
  show("trs " + n, trs(k), new Vector3(), new Quaternion(), new Vector3());
  const o = new Object3D();
  o.rotation.order = ["XYZ", "YXZ", "ZXY", "ZYX", "YZX", "XZY"][n % 6];
  const r = (n % 2 ? trs(k) : matrix(k)).decompose(o.position, o.quaternion, o.scale);
  out("object " + n + " " + o.rotation.order, [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z, o.rotation.x, o.rotation.y, o.rotation.z]);
}
// Determinants: zero (a zero scale, a singular matrix, -0), negative (one
// or three negative scales), NaN, infinite.
const DET = {
  "zero scale": () => new Matrix4().makeScale(0, 2, 3),
  "-0 scale": () => new Matrix4().makeScale(-0, 2, 3),
  "singular": () => new Matrix4().set(1, 2, 3, 4, 2, 4, 6, 8, 1, 1, 1, 1, 0, 0, 0, 1),
  "one negative": () => new Matrix4().makeScale(-1, 2, 3),
  "three negative": () => new Matrix4().makeScale(-1, -2, -3),
  "mirror rotated": () => new Matrix4().makeRotationY(0.7).multiply(new Matrix4().makeScale(1, -1, 1)),
  "NaN": () => { const m = trs(0); m.elements[5] = NaN; return m; },
  "infinite": () => { const m = trs(0); m.elements[0] = Infinity; return m; },
  "tiny": () => new Matrix4().makeScale(1e-200, 1e-200, 1e-200),
  "huge": () => new Matrix4().makeScale(1e200, 1e200, 1e200),
  "a 180-degree turn about x": () => new Matrix4().makeRotationX(Math.PI),
  "about y": () => new Matrix4().makeRotationY(Math.PI),
  "about z": () => new Matrix4().makeRotationZ(Math.PI),
  "identity": () => new Matrix4(),
};
for (const name of Object.keys(DET)) {
  show(name, DET[name](), new Vector3(), new Quaternion(), new Vector3());
  const o = new Object3D();
  DET[name]().decompose(o.position, o.quaternion, o.scale);
  out(name + " object", [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.rotation.x, o.rotation.y, o.rotation.z]);
}
// The same vector as position and scale.
for (let n = 0; n < 50; n++) { const v = new Vector3(); show("alias " + n, trs(n % 3), v, new Quaternion(), v); }

const log = [];
const cases = {
  "position.x a setter changing the matrix": (m) => { const p = new Vector3(); let x = 0; Object.defineProperty(p, "x", { get() { return x; }, set(v) { log.push("set x"); x = v; m.elements[0] = 5; } }); return [p, new Quaternion(), new Vector3()]; },
  "a proxy position": () => [new Proxy(new Vector3(), { set(o, k, v) { log.push("p " + String(k)); o[k] = v; return true; } }), new Quaternion(), new Vector3()],
  "a string position.y": () => { const p = new Vector3(); p.y = "1"; return [p, new Quaternion(), new Vector3()]; },
  "frozen position": () => [Object.freeze(new Vector3()), new Quaternion(), new Vector3()],
  "a quaternion with its own setFromRotationMatrix": () => { const q = new Quaternion(); q.setFromRotationMatrix = function (m) { log.push("setFromRotationMatrix " + m.elements[0]); return Quaternion.prototype.setFromRotationMatrix.call(this, m); }; return [new Vector3(), q, new Vector3()]; },
  "a scale setter": () => { const s = new Vector3(); let y = 0; Object.defineProperty(s, "y", { get() { return y; }, set(v) { log.push("set y " + v); y = v; } }); return [new Vector3(), new Quaternion(), s]; },
  "a quaternion callback": () => { const q = new Quaternion(); q._onChange(() => log.push("changed " + q.w)); return [new Vector3(), q, new Vector3()]; },
  "determinantAffine on the matrix": (m) => { m.determinantAffine = function () { log.push("det"); return 2; }; return [new Vector3(), new Quaternion(), new Vector3()]; },
  "Vector3.length patched": () => { const l = Vector3.prototype.length; Vector3.prototype.length = function () { log.push("length"); return l.call(this); }; return [new Vector3(), new Quaternion(), new Vector3(), () => { Vector3.prototype.length = l; }]; },
  "Matrix4.copy patched": () => { const c = Matrix4.prototype.copy; Matrix4.prototype.copy = function (m) { log.push("copy"); return c.call(this, m); }; return [new Vector3(), new Quaternion(), new Vector3(), () => { Matrix4.prototype.copy = c; }]; },
  "a string element": (m) => { m.elements[9] = "0.5"; return [new Vector3(), new Quaternion(), new Vector3()]; },
  "elements too short": (m) => { m.elements.length = 15; return [new Vector3(), new Quaternion(), new Vector3()]; },
  "missing scale": () => [new Vector3(), new Quaternion(), undefined],
  "Math.sqrt patched": () => { const f = Math.sqrt; Math.sqrt = function (x) { log.push("sqrt"); return f(x); }; return [new Vector3(), new Quaternion(), new Vector3(), () => { Math.sqrt = f; }]; },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const m = trs(0);
  const [p, q, s, undo] = cases[name](m);
  observe(name, () => m.decompose(p, q, s), m);
  if (undo) undo();
  out(name + " after", [p.x, p.y, p.z, q.x, q.y, q.z, q.w, s ? s.x : 0, s ? s.y : 0, s ? s.z : 0], m.elements);
  print(name + " log " + log.join("|"));
}
