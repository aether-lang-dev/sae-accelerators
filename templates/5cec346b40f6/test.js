// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// The crc32-table-loop template at its two sites, pako's crc32 and jszip's
// (each package's own module, as bundled): ordinary buffers, every length
// up to 70 and some large, offsets, a starting crc of every kind, a
// Uint8ClampedArray, and the cases the kernel must refuse (an Array of
// bytes, a string, positions out of range, a non-integer crc) where the loop
// runs as written. Everything printed is a result's bit pattern.
"use strict";
const { pako, jszip, site } = CRC;
function bytes(n) { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = Math.floor(rnd() * 256); return b; }
for (let n = 0; n <= 70; n++) {
  const b = bytes(n);
  out("pako len " + n, pako(0, b, n, 0), pako(-1, b, n, 0), pako(0x12345678, b, n, 0));
  out("jszip len " + n, jszip(b), jszip(b, 0x7fffffff), jszip(b, -0x80000000));
}
for (const n of [1000, 65536, 1 << 20]) { const b = bytes(n); out("pako " + n, pako(0, b, n, 0)); out("jszip " + n, jszip(b)); }
// Offsets and lengths inside a buffer, and subarrays.
{
  const b = bytes(300);
  for (let k = 0; k < 40; k++) {
    const pos = Math.floor(rnd() * 300), len = Math.floor(rnd() * (300 - pos));
    out("window " + k, pako(k, b, len, pos), jszip(b.subarray(pos, pos + len)));
  }
}
out("clamped", pako(0, new Uint8ClampedArray([1, 2, 3, 250]), 4, 0));
// Starting values of every kind: the loop runs zero times or more.
for (const c of [0, -0, 1.5, -1, 2 ** 31, 2 ** 32 + 5, -(2 ** 40), NaN, Infinity, "7", null, undefined, true]) {
  observe("crc " + String(c), () => out("crc " + String(c), pako(c, bytes(9), 9, 0), pako(c, bytes(3), 0, 0)), undefined);
}
// What the kernel must refuse: the loop runs as written, with the same result.
const refuse = {
  "an Array of bytes": () => pako(0, Array.from(bytes(50)), 50, 0),
  "a string through jszip": () => jszip("hello, world"),
  "length past the end": () => pako(0, bytes(10), 20, 0),
  "negative position": () => pako(0, bytes(10), 5, -3),
  "fractional length": () => pako(0, bytes(10), 4.5, 0),
  "Int8Array bytes": () => pako(0, new Int8Array([-1, 2, -3]), 3, 0),
  "Float64Array bytes": () => pako(0, new Float64Array([1.5, 2, 3]), 3, 0),
};
for (const name of Object.keys(refuse)) observe(name, () => out(name, refuse[name]()), undefined);
// The template's own site, which reads back the index too: (crc, index)
// after the loop, run or not, with any table (CRC-32C's, one of doubles,
// one of non-numbers that must be refused).
{
  const ieee = [], c32c = [];
  for (let n = 0; n < 256; n++) {
    let a = n, b = n;
    for (let k = 0; k < 8; k++) { a = (a & 1) ? (0xEDB88320 ^ (a >>> 1)) : (a >>> 1); b = (b & 1) ? (0x82F63B78 ^ (b >>> 1)) : (b >>> 1); }
    ieee.push(a); c32c.push(b);
  }
  const b = bytes(64);
  for (const [name, table] of [["ieee", ieee], ["crc32c", c32c], ["Int32Array", Int32Array.from(ieee)],
       ["Uint32Array", Uint32Array.from(ieee)], ["doubles", ieee.map((x) => x + 0.75)], ["huge", ieee.map((x) => x * 2 ** 33)],
       ["NaN entries", ieee.map((x, i) => (i % 7 ? x : NaN))], ["short", ieee.slice(0, 200)],
       ["a string entry", ieee.map((x, i) => (i === 5 ? "5" : x))]]) {
    for (const [from, to] of [[0, 64], [10, 30], [30, 10], [7, 7], [0, 0]]) {
      observe("site " + name + " " + from + ".." + to, () => out("site " + name + " " + from + ".." + to, ...site(-1, table, b, from, to)), undefined);
    }
  }
}
