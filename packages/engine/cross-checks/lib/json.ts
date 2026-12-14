// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks on the JSON the independent implementations write, and on the seed a run is given, which the cross-checks read back (docs/methods/cross-checks.md).

/**
Says whether a value parsed from JSON is an object, rather than an array or another value.
@param value - The value.
@returns Whether it's an object, whose fields can be read.
*/
export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
Says whether a string is a whole number in decimal, such as `-12`, with no sign but `-`, no
fraction and no spaces.
@param text - The string.
@returns Whether it is.
*/
export function isWholeNumber(text: string): boolean {
	return /^-?\d+$/v.test(text);
}
