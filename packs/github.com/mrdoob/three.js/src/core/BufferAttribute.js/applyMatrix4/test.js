// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// BufferAttribute.applyMatrix4 and applyNormalMatrix (this pack and
// ../applyNormalMatrix): what they leave in the attribute's array and what
// they return, as bit patterns, for item sizes 1 to 4, counts that are the
// array's, fractional, 0, NaN, negative and past the array's end, arrays
// whose length is not a multiple of the item size; values random, small
// integers, special (-0, NaN, the infinities, past float32's range,
// subnormal); matrices of every kind (identity, random affine, a
// perspective one, singular, with NaN and -0, compose's, lookAt's, normal
// matrices of them), m.elements an Array, a Float32Array or a
// Float64Array, m a plain object; three's own callers (BufferGeometry's
// rotateX/Y/Z, translate, scale, lookAt and applyMatrix4 on Plane, Box and
// Sphere geometries, normals turning to 0 and NaN); then the calls the
// kernels must refuse, each run both ways with a log of what the
// JavaScript observed. On harness/bundles.sh's marked r187 core.
"use strict";
const { BufferAttribute, Float32BufferAttribute, Int16BufferAttribute, Uint8BufferAttribute, Matrix4, Matrix3, Vector3, Quaternion, Euler,
  PlaneGeometry, BoxGeometry, SphereGeometry } = THREE;
let calls = 0;
function fill(n, kind) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = value(kind); return a; }
function mat4(kind) {
  const m = new Matrix4();
  switch (kind % 8) {
    case 0: return m;
    case 1: return m.compose(new Vector3(value(0), value(0), value(0)), new Quaternion(rnd(), rnd(), rnd(), rnd()).normalize(), new Vector3(value(0), value(0), value(0)));
    case 2: return m.makePerspective(-1, 1, 1, -1, 0.1, 100);
    case 3: { const e = m.elements; for (let i = 0; i < 16; i++) e[i] = value(0); return m; }
    case 4: { const e = m.elements; for (let i = 0; i < 16; i++) e[i] = value(1); return m; }
    case 5: { const e = m.elements; for (let i = 0; i < 16; i++) e[i] = value(2); return m; }
    case 6: return m.makeScale(0, 2, -0);
    default: return m.lookAt(new Vector3(value(0), value(0), value(0)), new Vector3(0, 0, 0), new Vector3(0, 1, 0)).setPosition(1, 2, 3);
  }
}
function both(label, attr, m4) {
  const a = new BufferAttribute(attr.array.slice(), attr.itemSize, attr.normalized); a.count = attr.count;
  const r = a.applyMatrix4(m4);
  out(label + " m4 " + (r === a ? "this" : "other"), a.array);
  const b = new BufferAttribute(attr.array.slice(), attr.itemSize, attr.normalized); b.count = attr.count;
  const n = new Matrix3().getNormalMatrix(m4);
  const r2 = b.applyNormalMatrix(n);
  out(label + " n3 " + (r2 === b ? "this" : "other"), b.array);
  const c = new BufferAttribute(attr.array.slice(), attr.itemSize, attr.normalized); c.count = attr.count;
  const m3 = new Matrix3(); for (let i = 0; i < 9; i++) m3.elements[i] = m4.elements[i];
  c.applyNormalMatrix(m3);
  out(label + " m3", c.array);
}
let k = 0;
for (const size of [3, 1, 2, 4]) {
  for (const len of [0, 1, 2, 3, 4, 7, 9, 12, 13, 30]) {
    for (let kind = 0; kind < 3; kind++) {
      const attr = new BufferAttribute(fill(len, kind), size);
      both(`size ${size} len ${len} kind ${kind}`, attr, mat4(k++));
    }
  }
}
// Counts other than the array's own.
for (const count of [0, -1, -0, 0.5, 1.5, 2, 2.0000001, 3, 5, 9, 100, 1e6, NaN, Infinity * 0]) {
  const attr = new BufferAttribute(fill(9, 0), 3); attr.count = count;
  both(`count ${count}`, attr, mat4(k++));
}
// Specials in the positions.
const SP = [0, -0, NaN, Infinity, -Infinity, 1e38, 3.4e38, -3.4e38, 1e-45, 1.4e-45, 2 ** 24 + 1, 65504];
for (let i = 0; i < SP.length; i++) for (let j = 0; j < 8; j++) {
  const a = new Float32Array([SP[i], SP[(i + j) % SP.length], SP[(i + 2 * j) % SP.length], 1, -2, 3]);
  both(`special ${i} ${j}`, new BufferAttribute(a, 3), mat4(j));
}
// Matrices given other ways: elements a Float32Array, a Float64Array, m a plain object, a shared matrix.
for (let i = 0; i < 6; i++) {
  const m = mat4(i + 1), e = m.elements.slice();
  for (const el of [new Float32Array(e), new Float64Array(e), e.concat([7, 8]), e]) {
    const a = new BufferAttribute(fill(12, i % 3), 3);
    a.applyMatrix4({ elements: el });
    out(`plain m4 ${i} ${el.constructor.name} ${el.length}`, a.array);
    const b = new BufferAttribute(fill(12, i % 3), 3);
    b.applyNormalMatrix({ elements: el });
    out(`plain n3 ${i} ${el.constructor.name} ${el.length}`, b.array);
  }
}
// three's own callers.
function digest(label, a) {
  let h = 0x811c9dc5;
  const dv = new DataView(new ArrayBuffer(4));
  for (let i = 0; i < a.length; i++) { const x = a[i]; dv.setFloat32(0, x === x ? x : NaN); h = Math.imul(h ^ dv.getUint32(0), 0x01000193); }
  print(label + " " + a.length + " " + (h >>> 0).toString(16));
}
function geo(label, g) { for (const name of ["position", "normal"]) digest(label + " " + name, g.attributes[name].array); }
const pl = new PlaneGeometry(7500, 7500, 255, 255); pl.rotateX(-Math.PI / 2); geo("terrain plane", pl);
const bx = new BoxGeometry(1, 2, 3, 4, 5, 6); bx.rotateY(0.3).rotateZ(-1.1).translate(1, -2, 3).scale(2, -0.5, 0); geo("box", bx);
const sp = new SphereGeometry(2, 32, 16); sp.lookAt(new Vector3(1, 1, 1)); sp.applyMatrix4(mat4(3)); geo("sphere", sp);
const sp2 = new SphereGeometry(1, 8, 6); sp2.scale(0, 0, 0); geo("sphere flattened", sp2);
const sp3 = new SphereGeometry(1, 8, 6); sp3.applyMatrix4(new Matrix4().set(NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)); geo("sphere NaN", sp3);

