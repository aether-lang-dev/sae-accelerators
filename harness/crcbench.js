// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// CRC-32 of 4 MB through pako's and jszip's own crc32, best of 5.
"use strict";
const b = new Uint8Array(4 << 20);
let s = 1;
for (let i = 0; i < b.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; b[i] = s & 255; }
for (const [name, f] of [["pako", (x) => CRC.pako(0, x, x.length, 0)], ["jszip", (x) => CRC.jszip(x)]]) {
  let best = Infinity, r = 0;
  for (let k = 0; k < 5; k++) { const t0 = __nowNs(); r = f(b); best = Math.min(best, (__nowNs() - t0) / 1e6); }
  print(name + " crc " + (r >>> 0).toString(16));
  print("# " + name + " 4 MB: " + best.toFixed(2) + " ms");
}
