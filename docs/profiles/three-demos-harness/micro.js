// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// The ranking's candidates timed alone, unwrapped, on the demos' own sizes
// (after a bundle of three's core and ImprovedNoise as THREE: micro.sh):
// each the median of 7 runs, ms.
var now = typeof __nowNs === 'function' ? () => __nowNs() / 1e6 : () => performance.now();
var out = typeof print === 'function' ? print : console.log;
function time(label, setup, fn, reps) {
  const xs = [];
  for (let r = 0; r < 7; r++) { const s = setup(); const t = now(); for (let i = 0; i < (reps || 1); i++) fn(s); xs.push((now() - t) / (reps || 1)); }
  xs.sort((a, b) => a - b);
  out(label.padEnd(72) + xs[3].toFixed(3) + ' ms');
}
const T = THREE;
function geo(n, fill) {
  const g = new T.BufferGeometry();
  const a = new Float32Array(n * 3);
  if (fill) for (let i = 0; i < a.length; i++) a[i] = Math.sin(i * 0.37) * 100;
  g.setAttribute('position', new T.BufferAttribute(a, 3));
  return g;
}
// drawrange: its lines' geometry, 1,000,000 vertices (zeros until the frame writes them)
time('BufferGeometry.computeBoundingSphere, 1,000,000 vertices (drawrange)', () => geo(1000000, false), (g) => g.computeBoundingSphere());
time('BufferGeometry.computeBoundingSphere, 100,000 vertices (Lucy-sized)', () => geo(100000, true), (g) => g.computeBoundingSphere());
time('BufferGeometry.computeBoundingBox, 100,000 vertices', () => geo(100000, true), (g) => g.computeBoundingBox());
// terrain: PlaneGeometry(7500, 7500, 255, 255), then rotateX
time('PlaneGeometry constructor, 256 x 256 vertices (terrain)', () => 0, () => new T.PlaneGeometry(7500, 7500, 255, 255));
time('BufferGeometry.rotateX on it (terrain)', () => new T.PlaneGeometry(7500, 7500, 255, 255), (g) => g.rotateX(-Math.PI / 2));
time('  BufferAttribute.applyMatrix4, 65,536 vertices', () => new T.PlaneGeometry(7500, 7500, 255, 255), (g) => g.attributes.position.applyMatrix4(new T.Matrix4().makeRotationX(-Math.PI / 2)));
time('  BufferAttribute.applyNormalMatrix, 65,536 vertices', () => new T.PlaneGeometry(7500, 7500, 255, 255), (g) => g.attributes.normal.applyNormalMatrix(new T.Matrix3().getNormalMatrix(new T.Matrix4().makeRotationX(-Math.PI / 2))));
time('BufferAttribute.applyMatrix4, 50,000 vertices (spotlight scale)', () => geo(50000, true), (g) => g.attributes.position.applyMatrix4(new T.Matrix4().makeScale(0.0024, 0.0024, 0.0024)));
const noise = new T.ImprovedNoise();
time('ImprovedNoise.noise, 262,144 calls (terrain heightmap)', () => 0, () => { let s = 0; for (let i = 0; i < 262144; i++) s += noise.noise((i & 255) / 3.1, (i >> 8) / 3.1, 0.43); return s; });
