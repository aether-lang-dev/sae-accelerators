// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// computeVertexNormals on Lucy (three's examples/models/ply/binary/
// Lucy100k.ply: 50,002 vertices, 100,000 triangles, no normals), as the
// spotlight demo's worker calls it, timed, with an FNV-1a hash of the
// normals' bytes so a routed run and a plain one can be compared.
//   target/run_js [--no-routes] <marked core bundle + this>  (LUCY_PLY path as the first line's var)
"use strict";
const bytes = __readBytes(LUCY_PLY);
const head = String.fromCharCode(...bytes.subarray(0, 400));
const end = head.indexOf("end_header\n") + "end_header\n".length;
const nv = +/element vertex (\d+)/.exec(head)[1], nf = +/element face (\d+)/.exec(head)[1];
const dv = new DataView(bytes.buffer, bytes.byteOffset);
const pos = new Float32Array(nv * 3);
let o = end;
for (let i = 0; i < nv * 3; i++, o += 4) pos[i] = dv.getFloat32(o, true);
const idx = new Uint32Array(nf * 3);
for (let f = 0; f < nf; f++) { o += 1; for (let k = 0; k < 3; k++, o += 4) idx[f * 3 + k] = dv.getInt32(o, true); }
const g = new THREE.BufferGeometry();
g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
g.setIndex(new THREE.BufferAttribute(idx, 1));

function fnv(a) {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16);
}
let best = Infinity;
for (let r = 0; r < 5; r++) {
  g.deleteAttribute("normal");
  const t0 = __nowNs();
  g.computeVertexNormals();
  best = Math.min(best, (__nowNs() - t0) / 1e6);
}
print(`lucy ${nv} vertices ${nf} triangles: normals ${fnv(g.getAttribute("normal").array)}`);
print(`# computeVertexNormals, best of 5: ${best.toFixed(2)} ms`);
