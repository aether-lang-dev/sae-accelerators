// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for Matrix4.decompose: the arithmetic offered
		// to a kernel first (aot.ae), which leaves the module's scratch matrix
		// _m1 as three's body would (this, its columns divided by the scales)
		// and the position and scale in refs[4]; then the stores and
		// quaternion.setFromRotationMatrix, in three's order. A zero
		// determinant is left to three's body.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		if ( __ae_kernel( __AE_KERNEL_decompose, __AE_REFS, this, position, _v1, _m1 ) ) {

			const o = __AE_REFS[ 4 ];

			position.x = o[ 0 ];
			position.y = o[ 1 ];
			position.z = o[ 2 ];

			quaternion.setFromRotationMatrix( _m1 );

			scale.x = o[ 3 ];
			scale.y = o[ 4 ];
			scale.z = o[ 5 ];

			return this;

		}

		const te = this.elements;

		position.x = te[ 12 ];
		position.y = te[ 13 ];
		position.z = te[ 14 ];

		const det = this.determinantAffine();

		if ( det === 0 ) {

			scale.set( 1, 1, 1 );
			quaternion.identity();

			return this;

		}

		let sx = _v1.set( te[ 0 ], te[ 1 ], te[ 2 ] ).length();
		const sy = _v1.set( te[ 4 ], te[ 5 ], te[ 6 ] ).length();
		const sz = _v1.set( te[ 8 ], te[ 9 ], te[ 10 ] ).length();

		// if determinant is negative, we need to invert one scale
		if ( det < 0 ) sx = - sx;

		// scale the rotation part
		_m1.copy( this );

		const invSX = 1 / sx;
		const invSY = 1 / sy;
		const invSZ = 1 / sz;

		_m1.elements[ 0 ] *= invSX;
		_m1.elements[ 1 ] *= invSX;
		_m1.elements[ 2 ] *= invSX;

		_m1.elements[ 4 ] *= invSY;
		_m1.elements[ 5 ] *= invSY;
		_m1.elements[ 6 ] *= invSY;

		_m1.elements[ 8 ] *= invSZ;
		_m1.elements[ 9 ] *= invSZ;
		_m1.elements[ 10 ] *= invSZ;

		quaternion.setFromRotationMatrix( _m1 );

		scale.x = sx;
		scale.y = sy;
		scale.z = sz;

		return this;
