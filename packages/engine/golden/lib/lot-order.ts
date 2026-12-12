// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A poll's lot order, drawn from its seed as tie-break framework version 1 says (docs/methods/tie-breaks/1.md, "The lot order"). Every golden poll takes the worked examples' seed, which Copeland's spec version gives Glasgow's (docs/methods/specs/copeland/1.md, "Golden datasets").

import { createHash } from 'node:crypto';

/** The worked examples' seed, as 64 hexadecimal digits. */
export const workedExamplesSeed =
	'000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';

/**
Works out an option's lot: the SHA-256 hash of the seed's 32 bytes followed by the option's
identifier, encoded as UTF-8.
@param seed - The poll's seed, as 64 hexadecimal digits.
@param option - The option's identifier.
@returns The lot, as 64 lowercase hexadecimal digits.
@throws A {@link RangeError} when the seed isn't 64 hexadecimal digits.
*/
export function lotOf(seed: string, option: string): string {
	if (!/^[\da-f]{64}$/iv.test(seed)) {
		throw new RangeError(`A seed is 64 hexadecimal digits, not ${JSON.stringify(seed)}.`);
	}
	return createHash('sha256')
		.update(Uint8Array.fromHex(seed))
		.update(option, 'utf8')
		.digest('hex');
}

// Orders two options by their lots, read as 256-bit unsigned integers, then by their identifiers'
// UTF-8 bytes.
function byLot(
	first: { readonly option: string; readonly lot: string },
	second: { readonly option: string; readonly lot: string },
): number {
	const lots = Buffer.compare(Uint8Array.fromHex(first.lot), Uint8Array.fromHex(second.lot));
	return lots === 0
		? Buffer.compare(Buffer.from(first.option, 'utf8'), Buffer.from(second.option, 'utf8'))
		: lots;
}

/**
Draws a poll's lot order from its seed: its options ordered by their lots, lowest first, and two
with the same lot by their identifiers' UTF-8 bytes.
@param seed - The poll's seed, as 64 hexadecimal digits.
@param options - The poll's options.
@returns Every option, once each, in the lot order.
@throws A {@link RangeError} when the seed isn't 64 hexadecimal digits.
*/
export function lotOrderOf(seed: string, options: readonly string[]): string[] {
	return options
		.map((option) => ({ option, lot: lotOf(seed, option) }))
		.toSorted(byLot)
		.map(({ option }) => option);
}
