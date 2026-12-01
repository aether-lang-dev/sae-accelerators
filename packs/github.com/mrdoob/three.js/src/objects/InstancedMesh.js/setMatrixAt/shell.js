// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for InstancedMesh.setMatrixAt: the copy offered
		// to a kernel first (aot.ae), then three's own body.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		if ( __ae_kernel( __AE_KERNEL_set, __AE_REFS, this, matrix, index ) ) return this;

		matrix.toArray( this.instanceMatrix.array, index * 16 );
		return this;
