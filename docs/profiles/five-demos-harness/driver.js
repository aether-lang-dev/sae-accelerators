// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Runs one demo: load (timed, optionally profiled), first frame, warmup, then
// steady-state frames, as the page would drive them (virtual 60 Hz clock).
(async function () {
  const demo = __DEMO, mode = __MODE;      // mode: 'fine' | 'coarse'
  const THREE = globalThis.THREE;
  P.calibrate();
  const ctrl = S[demo](THREE);
  const out = { demo, mode, host: __HOST };
  // 1. load
  P.reset(); P.on = (mode === 'fine' || mode === 'coarse');
  const t0 = __now();
  await ctrl.load();
  out.load_ms = __now() - t0;
  P.on = false;
  if (mode === 'fine') P.dump(demo + ' load', 1, 40);
  if (mode === 'coarse') P.dump(demo + ' load-coarse', 1, 25);
  // 2. first frame
  ctrl.start();
  P.reset(); P.on = true;
  __vt += 1000 / 60;
  const t1 = __now(); __pump(); out.first_frame_ms = __now() - t1;
  P.on = false;
  if (mode === 'fine') P.dump(demo + ' first-frame', 1, 40);
  // 3. warmup
  for (let i = 0; i < 40; i++) { __vt += 1000 / 60; __pump(); }
  // 4. pure steady-state timing, P off
  const N = 300, fr = [];
  for (let i = 0; i < N; i++) { __vt += 1000 / 60; const a = __now(); __pump(); fr.push(__now() - a); }
  fr.sort((a, b) => a - b);
  out.pure_frame_ms = { mean: fr.reduce((a, b) => a + b, 0) / N, median: fr[N >> 1], p90: fr[Math.floor(N * 0.9)], min: fr[0], max: fr[N - 1] };
  // 5. profiled steady state
  P.reset(); P.on = true;
  const a = __now();
  for (let i = 0; i < N; i++) { __vt += 1000 / 60; __pump(); }
  out.profiled_frame_ms = (__now() - a) / N;
  P.on = false;
  out.batch_bytes = gfx._bytes; out.info = ctrl.renderer.info;
  print('SUMMARY ' + JSON.stringify(out));
  P.dump(demo + ' steady', N, mode === 'fine' ? 80 : 25);
})().catch(e => print('ERROR ' + e + '\n' + (e && e.stack)));
