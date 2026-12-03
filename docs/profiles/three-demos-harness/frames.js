// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// After the load: the first frame (timed alone), WARM frames, then FRAMES
// frames timed (`pure`: nothing wrapped, each frame's time; `fine`: every
// wrapped function's calls and self time, per frame), on the virtual 60 Hz
// clock. Prints SUMMARY and, profiled, PROFILE lines (profile-tables.mjs).
(function () {
  const WARM = typeof __WARM !== 'undefined' ? __WARM : 30;
  const FRAMES = typeof __FRAMES !== 'undefined' ? __FRAMES : 200;
  if (!__R.loaded) { __R.load_ms = __now() - __R.t0 - __readMs; print('WARN ' + __DEMO + ': still loading after ' + __R.pumps + ' turns'); }
  const out = { demo: __DEMO, mode: __MODE, load_ms: __R.load_ms, pumps: __R.pumps };
  if (__MODE === 'fine') { P.reset(); P.on = true; }
  let t = __now(); __frame(); out.first_frame_ms = __now() - t;
  P.on = false;
  if (__MODE === 'fine') P.dump('first', 1, out.first_frame_ms);
  out.first_batch_bytes = gfx._bytes;
  for (let i = 0; i < WARM; i++) __frame();
  if (__MODE === 'fine') { P.reset(); P.on = true; }
  const fr = [];
  const a = __now();
  for (let i = 0; i < FRAMES; i++) { t = __now(); __frame(); fr.push(__now() - t); }
  out.frames_ms = __now() - a;
  P.on = false;
  fr.sort((x, y) => x - y);
  out.frame_ms = { median: fr[fr.length >> 1], mean: out.frames_ms / FRAMES, min: fr[0], p90: fr[Math.floor(fr.length * 0.9)] };
  out.batches = gfx._n; out.batch_bytes = gfx._bytes; out.wrapped = P.wrapped; out.skipped = P.skipped.length;
  out.O_in_us = P.O_in * 1000; out.O_out_us = P.O_out * 1000;
  print('SUMMARY ' + JSON.stringify(out));
  if (__MODE === 'fine') { P.dump('frame', FRAMES, out.frames_ms); print('SKIPPED ' + JSON.stringify(P.skipped)); }
})();
