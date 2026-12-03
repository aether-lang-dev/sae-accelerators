// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Headless host for a thrae.js demo page on sae's engine (sae-accelerators'
// harness/run_js: contrib.quickjs with the engine change routes need, and
// __nowNs, __readBytes and print), with a profiler. Before it: `var __DEMO,
// __MODE ('pure' | 'fine'), __PAGE_DIRS` (where the page's http.get looks,
// in order), `__WORKERS` ({ name: path of its bundle }). After it: the
// page's bundle (bundle.mjs), then pump.js as many times as it takes, then
// frames.js. Each file is its own entry into JavaScript, as a page's events
// are, and the engine runs every promise job between them.
//
// What the page gets in place of sae's: ui and vg (nothing drawn; hstack
// runs its body), gfx (the batch's size kept, nothing sent), http.get (the
// file's bytes, from __PAGE_DIRS, answered on a later pump), Worker (the
// worker's bundle run in this runtime, messages answered on a later pump),
// setTimeout, setInterval and requestAnimationFrame on a virtual 60 Hz
// clock, which Date.now and performance.now read.
var __now = function () { return __nowNs() / 1e6; };
globalThis.self = globalThis;
globalThis.window = globalThis.window || undefined;

// ---- the virtual clock and the event loop --------------------------------
var __vt = 0;
var __tasks = [];              // macrotasks: [fn] (http answers, messages)
var __timers = [];             // { at, fn, every, id }
var __raf = [];
var __tid = 1;
var __readMs = 0;              // time spent reading files: not the page's
Date.now = function () { return 1.7e12 + __vt; };
globalThis.performance = { now: function () { return __vt; } };
globalThis.requestAnimationFrame = function (fn) { __raf.push(fn); return __raf.length; };
globalThis.cancelAnimationFrame = function () {};
globalThis.setTimeout = function (fn, ms) { const id = __tid++; __timers.push({ at: __vt + (ms || 0), fn, every: 0, id }); return id; };
globalThis.setInterval = function (fn, ms) { const id = __tid++; __timers.push({ at: __vt + (ms || 0), fn, every: ms || 1, id }); return id; };
globalThis.clearTimeout = globalThis.clearInterval = function (id) { __timers = __timers.filter((t) => t.id !== id); };
globalThis.queueMicrotask = globalThis.queueMicrotask || function (fn) { Promise.resolve().then(fn); };
function __runTasks() {
  let n = 0;
  while (__tasks.length) { const q = __tasks; __tasks = []; for (const f of q) { f(); n++; } }
  return n;
}
function __runTimers() {
  for (;;) {
    let due = null;
    for (const t of __timers) if (t.at <= __vt && (!due || t.at < due.at)) due = t;
    if (!due) return;
    if (due.every) due.at += due.every; else __timers = __timers.filter((t) => t !== due);
    due.fn();
  }
}
function __frame() {
  __vt += 1000 / 60;
  __runTimers();
  const q = __raf; __raf = [];
  for (const f of q) f(__vt);
}

// ---- files ------------------------------------------------------------
var __files = new Map();
function __read(rel) {
  const t = __now();
  try {
    for (const d of __PAGE_DIRS) {
      try { return __readBytes(d + '/' + rel); } catch (e) {}
    }
    return null;
  } finally { __readMs += __now() - t; }
}
function __utf8(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + 8192)));
  try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}
