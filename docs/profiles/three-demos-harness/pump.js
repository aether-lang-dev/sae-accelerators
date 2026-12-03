// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// One turn of the page's event loop while it loads: the http answers and
// worker messages waiting (the engine runs the promise jobs they start
// after this entry). Loading is over after three turns with nothing to do:
// the load's time is from the harness's start to then, less the time spent
// reading files and decoding their text (the host's, not the page's).
(function () {
  if (__R.loaded) return;
  __R.pumps++;
  const n = __runTasks();
  if (n === 0) __R.quiet++; else __R.quiet = 0;
  if (__R.quiet < 3) return;
  __R.loaded = true;
  __R.load_ms = __now() - __R.t0 - __readMs;
  P.on = false;
  if (__MODE === 'fine') P.dump('load', 1, __R.load_ms);
})();
