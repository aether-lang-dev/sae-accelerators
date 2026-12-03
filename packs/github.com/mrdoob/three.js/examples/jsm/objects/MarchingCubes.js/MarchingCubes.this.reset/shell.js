// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
			// sae-accelerators shell: the loop offered to a
			// kernel first (aot.ae), which zeroes the normal cache's first
			// component, the field and the palette for each of the size3
			// cells. When it declines, the loop as written.
			// Portions Copyright 2010-2025 three.js authors (MIT).

			if ( __ae_kernel( __AE_KERNEL_reset, __AE_REFS, this ) ) return;

			// wipe the normal cache

			for ( let i = 0; i < this.size3; i ++ ) {

				this.normal_cache[ i * 3 ] = 0.0;
				this.field[ i ] = 0.0;
				this.palette[ i * 3 ] = this.palette[ i * 3 + 1 ] = this.palette[
					i * 3 + 2
				] = 0.0;

			}
