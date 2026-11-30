// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for BufferGeometry.normalizeNormals: three's own
		// body, with its loop offered to a kernel first (aot.ae). The kernel
		// leaves the module's scratch vector as the loop would (the last normal,
		// before it is rounded to float32), through refs[9].
		// Portions Copyright 2010-2025 three.js authors (MIT).

		const normals = this.attributes.normal;

		if ( __ae_kernel( __AE_KERNEL_normalize, __AE_REFS, normals, _vector ) ) {

			const last = __AE_REFS[ 9 ];
			if ( last[ 3 ] === 1 ) {

				_vector.x = last[ 0 ]; _vector.y = last[ 1 ]; _vector.z = last[ 2 ];

			}
			return;

		}

		for ( let i = 0, il = normals.count; i < il; i ++ ) {

			_vector.fromBufferAttribute( normals, i );

			_vector.normalize();

			normals.setXYZ( i, _vector.x, _vector.y, _vector.z );

		}
