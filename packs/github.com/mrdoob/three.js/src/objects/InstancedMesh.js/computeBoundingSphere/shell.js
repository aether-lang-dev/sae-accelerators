// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for InstancedMesh.computeBoundingSphere: three's
		// own body, with its loop offered to a kernel first (aot.ae). The kernel
		// leaves the sphere the loop would in refs[23], and whether the loop
		// would have stored into its center and its radius; the module's
		// scratch matrix and sphere, which only this loop reads, are left as
		// they were.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		const geometry = this.geometry;
		const count = this.count;

		if ( this.boundingSphere === null ) {

			this.boundingSphere = new Sphere();

		}

		if ( geometry.boundingSphere === null ) {

			geometry.computeBoundingSphere();

		}

		this.boundingSphere.makeEmpty();

		if ( __ae_kernel( __AE_KERNEL_sphere, __AE_REFS, this, geometry, count, _instanceLocalMatrix, _sphere ) ) {

			const o = __AE_REFS[ 23 ];
			const sphere = this.boundingSphere;

			if ( o[ 4 ] === 1 ) {

				sphere.center.x = o[ 0 ];
				sphere.center.y = o[ 1 ];
				sphere.center.z = o[ 2 ];

			}

			if ( o[ 5 ] === 1 ) sphere.radius = o[ 3 ];

			return;

		}

		for ( let i = 0; i < count; i ++ ) {

			this.getMatrixAt( i, _instanceLocalMatrix );

			_sphere.copy( geometry.boundingSphere ).applyMatrix4( _instanceLocalMatrix );

			this.boundingSphere.union( _sphere );

		}
