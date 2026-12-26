// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { FractionString } from '@polledanswer/schemas/trace/1';

import { integer, type Integer } from './integer.ts';

/**
An exact fraction that a count works out, such as a transfer value: a numerator and a denominator,
each an {@link Integer}, so that no fraction is ever floating point (ADR 0003). Only
{@link fraction} makes one, and always in lowest terms, with a denominator above 0, so two equal
fractions have the same numerator and denominator, and {@link writtenFraction} writes them the same.
@since 0.1.0
*/
export interface Fraction {
	/** The numerator, which carries the fraction's sign. */
	readonly numerator: Integer;
	/** The denominator, which is always above 0. */
	readonly denominator: Integer;
	/** Only in the type, never at runtime: what keeps an object that {@link fraction} didn't make from passing as a {@link Fraction}. */
	readonly fractionBrand: never;
}

/**
Makes a {@link Fraction} of two whole numbers, in lowest terms, with its sign on its numerator.
@param numerator - A safe integer or a `bigint`, such as a surplus.
@param denominator - A safe integer or a `bigint` other than 0, such as the number of ballots that carry the surplus.
@returns The fraction they make.
@throws A {@link RangeError} when either isn't a safe integer or a `bigint`, or when the denominator is 0.
@example
```ts
fraction(6, -16); // { numerator: -3n, denominator: 8n }
```
@since 0.1.0
*/
export function fraction(numerator: number | bigint, denominator: number | bigint): Fraction {
	const top = integer(numerator);
	const bottom = integer(denominator);
	if (bottom === 0n) {
		throw new RangeError("A fraction's denominator can't be 0.");
	}
	const sign = bottom < 0n ? -1n : 1n;
	const divisor = sign * greatestCommonDivisor(absolute(top), absolute(bottom));
	return {
		numerator: integer(top / divisor),
		denominator: integer(bottom / divisor),
	} as Fraction;
}

/**
Multiplies a whole number by a {@link Fraction}, and rounds the product down, to the whole number
at or below it, as Australian Senate STV rounds the votes a transfer gives. It's exact however
large the numbers are, and rounds a negative product down too, away from 0.
@param multiplicand - The whole number, such as a number of ballots.
@param multiplier - The fraction it's multiplied by, such as their transfer value.
@returns The product, rounded down.
@example
```ts
const { numerator: twelve } = fraction(12, 1);
multiplyRoundedDown(twelve, fraction(7, 18)); // 4n
```
@since 0.1.0
*/
export function multiplyRoundedDown(multiplicand: Integer, multiplier: Fraction): Integer {
	const product = multiplicand * multiplier.numerator;
	const quotient = product / multiplier.denominator;
	// Division rounds towards 0, which is down only for a product of at least 0.
	const isExact = quotient * multiplier.denominator === product;
	return integer(isExact || product >= 0n ? quotient : quotient - 1n);
}

/**
Compares two {@link Fraction}s, as a sort's comparator does.
@param first - The fraction on the comparison's left, such as the first of two parcels' transfer values.
@param second - The fraction it's compared with, on the right.
@returns A number below 0 when the first is the smaller, above 0 when it's the larger, and 0 when they're equal.
@example
```ts
compareFractions(fraction(3, 8), fraction(1, 2)); // -1
```
@since 0.1.0
*/
export function compareFractions(first: Fraction, second: Fraction): number {
	// Both denominators are above 0, so multiplying across keeps the order.
	const left = first.numerator * second.denominator;
	const right = second.numerator * first.denominator;
	if (left === right) {
		return 0;
	}
	return left < right ? -1 : 1;
}

/**
Writes a {@link Fraction} as a trace does (ADR 0014): its numerator and denominator, each a
decimal string, joined by `/`, with any `-` on the numerator. Since a fraction is in lowest terms,
two equal fractions are written the same.
@param value - The fraction to write, such as a transfer value.
@returns Its numerator and denominator as one string, such as `3/8`.
@example
```ts
writtenFraction(fraction(16, 16)); // '1/1'
```
@since 0.1.0
*/
export function writtenFraction(value: Fraction): FractionString {
	return `${String(value.numerator)}/${String(value.denominator)}`;
}

// The largest whole number that divides both, which are at least 0, or the other when one is 0.
function greatestCommonDivisor(first: bigint, second: bigint): bigint {
	let [larger, smaller] = [first, second];
	while (smaller !== 0n) {
		[larger, smaller] = [smaller, larger % smaller];
	}
	return larger;
}

// A number's distance from 0.
function absolute(value: bigint): bigint {
	return value < 0n ? -value : value;
}
