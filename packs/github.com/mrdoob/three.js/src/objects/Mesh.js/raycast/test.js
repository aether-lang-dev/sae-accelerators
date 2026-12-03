// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Mesh.raycast (and, through it, _computeIntersections and Matrix4.invert):
// every intersection a Raycaster finds, as bit patterns (distance, point,
// face, faceIndex, uv, normal, barycoord, the object), for meshes under
// random, integer and special transforms (negative, zero and huge scales, a
// projective row, NaN), boxes, spheres, planes and a soup without an index,
// each side, a computed bounding box, an empty sphere; rays from outside,
// inside and on a sphere, toward and away from it, of every length (zero,
// NaN), with near and far cutting; and every case the kernel must refuse,
// with what the JavaScript does there (its calls logged).
"use strict";
globalThis.console = { warn: (...a) => print("warn " + a.join(" ")), log: print, error: print };
const { Mesh, BoxGeometry, SphereGeometry, PlaneGeometry, BufferGeometry, BufferAttribute, MeshBasicMaterial, Matrix4, Vector3, Quaternion,
  Raycaster, Ray, Sphere, Box3, FrontSide, BackSide, DoubleSide, Object3D } = THREE;
function vec(kind) { return new Vector3(value(kind), value(kind), value(kind)); }
function trs(kind) {
  const q = new Quaternion(value(0), value(0), value(0), value(0)).normalize();
  return new Matrix4().compose(vec(kind === 2 ? 0 : kind).multiplyScalar(0.2), q, vec(kind));
}
// an object placed by its matrix as given (matrixWorld, no parent)
function place(mesh, m) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); mesh.matrixWorld.copy(m); return watch(mesh); }
// The bounding sphere test's answer, seen: a mesh's own _computeIntersections
// (an own property the kernel does not look at) says when raycast gets
// past the sphere (and the box) to the triangles.
function watch(mesh) {
  mesh._computeIntersections = function (r, hits, local) {
    out("reached " + this.name, local.origin.x, local.origin.y, local.origin.z, local.direction.x, local.direction.y, local.direction.z);
    return Mesh.prototype._computeIntersections.call(this, r, hits, local);
  };
  return mesh;
}
function soup() { return new BoxGeometry(2, 1, 3).toNonIndexed(); }
const geometries = [() => new BoxGeometry(), () => new SphereGeometry(1.5, 8, 6), () => new PlaneGeometry(4, 4), soup, () => new BoxGeometry(1, 2, 0.5, 2, 2, 2)];
const sides = [FrontSide, BackSide, DoubleSide];
function show(label, intersects) {
  out(label + " n", intersects.length);
  for (const i of intersects) {
    out(label + " hit", i.distance, i.point.x, i.point.y, i.point.z, i.faceIndex, i.face ? [i.face.a, i.face.b, i.face.c, i.face.normal.x, i.face.normal.y, i.face.normal.z, i.face.materialIndex] : [],
      i.uv ? [i.uv.x, i.uv.y] : [], i.normal ? [i.normal.x, i.normal.y, i.normal.z] : [], i.barycoord ? [i.barycoord.x, i.barycoord.y, i.barycoord.z] : [], i.object.name);
  }
}
function cast(label, objects, ray, near, far) {
  const r = new Raycaster(ray.origin, ray.direction, near, far);
  show(label, r.intersectObjects(objects, false));
}
// rays: toward the origin from a random place, along an axis, random,
// unnormalised, zero, NaN, from inside
function ray(n) {
  const o = vec(0).multiplyScalar(0.1);
  switch (n % 7) {
    case 0: return new Ray(o, o.clone().negate().normalize());
    case 1: return new Ray(new Vector3(0, 0, 8), new Vector3(0, 0, -1));
    case 2: return new Ray(o, vec(0).normalize());
    case 3: return new Ray(o, o.clone().negate().multiplyScalar(3));
    case 4: return new Ray(o, new Vector3(0, 0, 0));
    case 5: return new Ray(o, new Vector3(NaN, 0, 1));
    default: return new Ray(new Vector3(0.1, 0.05, -0.02), vec(0).normalize());
  }
}
for (let n = 0; n < 700; n++) {
  const k = n % 3;
  const meshes = [];
  for (let j = 0; j < 1 + (n % 6); j++) {
    const g = geometries[(n + j) % geometries.length]();
    if ((n + j) % 5 === 3) g.computeBoundingBox();
    const m = place(new Mesh(g, new MeshBasicMaterial({ side: sides[(n + j) % 3] })), n % 9 === 0 ? trs(2) : trs(k === 2 ? 1 : k));
    m.name = "m" + j;
    meshes.push(m);
  }
  const near = [0, 0, 0.5, 2, 0][n % 5], far = [Infinity, 100, 3, Infinity, 0.25][n % 5];
  cast("case " + n, meshes, ray(n), near, far);
}
// a projective row: w is not 1
for (let n = 0; n < 40; n++) {
  const m = trs(0); m.elements[3] = value(0) / 50; m.elements[7] = value(0) / 50; m.elements[11] = value(0) / 50;
  cast("projective " + n, [place(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), m)], ray(n), 0, Infinity);
}
// a sphere off the origin under a projective matrix: its centre's w
for (let n = 0; n < 60; n++) {
  const g = new BoxGeometry().translate(2 + value(0) / 50, 1, value(0) / 50);
  const m = new Matrix4().makeRotationY(value(0) / 30);
  m.elements[[15, 3, 7, 11][n % 4]] = [2, 0.1, -0.2, 0.05, 0.5][n % 5];
  const mesh = place(new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })), m); mesh.name = "w";
  for (let k = 0; k < 4; k++) cast("w " + n + " " + k, [mesh], new Ray(new Vector3(value(0) / 20, value(0) / 20, 6), new Vector3(value(0) / 200, value(0) / 200, -1).normalize()), 0, Infinity);
}
// a scene of many, through the scene graph (updateMatrixWorld), as the
// interactive cubes example has them
{
  const root = new Object3D();
  for (let i = 0; i < 300; i++) {
    const m = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    m.position.set(value(0) / 5, value(0) / 5, value(0) / 5);
    m.rotation.set(value(0), value(0), value(0));
    m.scale.set(1 + value(0) / 200, 1 + value(0) / 200, 1 + value(0) / 200);
    m.name = "c" + i;
    root.add(watch(m));
  }
  root.updateMatrixWorld();
  for (let n = 0; n < 60; n++) cast("crowd " + n, root.children, new Ray(vec(0).multiplyScalar(0.3), vec(0).normalize()), n % 4 === 0 ? 1 : 0, n % 3 === 0 ? 10 : Infinity);
}
// spheres that are empty, a point, -0, NaN, huge
for (const [c, r] of [[[0, 0, 0], -1], [[0, 0, 0], 0], [[0, 0, 0], -0], [[0, 0, 0], NaN], [[NaN, 0, 0], 1], [[1e300, 0, 0], 1e300], [[0, 0, 0], 1e-300]]) {
  const g = new BoxGeometry();
  g.boundingSphere = new Sphere(new Vector3(c[0], c[1], c[2]), r);
  cast("sphere " + c + " " + r, [place(new Mesh(g, new MeshBasicMaterial()), new Matrix4())], new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
}
// a singular matrix (invert's zero determinant), a NaN one
cast("singular", [place(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), new Matrix4().makeScale(1, 0, 1))], new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);
cast("nan matrix", [place(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), new Matrix4().set(NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1))], new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)), 0, Infinity);

