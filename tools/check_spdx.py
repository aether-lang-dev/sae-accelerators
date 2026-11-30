#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
"""Every tracked file declares its licence: an SPDX-License-Identifier in
its first lines, or a REUSE.toml annotation covering its path (REUSE's own
rule; `reuse lint` checks the same, and more, where it is installed).
Symlinks and the licence texts in LICENSES/ are skipped, as REUSE skips them. Each identifier used must have
its text in LICENSES/.
   python3 tools/check_spdx.py"""
import fnmatch, os, re, subprocess, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
files = subprocess.run(["git", "ls-files"], capture_output=True, text=True, check=True).stdout.split("\n")
toml = open("REUSE.toml").read()
covered, ids = [], set()
for block in toml.split("[[annotations]]")[1:]:
    paths = re.search(r'path\s*=\s*\[(.*?)\]', block, re.S)
    lic = re.search(r'SPDX-License-Identifier\s*=\s*"([^"]+)"', block)
    if paths and lic:
        covered += re.findall(r'"([^"]+)"', paths[1])
        ids.add(lic[1])
missing = []
for f in filter(None, files):
    if os.path.islink(f) or not os.path.exists(f) or f.startswith("LICENSES/"):
        continue
    if any(fnmatch.fnmatch(f, p.replace("**", "*")) for p in covered):
        continue
    head = open(f, errors="replace").read(800)
    m = re.search(r"SPDX-License-Identifier:\s*([A-Za-z0-9.+\- ]+?)\s*(?:-->|\*/|$)", head, re.M)
    if not m:
        missing.append(f)
    else:
        ids.add(m[1].strip())
for i in sorted(ids):
    for part in re.split(r"\s+(?:AND|OR|WITH)\s+", i):
        if not os.path.exists(f"LICENSES/{part}.txt"):
            missing.append(f"LICENSES/{part}.txt (used, not present)")
for f in missing:
    print("no licence:", f)
print(f"{len([f for f in files if f])} files, {len(missing)} without a licence; identifiers: {', '.join(sorted(ids))}")
sys.exit(1 if missing else 0)
