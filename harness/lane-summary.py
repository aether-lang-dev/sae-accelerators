#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
"""Tabulates harness/lane.sh outputs: per bench, the median of the R
processes' results and their spread (min-max), for each host given.
   python3 harness/lane-summary.py mac=target/lane-mac.txt cachyos=... ae-x64=..."""
import re, sys, statistics as st
hosts = [a.split("=", 1) for a in sys.argv[1:]]
data = {}
for host, path in hosts:
    for line in open(path):
        m = re.match(r'bench (plain|routed) \d+ \{"time":"([^"]+)","ms":([0-9.]+)', line)
        if m: data.setdefault((f"three bench: {m[2]}", m[1]), {}).setdefault(host, []).append(float(m[3])); continue
        m = re.match(r'mat4 \d+   (interpreted|routed) .*\((\d+) ns a call\)', line)
        if m: data.setdefault(("multiplyMatrices, ns a call (bench_mat4)", "plain" if m[1] == "interpreted" else "routed"), {}).setdefault(host, []).append(float(m[2]) / 1e6); continue
        m = re.match(r'lucy (plain|routed) \d+ # computeVertexNormals, best of 5: ([0-9.]+) ms', line)
        if m: data.setdefault(("computeVertexNormals, Lucy", m[1]), {}).setdefault(host, []).append(float(m[2])); continue
        m = re.match(r'instancing (plain|routed|node) \d+ # whole frame, ms after 20: median ([0-9.]+), .*recolouring ([0-9.]+) .*not ([0-9.]+)', line)
        if m:
            kind = "routed-min" if m[1] == "node" else m[1]
            for what, v in (("whole frame", m[2]), ("recolouring", m[3]), ("not recolouring", m[4])):
                data.setdefault((f"instancing_dynamic frame, {what}", kind), {}).setdefault(host, []).append(float(v))
            continue
        m = re.match(r'crc (plain|routed|routed-min) \d+ # (pako|jszip) 4 MB: ([0-9.]+) ms', line)
        if m: data.setdefault((f"CRC-32 4 MB, {m[2]}", m[1]), {}).setdefault(host, []).append(float(m[3])); continue
names = [h for h, _ in hosts]
def cell(xs, unit_ns=False):
    if not xs: return "-"
    med, lo, hi = st.median(xs), min(xs), max(xs)
    if unit_ns: return f"{med*1e6:.0f} ns ({lo*1e6:.0f}-{hi*1e6:.0f})"
    return f"{med:.3g} ({lo:.3g}-{hi:.3g})"
print("| bench | " + " | ".join(f"{h} plain | {h} routed | {h} x" for h in names) + " |")
print("|---|" + "---|" * (3 * len(names)))
for b in sorted({k[0] for k in data}):
    row = [b]
    ns = b.startswith("multiplyMatrices")
    for h in names:
        p = data.get((b, "plain"), {}).get(h, [])
        r = data.get((b, "routed"), {}).get(h, [])
        row += [cell(p, ns), cell(r, ns), f"{st.median(p)/st.median(r):.1f}x" if p and r else "-"]
    print("| " + " | ".join(row) + " |")
    mins = [h for h in names if data.get((b, "routed-min"), {}).get(h)]
    if mins:
        label = ", Node" if b.startswith("instancing") else ", minified marked"
        print("| " + b + label + " | " + " | ".join(
            f"| {cell(data[(b, 'routed-min')][h])} |" if h in mins else "| - |" for h in names) + " |")
