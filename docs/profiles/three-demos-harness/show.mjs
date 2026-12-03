// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// A run's PROFILE lines, readably: node show.mjs <run output> [phase regex] [top]
import fs from 'fs';
const f = process.argv[2], re = new RegExp(process.argv[3] || '.'), top = +(process.argv[4] || 25);
for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
  if (l.startsWith('SUMMARY ')) console.log(l.slice(0, 400));
  if (!l.startsWith('PROFILE ')) continue;
  const o = JSON.parse(l.slice(8)); if (!re.test(o.phase)) continue;
  const tot = o.rows.reduce((a, r) => a + r.self_ms, 0);
  console.log(`## ${o.demo} ${o.phase} (per ${o.div}) sum of self ${tot.toFixed(3)} ms; wrapper ${o.O_in_us.toFixed(3)} / ${o.O_out_us.toFixed(3)} us`);
  for (const r of o.rows.slice(0, top)) console.log(r.name.padEnd(44), r.mod.padEnd(44), 'n', r.n.toFixed(1).padStart(9), 'self ms', r.self_ms.toFixed(4).padStart(9), 'raw', r.raw_ms.toFixed(4).padStart(9), 'us/call', (r.self_ms * 1000 / r.n).toFixed(3));
}
