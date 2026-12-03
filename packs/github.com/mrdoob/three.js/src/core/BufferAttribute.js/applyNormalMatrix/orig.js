// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
// three.js r187 src/core/BufferAttribute.js, BufferAttribute.applyNormalMatrix, as upstream wrote it (accel orig): for review
// beside aot.ae; accel build checks it is still exactly the function the
// package has.
class BufferAttribute {

	applyNormalMatrix( m ) {

		for ( let i = 0, l = this.count; i < l; i ++ ) {

			_vector.fromBufferAttribute( this, i );

			_vector.applyNormalMatrix( m );

			this.setXYZ( i, _vector.x, _vector.y, _vector.z );

		}

		return this;

	}

}