// Must fall back, with what the JavaScript observed.
const log = [];
function attr3() { return new BufferAttribute(fill(12, 0), 3); }
const cases = {
  "normalized Int16 normals": () => [new Int16BufferAttribute([1000, -2000, 3000, 32767, 0, -32768], 3, true)],
  "normalized Uint8": () => [new Uint8BufferAttribute([10, 20, 30, 255, 0, 128], 3, true)],
  "a Float64Array": () => [new BufferAttribute(new Float64Array([1.1, 2.2, 3.3, 4.4, 5.5, 6.6]), 3)],
  "an Array": () => { const a = attr3(); a.array = [1, 2, 3, 4, 5, 6]; a.count = 2; return [a]; },
  "a getter on count": () => { const a = attr3(); Object.defineProperty(a, "count", { get() { log.push("get count"); return 4; } }); return [a]; },
  "a string count": () => { const a = attr3(); a.count = "2"; return [a]; },
  "itemSize 1.5": () => { const a = attr3(); a.itemSize = 1.5; return [a]; },
  "itemSize 0": () => { const a = attr3(); a.itemSize = 0; a.count = 3; return [a]; },
  "itemSize a string": () => { const a = attr3(); a.itemSize = "3"; return [a]; },
  "normalized 0": () => { const a = attr3(); a.normalized = 0; return [a]; },
  "getX on the attribute": () => { const a = attr3(); a.getX = function (i) { log.push("getX " + i); return BufferAttribute.prototype.getX.call(this, i); }; return [a]; },
  "setXYZ patched": () => { const f = BufferAttribute.prototype.setXYZ; BufferAttribute.prototype.setXYZ = function (i, x, y, z) { log.push("setXYZ " + i); return f.call(this, i, x, y, z); }; return [attr3(), () => { BufferAttribute.prototype.setXYZ = f; }]; },
  "Vector3.applyMatrix4 patched": () => { const f = Vector3.prototype.applyMatrix4; Vector3.prototype.applyMatrix4 = function (m) { log.push("v.applyMatrix4"); return f.call(this, m); }; return [attr3(), () => { Vector3.prototype.applyMatrix4 = f; }]; },
  "Vector3.applyNormalMatrix patched": () => { const f = Vector3.prototype.applyNormalMatrix; Vector3.prototype.applyNormalMatrix = function (m) { log.push("v.applyNormalMatrix"); return f.call(this, m); }; return [attr3(), () => { Vector3.prototype.applyNormalMatrix = f; }]; },
  "Vector3.normalize patched": () => { const f = Vector3.prototype.normalize; Vector3.prototype.normalize = function () { log.push("normalize"); return this; }; return [attr3(), () => { Vector3.prototype.normalize = f; }]; },
  "Vector3.length patched": () => { const f = Vector3.prototype.length; Vector3.prototype.length = function () { log.push("length"); return 2; }; return [attr3(), () => { Vector3.prototype.length = f; }]; },
  "Vector3.fromBufferAttribute patched": () => { const f = Vector3.prototype.fromBufferAttribute; Vector3.prototype.fromBufferAttribute = function (a, i) { log.push("from " + i); return f.call(this, a, i); }; return [attr3(), () => { Vector3.prototype.fromBufferAttribute = f; }]; },
  "Math.sqrt patched": () => { const f = Math.sqrt; Math.sqrt = function (v) { log.push("sqrt"); return f(v); }; return [attr3(), () => { Math.sqrt = f; }]; },
  "Math replaced": () => { const M = Math, fake = Object.create(null); for (const n of Object.getOwnPropertyNames(M)) fake[n] = M[n]; fake.sqrt = (v) => { log.push("fake sqrt"); return M.sqrt(v); }; globalThis.Math = fake; return [attr3(), () => { globalThis.Math = M; }]; },
  "a plain object as this": () => { const a = attr3(); return [{ array: a.array, count: 4, itemSize: 3, normalized: false }]; },
  "an attribute as this, its prototype's methods": () => { const a = attr3(); const o = Object.create(BufferAttribute.prototype); o.array = a.array; o.count = 4; o.itemSize = 3; o.normalized = false; return [o]; },
};
const mcases = {
  "a short m.elements": () => ({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0] }),
  "a hole in m.elements": () => { const e = new Matrix4().elements.slice(); delete e[5]; return { elements: e }; },
  "a getter element": () => { const e = new Matrix4().elements.slice(); Object.defineProperty(e, 3, { get() { log.push("get e3"); return 0; } }); return { elements: e }; },
  "a string element": () => { const e = new Matrix4().elements.slice(); e[0] = "2"; return { elements: e }; },
  "elements behind a getter": () => { const e = new Matrix4().elements.slice(); return { get elements() { log.push("get elements"); return e; } }; },
  "a proxy matrix": () => new Proxy(new Matrix4(), { get(o, p) { log.push("m " + String(p)); return o[p]; } }),
  "elements inherited": () => Object.create(new Matrix4()),
  "elements sharing the array's bytes": "share",
};
const ATTRS = ["applyMatrix4", "applyNormalMatrix"];
for (const fn of ATTRS) {
  for (const name of Object.keys(cases)) {
    log.length = 0;
    const args = cases[name]();
    const undo = args.length > 1 ? args[1] : null;
    const a = args[0];
    let r;
    try { r = BufferAttribute.prototype[fn].call(a, fn === "applyMatrix4" ? mat4(1) : new Matrix3().getNormalMatrix(mat4(1))); } catch (e) { r = "threw " + e; }
    if (undo) undo();
    out(`fallback ${fn} ${name} ${r === a ? "this" : typeof r} [${log.join(";")}]`, Array.from(a.array));
  }
  for (const name of Object.keys(mcases)) {
    log.length = 0;
    const a = attr3();
    let m = mcases[name];
    if (m === "share") { const buf = new Float32Array(64); buf.set(new Matrix4().makeRotationX(0.5).elements); a.array = buf.subarray(16); a.count = 16; m = { elements: buf.subarray(0, 32) }; }
    else m = m();
    let r;
    try { r = a[fn](m); } catch (e) { r = "threw " + e; }
    out(`fallback ${fn} ${name} ${r === a ? "this" : typeof r} [${log.join(";")}]`, Array.from(a.array));
  }
}
