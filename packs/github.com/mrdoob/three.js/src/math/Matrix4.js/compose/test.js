// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Matrix4.compose: plain, integer and special values; aliasing; and every
// case the route must refuse (it falls back, with the same effects).
"use strict";
const { Matrix4, Vector3, Quaternion } = THREE;
function v3(k) { return new Vector3(value(k), value(k), value(k)); }
function q4(k) { return new Quaternion(value(k), value(k), value(k), value(k)); }
for (let n = 0; n < 3000; n++) {
  const k = n % 3, m = new Matrix4();
  const r = m.compose(v3(k), q4(k), v3(k));
  out("plain " + n + (r === m ? " this" : " other"), m.elements);
}
// The same vector as position and scale.
for (let n = 0; n < 200; n++) { const m = new Matrix4(), p = v3(0); m.compose(p, q4(0), p); out("alias " + n, m.elements); }

const log = [];
const cases = {
  "getter on quaternion._x": () => { const q = q4(0); const x = q._x; Object.defineProperty(q, "_x", { get() { log.push("get _x"); return x; } }); return [v3(0), q, v3(0)]; },
  "proxy position": () => [new Proxy(v3(0), { get(o, k) { log.push("p " + String(k)); return o[k]; } }), q4(0), v3(0)],
  "string scale.y": () => { const s = v3(0); s.y = "2"; return [v3(0), q4(0), s]; },
  "valueOf in position.z": () => { const p = v3(0); p.z = { valueOf() { log.push("valueOf"); return 4; } }; return [p, q4(0), v3(0)]; },
  "x on the prototype": () => [Object.create({ x: 1, y: 2, z: 3 }), q4(0), v3(0)],
  "missing scale": () => [v3(0), q4(0), undefined],
  "plain object": () => [{ x: 1, y: 2, z: 3 }, { _x: 0, _y: 0, _z: 0, _w: 1 }, { x: 1, y: 1, z: 1 }],
  "frozen elements": () => { log.push("frozen"); return [v3(0), q4(0), v3(0)]; },
  "BigInt": () => { const p = v3(0); p.x = 1n; return [p, q4(0), v3(0)]; },
};
for (const name of Object.keys(cases)) {
  log.length = 0;
  const m = new Matrix4();
  if (name === "frozen elements") Object.freeze(m.elements);
  const args = cases[name]();
  observe(name, () => m.compose(...args), m);
  out(name + " elements", m.elements);
  print(name + " log " + log.join("|"));
}
