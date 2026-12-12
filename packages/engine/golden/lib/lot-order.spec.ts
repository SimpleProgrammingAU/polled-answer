// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Lot orders drawn from a seed, checked against Copeland's spec version's worked examples and
// Glasgow's lots (docs/methods/specs/copeland/1.md, "Worked examples" and "Golden datasets").

import { describe, expect, it } from 'vitest';

import { lotOf, lotOrderOf, workedExamplesSeed } from './lot-order.ts';

describe('lotOf', () => {
	it.each([
		['alice', '3dd374340e1f0a5cf4070894c82b9e7253298c0c7be70a7f3a03f024c1dfea17'],
		['bob', '1fc2cd2e7ec09cb26ed05f6928ecb3410bfc514097082e954cb3edae5e88aac5'],
		['Stephen Dornan', '3bc43f2853873290834219f5bb0e7289486201b33f3bdb0912a8fcd9720ab0c3'],
		['John Flanagan', '746a471b0ed66a45eb5857838c999f02fb6a2914b4fc9de88c21fe41d123f486'],
		['Allison Hunter', 'a3511f521cfd265b16121e911f3b4960a0b90ae0fca895b5a4aad4c7ddae0976'],
	])('gives %s the lot the spec version gives it', (option, lot) => {
		expect(lotOf(workedExamplesSeed, option)).toBe(lot);
	});

	it("refuses a seed that isn't 64 hexadecimal digits", () => {
		expect(() => lotOf('00', 'alice')).toThrow('A seed is 64 hexadecimal digits, not "00".');
	});
});

describe('lotOrderOf', () => {
	it("orders the worked examples' options as their seed does", () => {
		expect(lotOrderOf(workedExamplesSeed, ['alice', 'bob', 'carol', 'dave'])).toStrictEqual([
			'bob',
			'alice',
			'carol',
			'dave',
		]);
	});

	it('orders options with the same lot by their identifiers', () => {
		expect(lotOrderOf(workedExamplesSeed, ['bob', 'bob'])).toStrictEqual(['bob', 'bob']);
	});
});
