// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The checks on the JSON the independent implementations write.

import { describe, expect, it } from 'vitest';

import { isRecord, isWholeNumber } from './json.ts';

describe('isRecord', () => {
	it.each([
		[{}, true],
		[{ winners: [] }, true],
		[[], false],
		// eslint-disable-next-line unicorn/no-null -- JSON's null, which isn't an object.
		[null, false],
		['{}', false],
		[1, false],
	])('takes %j to be an object: %s', (value, expected) => {
		expect(isRecord(value)).toBe(expected);
	});
});

describe('isWholeNumber', () => {
	it.each([
		['0', true],
		['-12', true],
		['9007199254740993', true],
		['', false],
		['+1', false],
		['1.5', false],
		[' 1', false],
		['1e3', false],
	])('takes %j to be a whole number: %s', (text, expected) => {
		expect(isWholeNumber(text)).toBe(expected);
	});
});
