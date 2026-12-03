// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
// three.js examples/jsm/objects/MarchingCubes.js, MarchingCubes.this.reset (a function its
// constructor makes), as written (accel orig): for review beside aot.ae;
// accel build checks it is still exactly the function the package has.
class MarchingCubes {

	constructor() {

		this.reset = function () {

			// wipe the normal cache

			for ( let i = 0; i < this.size3; i ++ ) {

				this.normal_cache[ i * 3 ] = 0.0;
				this.field[ i ] = 0.0;
				this.palette[ i * 3 ] = this.palette[ i * 3 + 1 ] = this.palette[
					i * 3 + 2
				] = 0.0;

			}

		};

	}

}
