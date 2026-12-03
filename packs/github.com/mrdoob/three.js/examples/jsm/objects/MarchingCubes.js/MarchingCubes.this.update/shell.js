// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
			// sae-accelerators shell: the triangulation offered to
			// a kernel first (aot.ae): every cell polygonized as polygonize,
			// compNorm, VIntX/Y/Z and posnormtriv do it, the vertices counted, left
			// in refs[0][0]. One kernel each for uvs and colours off, uvs on,
			// colours on, both (each takes the arrays it writes). Only for this
			// object's own none (this the constructor's scope). When every one
			// declines, the loop as written; the draw range and the rest as written.
			// Portions Copyright 2010-2025 three.js authors (MIT).


			vertexCount = 0;

			// Triangulate. Yeah, this is slow.

			const smin2 = this.size - 2;

			if ( this === scope && ( __ae_kernel( __AE_KERNEL_none, __AE_REFS, scope, vlist, nlist, clist, edgeTable, triTable ) ||
				__ae_kernel( __AE_KERNEL_uvs, __AE_REFS, scope, vlist, nlist, clist, edgeTable, triTable ) ||
				__ae_kernel( __AE_KERNEL_colours, __AE_REFS, scope, vlist, nlist, clist, edgeTable, triTable ) ||
				__ae_kernel( __AE_KERNEL_both, __AE_REFS, scope, vlist, nlist, clist, edgeTable, triTable ) ) ) {

				vertexCount = __AE_REFS[ 0 ][ 0 ];

			} else {

				for ( let z = 1; z < smin2; z ++ ) {

					const z_offset = this.size2 * z;
					const fz = ( z - this.halfsize ) / this.halfsize; //+ 1

					for ( let y = 1; y < smin2; y ++ ) {

						const y_offset = z_offset + this.size * y;
						const fy = ( y - this.halfsize ) / this.halfsize; //+ 1

						for ( let x = 1; x < smin2; x ++ ) {

							const fx = ( x - this.halfsize ) / this.halfsize; //+ 1
							const q = y_offset + x;

							 polygonize( fx, fy, fz, q, this.isolation );

						}

					}

				}

			}

			// set the draw range to only the processed triangles

			this.geometry.setDrawRange( 0, vertexCount );

			// none geometry data

			geometry.getAttribute( 'position' ).needsUpdate = true;
			geometry.getAttribute( 'normal' ).needsUpdate = true;

			if ( this.enableUvs ) geometry.getAttribute( 'uv' ).needsUpdate = true;
			if ( this.enableColors ) geometry.getAttribute( 'color' ).needsUpdate = true;

			// safety check

			if ( vertexCount / 3 > maxPolyCount ) console.warn( 'THREE.MarchingCubes: Geometry buffers too small for rendering. Please create an instance with a higher poly count.' );
