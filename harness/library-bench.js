// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// The library routes the three.js demos' profile picked, each timed alone
// (harness/library-bench.sh): after a bundle with THREE, under run_js
// (routed or --no-routes) or Node. Each is the median of 7 in one process,
// ms; a line of what it left, the same every way.
"use strict";
const now = typeof __nowNs === "function" ? () => __nowNs() / 1e6 : () => performance.now();
const med = (x) => x.slice().sort((p, q) => p - q)[x.length >> 1];
const R = 7, outl = typeof print === "function" ? print : console.log;
function time(f) { const t = []; for (let r = 0; r < R; r++) { const a = now(); f(); t.push(now() - a); } return med(t); }
const res = {};
let check = 0;
if (THREE.ImprovedNoise) {
  // the terrain example's heightmap: four octaves over 256 by 256
  const p = new THREE.ImprovedNoise();
  res.noise_262144 = time(() => { let q = 1; for (let j = 0; j < 4; j++) { for (let i = 0; i < 65536; i++) check += p.noise((i % 256) / q, ~~(i / 256) / q, 78.5); q *= 5; } });
}
if (THREE.BufferAttribute.prototype.applyNormalMatrix) {
  // the terrain example's PlaneGeometry, turned flat
  const g = new THREE.PlaneGeometry(7500, 7500, 255, 255);
  const m = new THREE.Matrix4().makeRotationX(-Math.PI / 2), n = new THREE.Matrix3().getNormalMatrix(m);
  res.applyMatrix4_65536 = time(() => g.attributes.position.applyMatrix4(m));
  res.applyNormalMatrix_65536 = time(() => g.attributes.normal.applyNormalMatrix(n));
  res.rotateX_65536 = time(() => g.rotateX(-Math.PI / 2));
  for (const a of [g.attributes.position.array, g.attributes.normal.array]) for (let i = 0; i < a.length; i += 97) check += a[i];
}
if (THREE.ImprovedNoise) {
  // the drawrange example's lines (1,000,000 vertices, all 0), and a
  // 100,489-vertex sphere
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3000000), 3));
  const s = new THREE.SphereGeometry(1, 316, 316);
  res.computeBoundingSphere_1000000 = time(() => g.computeBoundingSphere());
  res.computeBoundingSphere_100489 = time(() => s.computeBoundingSphere());
  check += s.boundingSphere.radius + s.boundingSphere.center.x + g.boundingSphere.radius;
}
outl("library check " + check);
outl(JSON.stringify(res));
