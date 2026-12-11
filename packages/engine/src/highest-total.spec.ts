// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { electHighestTotal } from './highest-total.ts';

const lotOrder = ['bob', 'alice', 'carol', 'dave'];

describe('electHighestTotal', () => {
	it('elects the one option with the highest total, with no tie-break', () => {
		const totals = new Map([
			['alice', 4n],
			['bob', 3n],
			['carol', 5n],
			['dave', 0n],
		]);
		expect(electHighestTotal(totals, lotOrder, 'tie-for-first')).toStrictEqual({
			elected: 'carol',
			events: [{ type: 'OptionElected', option: 'carol' }],
		});
	});

	it('breaks a tie for first by the lot order, earliest first', () => {
		const totals = new Map([
			['alice', 2n],
			['bob', 1n],
			['carol', 2n],
			['dave', 1n],
		]);
		expect(electHighestTotal(totals, lotOrder, 'tie-for-first')).toStrictEqual({
			elected: 'alice',
			events: [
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
		});
	});

	it('elects the highest total when every total is negative', () => {
		const totals = new Map([
			['alice', -6n],
			['bob', -2n],
			['carol', -9_007_199_254_740_993n],
		]);
		expect(electHighestTotal(totals, lotOrder, 'tie-for-first').elected).toBe('bob');
	});

	it('names the tie-break point it is given', () => {
		const totals = new Map([
			['alice', 0n],
			['bob', 0n],
		]);
		const { events } = electHighestTotal(totals, lotOrder, 'a-tie-break-point');
		expect(events[0]).toMatchObject({ type: 'TieBroken', tieBreakPoint: 'a-tie-break-point' });
	});

	it('refuses no totals, since there is no option to elect', () => {
		expect(() => electHighestTotal(new Map(), lotOrder, 'tie-for-first')).toThrow(RangeError);
	});
});
