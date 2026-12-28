// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { describe, expect, it } from 'vitest';

import {
	addGroup,
	addOption,
	markField,
	removeGroup,
	removeOption,
	type EnteredBallots,
} from './entered-ballots.ts';

function entered(): EnteredBallots {
	return {
		options: [
			{ id: '1', name: 'Beach' },
			{ id: '2', name: 'Forest' },
		],
		groups: [
			{ id: '1', count: '6', marks: { 1: '1', 2: '2' } },
			{ id: '2', count: '5', marks: { 2: '1' } },
		],
		lastId: 2,
	};
}

describe('what a visitor enters', () => {
	it('takes an option and a ballot group, each with an id of its own', () => {
		const ballots = entered();
		expect(addOption(ballots)).toBe('option-3');
		expect(addGroup(ballots)).toBe('ballots-4');
		expect(ballots.options.at(-1)).toEqual({ id: '3', name: '' });
		expect(ballots.groups.at(-1)).toEqual({ id: '4', count: '', marks: {} });
	});

	it('never gives a new one the id of one that was removed', () => {
		const ballots = entered();
		removeOption(ballots, '2');
		expect(addOption(ballots)).toBe('option-3');
		removeOption(ballots, '3');
		expect(addOption(ballots)).toBe('option-4');
		removeGroup(ballots, '2');
		expect(addGroup(ballots)).toBe('ballots-5');
	});

	it("loses an option's numbers with the option, and keeps the others", () => {
		const ballots = entered();
		removeOption(ballots, '1');
		expect(ballots.options).toEqual([{ id: '2', name: 'Forest' }]);
		expect(ballots.groups.map(({ marks }) => marks)).toEqual([{ 2: '2' }, { 2: '1' }]);
	});

	it('loses only the ballot group that goes', () => {
		const ballots = entered();
		removeGroup(ballots, '1');
		expect(ballots.groups.map(({ id }) => id)).toEqual(['2']);
	});

	it('has a field for each option on each ballot', () => {
		expect(markField('2', '1')).toBe('ballots-2-option-1');
	});
});
