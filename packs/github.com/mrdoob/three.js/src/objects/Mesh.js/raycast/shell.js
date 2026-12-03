// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for Mesh.raycast: three's own body, with its
		// bounding sphere test (the geometry's sphere moved into world space,
		// the ray from raycaster.near against it) offered to a kernel first
		// (aot.ae), which answers in refs[13][0]: 0, the ray misses the sphere
		// (return, as the body does), or 1, go on. The module's scratch sphere,
		// ray and hit point, which the test writes and nothing reads before
		// writing again, are left as they were; the rest is the body's own.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		const geometry = this.geometry;
		const material = this.material;
		const matrixWorld = this.matrixWorld;

		if ( material === undefined ) return;

		// test with bounding sphere in world space

		if ( geometry.boundingSphere === null ) geometry.computeBoundingSphere();

		if ( __ae_kernel( __AE_KERNEL_sphere, __AE_REFS, this, raycaster, _sphere, _ray ) ) {

			if ( __AE_REFS[ 13 ][ 0 ] === 0 ) return;

		} else {

			_sphere.copy( geometry.boundingSphere );
			_sphere.applyMatrix4( matrixWorld );

			// check distance from ray origin to bounding sphere

			_ray.copy( raycaster.ray ).recast( raycaster.near );

			if ( _sphere.containsPoint( _ray.origin ) === false ) {

				if ( _ray.intersectSphere( _sphere, _sphereHitAt ) === null ) return;

				if ( _ray.origin.distanceToSquared( _sphereHitAt ) > ( raycaster.far - raycaster.near ) ** 2 ) return;

			}

		}

		// convert ray to local space of mesh

		_inverseMatrix.copy( matrixWorld ).invert();
		_ray.copy( raycaster.ray ).applyMatrix4( _inverseMatrix );

		// test with bounding box in local space

		if ( geometry.boundingBox !== null ) {

			if ( _ray.intersectsBox( geometry.boundingBox ) === false ) return;

		}

		// test for intersections with geometry

		this._computeIntersections( raycaster, intersects, _ray );
