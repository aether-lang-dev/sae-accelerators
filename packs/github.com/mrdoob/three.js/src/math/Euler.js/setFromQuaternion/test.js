// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Euler.setFromQuaternion: the angles and order it leaves, the callback,
// as bit patterns, for unit, random, integer and special quaternions,
// every order given and defaulted, update true, false, defaulted or other,
// quaternions at the gimbal-lock threshold, and every case the kernel
// must refuse (an order three does not know: it warns).
"use strict";
globalThis.console = { warn: (...a) => print("warn " + a.join(" ")), log: print, error: print };
const { Euler, Quaternion, Matrix4, Vector3 } = THREE;
const ORDERS = ["XYZ", "YXZ", "ZXY", "ZYX", "YZX", "XZY"];
const UPDATES = [undefined, true, false, 1, "yes"];
function quat(kind) {
  const q = new Quaternion(value(kind), value(kind), value(kind), value(kind));
  return kind === 0 && rnd() < 0.7 ? q.normalize() : q;
}
let calls = 0;
function euler(order) { const e = new Euler(0, 0, 0, order); e._onChange(() => calls++); return e; }
function show(label, e, r) { out(label + (r === e ? " this" : " other") + " " + e.order + " calls " + calls, [e.x, e.y, e.z]); calls = 0; }
for (let n = 0; n < 1200; n++) {
  const k = n % 3, e = euler(ORDERS[n % 6]);
  const given = n % 7 === 0 ? undefined : ORDERS[(n >> 1) % 6];
  const u = UPDATES[n % 5];
  const r = e.setFromQuaternion(quat(k), given, u);
  show("q " + n + " " + given + " " + u, e, r);
}
// At the threshold: |m| near 0.9999999 for each order's own element.
for (const order of ORDERS) {
  for (const a of [Math.PI / 2, Math.PI / 2 - 1e-4, Math.PI / 2 - 4.4e-4, Math.PI / 2 - 4.5e-4, -Math.PI / 2, 0, -0, Math.PI]) {
    for (const axis of ["x", "y", "z"]) {
      const q = new Quaternion().setFromAxisAngle(new Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0), a);
      const e = euler("XYZ");
      show("lock " + order + " " + axis + " " + a, e, e.setFromQuaternion(q, order));
    }
  }
}
// Specials, -0.
for (const q of [new Quaternion(0, 0, 0, 0), new Quaternion(-0, -0, -0, 1), new Quaternion(NaN, 0, 0, 1), new Quaternion(Infinity, 0, 0, 1), new Quaternion(1e200, 1e200, 0, 0)]) {
  for (const order of ORDERS) { const e = euler(order); show("special " + order + " " + q.x, e, e.setFromQuaternion(q)); }
}

const log = [];
const cases = {
  "an unknown order": (e) => [quat(0), "ABC", true],
  "an order that is a String object": (e) => [quat(0), new String("XYZ"), true],
  "an unknown this._order": (e) => { e._order = "QQQ"; return [quat(0), undefined, false]; },
  "a q._x getter": () => { const q = quat(0); const x = q._x; Object.defineProperty(q, "_x", { get() { log.push("get _x"); return x; } }); return [q, "XYZ", true]; },
  "a proxy q": () => [new Proxy(quat(0), { get(o, k) { log.push("q " + String(k)); return o[k]; } }), "XYZ", true],
  "a string q._w": () => { const q = quat(0); q._w = "1"; return [q, "XYZ", true]; },
  "a plain object q": () => [{ _x: 0.1, _y: 0.2, _z: 0.3, _w: 0.9 }, "YXZ", true],
  "an _x setter on the euler": (e) => { let v = 0; Object.defineProperty(e, "_x", { get() { return v; }, set(n) { log.push("set _x " + n); v = n; } }); return [quat(0), "XYZ", true]; },
  "frozen euler": (e) => { Object.freeze(e); return [quat(0), "XYZ", true]; },
  "setFromRotationMatrix on the euler": (e) => { e.setFromRotationMatrix = function (m, o, u) { log.push("sfrm " + o + " " + u); return Euler.prototype.setFromRotationMatrix.call(this, m, o, u); }; return [quat(0), undefined, undefined]; },
  "Matrix4.compose patched": () => { const c = Matrix4.prototype.compose; Matrix4.prototype.compose = function (p, q, s) { log.push("compose"); return c.call(this, p, q, s); }; return [quat(0), "ZYX", true, () => { Matrix4.prototype.compose = c; }]; },
  "Math.atan2 patched": () => { const f = Math.atan2; Math.atan2 = function (y, x) { log.push("atan2"); return f(y, x); }; return [quat(0), "XYZ", true, () => { Math.atan2 = f; }]; },
  "Math replaced": () => { const q = quat(0), M = Math, fake = Object.create(null); for (const k of Object.getOwnPropertyNames(M)) fake[k] = M[k]; fake.asin = (x) => { log.push("asin"); return M.asin(x); }; globalThis.Math = fake; return [q, "XYZ", true, () => { globalThis.Math = M; }]; },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const e = euler("XYZ");
  const [q, order, u, undo] = cases[name](e);
  observe(name, () => e.setFromQuaternion(q, order, u), e);
  if (undo) undo();
  out(name + " after " + String(e._order) + " calls " + calls, [e._x, e._y, e._z]);
  calls = 0;
  print(name + " log " + log.join("|"));
}
