// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
// three.js r187 src/math/Euler.js, Euler.setFromQuaternion, as upstream wrote it (accel orig): for review
// beside aot.ae; accel build checks it is still exactly the function the
// package has.
class Euler {

	setFromQuaternion( q, order, update ) {

		_matrix.makeRotationFromQuaternion( q );

		return this.setFromRotationMatrix( _matrix, order, update );

	}

}
