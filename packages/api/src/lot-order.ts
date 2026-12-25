// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A poll's lot order, drawn from its seed as tie-break framework version 1 says (docs/methods/tie-breaks/1.md, "The lot order"). The engine has no randomness of its own and doesn't hash, so whoever calls it draws the lot order and passes it in. The engine's golden tests draw theirs the same way, in packages/engine/golden/lib/lot-order.ts, which the engine's rules keep out of its sources, so the two can't share one copy.

import { createHash, randomBytes } from 'node:crypto';

// A seed's length, in bytes.
const seedLength = 32;

/** An option, and its lot, as 64 lowercase hexadecimal digits, which compare as the 256-bit integers they write. */
interface Lot {
	readonly option: string;
	readonly lot: string;
}

/**
Orders two options by their lots, lowest first, then, for two with the same lot, which would take a collision in SHA-256, by their identifiers' UTF-8 bytes.
@param a - One option and its lot.
@param b - The other.
@returns A negative number when `a` comes first, a positive one when `b` does, and 0 when they're the same.
*/
function byLot(a: Lot, b: Lot): number {
	if (a.lot !== b.lot) {
		return a.lot < b.lot ? -1 : 1;
	}
	return Buffer.compare(Buffer.from(a.option, 'utf8'), Buffer.from(b.option, 'utf8'));
}

/**
A poll's lot order, drawn from its seed as tie-break framework version 1 says: each option's lot is the SHA-256 hash of the seed followed by the option's identifier in UTF-8, and the options are ordered by their lots, lowest first.
@param seed - The poll's seed: 32 bytes.
@param options - The poll's options, each once.
@returns Every option, once, in lot order.
@throws A {@link RangeError} when the seed isn't 32 bytes.
@example
```ts
const seed = Uint8Array.fromHex('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f');
lotOrderFrom(seed, ['alice', 'bob', 'carol', 'dave']); // ['bob', 'alice', 'carol', 'dave']
```
@since 0.2.0
*/
export function lotOrderFrom(seed: Uint8Array, options: readonly string[]): string[] {
	if (seed.length !== seedLength) {
		throw new RangeError(`A seed is ${String(seedLength)} bytes, not ${String(seed.length)}.`);
	}
	const lots = options.map((option): Lot => {
		return {
			option,
			lot: createHash('sha256').update(seed).update(option, 'utf8').digest('hex'),
		};
	});
	return lots.toSorted(byLot).map(({ option }) => option);
}

/**
Draws a sample of a poll's lot orders, always the same ones for the same options, in whatever order they come. Each comes from a seed of its own, which is its place in the sample, counting from 0, as an integer of 32 bytes. SHA-256 scatters the lots of even such seeds as evenly as those of random ones, so every lot order is as likely as any other.
@param options - The options, each once.
@param size - How many lot orders to draw, some of which may be the same.
@returns So many of them, each with every option once.
@example
```ts
const sample = sampleLotOrders(['alice', 'bob', 'carol'], 100);
const { length } = sample; // 100
```
@since 0.3.0
*/
export function sampleLotOrders(options: readonly string[], size: number): string[][] {
	return Array.from({ length: size }, (_, place) => {
		const seed = Buffer.alloc(seedLength);
		seed.writeUInt32BE(place, seedLength - 4);
		return lotOrderFrom(seed, options);
	});
}

/**
Draws a lot order for options that come with none, such as a count in the sandbox, from a seed of 32 random bytes, as tie-break framework version 1 draws one. Nothing commits to the seed, so it proves nothing, and is thrown away.
@param options - The options, each once.
@returns Every option, once, in the lot order drawn.
@example
```ts
const drawn = drawLotOrder(['alice', 'bob', 'carol']);
const { length } = drawn; // 3
```
@since 0.2.0
*/
export function drawLotOrder(options: readonly string[]): string[] {
	return lotOrderFrom(randomBytes(seedLength), options);
}
