// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
// three.js's examples/webgl_instancing_dynamic.html, its JavaScript frame
// played headless for FRAMES frames on a fixed 1/60 s clock: 10,000
// instances of a box, each frame read back (getMatrixAt, decompose), moved,
// written (updateMatrix, setMatrixAt), recoloured while the colour tween
// runs (Color.set, multiply, setColorAt), then computeBoundingSphere. The
// render is not here (that is AeRenderer's, phase 1 of the page): this is
// the page's per-frame JavaScript, which the example runs before it.
// Math.random and the tween are replaced by a fixed LCG and the tween's
// own curve on the frame clock, so two builds can be held to identical
// bytes: after each frame (outside its timing) the instance matrices, the
// instance colours and the bounding sphere go into one FNV-1a hash.
//   bundle (THREE global) + this, with FRAMES (and PROFILE) set first.
// PROFILE: after the frames, each piece of the loop body timed alone over
// the same 10,000 instances, to say where the frame goes.
// LOOP: the loop is THREE.moveInstances (thrae.js's sae-port/instancing/
// instances.js: the same loop as a function, which thrae.js routes whole;
// harness/thrae.sh's bundles), not the copy here.
// The loop body is the example's, as written (MIT, three.js authors).
"use strict";
if (typeof FRAMES === "undefined") globalThis.FRAMES = 200;
if (typeof PROFILE === "undefined") globalThis.PROFILE = 0;
if (typeof LOOP === "undefined") globalThis.LOOP = 0;
const T = THREE;
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

const amount = 100;
const count = Math.pow(amount, 2);
const dummy = new T.Object3D();
const seeds = [];
const baseColors = [];
const color = new T.Color();
const colors = [new T.Color(0x00ffff), new T.Color(0xffff00), new T.Color(0xff00ff)];
const animation = { t: 0 };
let currentColorIndex = 0;
let nextColorIndex = 1;
const maxDistance = 75;
const cameraTarget = new T.Vector3();

const camera = new T.PerspectiveCamera(60, 640 / 400, 0.1, 100);
camera.position.set(10, 10, 10);
camera.lookAt(0, 0, 0);
const geometry = new T.BoxGeometry();
const material = new T.MeshStandardMaterial();
const mesh = new T.InstancedMesh(geometry, material, count);
mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);

let i0 = 0;
const offset = (amount - 1) / 2;
for (let x = 0; x < amount; x++) {
  for (let z = 0; z < amount; z++) {
    dummy.position.set(offset - x, 0, offset - z);
    dummy.scale.set(1, 2, 1);
    dummy.updateMatrix();
    color.setHSL(1, 0.5 + (rnd() * 0.5), 0.5 + (rnd() * 0.5));
    baseColors.push(color.getHex());
    mesh.setMatrixAt(i0, dummy.matrix);
    mesh.setColorAt(i0, color.multiply(colors[0]));
    i0++;
    seeds.push(rnd());
  }
}

// The tween, on the frame clock: every 3 s, t goes 0 -> 1 over 2 s
// (Sinusoidal.In), then back to 0 and the colours move on. Started at
// 0 s here, not 3 s, so the colour path runs from the first cycle.
function tween(f) {
  const k = f % 180;
  if (k === 120) {
    animation.t = 0;
    currentColorIndex = nextColorIndex;
    nextColorIndex++;
    if (nextColorIndex >= colors.length) nextColorIndex = 0;
  } else if (k < 120) {
    animation.t = 1 - Math.cos((k / 120) * Math.PI / 2);
  }
}

