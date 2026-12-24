// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { byLotOrder, electFirst, excludeLast } from './tie-breaks.ts';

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

	it.each([
		['leaves out a tied option', ['bob', 'alice', 'carol']],
		['repeats one tied option in place of another', ['alice', 'alice', 'carol']],
		['repeats a tied option', ['bob', 'alice', 'erin', 'alice']],
	])('refuses a lot order that %s', (_, order) => {
		expect(() => byLotOrder(new Set(['alice', 'erin']), order)).toThrow(RangeError);
	});
});

describe('electFirst', () => {
	it('elects the only option first, with no tie-break', () => {
		expect(electFirst(new Set(['carol']), lotOrder)).toStrictEqual({
			events: [{ type: 'OptionElected', option: 'carol' }],
			elected: ['carol'],
		});
	});

	it('elects the earliest in the lot order of two or more tied for first, after the TieBroken', () => {
		const order = byLotOrder(new Set(['alice', 'carol', 'dave']), lotOrder);
		expect(electFirst(new Set(['dave', 'carol', 'alice']), lotOrder)).toStrictEqual({
			events: [
				{ type: 'TieBroken', tieBreakPoint: 'tie-for-first', choosing: 1, order },
				{ type: 'OptionElected', option: 'alice' },
			],
			elected: ['alice'],
		});
	});

	it('refuses when no option is first, since there is none to elect', () => {
		expect(() => electFirst(new Set(), lotOrder)).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});

describe('excludeLast', () => {
	it('excludes the only option last, with no tie-break', () => {
		expect(
			excludeLast(new Set(['carol']), 1, () => {
				throw new Error('There is no tie to break.');
			}),
		).toStrictEqual({ option: 'carol', events: [{ type: 'OptionExcluded', option: 'carol' }] });
	});

	it('excludes the one the tie-break puts last of two or more tied for last, after the TieBroken', () => {
		const tied = new Set(['alice', 'carol', 'dave']);
		const order = byLotOrder(tied, lotOrder);
		expect(excludeLast(tied, 2, (options) => byLotOrder(options, lotOrder))).toStrictEqual({
			option: 'dave',
			events: [
				{ type: 'TieBroken', tieBreakPoint: 'tie-for-last', round: 2, choosing: 1, order },
				{ type: 'OptionExcluded', option: 'dave' },
			],
		});
	});

	it('refuses when no option is last, since there is none to exclude', () => {
		expect(() => excludeLast(new Set(), 1, () => [])).toThrow(
			'A round needs at least one option to exclude.',
		);
	});
});
