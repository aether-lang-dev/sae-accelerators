// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Isolated per-call costs (no wrappers): leaf math and the AeRenderer mesh pieces.
(async function () {
  const T = globalThis.THREE;
  function bench(name, reps, fn, inner) {      // ms per inner iteration -> us per call
    const ts = [];
    for (let r = 0; r < 7; r++) { const t = __now(); fn(); ts.push(__now() - t); }
    ts.sort((a, b) => a - b);
    const us = ts[3] * 1000 / inner;
    print('MICRO ' + JSON.stringify({ name, us_per_call: +us.toFixed(4), calls: inner }));
    return us;
  }
  const N = 100000;
  // loop overhead
  bench('(empty loop)', 7, () => { for (let i = 0; i < N; i++); }, N);
  const a = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.3, 0.4, 0.5)).setPosition(1, 2, 3), b = new T.Matrix4().makeRotationY(0.7).setPosition(4, 5, 6), c = new T.Matrix4();
  const q = new T.Quaternion().setFromEuler(new T.Euler(0.1, 0.2, 0.3)), p = new T.Vector3(1, 2, 3), s = new T.Vector3(1, 2, 3);
  bench('Matrix4.multiplyMatrices', 7, () => { for (let i = 0; i < N; i++) c.multiplyMatrices(a, b); }, N);
  bench('Matrix4.compose', 7, () => { for (let i = 0; i < N; i++) c.compose(p, q, s); }, N);
  bench('Matrix4.invert', 7, () => { for (let i = 0; i < N; i++) c.copy(a).invert(); }, N);
  bench('Matrix4.copy', 7, () => { for (let i = 0; i < N; i++) c.copy(a); }, N);
  { const pp = new T.Vector3(), qq = new T.Quaternion(), ss = new T.Vector3(); bench('Matrix4.decompose', 7, () => { for (let i = 0; i < N; i++) a.decompose(pp, qq, ss); }, N); }
  { const qq = new T.Quaternion(); bench('Quaternion.setFromRotationMatrix', 7, () => { for (let i = 0; i < N; i++) qq.setFromRotationMatrix(a); }, N); }
  const v = new T.Vector3(1, 2, 3), w = new T.Vector3(3, 2, 1), o = new T.Vector3();
  bench('Vector3.applyMatrix4', 7, () => { for (let i = 0; i < N; i++) v.applyMatrix4(a); }, N);
  bench('Vector3.crossVectors', 7, () => { for (let i = 0; i < N; i++) o.crossVectors(v, w); }, N);
  bench('Vector3.subVectors', 7, () => { for (let i = 0; i < N; i++) o.subVectors(v, w); }, N);
  bench('Vector3.add', 7, () => { for (let i = 0; i < N; i++) o.add(w); }, N);
  bench('Vector3.normalize', 7, () => { for (let i = 0; i < N; i++) o.set(1, 2, 3).normalize(); }, N);
  bench('Vector3.distanceToSquared', 7, () => { for (let i = 0; i < N; i++) v.distanceToSquared(w); }, N);
  const attr = new T.BufferAttribute(new Float32Array(3000), 3);
  bench('BufferAttribute.getX', 7, () => { for (let i = 0; i < N; i++) attr.getX(i % 1000); }, N);
  bench('BufferAttribute.setXYZ', 7, () => { for (let i = 0; i < N; i++) attr.setXYZ(i % 1000, 1, 2, 3); }, N);
  bench('Vector3.fromBufferAttribute', 7, () => { for (let i = 0; i < N; i++) o.fromBufferAttribute(attr, i % 1000); }, N);
  { const box = new T.Box3(); bench('Box3.expandByPoint', 7, () => { for (let i = 0; i < N; i++) box.expandByPoint(v); }, N); }
  // updateMatrixWorld of a small tree (no matrix cache: rotate each)
  { const root = new T.Object3D(); const objs = [];
    for (let i = 0; i < 50; i++) { const o2 = new T.Object3D(); o2.position.set(i, 0, 0); root.add(o2); objs.push(o2); }
    bench('Object3D.updateMatrixWorld (per object, all dirty)', 7, () => { for (let r = 0; r < 100; r++) { for (const o2 of objs) o2.rotation.y += 0.01; root.updateMatrixWorld(); } }, 5100);
    bench('Object3D.updateMatrixWorld (per object, clean)', 7, () => { for (let r = 0; r < 100; r++) root.updateMatrixWorld(); }, 5100); }
  // ---- AeRenderer pieces on the real models ----
  function pieces(label, glb, setN) {
    return new Promise((res) => new T.GLTFLoader().parse(__b64(glb).buffer, '', async (g) => {
      const mesh = g.scene.children[0]; const geometry = mesh.geometry;
      const mixer = new T.AnimationMixer(mesh); mixer.clipAction(g.animations[0]).setDuration(1).play(); mixer.update(0.2);
      const r = new T.AeRenderer({ width: 640, height: 400 });
      const count = geometry.attributes.position.count;
      print(`MICROINFO ${label} vertices ${count} index ${geometry.index ? geometry.index.count : 0} morphTargets ${geometry.morphAttributes.position.length} normalMorph ${geometry.morphAttributes.normal !== undefined} relative ${geometry.morphTargetsRelative} nonzeroInfl ${mesh.morphTargetInfluences.filter(x => x !== 0).length}`);
      const m = { id: 1, geometry, object: mesh, coloured: true, morphed: true, flat: mesh.material.flatShading === true, shape: '' };
      let dt = 0; const full = () => { mixer.update(0.0167); return r._mesh(m); };
      bench(label + ' AeRenderer._mesh (whole)', 7, () => { for (let i = 0; i < 100; i++) full(); }, 100);
      bench(label + ' mixer.update (alone)', 7, () => { for (let i = 0; i < 100; i++) mixer.update(0.0167); }, 100);
      // verbatim pieces
      const position = geometry.attributes.position.array, colour = geometry.attributes.color ? geometry.attributes.color.array : null, uv = geometry.attributes.uv ? geometry.attributes.uv.array : new Float32Array(count * 2);
      const index = geometry.index.array, influences = mesh.morphTargetInfluences, targets = geometry.morphAttributes.position, relative = geometry.morphTargetsRelative;
      function blend(base, targets, influences, relative, count) {
        const out = new Float32Array(count * 3); let sum = 0;
        for (let t = 0; t < targets.length; t++) sum += influences[t] || 0;
        const keep = relative ? 1 : 1 - sum;
        for (let i = 0; i < count * 3; i++) out[i] = base[i] * keep;
        for (let t = 0; t < targets.length; t++) { const w = influences[t] || 0; if (w === 0) continue; const target = targets[t];
          for (let i = 0; i < count; i++) { out[i * 3] += target.getX(i) * w; out[i * 3 + 1] += target.getY(i) * w; out[i * 3 + 2] += target.getZ(i) * w; } }
        return out;
      }
      let pos = blend(position, targets, influences, relative, count);
      bench(label + ' blend (as in AeRenderer: getX/getY/getZ per vertex)', 7, () => { for (let i = 0; i < 100; i++) blend(position, targets, influences, relative, count); }, 100);
      // blend with direct array reads (what a route would do)
      function blendArr(base, targets, influences, relative, count) {
        const out = new Float32Array(count * 3); let sum = 0;
        for (let t = 0; t < targets.length; t++) sum += influences[t] || 0;
        const keep = relative ? 1 : 1 - sum;
        for (let i = 0; i < count * 3; i++) out[i] = base[i] * keep;
        for (let t = 0; t < targets.length; t++) { const w = influences[t] || 0; if (w === 0) continue; const ta = targets[t].array;
          for (let i = 0; i < count * 3; i++) out[i] += ta[i] * w; }
        return out;
      }
      bench(label + ' blend with .array reads (still JS)', 7, () => { for (let i = 0; i < 100; i++) blendArr(position, targets, influences, relative, count); }, 100);
      let colourA = colour;
      const flatCopy = () => { const n = index.length; const at = (i) => index ? index[i] : i; const p = new Float32Array(n * 3), t = new Float32Array(n * 2), c = colourA ? new Float32Array(n * 3) : null;
        for (let i = 0; i < n; i++) { const k = at(i); p[i*3] = pos[k*3]; p[i*3+1] = pos[k*3+1]; p[i*3+2] = pos[k*3+2]; t[i*2] = uv[k*2]; t[i*2+1] = uv[k*2+1]; if (c) { c[i*3] = colourA[k*3]; c[i*3+1] = colourA[k*3+1]; c[i*3+2] = colourA[k*3+2]; } } return { p, t, c, n }; };
      let fc = flatCopy();
      bench(label + ' flat: unshare copy loop (closure at())', 7, () => { for (let i = 0; i < 100; i++) flatCopy(); }, 100);
      const flatNormals = () => { const { p, n } = fc; const f = new Float32Array(n * 3);
        for (let i = 0; i + 2 < n; i += 3) { const ax = p[i*3], ay = p[i*3+1], az = p[i*3+2]; const ux = p[i*3+3]-ax, uy = p[i*3+4]-ay, uz = p[i*3+5]-az; const vx = p[i*3+6]-ax, vy = p[i*3+7]-ay, vz = p[i*3+8]-az;
          let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx; const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
          for (let j = 0; j < 3; j++) { f[(i+j)*3] = nx; f[(i+j)*3+1] = ny; f[(i+j)*3+2] = nz; } } return f; };
      bench(label + ' flat: face-normal loop (Math.hypot)', 7, () => { for (let i = 0; i < 100; i++) flatNormals(); }, 100);
      const mm = r._mesh(m);
      const meshes = [mm];
      const cam = new T.PerspectiveCamera(50, 1.6, 1, 10000); cam.updateMatrixWorld();
      const drawsA = [{ id: 1, object: mesh, material: mesh.material, kind: 2, coloured: true, map: 0, lines: false }];
      bench(label + ' AeRenderer._write (1 mesh + 2 lights)', 7, () => { for (let i = 0; i < 100; i++) r._write(cam, [{ light: new T.AmbientLight() }, { light: new T.AmbientLight() }], [], meshes, drawsA, null, null); }, 100);
      const batch = r._write(cam, [], [], meshes, drawsA, null, null);
      bench(label + ' new Uint8Array(batch) copy, ' + batch.byteLength + ' bytes', 7, () => { for (let i = 0; i < 100; i++) new Uint8Array(batch); }, 100);
      res();
    }, (e) => { print('ERR ' + e); res(); }));
  }
  await pieces('horse', __B.horse_glb);
  await pieces('flamingo', __B.flamingo_glb);
  print('MICRO done');
})().catch(e => print('ERROR ' + e + '\n' + e.stack));