// Each case: something the kernel must not take, the JavaScript run (its
// calls logged).
const log = [];
const R = () => new Ray(new Vector3(0.2, 0.1, 5), new Vector3(0, 0, -1));
const wrap = (obj, name) => { const f = obj[name]; obj[name] = function (...a) { log.push(name); return f.apply(this, a); }; return () => { obj[name] = f; }; };
const cases = {
  "no material": (m) => { m.material = undefined; },
  "a null bounding sphere": (m) => { m.geometry.boundingSphere = null; },
  "Sphere.applyMatrix4 patched": () => wrap(Sphere.prototype, "applyMatrix4"),
  "Sphere.containsPoint patched": () => wrap(Sphere.prototype, "containsPoint"),
  "Ray.intersectSphere patched": () => wrap(Ray.prototype, "intersectSphere"),
  "Ray.recast patched": () => wrap(Ray.prototype, "recast"),
  "Ray.at patched": () => wrap(Ray.prototype, "at"),
  "Vector3.dot patched": () => wrap(Vector3.prototype, "dot"),
  "Vector3.applyMatrix4 patched": () => wrap(Vector3.prototype, "applyMatrix4"),
  "Vector3.distanceToSquared patched": () => wrap(Vector3.prototype, "distanceToSquared"),
  "Matrix4.getMaxScaleOnAxis patched": () => wrap(Matrix4.prototype, "getMaxScaleOnAxis"),
  "Matrix4.invert patched": () => wrap(Matrix4.prototype, "invert"),
  "the matrix's own getMaxScaleOnAxis": (m) => { m.matrixWorld.getMaxScaleOnAxis = function () { log.push("own max"); return 2; }; },
  "Math.sqrt patched": () => { const f = Math.sqrt; Math.sqrt = function (x) { log.push("sqrt"); return f(x); }; return () => { Math.sqrt = f; }; },
  "Math.max patched": () => { const f = Math.max; Math.max = function (...a) { log.push("max"); return f(...a); }; return () => { Math.max = f; }; },
  "a global Math": () => { const g = globalThis.Math; globalThis.Math = Object.assign(Object.create(g), { sqrt: (x) => { log.push("gsqrt"); return g.sqrt(x); } }); return () => { globalThis.Math = g; }; },
  "a radius getter": (m) => { const s = m.geometry.boundingSphere; let r = s.radius; Object.defineProperty(s, "radius", { get() { log.push("radius"); return r; } }); },
  "a centre getter": (m) => { const c = m.geometry.boundingSphere.center; let x = c.x; Object.defineProperty(c, "x", { get() { log.push("cx"); return x; } }); },
  "a radius string": (m) => { m.geometry.boundingSphere.radius = "2"; },
  "a near getter": (m, r) => { let n = r.near; Object.defineProperty(r, "near", { get() { log.push("near"); return n; } }); },
  "a far string": (m, r) => { r.far = "100"; },
  "a proxied ray": (m, r) => { r.ray = new Proxy(r.ray, { get(t, k, rc) { log.push("ray." + String(k)); return Reflect.get(t, k, rc); } }); },
  "a ray subclass": (m, r) => { class S extends Ray { at(t, v) { log.push("sub at"); return super.at(t, v); } } const s = new S(); s.copy(r.ray); r.ray = s; },
  "an origin getter": (m, r) => { const o = r.ray.origin; let z = o.z; Object.defineProperty(o, "z", { get() { log.push("oz"); return z; } }); },
  "matrix elements a string": (m) => { m.matrixWorld.elements[5] = "1"; },
  "matrix elements a Float32Array": (m) => { m.matrixWorld.elements = Float32Array.from(m.matrixWorld.elements); },
  "matrix elements holey": (m) => { const e = m.matrixWorld.elements; delete e[7]; e[7] = 0; },
  "matrix elements short": (m) => { m.matrixWorld.elements.length = 12; },
  "a geometry getter": (m) => { const g = m.geometry; Object.defineProperty(m, "geometry", { get() { log.push("geometry"); return g; } }); },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const m = place(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), new Matrix4().makeRotationY(0.3));
  m.name = "a";
  m.geometry.computeBoundingSphere();
  const ray = R();
  const r = new Raycaster(ray.origin, ray.direction, 0, Infinity);
  const undo = cases[name](m, r);
  try { show(name, r.intersectObject(m, false)); } catch (e) { print(name + " threw " + String(e)); }
  if (undo) undo();
  print(name + " log " + log.join("|").slice(0, 300));
}
