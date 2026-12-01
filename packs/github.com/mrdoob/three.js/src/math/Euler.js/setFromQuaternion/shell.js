// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for Euler.setFromQuaternion: the arithmetic
		// offered to a kernel first (aot.ae), which leaves the module's scratch
		// matrix as makeRotationFromQuaternion would and the angles in refs[3];
		// then setFromRotationMatrix's stores in its order for that rotation
		// order, its default arguments, and its callback.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		if ( __ae_kernel( __AE_KERNEL_euler, __AE_REFS, this, q, order, _matrix ) ) {

			const o = __AE_REFS[ 3 ];

			if ( order === undefined ) order = this._order;
			if ( update === undefined ) update = true;

			switch ( o[ 3 ] ) {

				case 0: this._y = o[ 1 ]; this._x = o[ 0 ]; this._z = o[ 2 ]; break;
				case 1: case 2: this._x = o[ 0 ]; this._y = o[ 1 ]; this._z = o[ 2 ]; break;
				case 3: this._y = o[ 1 ]; this._x = o[ 0 ]; this._z = o[ 2 ]; break;
				default: this._z = o[ 2 ]; this._x = o[ 0 ]; this._y = o[ 1 ];

			}

			this._order = order;

			if ( update === true ) this._onChangeCallback();

			return this;

		}

		_matrix.makeRotationFromQuaternion( q );

		return this.setFromRotationMatrix( _matrix, order, update );
