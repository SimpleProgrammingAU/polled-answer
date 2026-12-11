// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { countByHighestTotal } from './highest-total.ts';

const lotOrder = ['bob', 'alice', 'carol', 'dave'];

describe('countByHighestTotal', () => {
	it('elects the one option with the highest total, with no tie-break', () => {
		const totals = new Map([
			['alice', 4n],
			['bob', 3n],
			['carol', 5n],
			['dave', 0n],
		]);
		expect(countByHighestTotal(totals, lotOrder)).toStrictEqual({
			events: [
				{ type: 'TotalsComputed', totals: { alice: '4', bob: '3', carol: '5', dave: '0' } },
				{ type: 'OptionElected', option: 'carol' },
			],
			elected: ['carol'],
		});
	});

	it('breaks a tie for first by the lot order, earliest first', () => {
		const totals = new Map([
			['alice', 2n],
			['bob', 1n],
			['carol', 2n],
			['dave', 1n],
		]);
		expect(countByHighestTotal(totals, lotOrder)).toStrictEqual({
			events: [
				{ type: 'TotalsComputed', totals: { alice: '2', bob: '1', carol: '2', dave: '1' } },
				{
					type: 'TieBroken',
					tieBreakPoint: 'tie-for-first',
					choosing: 1,
					order: [
						{ option: 'alice', settledBy: 'lotOrder' },
						{ option: 'carol', settledBy: 'lotOrder' },
					],
				},
				{ type: 'OptionElected', option: 'alice' },
			],
			elected: ['alice'],
		});
	});

	it('elects the highest total when every total is negative', () => {
		const totals = new Map([
			['alice', -6n],
			['bob', -2n],
			['carol', -9_007_199_254_740_993n],
		]);
		expect(countByHighestTotal(totals, lotOrder).elected).toStrictEqual(['bob']);
	});

	it('refuses no totals, since there is no option to elect', () => {
		expect(() => countByHighestTotal(new Map(), lotOrder)).toThrow(RangeError);
	});

	it('refuses a lot order that leaves out an option that ties for first', () => {
		const totals = new Map([
			['alice', 1n],
			['erin', 1n],
		]);
		expect(() => countByHighestTotal(totals, lotOrder)).toThrow(RangeError);
	});
});
