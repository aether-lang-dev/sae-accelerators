// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
import fs from 'fs';
const f = process.argv[2], tagRe = new RegExp(process.argv[3]||'.'), top = +(process.argv[4]||25);
for (const l of fs.readFileSync(f,'utf8').split('\n')) {
  if (!l.startsWith('PROFILE ')) continue;
  const o = JSON.parse(l.slice(8)); if (!tagRe.test(o.tag)) continue;
  const tot = o.rows.reduce((a,r)=>a+r.excl_us_frame,0);
  console.log('##', o.tag, 'frames', o.frames, 'sum corrected excl us/frame', tot.toFixed(1), 'O_in', o.O_in_us.toFixed(3), 'O_out', o.O_out_us.toFixed(3));
  for (const r of o.rows.slice(0, top)) console.log(r.name.padEnd(46), 'n/f', r.calls_per_frame.toFixed(1).padStart(9), 'excl us/f', r.excl_us_frame.toFixed(1).padStart(9), 'raw', r.raw_excl_us_frame.toFixed(1).padStart(9), 'incl', r.incl_us_frame.toFixed(1).padStart(9), 'us/call', r.excl_us_call.toFixed(3));
}
