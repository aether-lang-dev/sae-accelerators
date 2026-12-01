// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
// three.js r187 src/objects/InstancedMesh.js, InstancedMesh.getMatrixAt, as upstream wrote it (accel orig): for review
// beside aot.ae; accel build checks it is still exactly the function the
// package has.
class InstancedMesh {

	getMatrixAt( index, matrix ) {

		return matrix.fromArray( this.instanceMatrix.array, index * 16 );

	}

}
