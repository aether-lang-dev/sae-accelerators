// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// three.js's morph-target horse (thrae.js sae-port/horse: Horse.glb, its
// AnimationMixer, two DirectionalLights, a flat-shaded MeshStandardMaterial,
// the camera going round), played headless for FRAMES frames on a fixed
// 1/60 s clock, rendered by AeRenderer, with `gfx` stubbed: every batch the
// renderer hands gfx.submit goes into one FNV-1a hash, so two builds can be
// held to identical bytes, frame for frame. Each render is timed.
// The stubs and the scene follow docs/profiles/five-demos-harness (the
// profiling agent's), made deterministic (no Date.now).
//   bundle (THREE global) + this, with HORSE_GLB and FRAMES set first.
"use strict";
globalThis.self = globalThis;
globalThis.performance = { now: () => __nowNs() / 1e6 };
globalThis.TextDecoder = class TextDecoder {
  decode(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength);
    let s = "";
    for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + 4096)));
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }
};
globalThis.console = { warn: print, log: print, error: print };
// sae gives every page these natively; three's FileLoader makes one (and
// uses none of it here: the model is parsed from bytes in hand).
globalThis.AbortController = class AbortController { constructor() { this.signal = { aborted: false, addEventListener() {} }; } abort() { this.signal.aborted = true; } };
let H = 0x811c9dc5 >>> 0, batches = 0, bytes = 0, pending = null;
function hash(u8) { for (let i = 0; i < u8.length; i++) { H ^= u8[i]; H = Math.imul(H, 0x01000193) >>> 0; } }
globalThis.gfx = {
  scene() { return 1; }, free() {}, view() {},
  // Kept, and hashed after the render's timing stops.
  submit(h, u8) { pending = u8; batches++; bytes += u8.length; },
  stats() { return { frame: batches, meshes: 0, vertices: 0, triangles: 0, draws: 0, bytes: 0, pictures: 0, draw_ms: 0, error: "", picture_frame: batches }; },
};
const T = THREE, W = 640, Hh = 400;
const camera = new T.PerspectiveCamera(50, W / Hh, 1, 10000);
camera.position.y = 300;
const scene = new T.Scene();
scene.background = new T.Color(0xf0f0f0);
const l1 = new T.DirectionalLight(0xefefff, 5); l1.position.set(1, 1, 1).normalize(); scene.add(l1);
const l2 = new T.DirectionalLight(0xffefef, 5); l2.position.set(-1, -1, -1).normalize(); scene.add(l2);
const renderer = new T.AeRenderer({ width: W, height: Hh });
const glb = __readBytes(HORSE_GLB);
new T.GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), "", (gltf) => {
  const mesh = gltf.scene.children[0];
  mesh.scale.set(1.5, 1.5, 1.5);
  scene.add(mesh);
  const mixer = new T.AnimationMixer(mesh);
  mixer.clipAction(gltf.animations[0]).setDuration(1).play();
  let theta = 0;
  const times = [], frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const f0 = __nowNs();
    theta += 0.1;
    camera.position.x = 600 * Math.sin(T.MathUtils.degToRad(theta));
    camera.position.z = 600 * Math.cos(T.MathUtils.degToRad(theta));
    camera.lookAt(0, 150, 0);
    mixer.update(1 / 60);
    const t0 = __nowNs();
    renderer.render(scene, camera);
    const t1 = __nowNs();
    times.push((t1 - t0) / 1e6);
    frames.push((t1 - f0) / 1e6);
    if (pending) { hash(pending); pending = null; }
  }
  const steady = times.slice(20).sort((a, b) => a - b);
  print(`horse ${FRAMES} frames: ${batches} batches, ${bytes} bytes, hash ${H.toString(16)}`);
  const fs = frames.slice(20).sort((a, b) => a - b);
  print(`# whole frame (camera, mixer, render), ms after 20: median ${fs[fs.length >> 1].toFixed(3)}, p10 ${fs[Math.floor(fs.length * 0.1)].toFixed(3)}, p90 ${fs[Math.floor(fs.length * 0.9)].toFixed(3)}`);
  print(`# render, ms a frame after 20: median ${steady[steady.length >> 1].toFixed(3)}, p10 ${steady[Math.floor(steady.length * 0.1)].toFixed(3)}, p90 ${steady[Math.floor(steady.length * 0.9)].toFixed(3)}`);
}, (e) => print("ERROR " + e));
