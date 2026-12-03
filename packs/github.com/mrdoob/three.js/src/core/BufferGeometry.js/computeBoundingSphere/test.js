// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// BufferGeometry.computeBoundingSphere: the sphere it leaves (its centre
// and radius, as bit patterns), what it logged, and the bounding sphere
// object's identity, for three's own geometries (plane, box, sphere,
// torus knot, the drawrange example's preallocated lines: all zeros) and
// for positions random, small integers and special (-0, NaN, the
// infinities, past float32's range), item sizes 1 to 4, counts that are
// the array's, fractional, 0, NaN, negative and past the array's end,
// arrays whose length is not a multiple of the item size, an empty
// geometry, a bounding sphere already there; then the calls the kernel
// must refuse (morph targets, normalized or Float64 or interleaved
// positions, methods and Math patched or replaced, a centre that cannot
// be stored to), each run both ways with a log of what the JavaScript
// observed. Needs THREE with upstream's dev BufferGeometry (its hash):
// harness/addons.sh's bundle.
"use strict";
const log = [];
globalThis.console = { warn: (...a) => log.push("warn " + a[0]), log: print, error: (...a) => log.push("error " + a[0]) };
const { BufferGeometry, BufferAttribute, Float32BufferAttribute, Int16BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute,
  PlaneGeometry, BoxGeometry, SphereGeometry, TorusKnotGeometry, Sphere, Vector3, Box3 } = THREE;
function show(label, g, r) {
  const s = g.boundingSphere;
  out(label + (r === undefined ? "" : " returned " + typeof r) + " [" + log.join(";") + "]", s ? [s.center.x, s.center.y, s.center.z, s.radius] : "none");
  log.length = 0;
}
function fill(n, kind) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = value(kind); return a; }
function geo(array, size, count) {
  const g = new BufferGeometry();
  const a = new BufferAttribute(array, size);
  if (count !== undefined) a.count = count;
  g.setAttribute("position", a);
  return g;
}
function run(label, g) { let r; try { r = g.computeBoundingSphere(); } catch (e) { log.push("threw " + e); } show(label, g, r); }
run("plane", new PlaneGeometry(7500, 7500, 63, 63));
run("box", new BoxGeometry(1, 2, 3, 4, 5, 6).translate(10, -20, 0.5));
run("sphere", new SphereGeometry(3, 32, 16).scale(1, -2, 0.5));
run("torus knot", new TorusKnotGeometry(10, 3, 100, 16));
run("drawrange lines", geo(new Float32Array(3000 * 3), 3));
run("empty", new BufferGeometry());
for (const size of [3, 1, 2, 4]) {
  for (const len of [0, 1, 2, 3, 4, 5, 7, 9, 12, 13, 30, 31]) {
    for (let kind = 0; kind < 3; kind++) run(`size ${size} len ${len} kind ${kind}`, geo(fill(len, kind), size));
  }
}
for (const count of [0, -1, -0, 0.5, 1.5, 2, 3, 3.0000001, 4, 5, 9, 100, NaN]) run(`count ${count}`, geo(fill(12, 0), 3, count));
for (const count of [1, 3, 0.5]) for (const len of [0, 1, 2]) run(`count ${count} past an array of ${len}`, geo(fill(len, 0), 3, count));
const SP = [0, -0, NaN, Infinity, -Infinity, 1e38, 3.4e38, -3.4e38, 1e-45, 2 ** 24 + 1];
for (let i = 0; i < SP.length; i++) for (let j = 0; j < SP.length; j++) {
  run(`special ${i} ${j}`, geo(new Float32Array([SP[i], 1, -2, SP[j], SP[i], 3, -0, -0, -0]), 3));
}
run("all -0", geo(new Float32Array([-0, -0, -0, -0, -0, -0]), 3));
run("+0 and -0", geo(new Float32Array([0, -0, 0, -0, 0, -0]), 3));
for (let n = 0; n < 40; n++) run(`random ${n}`, geo(fill(3 * (1 + n * 7), n % 3), 3));
{ const g = geo(fill(30, 0), 3); g.boundingSphere = new Sphere(new Vector3(9, 9, 9), 99); const c = g.boundingSphere.center; run("a sphere there", g); out("same centre " + (g.boundingSphere.center === c)); }
{ const g = geo(fill(30, 0), 3); run("twice 1", g); g.attributes.position.array[4] = 1e6; run("twice 2", g); }

