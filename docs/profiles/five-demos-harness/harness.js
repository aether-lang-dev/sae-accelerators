// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Headless harness for profiling three.js on sae's engine (saejs + __now).
var globalThis_ = (typeof globalThis !== 'undefined') ? globalThis : this;
globalThis.self = globalThis;
globalThis.performance = { now: function () { return __now(); } };

// ---- polyfills sae's page host has natively -------------------------------
globalThis.TextDecoder = class TextDecoder {
  constructor(label) { this.encoding = 'utf-8'; }
  decode(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength);
    let s = '';
    for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + 4096)));
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }
};
globalThis.console = globalThis.console || { warn: print, log: print, error: print };

// ---- base64 -> ArrayBuffer (not timed; data embedding only) ---------------
globalThis.__b64 = function (s) {
  const T = new Uint8Array(256); const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < 64; i++) T[A.charCodeAt(i)] = i;
  let pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  const n = (s.length / 4) * 3 - pad; const out = new Uint8Array(n);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const v = (T[s.charCodeAt(i)] << 18) | (T[s.charCodeAt(i + 1)] << 12) | (T[s.charCodeAt(i + 2)] << 6) | T[s.charCodeAt(i + 3)];
    if (o < n) out[o++] = (v >> 16) & 255; if (o < n) out[o++] = (v >> 8) & 255; if (o < n) out[o++] = v & 255;
  }
  return out;
};

// ---- virtual frame clock --------------------------------------------------
globalThis.__vt = 0;       // virtual ms
globalThis.__raf = [];
globalThis.requestAnimationFrame = function (fn) { __raf.push(fn); return __raf.length; };
globalThis.__pump = function () { const q = __raf; __raf = []; for (const f of q) f(__vt); };

// ---- gfx stub: keeps the batch size, as sae's host would receive ----------
globalThis.gfx = {
  _bytes: 0, _n: 0,
  scene() { return 1; }, free() {}, view() {},
  submit(h, u8) { this._bytes = u8.length; this._n++; },
  stats() { return { frame: this._n, meshes: 0, vertices: 0, triangles: 0, draws: 0, bytes: this._bytes, pictures: 0, draw_ms: 0, error: '', picture_frame: this._n }; }
};

// ---- the profiler ---------------------------------------------------------
var P = globalThis.__P = {
  on: false, stats: new Map(), stack: [{ child: 0, calls: 0 }],
  O_in: 0, O_out: 0, mode: 'fine'
};
P.reset = function () { for (const s of P.stats.values()) { s.n = 0; s.incl = 0; s.excl = 0; s.cc = 0; s.depth = 0; } P.stack = [{ child: 0, calls: 0 }]; };
P.wrap = function (name, fn) {
  let s = P.stats.get(name);
  if (!s) { s = { name, n: 0, incl: 0, excl: 0, cc: 0, depth: 0 }; P.stats.set(name, s); }
  const stack = () => P.stack;
  const w = function () {
    if (!P.on) return fn.apply(this, arguments);
    const st = P.stack;
    const fr = { child: 0, calls: 0 };
    st.push(fr);
    s.depth++;
    const t0 = __now();
    const r = fn.apply(this, arguments);
    const d = __now() - t0;
    s.depth--;
    st.pop();
    const par = st[st.length - 1];
    par.child += d; par.calls++;
    s.n++; s.excl += d - fr.child; s.cc += fr.calls;
    if (s.depth === 0) s.incl += d;
    return r;
  };
  try { Object.defineProperty(w, 'name', { value: fn.name }); } catch (e) {}
  w.__orig = fn;
  return w;
};
P.wrapProto = function (clsName, cls, seen) {
  if (typeof cls !== 'function' || !cls.prototype) return 0;
  if (seen.has(cls.prototype)) return 0; seen.add(cls.prototype);
  let c = 0;
  for (const k of Object.getOwnPropertyNames(cls.prototype)) {
    if (k === 'constructor') continue;
    const d = Object.getOwnPropertyDescriptor(cls.prototype, k);
    if (!d || typeof d.value !== 'function' || d.value.__orig) continue;
    if (k.startsWith('is') && k.length > 2 && k[2] === k[2].toUpperCase() && d.value.length === 0 && false) continue;
    const w = P.wrap(clsName + '.' + k, d.value);
    Object.defineProperty(cls.prototype, k, { value: w, writable: true, configurable: true, enumerable: d.enumerable });
    c++;
  }
  return c;
};
// Calibrate: wrapper cost inside the timed window (O_in) and outside (O_out).
P.calibrate = function () {
  function noop() {}
  const inner = P.wrap('__cal.inner', noop);
  const outer = P.wrap('__cal.outer', function (n) { for (let i = 0; i < n; i++) inner(); });
  P.on = true; P.reset();
  const N = 200000;
  outer(N);
  P.on = false;
  const si = P.stats.get('__cal.inner'), so = P.stats.get('__cal.outer');
  P.O_in = si.excl / si.n;                       // inner window: a no-op's measured self time
  P.O_out = (so.excl - 0) / N - 0.0000085;       // outer self per child call (minus loop cost ~8ns)
  P.stats.delete('__cal.inner'); P.stats.delete('__cal.outer');
};
P.rows = function (frames) {
  const rows = [];
  for (const s of P.stats.values()) {
    if (!s.n) continue;
    const ex = s.excl - P.O_in * s.n - P.O_out * s.cc;
    rows.push({ name: s.name, n: s.n, calls_per_frame: s.n / frames, excl_us_frame: ex * 1000 / frames, raw_excl_us_frame: s.excl * 1000 / frames, incl_us_frame: s.incl * 1000 / frames, excl_us_call: ex * 1000 / s.n });
  }
  rows.sort((a, b) => b.excl_us_frame - a.excl_us_frame);
  return rows;
};
P.dump = function (tag, frames, topN) {
  const rows = P.rows(frames).slice(0, topN || 60);
  print('PROFILE ' + JSON.stringify({ tag, frames, O_in_us: P.O_in * 1000, O_out_us: P.O_out * 1000, rows }));
};
// Apply to the loaded THREE: every prototype method of every exported class,
// plus the bundle's own free functions and internal classes (names passed in).
P.install = function (THREE, internals, frees) {
  const seen = new Set(); let c = 0;
  for (const k of Object.keys(THREE)) { const v = THREE[k]; if (typeof v === 'function' && v.prototype) c += P.wrapProto(k, v, seen); }
  for (const [name, cls] of internals) c += P.wrapProto(name, cls, seen);
  return c;
};

Date.now = function () { return 1.7e12 + __vt; };
globalThis.__B = globalThis.__B || {};
P.wrapOnly = function (THREE, internals, pairs) {
  const all = new Map(Object.entries(THREE).filter(([k, v]) => typeof v === 'function'));
  for (const [n, c] of internals) if (!all.has(n)) all.set(n, c);
  for (const [cn, mn] of pairs) {
    const cls = all.get(cn); if (!cls) { print('wrapOnly: no class ' + cn); continue; }
    const d = Object.getOwnPropertyDescriptor(cls.prototype, mn);
    if (!d || typeof d.value !== 'function') { print('wrapOnly: no method ' + cn + '.' + mn); continue; }
    Object.defineProperty(cls.prototype, mn, { value: P.wrap(cn + '.' + mn, d.value), writable: true, configurable: true, enumerable: false });
  }
};
if (typeof AbortController === 'undefined') globalThis.AbortController = class AbortController { constructor() { this.signal = { aborted: false, addEventListener() {}, removeEventListener() {} }; } abort() {} };
