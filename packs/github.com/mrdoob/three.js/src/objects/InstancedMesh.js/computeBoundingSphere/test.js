// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// InstancedMesh.computeBoundingSphere: the sphere it leaves, as bit
// patterns, over instances placed by random transforms (negative, zero
// and huge scales, a projective row), raw random and special matrices,
// identical instances (union's equal-centre case), geometry spheres that
// are empty, a point, -0 or NaN; counts of 0, 1, many, the whole array;
// and every case the kernel must refuse.
"use strict";
globalThis.console = { warn: (...a) => print("warn " + a.join(" ")), log: print, error: print };
const { InstancedMesh, BoxGeometry, SphereGeometry, BufferGeometry, MeshBasicMaterial, Matrix4, Vector3, Quaternion, Sphere } = THREE;
function trs(kind) {
  const q = new Quaternion(value(0), value(0), value(0), value(0)).normalize();
  const s = new Vector3(value(kind), value(kind), value(kind));
  return new Matrix4().compose(new Vector3(value(0), value(0), value(0)), q, s);
}
function raw(kind) { const m = new Matrix4(); for (let i = 0; i < 16; i++) m.elements[i] = value(kind); return m; }
function mesh(n, fill, geometry) {
  const m = new InstancedMesh(geometry || new BoxGeometry(), new MeshBasicMaterial(), n);
  for (let i = 0; i < n; i++) m.setMatrixAt(i, fill(i));
  return m;
}
// a geometry whose sphere is off the origin, so the instance's whole
// matrix (its projective row included) moves the centre
function off(kind) { const g = new BoxGeometry(); g.boundingSphere = new Sphere(new Vector3(value(kind), value(kind), value(kind)), Math.abs(value(kind))); return g; }
function show(label, m) {
  observe(label, () => m.computeBoundingSphere(), undefined);
  const s = m.boundingSphere;
  out(label + " sphere", s ? [s.center.x, s.center.y, s.center.z, s.radius] : []);
}
for (let n = 0; n < 60; n++) {
  const k = n % 3;
  show("trs " + n, mesh(1 + (n * 7) % 50, () => trs(k)));
  show("raw " + n, mesh(1 + (n * 5) % 20, () => raw(k)));
  // a projective row: w is not 1
  show("projective " + n, mesh(10, () => { const m = trs(0); m.elements[3] = value(0) / 50; m.elements[7] = value(0) / 50; m.elements[11] = value(0) / 50; return m; }, off(0)));
  show("off-centre trs " + n, mesh(1 + (n * 3) % 40, () => trs(k), off(k)));
}
show("count 0", mesh(0, () => trs(0)));
show("one", mesh(1, () => trs(0)));
show("identical", mesh(30, () => new Matrix4().makeTranslation(1, 2, 3)));
show("identical, scales differ", mesh(30, (i) => new Matrix4().makeScale((i * 3) % 7, (i * 3) % 7, (i * 3) % 7)));
show("zero scale", mesh(20, (i) => new Matrix4().makeScale(0, 0, 0).setPosition(i, 0, 0)));
show("instance grid", mesh(400, (i) => new Matrix4().makeScale(1, 2, 1).setPosition(i % 20 - 10, i % 3, Math.floor(i / 20) - 10)));
show("a sphere geometry", mesh(50, () => trs(0), new SphereGeometry(2, 8, 6)));
for (const [c, r] of [[[0, 0, 0], -1], [[1, 2, 3], 0], [[1, 2, 3], -0], [[0, 0, 0], NaN], [[NaN, 0, 0], 1], [[1e300, 0, 0], 1e300], [[-0, -0, -0], 0.5]]) {
  const g = new BoxGeometry();
  g.boundingSphere = new Sphere(new Vector3(c[0], c[1], c[2]), r);
  show("geometry sphere " + c + " " + r, mesh(25, () => trs(0), g));
}
// the mesh's own count below the array's
{ const m = mesh(30, () => trs(0)); m.count = 12; show("count below", m); }
// computed twice: the second starts from an empty sphere again
{ const m = mesh(30, () => trs(0)); m.computeBoundingSphere(); m.setMatrixAt(3, trs(2)); show("twice", m); }

const log = [];
const cases = {
  "count past the array": (m) => { m.count = 31; },
  "count fractional": (m) => { m.count = 2.5; },
  "count a string": (m) => { m.count = "4"; },
  "count NaN": (m) => { m.count = NaN; },
  "count negative": (m) => { m.count = -3; },
  "the geometry's sphere is the mesh's": (m) => { m.geometry.computeBoundingSphere(); m.boundingSphere = m.geometry.boundingSphere; },
  "getMatrixAt on the mesh": (m) => { m.getMatrixAt = function (i, t) { log.push("get " + i); return InstancedMesh.prototype.getMatrixAt.call(this, i, t); }; },
  "Sphere.union patched": () => { const u = Sphere.prototype.union; Sphere.prototype.union = function (s) { log.push("union"); return u.call(this, s); }; return () => { Sphere.prototype.union = u; }; },
  "Vector3.setLength patched": () => { const f = Vector3.prototype.setLength; Vector3.prototype.setLength = function (l) { log.push("setLength"); return f.call(this, l); }; return () => { Vector3.prototype.setLength = f; }; },
  "Matrix4.getMaxScaleOnAxis patched": () => { const f = Matrix4.prototype.getMaxScaleOnAxis; Matrix4.prototype.getMaxScaleOnAxis = function () { log.push("max"); return f.call(this); }; return () => { Matrix4.prototype.getMaxScaleOnAxis = f; }; },
  "the mesh's sphere a subclass": (m) => { class S extends Sphere { expandByPoint(p) { log.push("expand"); return super.expandByPoint(p); } } m.boundingSphere = new S(); },
  "a centre with an x setter": (m) => { m.boundingSphere = new Sphere(); let x = 0; Object.defineProperty(m.boundingSphere.center, "x", { get() { return x; }, set(v) { log.push("x " + v); x = v; } }); },
  "a frozen centre": (m) => { m.boundingSphere = new Sphere(); Object.freeze(m.boundingSphere.center); },
  "the geometry's radius a string": (m) => { m.geometry.computeBoundingSphere(); m.geometry.boundingSphere.radius = "2"; },
  "the geometry's sphere a getter": (m) => { m.geometry.computeBoundingSphere(); const s = m.geometry.boundingSphere; Object.defineProperty(m.geometry, "boundingSphere", { get() { log.push("gs"); return s; } }); },
  "plain Array instances": (m) => { m.instanceMatrix.array = Array.from(m.instanceMatrix.array); },
  "Float64Array instances": (m) => { m.instanceMatrix.array = Float64Array.from(m.instanceMatrix.array); },
  "Math.sqrt patched": () => { const f = Math.sqrt; Math.sqrt = function (x) { log.push("sqrt"); return f(x); }; return () => { Math.sqrt = f; }; },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const m = mesh(30, () => trs(0));
  const undo = cases[name](m);
  show(name, m);
  if (undo) undo();
  print(name + " log " + log.join("|").slice(0, 200));
}
