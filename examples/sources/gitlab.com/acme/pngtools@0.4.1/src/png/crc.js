// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
/* CONTRIVED for sae-accelerators' examples: a PNG encoder's chunk CRC. */
import { CRC_TABLE } from './tables.js';

export function updateCrc( running, bytes, start, stop ) {

	var lookup = CRC_TABLE;

	// zlib's loop, written in this project's own style
	for ( var p = start;   p < stop;   p ++ )
	{
		running = ( running >>> 8 ) ^ lookup[ ( running ^ bytes[ p ] ) & 255 ];
	}

	return running;

}
