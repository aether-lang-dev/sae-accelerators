// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
// The MarchingCubes routes (this pack: reset, addBall, addPlaneX,
// addPlaneY, addPlaneZ, update, the functions MarchingCubes' constructor
// makes), run on small fields, and everything they leave, as bit
// patterns: the field, the
// normal cache, the palette, the vertex count (the draw range) and the
// positions, normals, uvs and colours written. The example's frames at
// several resolutions, numbers of blobs, floors and walls, with uvs and
// colours off and on and the multiColors palette; flat shading; the
// isolation varied (NaN and -0 among it); balls at and past the edges,
// negative, of no strength, with no subtract, coloured by a Color, an
// Array and a number; fields set by setCell (NaN, -0, infinities) and
// blurred; sizes 3 to 6; positions too short for the triangles (their
// stores dropped); size3, size, yd and zd that are not the field's own;
// then the cases the kernels must refuse, each run both ways with a log of
// what the JavaScript observed. Needs THREE with the core and
// MarchingCubes: harness/addons.sh's bundle of upstream three (marked
// with the routes, run with them and without by harness/difftest.sh), or
// harness/thrae.sh's of thrae.js's marching cubes page. Written for
// thrae.js (its sae-port/accel/marchingcubes-test.js), moved here
// 2026-12-03; updateCubes is the example's (below), so the test needs no
// page.
"use strict";
const { MarchingCubes, MeshStandardMaterial, Color } = THREE;

// The marching cubes example's updateCubes (examples/webgl_marchingcubes.html),
// line for line, its one free variable (current_material) passed in, as
// thrae.js's page has it (sae-port/marchingcubes/cubes.js). Portions
// Copyright 2010-2025 three.js authors (MIT).
function updateCubes( object, time, numblobs, floor, wallx, wallz, current_material ) {

	object.reset();

	// fill the field with some metaballs

	const rainbow = [
		new Color( 0xff0000 ),
		new Color( 0xffbb00 ),
		new Color( 0xffff00 ),
		new Color( 0x00ff00 ),
		new Color( 0x0000ff ),
		new Color( 0x9400bd ),
		new Color( 0xc800eb )
	];
	const subtract = 12;
	const strength = 1.2 / ( ( Math.sqrt( numblobs ) - 1 ) / 4 + 1 );

	for ( let i = 0; i < numblobs; i ++ ) {

		const ballx = Math.sin( i + 1.26 * time * ( 1.03 + 0.5 * Math.cos( 0.21 * i ) ) ) * 0.27 + 0.5;
		const bally = Math.abs( Math.cos( i + 1.12 * time * Math.cos( 1.22 + 0.1424 * i ) ) ) * 0.77; // dip into the floor
		const ballz = Math.cos( i + 1.32 * time * 0.1 * Math.sin( ( 0.92 + 0.53 * i ) ) ) * 0.27 + 0.5;

		if ( current_material === 'multiColors' ) {

			object.addBall( ballx, bally, ballz, strength, subtract, rainbow[ i % 7 ] );

		} else {

			object.addBall( ballx, bally, ballz, strength, subtract );

		}

	}

	if ( floor ) object.addPlaneY( 2, 12 );
	if ( wallz ) object.addPlaneZ( 2, 12 );
	if ( wallx ) object.addPlaneX( 2, 12 );

	object.update();

}

function mk(res, opts) {
  opts = opts || {};
  const m = new MeshStandardMaterial({ color: 0x9c0000, roughness: 0.1, metalness: 1.0 });
  if (opts.flat) m.flatShading = true;
  const e = new MarchingCubes(res, m, !!opts.uvs, !!opts.colors, opts.maxPoly || 20000);
  return e;
}
function part(a, s, n) { return Array.prototype.slice.call(a, s, n); }
// An array's elements as one FNV-1a hash of their bit patterns (as
// difflib's bits: every bit but a NaN's payload) and their count: the arrays are
// too long to print whole, and a hash differs where any element does.
const dg = new Float64Array(1), dgw = new Uint32Array(dg.buffer);
function digest(label, a) {
  let h = 0x811c9dc5;
  const n = a.length;
  for (let i = 0; i < n; i++) {
    const x = a[i];
    if (typeof x !== "number") { h = Math.imul(h ^ 0x7e57, 0x01000193); continue; }
    if (x !== x) { h = Math.imul(h ^ 0x7ff8, 0x01000193); continue; }
    dg[0] = x;
    h = Math.imul(h ^ dgw[0], 0x01000193);
    h = Math.imul(h ^ dgw[1], 0x01000193);
  }
  print(label + " " + n + " " + (h >>> 0).toString(16));
}
function show(label, e) {
  const n = e.geometry.drawRange.count;
  out(label + " count", n);
  digest(label + " field", e.field);
  digest(label + " cache", e.normal_cache);
  digest(label + " palette", e.palette);
  const k = typeof n === "number" && n === n ? Math.max(0, Math.min(n * 3, e.positionArray.length)) : 0;
  digest(label + " positions", part(e.positionArray, 0, k));
  digest(label + " normals", part(e.normalArray, 0, k));
  if (e.uvArray) digest(label + " uvs", part(e.uvArray, 0, Math.max(0, Math.min(n * 2, e.uvArray.length))));
  if (e.colorArray) digest(label + " colours", part(e.colorArray, 0, Math.min(k, e.colorArray.length)));
}
function run(label, e, f) {
  observe(label, f, e);
  show(label, e);
}

