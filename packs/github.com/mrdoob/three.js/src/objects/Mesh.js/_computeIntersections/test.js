// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Mesh._computeIntersections: every intersection it pushes, as bit
// patterns, for triangle soups and indexed meshes of random, integer and
// special corners (degenerate triangles, -0, NaN, huge), each side, under
// random transforms, rays along an axis (each of the six) and random ones,
// grazing edges and corners, near and far cutting; drawRanges (partial,
// empty, past the end, fractional, not a multiple of three); Uint8, Uint16
// and Uint32 indices; positions of itemSize 2 and 4; an index or a vertex
// past its array (the JavaScript's NaN intersection); more triangles met
// than the kernel's answer holds; and every case the kernel must refuse,
// with what the JavaScript does there (its calls logged).
"use strict";
globalThis.console = { warn: (...a) => print("warn " + a.join(" ")), log: print, error: print };
const { Mesh, BoxGeometry, BufferGeometry, BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, MeshBasicMaterial, Matrix4, Vector3, Quaternion,
  Raycaster, Ray, FrontSide, BackSide, DoubleSide } = THREE;
const sides = [FrontSide, BackSide, DoubleSide, 7];
function trs(kind) {
  const q = new Quaternion(value(0), value(0), value(0), value(0)).normalize();
  return new Matrix4().compose(new Vector3(value(0), value(0), value(0)).multiplyScalar(0.01), q, new Vector3(1 + value(0) / 200, 1 + value(0) / 200, kind === 2 ? -1 : 1));
}
function show(label, intersects) {
  out(label + " n", intersects.length);
  for (const i of intersects) {
    out(label + " hit", i.distance, i.point.x, i.point.y, i.point.z, i.faceIndex, i.face ? [i.face.a, i.face.b, i.face.c, i.face.normal.x, i.face.normal.y, i.face.normal.z, i.face.materialIndex] : [],
      i.uv ? [i.uv.x, i.uv.y] : [], i.normal ? [i.normal.x, i.normal.y, i.normal.z] : [], i.barycoord ? [i.barycoord.x, i.barycoord.y, i.barycoord.z] : []);
  }
}
// The loop alone, as raycast calls it: the ray in the mesh's local space.
function run(label, mesh, ray, near, far) {
  const r = new Raycaster(ray.origin, ray.direction, near, far);
  const local = ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
  const hits = [];
  try { mesh._computeIntersections(r, hits, local); show(label, hits); } catch (e) { print(label + " threw " + String(e)); }
}
function soup(n, kind, item) {
  const a = new Float32Array(n * 3 * (item || 3));
  for (let i = 0; i < a.length; i++) a[i] = kind === 3 ? Math.round(value(1) / 4) : value(kind) / (kind === 2 ? 1 : 40);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(a, item || 3));
  return g;
}
function indexed(g, n, type) {
  const count = g.attributes.position.count;
  const ix = new type(n * 3);
  for (let i = 0; i < ix.length; i++) ix[i] = Math.floor(rnd() * count);
  g.setIndex(new BufferAttribute(ix, 1));
  return g;
}
const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function ray(n) {
  const o = new Vector3(value(0), value(0), value(0)).multiplyScalar(0.03);
  if (n % 3 === 0) { const a = axes[n % 6]; return new Ray(new Vector3(o.x - a[0] * 5, o.y - a[1] * 5, o.z - a[2] * 5), new Vector3(a[0], a[1], a[2])); }
  if (n % 3 === 1) return new Ray(o.clone().multiplyScalar(-3), o.clone().normalize());
  return new Ray(new Vector3(value(0), value(0), value(0)).multiplyScalar(0.05), new Vector3(value(0), value(0), value(0)).normalize());
}
for (let n = 0; n < 900; n++) {
  const k = n % 4;
  const g = n % 2 ? soup(30 + n % 50, k) : indexed(soup(20, k), 40 + n % 30, [Uint16Array, Uint32Array, Uint8Array][n % 3]);
  if (n % 7 === 3) g.setDrawRange(3 * (n % 5), 3 * (n % 9));
  if (n % 11 === 4) g.setDrawRange(0, 3 * (n % 13) + 1);
  if (n % 13 === 5) g.addAttribute ? 0 : g.setAttribute("uv", new BufferAttribute(new Float32Array(g.attributes.position.count * 2).map(() => value(0)), 2));
  if (n % 17 === 6) g.setAttribute("normal", new BufferAttribute(new Float32Array(g.attributes.position.count * 3).map(() => value(0)), 3));
  const m = new Mesh(g, new MeshBasicMaterial({ side: sides[n % 4] }));
  m.matrixAutoUpdate = false; m.matrixWorld.copy(n % 5 === 0 ? new Matrix4() : trs(n % 3));
  run("soup " + n, m, ray(n), [0, 0.5, 0, 4][n % 4], [Infinity, 6, 2, Infinity][n % 4]);
}
// a box's faces, rays through edges and corners (the watertight test's ties)
for (let n = 0; n < 120; n++) {
  const m = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial({ side: sides[n % 3] }));
  const t = [-1, 0, 1][n % 3], u = [-1, 0, 1][Math.floor(n / 3) % 3];
  const a = axes[n % 6];
  const o = new Vector3(a[0] ? -a[0] * 5 : t, a[1] ? -a[1] * 5 : (a[0] ? t : u), a[2] ? -a[2] * 5 : u);
  run("edge " + n, m, new Ray(o, new Vector3(a[0], a[1], a[2])), 0, Infinity);
}
// itemSize 2 and 4 positions
for (let n = 0; n < 40; n++) {
  const m = new Mesh(n % 2 ? soup(40, 0, 2) : indexed(soup(20, 0, 4), 40, Uint16Array), new MeshBasicMaterial({ side: DoubleSide }));
  run("item " + n, m, ray(n), 0, Infinity);
}
// past the arrays: an index past the positions, a drawRange end that is
// not a multiple of three, a fractional start, a start past the end
{
  const g = indexed(soup(10, 0), 12, Uint16Array); g.index.array[7] = 500;
  run("index past", new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
  const g2 = soup(10, 0); g2.attributes.position.count = 31;
  run("count past", new Mesh(g2, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
  for (const [s, c] of [[1.5, 9], [0, 7], [600, 3], [-3, 9], [NaN, 3], [0, NaN], [3, -6], [0, Infinity], [-Infinity, Infinity]]) {
    const g3 = indexed(soup(10, 3), 20, Uint32Array); g3.setDrawRange(s, c);
    run("range " + s + " " + c, new Mesh(g3, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0.01, 0.02, 5), new Vector3(0, 0, -1)), 0, Infinity);
    const g4 = soup(30, 3); g4.setDrawRange(s, c);
    run("flat range " + s + " " + c, new Mesh(g4, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0.01, 0.02, 5), new Vector3(0, 0, -1)), 0, Infinity);
  }
}
// more triangles met than the answer holds (1,024): 1,500 on top of each other
{
  const a = new Float32Array(1500 * 9);
  for (let i = 0; i < 1500; i++) a.set([-1, -1, i / 1000, 1, -1, i / 1000, 0, 1, i / 1000], i * 9);
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(a, 3));
  run("stack", new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
  for (const n of [1023, 1024, 1025]) {
    const gi = new BufferGeometry(); gi.setAttribute("position", new BufferAttribute(a.slice(0, n * 9), 3));
    gi.setIndex(new BufferAttribute(Uint32Array.from({ length: n * 3 }, (_, i) => i), 1));
    run("stack indexed " + n, new Mesh(gi, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
    const gf = new BufferGeometry(); gf.setAttribute("position", new BufferAttribute(a.slice(0, n * 9), 3));
    run("stack flat " + n, new Mesh(gf, new MeshBasicMaterial({ side: DoubleSide })), new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
  }
}

// The thresholds, each case held where it flips: a triangle in the ray's
// own plane (the determinant 0), big triangles behind the origin (a t
// below 0), near and far either side of a hit, and a projective world
// matrix (the point's w) with far stepped across the hit's distance.
{
  const tri = (pts) => { const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(pts), 3)); return g; };
  const flat = tri([-1, 0, -1, 1, 0, -1, 0, 0, 1, -2, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, -3, 1, 0, 3, -1, 0, 3]);
  for (const [n, o, d] of [["along x", [-5, 0, 0], [1, 0, 0]], ["along z", [0, 0, -5], [0, 0, 1]], ["slanted", [-5, 0, -5], [1, 0, 1]], ["an edge", [-5, 0, -1], [1, 0, 0]]]) {
    for (const side of [FrontSide, BackSide, DoubleSide]) run("in plane " + n + " " + side, new Mesh(flat, new MeshBasicMaterial({ side })), new Ray(new Vector3(...o), new Vector3(...d).normalize()), 0, Infinity);
  }
  const big = tri([-10, -10, -5, 10, -10, -5, 0, 10, -5, -10, -10, 5, 10, -10, 5, 0, 10, 5, -10, -10, -0.5, 0, 10, -0.5, 10, -10, -0.5]);
  for (const dz of [1, -1]) for (const side of [FrontSide, BackSide, DoubleSide]) {
    run("behind " + dz + " " + side, new Mesh(big, new MeshBasicMaterial({ side })), new Ray(new Vector3(0.1, 0.2, 0), new Vector3(0, 0, dz)), 0, Infinity);
    for (const [near, far] of [[0, 0.4], [0, 0.6], [0.4, 10], [0.6, 10], [4.9, 5.1], [5.2, 9], [0, 4.9]]) run("cut " + dz + " " + side + " " + near + " " + far, new Mesh(big, new MeshBasicMaterial({ side })), new Ray(new Vector3(0.1, 0.2, 0), new Vector3(0, 0, dz)), near, far);
  }
  for (const [k, w] of [[15, 2], [15, 0.5], [3, 0.1], [11, -0.05]]) {
    const m = new Mesh(big, new MeshBasicMaterial({ side: DoubleSide }));
    m.matrixAutoUpdate = false; m.matrixWorld.elements[k] = w;
    for (let far = 0.25; far <= 12; far += 0.25) run("projective " + k + " " + w + " far " + far, m, new Ray(new Vector3(0.1, 0.2, 0), new Vector3(0, 0, -1)), 0, far);
    for (let near = 0.25; near <= 12; near += 0.25) run("projective " + k + " " + w + " near " + near, m, new Ray(new Vector3(0.1, 0.2, 0), new Vector3(0, 0, -1)), near, Infinity);
  }
}

const log = [];
const wrap = (obj, name) => { const f = obj[name]; obj[name] = function (...a) { log.push(name); return f.apply(this, a); }; return () => { obj[name] = f; }; };
const cases = {
  "BufferAttribute.getX patched": () => wrap(BufferAttribute.prototype, "getX"),
  "BufferAttribute.getZ patched": () => wrap(BufferAttribute.prototype, "getZ"),
  "Mesh.getVertexPosition patched": () => wrap(Mesh.prototype, "getVertexPosition"),
  "Ray.intersectTriangle patched": () => wrap(Ray.prototype, "intersectTriangle"),
  "Vector3.fromBufferAttribute patched": () => wrap(Vector3.prototype, "fromBufferAttribute"),
  "Vector3.distanceTo patched": () => wrap(Vector3.prototype, "distanceTo"),
  "Vector3.addScaledVector patched": () => wrap(Vector3.prototype, "addScaledVector"),
  "Math.abs patched": () => { const f = Math.abs; Math.abs = function (x) { log.push("abs"); return f(x); }; return () => { Math.abs = f; }; },
  "Math.min patched": () => { const f = Math.min; Math.min = function (...a) { log.push("min"); return f(...a); }; return () => { Math.min = f; }; },
  "Array.isArray patched": () => { const f = Array.isArray; Array.isArray = function (x) { log.push("isArray"); return f(x); }; return () => { Array.isArray = f; }; },
  "the index's own getX": (m) => { const ix = m.geometry.index; ix.getX = function (i) { log.push("own getX"); return BufferAttribute.prototype.getX.call(this, i); }; },
  "a material side getter": (m) => { let s = m.material.side; Object.defineProperty(m.material, "side", { get() { log.push("side"); return s; } }); },
  "a side string": (m) => { m.material.side = "2"; },
  "normalized positions": (m) => { const p = m.geometry.attributes.position; m.geometry.setAttribute("position", new BufferAttribute(Int16Array.from(p.array, (x) => x * 1000), 3, true)); },
  "Float64 positions": (m) => { const p = m.geometry.attributes.position; m.geometry.setAttribute("position", new BufferAttribute(Float64Array.from(p.array), 3)); },
  "interleaved positions": (m) => { const p = m.geometry.attributes.position; const b = new InterleavedBuffer(new Float32Array(p.count * 4), 4); for (let i = 0; i < p.count; i++) b.array.set([p.getX(i), p.getY(i), p.getZ(i), 9], i * 4); m.geometry.setAttribute("position", new InterleavedBufferAttribute(b, 3, 0)); },
  "a normalized index": (m) => { m.geometry.index.normalized = true; },
  "morph targets": (m) => { const p = m.geometry.attributes.position; m.geometry.morphAttributes.position = [new BufferAttribute(p.array.map((x) => x * 0.5), 3)]; m.updateMorphTargets(); m.morphTargetInfluences[0] = 0.5; },
  "morph attributes, no influences": (m) => { const p = m.geometry.attributes.position; m.geometry.morphAttributes.position = [new BufferAttribute(p.array.map((x) => x * 0.5), 3)]; },
  "several materials": (m) => { m.material = [m.material, new MeshBasicMaterial({ side: DoubleSide })]; m.geometry.clearGroups(); m.geometry.addGroup(0, 18, 0); m.geometry.addGroup(18, 18, 1); },
  "a drawRange getter": (m) => { const d = m.geometry.drawRange; let c = d.count; Object.defineProperty(d, "count", { get() { log.push("count"); return c; } }); },
  "an index array that is a plain Array": (m) => { m.geometry.index.array = Array.from(m.geometry.index.array); },
  "a matrix of strings": (m) => { m.matrixWorld.elements[0] = "1"; },
  "the positions detached": (m) => { const p = m.geometry.attributes.position; const a = new Float32Array(p.array); p.array = a; a.buffer.transfer(); },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ side: DoubleSide }));
  m.matrixAutoUpdate = false; m.matrixWorld.makeRotationY(0.4);
  let undo;
  try { undo = cases[name](m); } catch (e) { print(name + " setup threw " + String(e)); }
  run(name, m, new Ray(new Vector3(0.1, 0.05, 5), new Vector3(0, 0, -1)), 0, Infinity);
  if (undo) undo();
  print(name + " log " + log.join("|").slice(0, 300));
}
