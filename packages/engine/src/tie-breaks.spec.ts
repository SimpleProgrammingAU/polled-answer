// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { byLotOrder } from './tie-breaks.ts';

// The lot order that the tie-break framework's worked example draws from its seed (docs/methods/tie-breaks/1.md, "Worked example").
const lotOrder = ['bob', 'alice', 'carol', 'dave'];

describe('byLotOrder', () => {
	it("puts the tied options in the lot order, not the poll's or the alphabet's", () => {
		expect(byLotOrder(new Set(['carol', 'alice']), lotOrder)).toStrictEqual([
			{ option: 'alice', settledBy: 'lotOrder' },
			{ option: 'carol', settledBy: 'lotOrder' },
		]);
	});

	it('puts every option in the lot order when they all tie', () => {
		expect(byLotOrder(new Set(['dave', 'carol', 'bob', 'alice']), lotOrder)).toStrictEqual(
			lotOrder.map((option) => ({ option, settledBy: 'lotOrder' })),
		);
	});

	it('refuses a lot order that leaves out a tied option', () => {
		expect(() => byLotOrder(new Set(['alice', 'erin']), lotOrder)).toThrow(RangeError);
	});
});