// The example's frames, scaled down and up.
for (const [res, frames, blobs] of [[8, 6, 3], [12, 8, 10], [17, 4, 10], [28, 3, 10], [20, 3, 50]]) {
  const e = mk(res, { uvs: true, colors: true });
  e.enableUvs = false; e.enableColors = false;
  let time = 0;
  for (let k = 0; k < frames; k++) {
    time += 0.41;
    run(`res ${res} frame ${k}`, e, () => updateCubes(e, time, blobs, true, k % 2 === 1, k % 3 === 2, "shiny"));
  }
}
// uvs and colours, each and both, the multiColors palette, flat shading.
for (const [uvs, colors, flat, mat] of [[true, false, false, "textured"], [false, true, false, "colors"], [true, true, false, "multiColors"], [false, false, true, "flat"], [true, true, true, "multiColors"]]) {
  const e = mk(14, { uvs, colors, flat });
  for (let k = 0; k < 3; k++) run(`uvs ${uvs} colours ${colors} flat ${flat} ${mat} ${k}`, e, () => updateCubes(e, 0.7 + k, 7, k !== 1, true, k === 2, mat));
}
// The isolation.
{
  const e = mk(12);
  for (const iso of [10, 80, 300, 0, -0, 1e-30, NaN, Infinity, -5]) {
    e.isolation = iso;
    run(`isolation ${iso}`, e, () => updateCubes(e, 2.5, 6, true, false, false, "shiny"));
  }
}
// Balls of every kind, then the triangulation.
{
  const e = mk(10, { colors: true });
  const balls = [
    [0.5, 0.5, 0.5, 1.2, 12], [0, 0, 0, 1, 12], [1, 1, 1, 1, 12], [-0.3, 1.4, 0.5, 2, 12], [0.5, 0.5, 0.5, -0.8, 12],
    [0.5, 0.5, 0.5, 0, 12], [0.4, 0.6, 0.5, 0.5, 0], [0.5, 0.5, 0.5, NaN, 12], [0.5, 0.5, 0.5, -0, 12], [0.25, 0.75, 0.5, 3, 4],
  ];
  for (const [i, b] of balls.entries()) {
    run(`ball ${i}`, e, () => e.addBall(b[0], b[1], b[2], b[3], b[4]));
  }
  run("ball by a Color", e, () => e.addBall(0.6, 0.4, 0.5, 1, 10, new Color(0.25, 0.5, 2)));
  run("ball by an Array", e, () => e.addBall(0.6, 0.4, 0.5, 1, 10, [-0.5, 2, 0.125]));
  run("ball by a number", e, () => e.addBall(0.6, 0.4, 0.5, 1, 10, 0x336699));
  e.enableColors = true;
  run("balls triangulated", e, () => e.update());
  run("balls reset", e, () => e.reset());
}
// The planes, with the field's own numbers and others.
{
  const e = mk(9);
  for (const [s, sub] of [[2, 12], [12, 2], [1e6, 1], [0, 12], [-2, 12], [2, 0], [NaN, 1], [2, -1]]) {
    run(`planeX ${s} ${sub}`, e, () => e.addPlaneX(s, sub));
    run(`planeY ${s} ${sub}`, e, () => e.addPlaneY(s, sub));
    run(`planeZ ${s} ${sub}`, e, () => e.addPlaneZ(s, sub));
  }
  run("planes triangulated", e, () => e.update());
  e.yd = 2.5; e.zd = 7;
  run("planes, yd and zd not the field's", e, () => { e.reset(); e.addPlaneX(2, 12); e.addPlaneY(2, 12); e.addPlaneZ(2, 12); });
  e.yd = 9; e.zd = 81; e.size = 7.5;
  run("planes, a fractional size", e, () => { e.reset(); e.addPlaneX(2, 12); e.addPlaneY(2, 12); e.addPlaneZ(2, 12); });
  e.size = 9; e.yd = 100; e.zd = 3;
  run("planes, indices past the field", e, () => { e.reset(); e.addPlaneX(2, 12); e.addPlaneY(2, 12); e.addPlaneZ(2, 12); });
}
// Fields set by hand, blurred, with special values.
{
  const e = mk(8, { uvs: true, colors: true });
  run("set by hand", e, () => {
    e.reset();
    for (let z = 1; z < 7; z++) for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) e.setCell(x, y, z, ((x * 7 + y * 3 + z * 5) % 11) * 15);
    e.setCell(3, 3, 3, NaN); e.setCell(4, 3, 3, -0); e.setCell(3, 4, 3, Infinity); e.setCell(5, 5, 4, -Infinity);
    e.update();
  });
  run("blurred", e, () => { e.blur(0.7); e.update(); });
  // The cache left as it is (compNorm fills only where its first is 0).
  run("again, the cache kept", e, () => { e.normal_cache[3 * 100] = -0; e.normal_cache[3 * 101] = 5; e.update(); });
}
// Small and odd sizes; size3 not the field's.
for (const res of [3, 4, 5, 6]) {
  const e = mk(res);
  run(`size ${res}`, e, () => updateCubes(e, 1.3, 4, true, true, true, "shiny"));
}
{
  const e = mk(6);
  updateCubes(e, 1, 3, true, false, false, "shiny");
  for (const s3 of [100.5, 1000, 0, -3, NaN, 216]) {
    e.size3 = s3;
    run(`reset size3 ${s3}`, e, () => { e.field.fill(1.5); e.palette.fill(0.25); e.normal_cache.fill(2); e.reset(); });
  }
}
// Positions too short: the stores past them dropped, the vertices counted.
{
  const e = mk(14, { uvs: true, colors: true, maxPoly: 37 });
  run("positions too short", e, () => updateCubes(e, 3.3, 10, true, false, false, "multiColors"));
  e.uvArray = new Float32Array(10);
  run("uvs shorter still", e, () => { e.enableUvs = true; e.update(); });
}

