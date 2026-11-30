#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# Copies the quickjs.h of the contrib.quickjs this toolchain compiles into
# runtime/ (not committed), so accel_route.c sees exactly the engine it links
# with. AETHER_HOME defaults to ~/.aether/current.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
home=${AETHER_HOME:-$HOME/.aether/current}
src="$home/share/aether/contrib/quickjs/amalgamation/quickjs.h"
[ -f "$src" ] || src="$home/contrib/quickjs/amalgamation/quickjs.h"
[ -f "$src" ] || { echo "gen-header: no quickjs.h under $home" >&2; exit 1; }
cp "$src" "$here/quickjs.h"
