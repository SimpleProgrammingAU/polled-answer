// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/**
A whole number that a count works out from the ballots, of any size, such as a total or a number of
ballots. It's a `bigint` that only {@link integer}, {@link add}, {@link subtract} and
{@link multiply} make, with fraction.ts's `fraction` and `multiplyRoundedDown`, so that neither a
`number` nor a `bigint` from anywhere else can stand in for one, and no vote quantity is ever
floating point (ADR 0003). Compare two with `<`, `===` and the like. `String(value)` writes one as
a trace does, as ADR 0014 says: no leading zeros or `+`, a `-` before a negative number, and `0`
for zero.
@since 0.1.0
*/
export type Integer = bigint & {
	/** Only in the type, never at runtime: what keeps a plain `bigint` from passing as an {@link Integer}. */
	readonly integerBrand: never;
};

/**
Makes an {@link Integer} of a whole number.
@param value - A safe integer, such as a score on a ballot, or a `bigint` of any size.
@returns The same whole number, as an {@link Integer}.
@throws A {@link RangeError} when `value` is neither a `bigint` nor a safe integer, such as a `number` that may not be the number it was meant to be, or a string that only looks like one.
@example
```ts
integer(5); // 5n
```
@since 0.1.0
*/
export function integer(value: number | bigint): Integer {
	if (typeof value !== 'bigint' && !Number.isSafeInteger(value)) {
		throw new RangeError(
			`An Integer is made from a safe integer or a bigint, not ${String(value)}, a ${typeof value}.`,
		);
	}
	return BigInt(value) as Integer;
}

/**
Adds two {@link Integer}s, exactly however large they are.
@param augend - The first number.
@param addend - The number added to it.
@returns Their sum.
@example
```ts
add(integer(Number.MAX_SAFE_INTEGER), integer(1)); // 9007199254740992n
```
@since 0.1.0
*/
export function add(augend: Integer, addend: Integer): Integer {
	return (augend + addend) as Integer;
}

/**
Subtracts one {@link Integer} from another, exactly however large they are.
@param minuend - The first number.
@param subtrahend - The number taken from it.
@returns Their difference.
@example
```ts
subtract(integer(6), integer(9)); // -3n
```
@since 0.1.0
*/
export function subtract(minuend: Integer, subtrahend: Integer): Integer {
	return (minuend - subtrahend) as Integer;
}

/**
Multiplies two {@link Integer}s, exactly however large they are.
@param multiplicand - The first number.
@param multiplier - The number it's multiplied by.
@returns Their product.
@example
```ts
multiply(integer(3), integer(-4)); // -12n
```
@since 0.1.0
*/
export function multiply(multiplicand: Integer, multiplier: Integer): Integer {
	return (multiplicand * multiplier) as Integer;
}
