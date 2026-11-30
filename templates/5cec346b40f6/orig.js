// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// The crc32-table-loop template: zlib's table-driven CRC-32 loop with every
// name it declares taken out (v001 the index, v002 its start, v003 its end,
// v004 the running crc, v005 the table, v006 the bytes). A pattern, not
// runnable code: accel build checks that it hashes to the hash meta.txt
// gives, which names this directory.
for (var v001 = v002; v001 < v003; v001++) {
  v004 = (v004 >>> 8) ^ v005[(v004 ^ v006[v001]) & 0xFF];
}
