// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { add, integer, multiply, subtract, type Integer } from './integer.ts';

describe('integer', () => {
	it.each([
		[0, 0n],
		[5, 5n],
		[-5, -5n],
		[Number.MAX_SAFE_INTEGER, 9_007_199_254_740_991n],
		[-Number.MAX_SAFE_INTEGER, -9_007_199_254_740_991n],
		[12_345_678_901_234_567_890n, 12_345_678_901_234_567_890n],
	])('makes %s an Integer', (value, expected) => {
		expect(integer(value)).toBe(expected);
	});

	it.each([2.5, Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER - 1, NaN, Infinity])(
		'refuses %s, which is not a safe integer',
		(value) => {
			expect(() => integer(value)).toThrow(RangeError);
		},
	);

	it.each(['5', '0x10', '', true, JSON.parse('null'), undefined, [3]])(
		'refuses %j, which a caller in JavaScript could pass, though BigInt would take it',
		(value) => {
			expect(() => integer(value as unknown as number)).toThrow(RangeError);
		},
	);

	it('is the only way to make one from a number or a bigint', () => {
		// @ts-expect-error A number isn't an Integer.
		const fromNumber: Integer = 5;
		// @ts-expect-error Nor is a bigint that integer() didn't make.
		const fromBigint: Integer = 5n;
		// @ts-expect-error Arithmetic gives a plain bigint, which add(), subtract() and multiply() make an Integer.
		const fromSum: Integer = integer(2) + integer(3);
		expect([fromNumber, fromBigint, fromSum]).toStrictEqual([5, 5n, 5n]);
	});
});

describe('add, subtract and multiply', () => {
	it('add exactly beyond the safe integer range', () => {
		const largest = integer(Number.MAX_SAFE_INTEGER);
		expect(add(largest, largest)).toBe(18_014_398_509_481_982n);
		expect(add(largest, integer(-Number.MAX_SAFE_INTEGER))).toBe(0n);
	});

	it('subtract exactly beyond the safe integer range', () => {
		const largest = integer(Number.MAX_SAFE_INTEGER);
		expect(subtract(largest, integer(-Number.MAX_SAFE_INTEGER))).toBe(18_014_398_509_481_982n);
		expect(subtract(integer(-Number.MAX_SAFE_INTEGER), largest)).toBe(-18_014_398_509_481_982n);
		expect(subtract(largest, largest)).toBe(0n);
	});

	it('multiply exactly beyond the safe integer range', () => {
		const largest = integer(Number.MAX_SAFE_INTEGER);
		expect(multiply(largest, largest)).toBe(81_129_638_414_606_663_681_390_495_662_081n);
		expect(multiply(largest, integer(-2))).toBe(-18_014_398_509_481_982n);
	});
});

describe('an Integer written as a trace writes it', () => {
	it.each([
		[integer(0), '0'],
		[integer(-0), '0'],
		[integer(-7), '-7'],
		[integer(18_014_398_509_481_982n), '18014398509481982'],
		[integer(-18_014_398_509_481_982n), '-18014398509481982'],
	])('writes %s as ADR 0014 says', (value, written) => {
		expect(String(value)).toBe(written);
		expect(written).toMatch(/^(?:0|-?[1-9]\d*)$/v);
	});
});
