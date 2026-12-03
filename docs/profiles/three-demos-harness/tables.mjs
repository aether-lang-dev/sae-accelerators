// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// The tables of docs/profiles/three-demos.md, from run.sh's outputs:
//   node tables.mjs <WORK/out> <demo>...
// Per demo and way (unrouted: the bundle as written, --no-routes; routed:
// the marked bundle with the routes): the pure runs' medians (load, first
// frame, frame), and the fine run's three.js functions (src/, not
// src/renderers/sae; examples/jsm/), by self time. A frame's self times are
// scaled to the pure frame (each function's share of the fine run's summed
// self time, times the pure frame); the start-up's (load and the first
// frame) are the fine run's corrected self times, as they are. Then one
// ranking over every demo: each function's worst cost, a frame's as ms a
// second at 60 frames a second (us a frame x 0.06), a start-up's as ms
// once.
import fs from 'fs';
const [dir, ...demos] = process.argv.slice(2);
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const three = (m) => (/^src\//.test(m) && !/^src\/renderers\/sae\//.test(m)) || /^examples\/jsm\//.test(m);
function read(demo, way) {
  const pure = fs.readdirSync(dir).filter((f) => f.startsWith(`${demo}.${way}.pure.`)).map((f) => {
    const l = fs.readFileSync(`${dir}/${f}`, 'utf8').split('\n').find((x) => x.startsWith('SUMMARY '));
    return l ? JSON.parse(l.slice(8)) : null;
  }).filter(Boolean);
  const fine = fs.existsSync(`${dir}/${demo}.${way}.fine.txt`) ? fs.readFileSync(`${dir}/${demo}.${way}.fine.txt`, 'utf8').split('\n') : [];
  const prof = {};
  for (const l of fine) if (l.startsWith('PROFILE ')) { const o = JSON.parse(l.slice(8)); prof[o.phase] = o; }
  const fs_ = fine.find((x) => x.startsWith('SUMMARY '));
  const sk = fine.find((x) => x.startsWith('SKIPPED '));
  return {
    load: med(pure.map((p) => p.load_ms)), first: med(pure.map((p) => p.first_frame_ms)),
    frame: med(pure.map((p) => p.frame_ms.median)), runs: pure.length,
    fineSummary: fs_ ? JSON.parse(fs_.slice(8)) : null, prof, skipped: new Set(sk ? JSON.parse(sk.slice(8)) : []),
  };
}
const D = {};
for (const d of demos) D[d] = { plain: read(d, 'plain'), marked: read(d, 'marked') };
const f2 = (x, n = 2) => (x === undefined || isNaN(x)) ? '-' : x.toFixed(n);
// The factor that scales a phase's wrapped self times to the pure run: the
// pure run's time, less what no wrapper covers (the wrapped run's wall time
// less its top-level wrapped spans), over the wrapped run's summed self time.
// (A function with many wrapped children can come out below 0 once each
// child's wrapper cost is taken off: those count as 0.)
function scale(p, pureWall) {
  if (!p) return 1;
  const sum = p.rows.reduce((a, x) => a + Math.max(0, x.self_ms), 0) * p.div;
  if (!sum) return 1;
  const inside = pureWall - (p.wall_ms - p.root_ms);
  const k = inside / sum;
  return k > 0 && k < 1.5 ? k : Math.min(1, pureWall / sum);
}
// Per-function figures for a demo and way.
function figures(r) {
  const out = new Map();
  const fr = r.prof.frame;
  const kF = fr ? scale(fr, r.frame * fr.div) : 1;
  if (fr) for (const x of fr.rows) {
    if (!three(x.mod)) continue;
    const us = x.self_ms * kF * 1000;
    out.set(x.name, Object.assign(out.get(x.name) || { name: x.name, mod: x.mod }, { f_us: us, f_share: us / (r.frame * 1000), f_n: x.n, f_call_us: x.self_ms * kF * 1000 / x.n }));
  }
  const start = new Map();
  for (const ph of ['load', 'first']) {
    const p = r.prof[ph]; if (!p) continue;
    const k = scale(p, ph === 'load' ? r.load : r.first);
    for (const x of p.rows) {
      if (!three(x.mod)) continue;
      const s = start.get(x.name) || { ms: 0, n: 0, mod: x.mod };
      s.ms += x.self_ms * k; s.n += x.n; start.set(x.name, s);
    }
  }
  const tot = r.load + r.first;
  for (const [k, s] of start) out.set(k, Object.assign(out.get(k) || { name: k, mod: s.mod }, { s_ms: s.ms, s_share: s.ms / tot, s_n: s.n, s_call_us: s.ms * 1000 / s.n }));
  return out;
}
// Why a function has no routed figure: a route's reference (not wrapped,
// its time its caller's), or never called.
function unwrapped(d, name) { return D[d].marked.skipped.has(name) ? "a route's reference: its caller's" : 'not called'; }
let md = '';
const p = (s) => { md += s + '\n'; };
p('### Times (pure runs, the median of each run\'s median frame; load and the first frame, ms)\n');
p('| demo | load, unrouted | load, routed | first frame, unrouted | routed | frame, unrouted | frame, routed | wrapper inflation (frame), unrouted / routed |');
p('|--|--:|--:|--:|--:|--:|--:|--:|');
for (const d of demos) {
  const a = D[d].plain, b = D[d].marked;
  const infl = (r) => { const fr = r.prof.frame; if (!fr || !r.frame) return '-'; return f2(1 / scale(fr, r.frame * fr.div), 2) + 'x'; };
  p(`| ${d} | ${f2(a.load, 1)} | ${f2(b.load, 1)} | ${f2(a.first, 3)} | ${f2(b.first, 3)} | ${f2(a.frame, 3)} | ${f2(b.frame, 3)} | ${infl(a)} / ${infl(b)} |`);
}
const all = [];
for (const d of demos) {
  const A = figures(D[d].plain), B = figures(D[d].marked);
  p(`\n### ${d}\n`);
  for (const [kind, key, unit] of [['frame', 'f_us', 'us a frame'], ['start-up (load and first frame)', 's_ms', 'ms']]) {
    const rows = [...A.values()].filter((x) => x[key] !== undefined).sort((x, y) => y[key] - x[key]).slice(0, 8);
    if (!rows.length) continue;
    const tot = kind === 'frame' ? D[d].plain.frame * 1000 : D[d].plain.load + D[d].plain.first;
    p(`${kind}: ${f2(tot, kind === 'frame' ? 1 : 1)} ${kind === 'frame' ? 'us' : 'ms'} unrouted, ${f2(kind === 'frame' ? D[d].marked.frame * 1000 : D[d].marked.load + D[d].marked.first, 1)} routed\n`);
    p(`| function | module | calls | self us/call | ${unit}, unrouted | share | ${unit}, routed |`);
    p('|--|--|--:|--:|--:|--:|--:|');
    for (const x of rows) {
      const y = B.get(x.name);
      const n = kind === 'frame' ? x.f_n : x.s_n, c = kind === 'frame' ? x.f_call_us : x.s_call_us, sh = kind === 'frame' ? x.f_share : x.s_share;
      const yv = y && y[key] !== undefined ? f2(y[key], kind === 'frame' ? 1 : 2) : unwrapped(d, x.name);
      p(`| \`${x.name}\` | ${x.mod} | ${f2(n, n < 10 ? 1 : 0)} | ${f2(c, 3)} | ${f2(x[key], kind === 'frame' ? 1 : 2)} | ${f2(sh * 100, 1)}% | ${yv} |`);
    }
    p('');
  }
  for (const x of A.values()) {
    const y = B.get(x.name) || {};
    if (x.f_us !== undefined) all.push({ name: x.name, mod: x.mod, demo: d, kind: 'frame', impact: x.f_us * 0.06, v: x.f_us, share: x.f_share, n: x.f_n, call: x.f_call_us, routed: y.f_us });
    if (x.s_ms !== undefined) all.push({ name: x.name, mod: x.mod, demo: d, kind: 'start-up', impact: x.s_ms, v: x.s_ms, share: x.s_share, n: x.s_n, call: x.s_call_us, routed: y.s_ms });
  }
}
// One row a function: its worst place.
const best = new Map();
for (const r of all) { const b = best.get(r.name); if (!b || r.impact > b.impact) best.set(r.name, Object.assign({ also: [] }, r)); }
for (const r of all) { const b = best.get(r.name); if (b.demo !== r.demo && r.impact > 0.05 * b.impact && b.also.indexOf(r.demo) < 0) b.also.push(r.demo); }
const rank = [...best.values()].sort((a, b) => b.impact - a.impact).slice(0, 25);
p('\n### Combined ranking (unrouted; each function at its worst place)\n');
p('| # | function | module | where | unrouted | share there | calls | self us/call | routed | also hot in |');
p('|--:|--|--|--|--:|--:|--:|--:|--:|--|');
rank.forEach((r, i) => {
  const v = r.kind === 'frame' ? `${f2(r.v, 1)} us/frame` : `${f2(r.v, 1)} ms`;
 const rv = r.routed === undefined ? unwrapped(r.demo, r.name) : (r.kind === 'frame' ? `${f2(r.routed, 1)} us/frame` : `${f2(r.routed, 1)} ms`);
  p(`| ${i + 1} | \`${r.name}\` | ${r.mod} | ${r.demo} ${r.kind} | ${v} | ${f2(r.share * 100, 1)}% | ${f2(r.n, r.n < 10 ? 1 : 0)} | ${f2(r.call, 3)} | ${rv} | ${r.also.join(', ')} |`);
});
// The same over the routed runs.
const bestR = new Map();
for (const d of demos) for (const x of figures(D[d].marked).values()) {
  for (const [kind, v, imp, sh, n, c] of [['frame', x.f_us, x.f_us * 0.06, x.f_share, x.f_n, x.f_call_us], ['start-up', x.s_ms, x.s_ms, x.s_share, x.s_n, x.s_call_us]]) {
    if (v === undefined) continue;
    const b = bestR.get(x.name);
    if (!b || imp > b.impact) bestR.set(x.name, { name: x.name, mod: x.mod, demo: d, kind, v, impact: imp, share: sh, n, call: c });
  }
}
p('\n### Combined ranking (routed; what is left)\n');
p('| # | function | module | where | routed | share there | calls | self us/call |');
p('|--:|--|--|--|--:|--:|--:|--:|');
[...bestR.values()].sort((a, b) => b.impact - a.impact).slice(0, 20).forEach((r, i) => {
  const v = r.kind === 'frame' ? `${f2(r.v, 1)} us/frame` : `${f2(r.v, 1)} ms`;
  p(`| ${i + 1} | \`${r.name}\` | ${r.mod} | ${r.demo} ${r.kind} | ${v} | ${f2(r.share * 100, 1)}% | ${f2(r.n, r.n < 10 ? 1 : 0)} | ${f2(r.call, 3)} |`);
});
process.stdout.write(md);
fs.writeFileSync(dir + '/../ranking.json', JSON.stringify({ unrouted: rank, routed: [...bestR.values()].sort((a, b) => b.impact - a.impact).slice(0, 30) }, null, 1));
