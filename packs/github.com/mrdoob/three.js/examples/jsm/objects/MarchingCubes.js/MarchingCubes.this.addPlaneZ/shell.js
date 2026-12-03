// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
			// sae-accelerators shell: the plane's loop offered to a
			// kernel first (aot.ae), which adds the plane's value to every cell it
			// reaches in the field, in the loop's order. When it declines, the loop
			// as written. Portions Copyright 2010-2025 three.js authors (MIT).


			// cache attribute lookups

			const size = this.size,
				yd = this.yd,
				zd = this.zd,
				field = this.field;

			let x,
				y,
				z,
				zz,
				val,
				zdiv,
				cz,
				cyz,
				dist = size * Math.sqrt( strength / subtract );

			if ( dist > size ) dist = size;

			if ( __ae_kernel( __AE_KERNEL_plane, __AE_REFS, field, size, yd, zd, dist, strength, subtract ) ) return;

			for ( z = 0; z < dist; z ++ ) {

				zdiv = z / size;
				zz = zdiv * zdiv;
				val = strength / ( 0.0001 + zz ) - subtract;
				if ( val > 0.0 ) {

					cz = zd * z;

					for ( y = 0; y < size; y ++ ) {

						cyz = cz + y * yd;

						for ( x = 0; x < size; x ++ ) field[ cyz + x ] += val;

					}

				}

			}
