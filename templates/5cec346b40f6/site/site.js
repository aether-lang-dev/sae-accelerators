// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// A site of the crc32-table-loop template written for its test: the loop
// under other names than pako's and jszip's, in a function that returns
// both values the loop leaves (the crc and the index), which neither
// package reads back. `accel build` finds this loop as it finds theirs.
function crcAndIndex(c, table, bytes, from, to) {
  for (var k = from; k < to; k++) {
    c = (c >>> 8) ^ table[(c ^ bytes[k]) & 0xFF];
  }
  return [c, k];
}
module.exports = crcAndIndex;