function frame(time) {
  camera.position.x = Math.sin(time / 4) * 10;
  camera.position.z = Math.cos(time / 4) * 10;
  camera.position.y = 8 + Math.cos(time / 2) * 2;
  cameraTarget.x = Math.sin(time / 4) * -8;
  cameraTarget.z = Math.cos(time / 2) * -8;
  camera.lookAt(cameraTarget);
  camera.up.x = Math.sin(time / 400);

  if (LOOP) {
    T.moveInstances(mesh, dummy, time, seeds, baseColors, color, colors, currentColorIndex, nextColorIndex, animation, maxDistance);
  } else for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, dummy.matrix);
    dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
    dummy.position.y = Math.abs(Math.sin((time + seeds[i]) * 2 + seeds[i]));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (animation.t > 0) {
      const currentColor = colors[currentColorIndex];
      const nextColor = colors[nextColorIndex];
      const f = dummy.position.length() / maxDistance;
      if (f <= animation.t) {
        color.set(baseColors[i]).multiply(nextColor);
      } else {
        color.set(baseColors[i]).multiply(currentColor);
      }
      mesh.setColorAt(i, color);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (animation.t > 0) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

let H = 0x811c9dc5 >>> 0;
function hashWords(u32) { for (let i = 0; i < u32.length; i++) { H ^= u32[i]; H = Math.imul(H, 0x01000193) >>> 0; } }
const mw = new Uint32Array(mesh.instanceMatrix.array.buffer, mesh.instanceMatrix.array.byteOffset, mesh.instanceMatrix.array.length);
const cw = new Uint32Array(mesh.instanceColor.array.buffer, mesh.instanceColor.array.byteOffset, mesh.instanceColor.array.length);
const sp = new Float64Array(4), spw = new Uint32Array(sp.buffer);

const all = [], lit = [], dark = [];
for (let f = 0; f < FRAMES; f++) {
  tween(f);
  const t0 = __nowNs();
  frame(f / 60);
  const ms = (__nowNs() - t0) / 1e6;
  if (f >= 20) { all.push(ms); (animation.t > 0 ? lit : dark).push(ms); }
  hashWords(mw); hashWords(cw);
  const s = mesh.boundingSphere;
  sp[0] = s.center.x; sp[1] = s.center.y; sp[2] = s.center.z; sp[3] = s.radius;
  hashWords(spw);
}
function med(a) { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1].toFixed(3) : "-"; }
function pct(a, p) { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length * p)].toFixed(3) : "-"; }
const s = mesh.boundingSphere;
print(`instancing ${FRAMES} frames: hash ${H.toString(16)}, sphere ${s.center.x.toFixed(6)} ${s.center.y.toFixed(6)} ${s.center.z.toFixed(6)} r ${s.radius.toFixed(6)}`);
print(`# whole frame, ms after 20: median ${med(all)}, p10 ${pct(all, 0.1)}, p90 ${pct(all, 0.9)}; recolouring ${med(lit)} (${lit.length}), not ${med(dark)} (${dark.length})`);

if (PROFILE) {
  // Each piece alone, 10,000 calls, as the loop makes them (median of 9).
  const m = dummy.matrix, n = count;
  const time = 1.5;
  animation.t = 0.5;
  const pieces = {
    "getMatrixAt": () => { for (let i = 0; i < n; i++) mesh.getMatrixAt(i, m); },
    "decompose": () => { mesh.getMatrixAt(7, m); for (let i = 0; i < n; i++) m.decompose(dummy.position, dummy.quaternion, dummy.scale); },
    "position.y = sin": () => { for (let i = 0; i < n; i++) dummy.position.y = Math.abs(Math.sin((time + seeds[i]) * 2 + seeds[i])); },
    "updateMatrix": () => { for (let i = 0; i < n; i++) dummy.updateMatrix(); },
    "setMatrixAt": () => { for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m); },
    "position.length": () => { let a = 0; for (let i = 0; i < n; i++) a += dummy.position.length() / maxDistance; return a; },
    "color.set(hex)": () => { for (let i = 0; i < n; i++) color.set(baseColors[i]); },
    "color.multiply": () => { for (let i = 0; i < n; i++) color.multiply(colors[1]); },
    "setColorAt": () => { for (let i = 0; i < n; i++) mesh.setColorAt(i, color); },
    "empty loop (i, seeds[i], baseColors[i])": () => { let a = 0; for (let i = 0; i < n; i++) a += seeds[i] + baseColors[i]; return a; },
    "computeBoundingSphere": () => { mesh.computeBoundingSphere(); },
    "whole loop + sphere (recolouring)": () => frame(time),
  };
  for (const name of Object.keys(pieces)) {
    const ts = [];
    for (let r = 0; r < 9; r++) { const t0 = __nowNs(); pieces[name](); ts.push((__nowNs() - t0) / 1e6); }
    print(`# ${name}: ${med(ts)} ms`);
  }
}
