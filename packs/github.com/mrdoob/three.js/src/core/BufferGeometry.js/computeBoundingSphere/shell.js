// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-FileCopyrightText: 2010-2025 three.js authors
// SPDX-License-Identifier: MIT
		// sae-accelerators shell for BufferGeometry.computeBoundingSphere: with
		// no morph targets, the box, its centre and the radius loop offered to
		// a kernel first (aot.ae), which does Box3.setFromBufferAttribute
		// (makeEmpty, expandByPoint: Vector3.min and max), getCenter and the
		// loop over the positions (distanceToSquared, Math.max), and leaves the
		// centre and the largest squared distance in refs[18]; the centre is
		// stored here, as getCenter stores it. When it declines, all of that
		// as written. maxRadiusSq is declared before it, not after getCenter.
		// Portions Copyright 2010-2025 three.js authors (MIT).

		if ( this.boundingSphere === null ) {

			this.boundingSphere = new Sphere();

		}

		const position = this.attributes.position;
		const morphAttributesPosition = this.morphAttributes.position;

		if ( position && position.isGLBufferAttribute ) {

			error( 'BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.', this );

			this.boundingSphere.set( new Vector3(), Infinity );

			return;

		}

		if ( position ) {

			// first, find the center of the bounding sphere

			const center = this.boundingSphere.center;

			let maxRadiusSq = 0;

			if ( ! morphAttributesPosition && __ae_kernel( __AE_KERNEL_sphere, __AE_REFS, position, center, _box, _vector ) ) {

				const o = __AE_REFS[ 18 ];

				center.x = o[ 0 ];
				center.y = o[ 1 ];
				center.z = o[ 2 ];

				maxRadiusSq = o[ 3 ];

			} else {

				_box.setFromBufferAttribute( position );

				// process morph attributes if present

				if ( morphAttributesPosition ) {

					for ( let i = 0, il = morphAttributesPosition.length; i < il; i ++ ) {

						const morphAttribute = morphAttributesPosition[ i ];
						_boxMorphTargets.setFromBufferAttribute( morphAttribute );

						if ( this.morphTargetsRelative ) {

							_min.addVectors( _box.min, _boxMorphTargets.min );
							_max.addVectors( _box.max, _boxMorphTargets.max );

							_box.expandByPoint( _min );
							_box.expandByPoint( _max );

						} else {

							_box.expandByPoint( _boxMorphTargets.min );
							_box.expandByPoint( _boxMorphTargets.max );

						}

					}

				}

				_box.getCenter( center );

				// second, try to find a boundingSphere with a radius smaller than the
				// boundingSphere of the boundingBox: sqrt(3) smaller in the best case

				for ( let i = 0, il = position.count; i < il; i ++ ) {

					_vector.fromBufferAttribute( position, i );

					maxRadiusSq = Math.max( maxRadiusSq, center.distanceToSquared( _vector ) );

				}

			}

			// process morph attributes if present

			if ( morphAttributesPosition ) {

				for ( let i = 0, il = morphAttributesPosition.length; i < il; i ++ ) {

					const morphAttribute = morphAttributesPosition[ i ];
					const morphTargetsRelative = this.morphTargetsRelative;

					for ( let j = 0, jl = morphAttribute.count; j < jl; j ++ ) {

						_vector.fromBufferAttribute( morphAttribute, j );

						if ( morphTargetsRelative ) {

							_offset.fromBufferAttribute( position, j );
							_vector.add( _offset );

						}

						maxRadiusSq = Math.max( maxRadiusSq, center.distanceToSquared( _vector ) );

					}

				}

			}

			this.boundingSphere.radius = Math.sqrt( maxRadiusSq );

			if ( isNaN( this.boundingSphere.radius ) ) {

				error( 'BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.', this );

			}

		}

