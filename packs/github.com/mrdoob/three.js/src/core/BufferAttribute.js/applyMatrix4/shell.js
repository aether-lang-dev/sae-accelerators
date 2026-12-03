// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for BufferAttribute.applyMatrix4: the loop
		// offered to a kernel first (aot.ae), which moves every item as
		// fromBufferAttribute, Vector3.applyMatrix4 and setXYZ do. When it
		// declines, the loop as written.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		if ( __ae_kernel( __AE_KERNEL_apply, __AE_REFS, this, m ) ) return this;

		for ( let i = 0, l = this.count; i < l; i ++ ) {

			_vector.fromBufferAttribute( this, i );

			_vector.applyMatrix4( m );

			this.setXYZ( i, _vector.x, _vector.y, _vector.z );

		}

		return this;
