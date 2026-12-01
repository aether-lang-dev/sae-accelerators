// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// BufferGeometry.computeVertexNormals (and normalizeNormals, which it calls):
// the normals it leaves, as bit patterns, for ordinary, integer and special
// positions; Uint8/16/32 indices; degenerate triangles; normals allocated or
// reset; three's own geometries; and every case the kernels must refuse.
"use strict";
const { BufferGeometry, BufferAttribute, Float32BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute,
  SphereGeometry, TorusKnotGeometry, Vector3 } = THREE;

function geometry(nverts, ntris, kind, IndexType, degenerate) {
  const g = new BufferGeometry();
  const pos = new Float32Array(nverts * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = value(kind);
  g.setAttribute("position", new BufferAttribute(pos, 3));
  if (IndexType) {
    const idx = new IndexType(ntris * 3);
    for (let i = 0; i < idx.length; i++) idx[i] = Math.floor(rnd() * nverts);
    if (degenerate) for (let i = 0; i + 2 < idx.length; i += 9) idx[i + 1] = idx[i];
    g.setIndex(new BufferAttribute(idx, 1));
  }
  return g;
}
function show(label, g) {
  const n = g.getAttribute("normal");
  out(label, n ? n.array : [], n ? n.version : -1);
}
function run(label, g) { observe(label, () => g.computeVertexNormals(), undefined); show(label, g); }

for (let n = 0; n < 60; n++) {
  const k = n % 3;
  const types = [Uint16Array, Uint32Array, Uint8Array];
  run("indexed " + n, geometry(40, 30, k, types[n % 3], n % 2 === 0));
  run("soup " + n, geometry(30, 0, k, null));
  // Normals already there, of the right count: the reset path.
  const g = geometry(40, 30, k, Uint16Array, false);
  g.setAttribute("normal", new BufferAttribute(new Float32Array(40 * 3).map(() => value(k)), 3));
  run("reset " + n, g);
}
// three's own.
run("sphere", new SphereGeometry(1, 32, 16));
run("torusknot", new TorusKnotGeometry());
run("torusknot soup", new TorusKnotGeometry(1, 0.4, 32, 8).toNonIndexed());
// normalizeNormals alone: zero, NaN, huge, tiny.
{
  const g = new BufferGeometry();
  g.setAttribute("normal", new BufferAttribute(new Float32Array([0, 0, 0, NaN, 1, 1, 3e38, 3e38, 3e38, 1e-45, 0, 0, -0, -0, -0, 1, 2, 3]), 3));
  observe("normalizeNormals", () => g.normalizeNormals(), undefined);
  show("normalizeNormals", g);
}

// What the kernels must refuse: each case is set up the same way in both runs.
const log = [];
const refuse = {
  "normalized Int16 positions": () => { const g = geometry(20, 10, 1, Uint16Array); const p = new Int16Array(60).map(() => Math.floor(rnd() * 2000 - 1000)); g.setAttribute("position", new BufferAttribute(p, 3, true)); return g; },
  "Float64Array positions": () => { const g = geometry(20, 10, 0, Uint16Array); g.setAttribute("position", new BufferAttribute(Float64Array.from(g.getAttribute("position").array), 3)); return g; },
  "interleaved positions": () => { const g = geometry(20, 10, 0, Uint16Array); const ib = new InterleavedBuffer(new Float32Array(20 * 4).map(() => value(0)), 4); g.setAttribute("position", new InterleavedBufferAttribute(ib, 3, 0)); return g; },
  "getX overridden on the instance": () => { const g = geometry(20, 10, 0, Uint16Array); const p = g.getAttribute("position"); p.getX = function (i) { log.push("getX"); return BufferAttribute.prototype.getX.call(this, i); }; return g; },
  "an index out of range": () => { const g = geometry(20, 10, 0, Uint16Array); g.index.array[7] = 500; return g; },
  "index count not a multiple of 3": () => { const g = geometry(20, 10, 0, Uint16Array); g.setIndex(new BufferAttribute(g.index.array.slice(0, 29), 1)); return g; },
  "itemSize 2 positions": () => { const g = geometry(20, 10, 0, Uint16Array); g.setAttribute("position", new BufferAttribute(new Float32Array(40).map(() => value(0)), 2)); return g; },
  "a getter on position.array": () => { const g = geometry(20, 10, 0, Uint16Array); const p = g.getAttribute("position"); const a = p.array; Object.defineProperty(p, "array", { get() { log.push("array"); return a; } }); return g; },
  "a proxy position attribute": () => { const g = geometry(20, 10, 0, Uint16Array); g.attributes.position = new Proxy(g.attributes.position, { get(o, k) { log.push("p " + String(k)); return o[k]; } }); return g; },
  "normals sharing the positions' buffer": () => { const g = geometry(20, 10, 0, Uint16Array); const p = g.getAttribute("position"); g.setAttribute("normal", new BufferAttribute(new Float32Array(p.array.buffer), 3)); return g; },
  "an index array of Int32": () => { const g = geometry(20, 10, 0, Uint16Array); g.setIndex(new BufferAttribute(Int32Array.from(g.index.array), 1)); return g; },
  "soup with a count not a multiple of 3": () => geometry(31, 0, 0, null),
};
for (const name of Object.keys(refuse)) {
  log.length = 0;
  const g = refuse[name]();
  run(name, g);
  print(name + " log " + log.join("|"));
}
// Methods replaced on the prototypes, then put back.
{
  const add = Vector3.prototype.add;
  Vector3.prototype.add = function (v) { log.push("add"); return add.call(this, v); };
  log.length = 0;
  run("Vector3.add replaced", geometry(20, 10, 0, Uint16Array));
  print("Vector3.add replaced log " + log.length);
  Vector3.prototype.add = add;
  const normalize = Vector3.prototype.normalize;
  Vector3.prototype.normalize = function () { log.push("n"); return normalize.call(this); };
  log.length = 0;
  run("Vector3.normalize replaced", geometry(20, 10, 0, Uint16Array));
  print("Vector3.normalize replaced log " + log.length);
  Vector3.prototype.normalize = normalize;
  const sqrt = Math.sqrt;
  Math.sqrt = function (x) { log.push("s"); return sqrt(x); };
  log.length = 0;
  run("Math.sqrt replaced", geometry(20, 10, 0, Uint16Array));
  print("Math.sqrt replaced log " + log.length);
  Math.sqrt = sqrt;
  run("after putting them back", geometry(20, 10, 0, Uint16Array));
}
