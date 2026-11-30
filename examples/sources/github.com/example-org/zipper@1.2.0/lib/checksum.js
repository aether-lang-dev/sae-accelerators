// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// CONTRIVED for sae-accelerators' examples: a zip writer's checksum.
"use strict";

const TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function checksum(sum, data, from, to) {
  const table = TABLE;
  sum ^= -1;
  for (var j = from; j < to; j++) {
    sum = (sum >>> 8) ^ table[(sum ^ data[j]) & 0xFF];
  }
  return sum ^ -1;
}

module.exports = { checksum };