// What the kernels must refuse: the loops then run as written, and every
// getter they meet is seen to run.
const log = [];
const frame = (e) => updateCubes(e, 1.9, 6, true, true, false, "shiny");
const refuse = {
  "a getter on size": (e) => { const s = e.size; Object.defineProperty(e, "size", { get() { log.push("size"); return s; }, configurable: true }); },
  "a getter on field": (e) => { const f = e.field; Object.defineProperty(e, "field", { get() { log.push("field"); return f; }, configurable: true }); },
  "a getter on isolation": (e) => { Object.defineProperty(e, "isolation", { get() { log.push("isolation"); return 80; }, configurable: true }); },
  "a getter on flatShading": (e) => { Object.defineProperty(e.material, "flatShading", { get() { log.push("flat"); return false; } }); },
  "flatShading a number": (e) => { e.material.flatShading = 1; },
  "enableUvs a number": (e) => { e.enableUvs = 1; },
  "enableColors undefined": (e) => { e.enableColors = undefined; },
  "a proxy material": (e) => { e.material = new Proxy(e.material, { get(o, k) { if (k === "flatShading") log.push("pflat"); return o[k]; } }); },
  "size3 a string": (e) => { e.size3 = "216"; },
  "halfsize a string": (e) => { e.halfsize = "4"; },
  "the field a Float64Array": (e) => { e.field = Float64Array.from(e.field); },
  "the positions an Array": (e) => { e.positionArray = Array.from(e.positionArray); },
  "the normal cache over the field": (e) => { const b = new Float32Array(e.size3 * 4); b.set(e.field); e.field = b.subarray(0, e.size3); e.normal_cache = b.subarray(e.size3); },
  "the palette over the field": (e) => { const b = new Float32Array(e.size3 * 4); e.field = b.subarray(0, e.size3); e.palette = b.subarray(e.size3 - 3); },
  "the normals over the positions": (e) => { e.normalArray = new Float32Array(e.positionArray.buffer, 12); },
  "a short field": (e) => { e.field = e.field.subarray(0, e.size3 - 40); },
  "a short palette": (e) => { e.palette = e.palette.subarray(0, 100); },
  "yd negative": (e) => { e.yd = -e.yd; },
  "size2 fractional": (e) => { e.size2 = e.size2 + 0.5; },
  "a colour with a getter": (e) => { e.enableColors = true; const c = new Color(1, 0, 0); Object.defineProperty(c, "r", { get() { log.push("r"); return 1; } }); e.addBall(0.5, 0.5, 0.5, 1, 12, c); },
  "Math.sqrt patched": () => { const f = Math.sqrt; Math.sqrt = function (x) { log.push("sqrt"); return f(x); }; return () => { Math.sqrt = f; }; },
  "Math replaced": () => { const M = Math; globalThis.Math = Object.assign(Object.create(M), { sqrt: (x) => { log.push("sqrt2"); return M.sqrt(x); } }); return () => { globalThis.Math = M; }; },
};
for (const name of Object.keys(refuse)) {
  log.length = 0;
  const e = mk(9, { uvs: true, colors: true });
  e.enableUvs = false; e.enableColors = false;
  const undo = refuse[name](e);
  run(name, e, () => frame(e));
  if (undo) undo();
  print(name + " log " + log.length + " " + [...new Set(log)].join("|"));
}
// Another object's update: `this` not the constructor's scope.
{
  log.length = 0;
  const a = mk(9), b = mk(7);
  updateCubes(a, 1, 4, true, false, false, "shiny");
  updateCubes(b, 2, 4, true, false, false, "shiny");
  run("a's update on b", a, () => a.update.call(b));
  show("b after", b);
}
