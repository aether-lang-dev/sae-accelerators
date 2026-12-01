// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for Color.set: three's own body, with
		// this.setHex( value ) offered to a kernel first (aot.ae), which leaves
		// the colour setHex would in refs[4].
		// Portions Copyright 2010-2025 three.js authors (MIT).

		if ( g === undefined && b === undefined ) {

			// r is THREE.Color, hex or string

			const value = r;

			if ( value && value.isColor ) {

				this.copy( value );

			} else if ( typeof value === 'number' ) {

				if ( __ae_kernel( __AE_KERNEL_hex, __AE_REFS, this, value, ColorManagement ) ) {

					const o = __AE_REFS[ 4 ];

					this.r = o[ 0 ];
					this.g = o[ 1 ];
					this.b = o[ 2 ];

				} else {

					this.setHex( value );

				}

			} else if ( typeof value === 'string' ) {

				this.setStyle( value );

			}

		} else {

			this.setRGB( r, g, b );

		}

		return this;
