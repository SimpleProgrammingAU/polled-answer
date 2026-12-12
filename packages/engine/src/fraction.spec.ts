// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import {
	compareFractions,
	fraction,
	multiplyRoundedDown,
	writtenFraction,
	type Fraction,
} from './fraction.ts';
import { integer } from './integer.ts';

// Beyond the safe integer range, where a number would lose digits.
const large = 12_345_678_901_234_567_890n;

describe('fraction', () => {
	it.each([
		[6, 16, 3n, 8n],
		[16, 16, 1n, 1n],
		[0, 7, 0n, 1n],
		[0, -7, 0n, 1n],
		[-6, 16, -3n, 8n],
		[6, -16, -3n, 8n],
		[-6, -16, 3n, 8n],
		[large * 3n, large * 4n, 3n, 4n],
		[large, 1, large, 1n],
	])(
		'makes %s/%s %s/%s, in lowest terms with its sign on its numerator',
		(top, bottom, numerator, denominator) => {
			expect(fraction(top, bottom)).toStrictEqual({ numerator, denominator });
		},
	);

	it.each([0, 0n])('refuses a denominator of %s', (bottom) => {
		expect(() => fraction(1, bottom)).toThrow(RangeError);
	});

	it.each([
		[0.5, 1],
		[1, 2.5],
		[Number.MAX_SAFE_INTEGER + 1, 1],
		[1, NaN],
	])('refuses %s/%s, which is not two whole numbers', (top, bottom) => {
		expect(() => fraction(top, bottom)).toThrow(RangeError);
	});

	it('is the only way to make one', () => {
		// @ts-expect-error An object that fraction() didn't make isn't a Fraction.
		const made: Fraction = { numerator: integer(1), denominator: integer(2) };
		expect(made).toStrictEqual(fraction(1, 2));
	});
});

describe('multiplyRoundedDown', () => {
	it.each([
		[7, 3, 14, 1n],
		[14, 3, 14, 3n],
		[2, 3, 14, 0n],
		[0, 3, 14, 0n],
		[13, 2, 13, 2n],
		[-7, 3, 14, -2n],
		[-14, 3, 14, -3n],
		[7, -3, 14, -2n],
	])('gives %s times %s/%s, rounded down, as %s', (multiplicand, top, bottom, product) => {
		expect(multiplyRoundedDown(integer(multiplicand), fraction(top, bottom))).toBe(product);
	});

	it('is exact beyond the safe integer range', () => {
		expect(multiplyRoundedDown(integer(large), fraction(large + 1n, large))).toBe(large + 1n);
		expect(multiplyRoundedDown(integer(large * 3n + 2n), fraction(1, 3))).toBe(large);
	});
});

describe('compareFractions', () => {
	it.each([
		[fraction(3, 8), fraction(1, 2), -1],
		[fraction(1, 2), fraction(3, 8), 1],
		[fraction(2, 4), fraction(1, 2), 0],
		[fraction(-1, 2), fraction(1, 3), -1],
		[fraction(large, large + 1n), fraction(large - 1n, large), 1],
	])('compares %o with %o as %s', (first, second, order) => {
		expect(compareFractions(first, second)).toBe(order);
	});

	it('orders fractions from the highest down, as a comparator', () => {
		const values = [fraction(1, 8), fraction(1, 1), fraction(3, 8), fraction(1, 2)];
		const highestFirst = values.toSorted((first, second) => compareFractions(second, first));
		expect(highestFirst.map((value) => writtenFraction(value))).toStrictEqual([
			'1/1',
			'1/2',
			'3/8',
			'1/8',
		]);
	});
});

describe('writtenFraction', () => {
	it.each([
		[fraction(3, 8), '3/8'],
		[fraction(16, 16), '1/1'],
		[fraction(0, 5), '0/1'],
		[fraction(3, -8), '-3/8'],
		[fraction(large, 7), '12345678901234567890/7'],
	])('writes %o as ADR 0014 says', (value, written) => {
		expect(writtenFraction(value)).toBe(written);
		expect(written).toMatch(/^-?(?:0|[1-9]\d*)\/[1-9]\d*$/v);
	});

	it('writes two equal fractions the same', () => {
		expect(writtenFraction(fraction(6, 16))).toBe(writtenFraction(fraction(-9, -24)));
	});
});
