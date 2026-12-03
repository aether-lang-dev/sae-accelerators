// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for Mesh._computeIntersections: three's own
		// body, with its loop over one material's triangles offered to a kernel
		// first (aot.ae), which writes the triangles the ray meets (their first
		// index, the loop's i) into refs[14], [n, i0, i1, ...]: only those go
		// through checkGeometryIntersection here, the rest having nothing a
		// script can see (the module's scratch vectors, Ray's). Each triangle
		// the kernel reports goes through three's own JavaScript again, so
		// one reported wrongly is not pushed (a kernel too loose is slower,
		// not wrong; too strict, and its test sees it). Several
		// materials (groups), morph targets, and anything the kernel declines
		// run the body as three wrote it.
		// Portions Copyright 2010-2025 three.js authors (MIT).
		let intersection;

		const geometry = this.geometry;
		const material = this.material;

		const index = geometry.index;
		const position = geometry.attributes.position;
		const uv = geometry.attributes.uv;
		const uv1 = geometry.attributes.uv1;
		const normal = geometry.attributes.normal;
		const groups = geometry.groups;
		const drawRange = geometry.drawRange;

		// Whether there are several materials, asked once where the body asks
		// it (Array.isArray, when there is an index or a position attribute).
		const several = ( index !== null || position !== undefined ) && Array.isArray( material );

		// One material: the triangles the ray meets found by a kernel
		// (indexed, or flat for vertices in order), their intersections then
		// made here, in the loop's order, as the loop makes them.
		if ( ( index !== null || position !== undefined ) && ! several &&
			( index !== null ? __ae_kernel( __AE_KERNEL_indexed, __AE_REFS, this, raycaster, rayLocalSpace, _vA ) : __ae_kernel( __AE_KERNEL_flat, __AE_REFS, this, raycaster, rayLocalSpace, _vA ) ) ) {

			const met = __AE_REFS[ 14 ];

			for ( let k = 1, kl = met[ 0 ]; k <= kl; k ++ ) {

				const i = met[ k ];
				const a = index !== null ? index.getX( i ) : i;
				const b = index !== null ? index.getX( i + 1 ) : i + 1;
				const c = index !== null ? index.getX( i + 2 ) : i + 2;

				intersection = checkGeometryIntersection( this, material, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c );

				if ( intersection ) {

					intersection.faceIndex = Math.floor( i / 3 ); // triangle number in indexed buffer semantics
					intersects.push( intersection );

				}

			}

			return;

		}

		if ( index !== null ) {

			// indexed buffer geometry

			if ( several ) {

				for ( let i = 0, il = groups.length; i < il; i ++ ) {

					const group = groups[ i ];
					const groupMaterial = material[ group.materialIndex ];

					const start = Math.max( group.start, drawRange.start );
					const end = Math.min( index.count, Math.min( ( group.start + group.count ), ( drawRange.start + drawRange.count ) ) );

					for ( let j = start, jl = end; j < jl; j += 3 ) {

						const a = index.getX( j );
						const b = index.getX( j + 1 );
						const c = index.getX( j + 2 );

						intersection = checkGeometryIntersection( this, groupMaterial, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c );

						if ( intersection ) {

							intersection.faceIndex = Math.floor( j / 3 ); // triangle number in indexed buffer semantics
							intersection.face.materialIndex = group.materialIndex;
							intersects.push( intersection );

						}

					}

				}

			} else {

				const start = Math.max( 0, drawRange.start );
				const end = Math.min( index.count, ( drawRange.start + drawRange.count ) );

				for ( let i = start, il = end; i < il; i += 3 ) {

					const a = index.getX( i );
					const b = index.getX( i + 1 );
					const c = index.getX( i + 2 );

					intersection = checkGeometryIntersection( this, material, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c );

					if ( intersection ) {

						intersection.faceIndex = Math.floor( i / 3 ); // triangle number in indexed buffer semantics
						intersects.push( intersection );

					}

				}

			}

		} else if ( position !== undefined ) {

			// non-indexed buffer geometry

			if ( several ) {

				for ( let i = 0, il = groups.length; i < il; i ++ ) {

					const group = groups[ i ];
					const groupMaterial = material[ group.materialIndex ];

					const start = Math.max( group.start, drawRange.start );
					const end = Math.min( position.count, Math.min( ( group.start + group.count ), ( drawRange.start + drawRange.count ) ) );

					for ( let j = start, jl = end; j < jl; j += 3 ) {

						const a = j;
						const b = j + 1;
						const c = j + 2;

						intersection = checkGeometryIntersection( this, groupMaterial, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c );

						if ( intersection ) {

							intersection.faceIndex = Math.floor( j / 3 ); // triangle number in non-indexed buffer semantics
							intersection.face.materialIndex = group.materialIndex;
							intersects.push( intersection );

						}

					}

				}

			} else {

				const start = Math.max( 0, drawRange.start );
				const end = Math.min( position.count, ( drawRange.start + drawRange.count ) );

				for ( let i = start, il = end; i < il; i += 3 ) {

					const a = i;
					const b = i + 1;
					const c = i + 2;

					intersection = checkGeometryIntersection( this, material, raycaster, rayLocalSpace, uv, uv1, normal, a, b, c );

					if ( intersection ) {

						intersection.faceIndex = Math.floor( i / 3 ); // triangle number in non-indexed buffer semantics
						intersects.push( intersection );

					}

				}

			}

		}
