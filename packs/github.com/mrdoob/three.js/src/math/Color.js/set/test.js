// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Color.set: the colour it leaves, as bit patterns, for every 8-bit level
// of each channel, random hexes, and hexes that are not 24-bit integers
// (negative, past 2^24, 2^31, 2^32, fractional, NaN, infinite, -0); with
// colour management on, off, and a working space of sRGB; set's other
// shapes (a Color, a string, three numbers); and every case the kernel
// must refuse.
"use strict";
globalThis.console = { warn: (...a) => print("warn " + a.join(" ")), log: print, error: print };
const { Color, ColorManagement, SRGBColorSpace, LinearSRGBColorSpace } = THREE;
function show(label, c, r) { out(label + (r === c ? " this" : " other"), [c.r, c.g, c.b]); }
const HEX = [-1, -0, 0x1000000, 0xffffff + 0.5, 2 ** 31, 2 ** 31 + 0x123456, 2 ** 32 + 5, 2 ** 53, 2 ** 53 - 1, -(2 ** 31), 1.7, -0.5, NaN, Infinity, -Infinity, 1e300, 5e-324];
function all(tag) {
  for (let v = 0; v < 256; v++) for (const s of [0, 8, 16]) { const c = new Color(); show(tag + " level " + v + " << " + s, c, c.set(v * 2 ** s)); }
  for (let n = 0; n < 300; n++) { const c = new Color(), h = Math.floor(rnd() * 0x1000000); show(tag + " hex " + h, c, c.set(h)); }
  for (const h of HEX) { const c = new Color(); show(tag + " odd " + h, c, c.set(h)); }
}
all("managed");
ColorManagement.enabled = false;
all("unmanaged");
ColorManagement.enabled = true;
ColorManagement.workingColorSpace = SRGBColorSpace;
all("srgb working");
ColorManagement.workingColorSpace = LinearSRGBColorSpace;
// set's other shapes.
for (const args of [[new Color(0.1, 0.2, 0.3)], ["red"], ["#123456"], [0.1, 0.2, 0.3], [0x123456, undefined, 2], [0x123456, 1], [undefined], [null], [{}], [true]]) {
  const c = new Color(0.5, 0.5, 0.5);
  observe("shape " + args.map(String).join(","), () => c.set(...args), c);
  show("shape " + args.map(String).join(",") + " after", c, c);
}

const log = [];
const cases = {
  "an r accessor": (c) => { let r = 0; Object.defineProperty(c, "r", { get() { log.push("get r"); return r; }, set(v) { log.push("set r " + v); r = v; } }); },
  "setHex on the colour": (c) => { c.setHex = function (h) { log.push("setHex " + h); return Color.prototype.setHex.call(this, h); }; },
  "Number.prototype.isColor": () => { Number.prototype.isColor = true; return () => { delete Number.prototype.isColor; }; },
  "convert patched": () => { const f = ColorManagement.convert; ColorManagement.convert = function (c, s, t) { log.push("convert " + s + " " + t); return f.call(this, c, s, t); }; return () => { ColorManagement.convert = f; }; },
  "sRGB's primaries replaced": () => { const s = ColorManagement.spaces[SRGBColorSpace], p = s.primaries; s.primaries = p.slice(); return () => { s.primaries = p; }; },
  "an unknown working space": () => { ColorManagement.workingColorSpace = "display-p3"; return () => { ColorManagement.workingColorSpace = LinearSRGBColorSpace; }; },
  "sRGB's transfer linear": () => { const s = ColorManagement.spaces[SRGBColorSpace]; s.transfer = "linear"; return () => { s.transfer = "srgb"; }; },
  "linear sRGB's transfer srgb": () => { const s = ColorManagement.spaces[LinearSRGBColorSpace]; s.transfer = "srgb"; return () => { s.transfer = "linear"; }; },
  "enabled a getter": () => { Object.defineProperty(ColorManagement, "enabled", { configurable: true, get() { log.push("enabled"); return true; } }); return () => { Object.defineProperty(ColorManagement, "enabled", { configurable: true, writable: true, enumerable: true, value: true }); }; },
  "enabled = 0": () => { ColorManagement.enabled = 0; return () => { ColorManagement.enabled = true; }; },
  "frozen colour": (c) => { Object.freeze(c); },
  "a string g": (c) => { c.g = "x"; },
  "Math.pow patched": () => { const f = Math.pow; Math.pow = function (a, b) { log.push("pow"); return f(a, b); }; return () => { Math.pow = f; }; },
};
for (const name of Object.keys(cases)) {
  for (const h of [0x123456, 0x0a0b0c, 0xffffff]) {
    log.length = 0;
    const c = new Color(0.5, 0.5, 0.5);
    const undo = cases[name](c);
    observe(name + " " + h, () => c.set(h), c);
    if (undo) undo();
    out(name + " " + h + " after", [c.r, c.g, c.b]);
    print(name + " log " + log.join("|"));
  }
}