globalThis.TextDecoder = globalThis.TextDecoder || class TextDecoder {
  constructor() { this.encoding = 'utf-8'; }
  decode(buf) { return buf ? __utf8(buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength)) : ''; }
};
globalThis.TextEncoder = globalThis.TextEncoder || class TextEncoder {
  encode(s) {
    const b = unescape(encodeURIComponent(s)), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
};
globalThis.http = {
  get(rel, cb) {
    __tasks.push(() => {
      const bytes = __read(rel);
      const t = __now();
      const text = bytes ? __utf8(bytes) : '';
      __readMs += __now() - t;
      cb({ ok: !!bytes, status: bytes ? 200 : 404, error: bytes ? '' : 'not found', text, bytes: () => bytes });
    });
  }
};

// ---- sae's ui, vg and gfx, drawing nothing -------------------------------
function __anything(name) {
  return new Proxy({}, { get(o, k) {
    if (k === 'hstack' || k === 'vstack' || k === 'grid') return function () { for (const a of arguments) if (typeof a === 'function') a(); return 1; };
    return function () { return 1; };
  } });
}
globalThis.ui = __anything('ui');
globalThis.vg = __anything('vg');
for (const k of ['text', 'set_text', 'set_enabled', 'btn', 'toggle', 'set_toggle', 'slider', 'set_slider', 'picker', 'picker_add', 'textfield']) globalThis[k] = function () { return 1; };
globalThis.hstack = globalThis.vstack = function (f) { if (typeof f === 'function') f(); return 1; };
globalThis.gfx = {
  _bytes: 0, _n: 0, _total: 0,
  scene() { return 1; }, free() {}, view() {}, flush() {},
  submit(h, u8) { this._bytes = u8.length; this._total += u8.length; this._n++; return true; },
  stats() { return { frame: this._n, meshes: 0, vertices: 0, triangles: 0, draws: 0, bytes: this._bytes, pictures: 0, draw_ms: 0, error: '', picture_frame: this._n }; }
};
globalThis.console = { log: print, warn() {}, error: print, info() {}, debug() {} };
if (typeof AbortController === 'undefined') globalThis.AbortController = class AbortController { constructor() { this.signal = { aborted: false, addEventListener() {}, removeEventListener() {} }; } abort() {} };

// ---- Worker: the worker's bundle in this runtime -------------------------
globalThis.Worker = class Worker {
  constructor(url) {
    const page = this;
    const wself = { postMessage(m) { __tasks.push(() => { if (page.onmessage) page.onmessage({ data: m }); }); }, close() {} };
    this._self = wself;
    const t = __now();
    const src = __utf8(__readBytes(__WORKERS[url]));
    __readMs += __now() - t;
    (new Function('self', 'postMessage', 'performance', src))(wself, wself.postMessage, globalThis.performance);
  }
  postMessage(m) { const w = this._self; __tasks.push(() => { if (w.onmessage) w.onmessage({ data: m }); }); }
  terminate() {}
};

// ---- the profiler ----------------------------------------------------------
// Every prototype method of every top-level class of the bundle, every
// top-level function of more than a few lines, every class's constructor
// (a Proxy's construct), and the functions a constructor leaves on its
// object (MarchingCubes' this.update, ...), wrapped: calls and self time
// (the span minus its children's spans), less the wrapper's own cost,
// calibrated. In the routed bundle, no function a route's references hold
// is wrapped (its kernel checks it is the very function; it would decline),
// so their time is their caller's.
var P = globalThis.__P = {
  on: false, stats: new Map(), stack: [{ child: 0, calls: 0 }], O_in: 0, O_out: 0,
  wrapped: 0, skipped: [], mods: new Map()
};
P.reset = function () { for (const s of P.stats.values()) { s.n = 0; s.excl = 0; s.cc = 0; s.depth = 0; s.incl = 0; } P.stack = [{ child: 0, calls: 0 }]; };
P.stat = function (name, mod) {
  let s = P.stats.get(name);
  if (!s) { s = { name, mod, n: 0, incl: 0, excl: 0, cc: 0, depth: 0 }; P.stats.set(name, s); }
  return s;
};
P.enter = function (s) {
  const fr = { child: 0, calls: 0, t0: 0, s };
  P.stack.push(fr); s.depth++;
  fr.t0 = __nowNs();
  return fr;
};
P.leave = function (fr) {
  const d = (__nowNs() - fr.t0) / 1e6;
  const s = fr.s;
  s.depth--;
  P.stack.pop();
  const par = P.stack[P.stack.length - 1];
  par.child += d; par.calls++;
  s.n++; s.excl += d - fr.child; s.cc += fr.calls;
  if (s.depth === 0) s.incl += d;
};
P.wrap = function (name, mod, fn) {
  const s = P.stat(name, mod);
  const w = function () {
    if (!P.on) return fn.apply(this, arguments);
    const fr = P.enter(s);
    try { return fn.apply(this, arguments); } finally { P.leave(fr); }
  };
  try { Object.defineProperty(w, 'name', { value: fn.name }); Object.defineProperty(w, 'length', { value: fn.length }); } catch (e) {}
  w.__orig = fn;
  P.wrapped++;
  return w;
};
P.label = function (n) { return n.replace(/^_+/, '').replace(/\d+$/, (d) => d); };
P.wrapOwn = function (obj, cls, mod) {
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'function' && !v.__orig && !P.noWrap.has(v) && !(v.prototype && Object.getOwnPropertyNames(v.prototype).length > 1)) {
      try { obj[k] = P.wrap(cls + '.this.' + k, mod, v); } catch (e) {}
    }
  }
};
P.noWrap = new Set();
P.install = function (tag, classes, frees, refs) {
  for (const r of refs) for (const v of r) if (typeof v === 'function') P.noWrap.add(v);
  if (__MODE !== 'fine') return;
  const seen = new Set();
  for (const [name, mod, cls, setCls] of classes) {
    if (typeof cls !== 'function' || !cls.prototype || seen.has(cls.prototype)) continue;
    seen.add(cls.prototype);
    const label = tag + P.label(name);
    if (!P.noWrap.has(cls)) {
      // `new X` where the binding is reached (not a class's own name inside
      // its body, nor a subclass's super call: those stay their caller's).
      const s = P.stat(label + '.constructor', mod);
      const own = /this\.\w+\s*=\s*function\b/.test(Function.prototype.toString.call(cls));
      const px = new Proxy(cls, { construct(t, a, nt) {
        if (nt === px) nt = t;
        if (!P.on) { const o = Reflect.construct(t, a, nt); if (own) P.wrapOwn(o, label, mod); return o; }
        const fr = P.enter(s);
        try { const o = Reflect.construct(t, a, nt); if (own) P.wrapOwn(o, label, mod); return o; } finally { P.leave(fr); }
      } });
      try { setCls(px); } catch (e) {}
    }
    for (const k of Object.getOwnPropertyNames(cls.prototype)) {
      if (k === 'constructor') continue;
      const d = Object.getOwnPropertyDescriptor(cls.prototype, k);
      if (!d || typeof d.value !== 'function' || d.value.__orig) continue;
      if (P.noWrap.has(d.value)) { P.skipped.push(label + '.' + k); continue; }
      Object.defineProperty(cls.prototype, k, { value: P.wrap(label + '.' + k, mod, d.value), writable: true, configurable: true, enumerable: d.enumerable });
    }
    for (const k of Object.getOwnPropertyNames(cls)) {
      if (k === 'prototype' || k === 'length' || k === 'name') continue;
      const d = Object.getOwnPropertyDescriptor(cls, k);
      if (!d || typeof d.value !== 'function' || d.value.__orig || P.noWrap.has(d.value) || d.value.prototype) continue;
      try { Object.defineProperty(cls, k, { value: P.wrap(label + '.' + k + ' (static)', mod, d.value), writable: true, configurable: true }); } catch (e) {}
    }
  }
  for (const [name, mod, fn, set] of frees) {
    if (typeof fn !== 'function' || fn.__orig || P.noWrap.has(fn)) continue;
    if (Function.prototype.toString.call(fn).length < 300) continue;   // small helpers: their caller's
    try { set(P.wrap(tag + P.label(name), mod, fn)); } catch (e) {}
  }
  P.ctors = classes;
};
P.calibrate = function () {
  function noop() {}
  const inner = P.wrap('__cal.inner', '', noop);
  const outer = P.wrap('__cal.outer', '', function (n) { for (let i = 0; i < n; i++) inner(); });
  const bare = function (n) { for (let i = 0; i < n; i++) noop(); };
  const N = 200000;
  let t = __now(); bare(N); const loop = (__now() - t) / N;
  P.on = true; P.reset(); outer(N); P.on = false;
  const si = P.stats.get('__cal.inner'), so = P.stats.get('__cal.outer');
  P.O_in = si.excl / si.n;                  // a no-op's measured self time
  P.O_out = so.excl / N - loop;             // what each wrapped child adds to its parent's self
  P.stats.delete('__cal.inner'); P.stats.delete('__cal.outer');
  P.wrapped -= 2;
};
P.rows = function (div) {
  const rows = [];
  for (const s of P.stats.values()) {
    if (!s.n) continue;
    const ex = s.excl - P.O_in * s.n - P.O_out * s.cc;
    rows.push({ name: s.name, mod: s.mod, n: s.n / div, self_ms: ex / div, raw_ms: s.excl / div, incl_ms: s.incl / div });
  }
  rows.sort((a, b) => b.self_ms - a.self_ms);
  return rows;
};
P.dump = function (phase, div, wall) {
  // wall: the phase's time in this (wrapped) run, ms; root: the wrapped
  // top-level calls' spans, so wall - root is the code no wrapper covers
  // (the page's own, the bundle's module code, this host's).
  const rows = P.rows(div);
  const sum = rows.reduce((a, r) => a + r.self_ms, 0) * div;
  print('PROFILE ' + JSON.stringify({ demo: __DEMO, phase, div, wall_ms: wall, root_ms: P.stack[0].child, sum_ms: sum,
    O_in_us: P.O_in * 1000, O_out_us: P.O_out * 1000, rows: rows.slice(0, 150) }));
};
var __R = { demo: __DEMO, mode: __MODE, loaded: false, quiet: 0, pumps: 0, t0: 0, ms: 0 };
if (__MODE === 'fine') P.calibrate();
__R.t0 = __now();
if (__MODE === 'fine') { P.reset(); P.on = true; }