// Must fall back, with what the JavaScript observed.
function g12() { return geo(fill(12, 0), 3); }
const cases = {
  "morph targets": () => { const g = g12(); g.morphAttributes.position = [new BufferAttribute(fill(12, 0), 3)]; return g; },
  "relative morph targets": () => { const g = g12(); g.morphAttributes.position = [new BufferAttribute(fill(12, 1), 3)]; g.morphTargetsRelative = true; return g; },
  "an empty morph list": () => { const g = g12(); g.morphAttributes.position = []; return g; },
  "normalized Int16 positions": () => { const g = new BufferGeometry(); g.setAttribute("position", new Int16BufferAttribute([1000, -2000, 3000, 32767, 0, -32768], 3, true)); return g; },
  "Int16 positions": () => { const g = new BufferGeometry(); g.setAttribute("position", new Int16BufferAttribute([1000, -2000, 3000, 32767, 0, -32768], 3)); return g; },
  "Float64 positions": () => geo(new Float64Array([1.1, 2.2, 3.3, -4.4, 5.5, 6.6]), 3),
  "interleaved positions": () => { const g = new BufferGeometry(); const ib = new InterleavedBuffer(fill(24, 0), 6); g.setAttribute("position", new InterleavedBufferAttribute(ib, 3, 0)); return g; },
  "getX on the attribute": () => { const g = g12(); g.attributes.position.getX = function (i) { log.push("getX " + i); return BufferAttribute.prototype.getX.call(this, i); }; return g; },
  "a getter on count": () => { const g = g12(); Object.defineProperty(g.attributes.position, "count", { get() { log.push("get count"); return 4; } }); return g; },
  "a string count": () => { const g = g12(); g.attributes.position.count = "4"; return g; },
  "itemSize 1.5": () => { const g = g12(); g.attributes.position.itemSize = 1.5; return g; },
  "normalized 0": () => { const g = g12(); g.attributes.position.normalized = 0; return g; },
  "Vector3.min patched": () => { const f = Vector3.prototype.min; Vector3.prototype.min = function (v) { log.push("min"); return f.call(this, v); }; return [g12(), () => { Vector3.prototype.min = f; }]; },
  "Vector3.distanceToSquared patched": () => { const f = Vector3.prototype.distanceToSquared; Vector3.prototype.distanceToSquared = function (v) { log.push("d2"); return f.call(this, v); }; return [g12(), () => { Vector3.prototype.distanceToSquared = f; }]; },
  "Vector3.fromBufferAttribute patched": () => { const f = Vector3.prototype.fromBufferAttribute; Vector3.prototype.fromBufferAttribute = function (a, i) { log.push("from " + i); return f.call(this, a, i); }; return [g12(), () => { Vector3.prototype.fromBufferAttribute = f; }]; },
  "Box3.expandByPoint patched": () => { const f = Box3.prototype.expandByPoint; Box3.prototype.expandByPoint = function (p) { log.push("expand"); return f.call(this, p); }; return [g12(), () => { Box3.prototype.expandByPoint = f; }]; },
  "Box3.getCenter patched": () => { const f = Box3.prototype.getCenter; Box3.prototype.getCenter = function (t) { log.push("centre"); return f.call(this, t).addScalar(1); }; return [g12(), () => { Box3.prototype.getCenter = f; }]; },
  "Box3.setFromBufferAttribute patched": () => { const f = Box3.prototype.setFromBufferAttribute; Box3.prototype.setFromBufferAttribute = function (a) { log.push("setFrom"); return f.call(this, a); }; return [g12(), () => { Box3.prototype.setFromBufferAttribute = f; }]; },
  "Math.max patched": () => { const f = Math.max; Math.max = function (a, b) { log.push("max"); return f(a, b); }; return [g12(), () => { Math.max = f; }]; },
  "Math.min a getter": () => { const f = Math.min; Object.defineProperty(Math, "min", { get() { log.push("get min"); return f; }, configurable: true }); return [g12(), () => { Object.defineProperty(Math, "min", { value: f, writable: true, configurable: true }); }]; },
  "Math replaced": () => { const M = Math, fake = Object.create(null); for (const n of Object.getOwnPropertyNames(M)) fake[n] = M[n]; fake.max = (a, b) => { log.push("fake max"); return M.max(a, b); }; globalThis.Math = fake; return [g12(), () => { globalThis.Math = M; }]; },
  "a setter on the centre's x": () => { const g = g12(); g.boundingSphere = new Sphere(); let v = 0; Object.defineProperty(g.boundingSphere.center, "x", { get() { return v; }, set(n) { log.push("set x " + n); v = n; } }); return g; },
  "a frozen centre": () => { const g = g12(); g.boundingSphere = new Sphere(); Object.freeze(g.boundingSphere.center); return g; },
  "a plain centre": () => { const g = g12(); g.boundingSphere = new Sphere(); g.boundingSphere.center = { x: 0, y: 0, z: 0 }; return g; },
  "a proxy attribute": () => { const g = g12(); g.attributes.position = new Proxy(g.attributes.position, { get(o, p) { if (p === "count") log.push("proxy count"); return o[p]; } }); return g; },
  "a short array (taken: past its end, NaN)": () => geo(fill(4, 0), 3, 3),
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  let c = cases[name]();
  let undo = null;
  if (Array.isArray(c)) { undo = c[1]; c = c[0]; }
  let r;
  try { r = c.computeBoundingSphere(); } catch (e) { log.push("threw " + e); }
  if (undo) undo();
  show("fallback " + name, c, r);
}
