// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// InstancedMesh.getMatrixAt and setMatrixAt: what they leave (the
// matrix, the instance matrices, as bit patterns) for ordinary, integer
// and special values, every index shape (the last instance, past the end,
// negative, fractional, NaN, a string), and every case the kernels must
// refuse.
"use strict";
const { InstancedMesh, BoxGeometry, MeshBasicMaterial, Matrix4 } = THREE;
const N = 40;
function mesh(kind) {
  const m = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), N);
  const a = m.instanceMatrix.array;
  for (let i = 0; i < a.length; i++) a[i] = value(kind);
  return m;
}
function matrix(kind) { const m = new Matrix4(); for (let i = 0; i < 16; i++) m.elements[i] = value(kind); return m; }
const INDICES = [0, 1, N - 1, N, N + 7, -1, -0, 1.5, 0.1, 2.0625, NaN, Infinity, 1e300, "3", undefined, null, true];
function ix(i) { return typeof i === "string" ? JSON.stringify(i) : String(i); }

for (let k = 0; k < 3; k++) {
  const msh = mesh(k);
  for (let i = 0; i < N; i++) {
    const m = matrix(k);
    const r = msh.getMatrixAt(i, m);
    out("get " + k + " " + i + (r === m ? " matrix" : " other"), m.elements);
  }
  for (const i of INDICES) {
    const m = matrix(k);
    observe("get " + k + " at " + ix(i), () => msh.getMatrixAt(i, m), m);
    out("get " + k + " at " + ix(i) + " elements", m.elements);
  }
  for (let i = 0; i < N; i++) {
    const r = msh.setMatrixAt(i, matrix(k));
    if (r !== msh) print("set returned other");
  }
  out("set " + k, msh.instanceMatrix.array);
  for (const i of INDICES) {
    const m2 = mesh(k);
    observe("set " + k + " at " + ix(i), () => m2.setMatrixAt(i, matrix(k)), m2);
    out("set " + k + " at " + ix(i) + " array", m2.instanceMatrix.array);
  }
}

// What the kernels must refuse: the same set-up in both runs.
const log = [];
const msh = () => mesh(0);
const cases = {
  "get: elements too short": () => { const m = msh(), t = new Matrix4(); t.elements = [1, 2, 3]; return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: elements longer": () => { const m = msh(), t = new Matrix4(); t.elements.push(7, 8); return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: a string element": () => { const m = msh(), t = new Matrix4(); t.elements[3] = "x"; return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: frozen elements": () => { const m = msh(), t = new Matrix4(); Object.freeze(t.elements); return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: an accessor element": () => { const m = msh(), t = new Matrix4(); Object.defineProperty(t.elements, 5, { get() { log.push("get 5"); return 0; }, set(v) { log.push("set 5 " + v); } }); return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: fromArray overridden": () => { const m = msh(), t = new Matrix4(); t.fromArray = function (a, o) { log.push("fromArray " + o); return Matrix4.prototype.fromArray.call(this, a, o); }; return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: Float64Array instances": () => { const m = msh(), t = new Matrix4(); m.instanceMatrix.array = Float64Array.from(m.instanceMatrix.array); return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: plain Array instances": () => { const m = msh(), t = new Matrix4(); m.instanceMatrix.array = Array.from(m.instanceMatrix.array); return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: instanceMatrix a getter": () => { const m = msh(), t = new Matrix4(), im = m.instanceMatrix; Object.defineProperty(m, "instanceMatrix", { get() { log.push("instanceMatrix"); return im; } }); return [() => m.getMatrixAt(2, t), () => t.elements]; },
  "get: a proxy matrix": () => { const m = msh(), t = new Matrix4(); const p = new Proxy(t, { get(o, k) { log.push("p " + String(k)); return o[k]; } }); return [() => m.getMatrixAt(2, p), () => t.elements]; },
  "get: the same matrix twice": () => { const m = msh(), t = new Matrix4(); m.getMatrixAt(3, t); return [() => m.getMatrixAt(3, t), () => t.elements]; },
  "set: a string element": () => { const m = msh(), t = matrix(0); t.elements[4] = "1.5"; return [() => m.setMatrixAt(2, t), () => m.instanceMatrix.array.subarray(32, 48)]; },
  "set: a valueOf element": () => { const m = msh(), t = matrix(0); t.elements[4] = { valueOf() { log.push("valueOf"); return 2; } }; return [() => m.setMatrixAt(2, t), () => m.instanceMatrix.array.subarray(32, 48)]; },
  "set: elements too short": () => { const m = msh(), t = new Matrix4(); t.elements.length = 9; return [() => m.setMatrixAt(2, t), () => m.instanceMatrix.array.subarray(32, 48)]; },
  "set: toArray overridden": () => { const m = msh(), t = matrix(0); t.toArray = function (a, o) { log.push("toArray " + o); return a; }; return [() => m.setMatrixAt(2, t), () => m.instanceMatrix.array.subarray(32, 48)]; },
  "set: a slow elements Array": () => { const m = msh(), t = matrix(0); t.elements.extra = 1; return [() => m.setMatrixAt(2, t), () => m.instanceMatrix.array.subarray(32, 48)]; },
  "set: Float64Array instances": () => { const m = msh(), t = matrix(0); m.instanceMatrix.array = new Float64Array(N * 16); return [() => m.setMatrixAt(2, t), () => m.instanceMatrix.array.subarray(32, 48)]; },
  "set: the last instance": () => { const m = msh(), t = matrix(2); return [() => m.setMatrixAt(N - 1, t), () => m.instanceMatrix.array.subarray((N - 1) * 16)]; },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const [f, view] = cases[name]();
  observe(name, f, undefined);
  out(name + " after", view());
  print(name + " log " + log.join("|"));
}
