// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { describe, expect, it } from 'vitest';

import {
	ballotInWords,
	ballotsIn,
	countInWords,
	placeInWords,
	ranksOf,
	shareInWords,
} from './ballots.ts';

describe('a ballot', () => {
	it.each([
		['with one mark', 'Zoo', [['Zoo']], 'Zoo'],
		['with an order', ['Zoo', 'Museum'], [['Zoo'], ['Museum']], 'Zoo, then Museum'],
		[
			'with a shared rank',
			['Zoo', ['Museum', 'Park', 'Beach']],
			[['Zoo'], ['Museum', 'Park', 'Beach']],
			'Zoo, then Museum, Park and Beach',
		],
	])('%s is read by rank, and written as a sentence', (_kind, ballot, ranks, words) => {
		expect(ranksOf(ballot)).toEqual(ranks);
		expect(ballotInWords(ballot)).toBe(words);
	});
});

describe('a number', () => {
	it.each([
		[0, '0 ballots'],
		[1, '1 ballot'],
		[2, '2 ballots'],
		[1234, '1,234 ballots'],
	])('of ballots is written: %d', (count, words) => {
		expect(countInWords(count)).toBe(words);
	});

	it('of a total is written with the word for the total', () => {
		expect(shareInWords(1, 1200)).toBe('1 of 1,200 ballots');
		expect(shareInWords(1, 1)).toBe('1 of 1 ballot');
	});

	it.each([
		[1, '1st'],
		[2, '2nd'],
		[3, '3rd'],
		[4, '4th'],
		[11, '11th'],
		[12, '12th'],
		[13, '13th'],
		[21, '21st'],
	])('for a place is written: %d', (place, words) => {
		expect(placeInWords(place)).toBe(words);
	});

	it('of ballots is added up over groups', () => {
		expect(ballotsIn([])).toBe(0);
		expect(ballotsIn([{ count: 18 }, { count: 37 }])).toBe(55);
	});
});
