// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Australian Senate STV's spec version 1's rules for Senate ballot papers (docs/methods/specs/au-stv-senate/1.md, "Senate ballot papers"): its worked example, paper by paper, then what the example doesn't reach: papers with six squares or fewer below the line, marks that are never counted, and the layouts and marks a reader refuses.

import { describe, expect, it } from 'vitest';

import {
	senateBallotPaperReader,
	type SenateBallotPaperLayout,
	type SenateBallotPaperMarks,
} from './1-papers.ts';

// The worked example's paper: seven options below the line, and three groups above it.
const layout: SenateBallotPaperLayout = {
	options: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace'],
	groups: [
		['alice', 'bob'],
		['carol', 'dave'],
		['erin', 'frank'],
	],
};
const read = senateBallotPaperReader(layout);

// A paper's marks, from the numbers written in its squares, each by its group's letter above the
// line or its option below it.
function marked(
	above: Readonly<Partial<Record<'A' | 'B' | 'C', number>>>,
	below: Readonly<Partial<Record<string, number>>>,
): SenateBallotPaperMarks {
	return {
		aboveTheLine: (['A', 'B', 'C'] as const).map((group) => above[group]),
		belowTheLine: layout.options.map((option) => below[option]),
	};
}

describe("Australian Senate STV's spec version 1's Senate ballot papers", () => {
	it.each([
		[
			'1, formal above the line only, ranks group B then group A, each from the top down',
			marked({ B: 1, A: 2 }, {}),
			{ counts: 'above', ballot: ['carol', 'dave', 'alice', 'bob'] },
		],
		[
			'2 disregards an 8 with no 7 before it, and is formal below the line with six counted squares',
			marked({}, { grace: 1, alice: 2, bob: 3, erin: 4, frank: 5, carol: 6, dave: 8 }),
			{ counts: 'below', ballot: ['grace', 'alice', 'bob', 'erin', 'frank', 'carol'] },
		],
		[
			'3, formal both ways, counts below the line and ignores its 1 above it',
			marked({ C: 1 }, { dave: 1, carol: 2, bob: 3, alice: 4, grace: 5, erin: 6, frank: 7 }),
			{
				counts: 'below',
				ballot: ['dave', 'carol', 'bob', 'alice', 'grace', 'erin', 'frank'],
			},
		],
		[
			'4 repeats a 3 below the line, leaving two counted squares there, so counts above it',
			marked(
				{ A: 1, B: 2, C: 3 },
				{ alice: 1, bob: 2, carol: 3, dave: 3, erin: 4, frank: 5, grace: 6 },
			),
			{ counts: 'above', ballot: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] },
		],
		[
			"5 has a tick for dave, recorded as 1, so it's formal below the line",
			marked({}, { dave: 1, carol: 2, alice: 3, bob: 4, frank: 5, erin: 6 }),
			{ counts: 'below', ballot: ['dave', 'carol', 'alice', 'bob', 'frank', 'erin'] },
		],
		[
			'6 disregards a 4 above the line with no 3 before it',
			marked({ C: 1, A: 2, B: 4 }, {}),
			{ counts: 'above', ballot: ['erin', 'frank', 'alice', 'bob'] },
		],
	])('reads paper %s', (_, marks, reading) => {
		expect(read(marks)).toStrictEqual(reading);
	});

	it('finds paper 7 informal, as it repeats a 1 above the line and has no marks below it', () => {
		expect(read(marked({ A: 1, B: 1 }, {}))).toBeUndefined();
	});

	it('finds a blank paper informal', () => {
		expect(read({ aboveTheLine: [], belowTheLine: [] })).toBeUndefined();
	});

	it('takes the squares beyond the end of either list of marks as blank', () => {
		expect(read({ aboveTheLine: [undefined, 1], belowTheLine: [2, 1] })).toStrictEqual({
			counts: 'above',
			ballot: ['carol', 'dave'],
		});
	});

	it.each([0, -1])('never counts a square marked %s, which is below 1', (mark) => {
		const marks = marked({ A: 1 }, { alice: mark, bob: 1, carol: 2 });
		expect(read(marks)).toStrictEqual({ counts: 'above', ballot: ['alice', 'bob'] });
	});

	describe('with six squares or fewer below the line', () => {
		const small = senateBallotPaperReader({
			options: ['alice', 'bob', 'carol', 'dave'],
			groups: [
				['alice', 'bob'],
				['carol', 'dave'],
			],
		});

		it('is formal below the line when every square there is counted', () => {
			const reading = small({ aboveTheLine: [1], belowTheLine: [4, 2, 1, 3] });
			expect(reading).toStrictEqual({
				counts: 'below',
				ballot: ['carol', 'bob', 'dave', 'alice'],
			});
		});

		it('counts above the line when a square below it is not counted', () => {
			const reading = small({ aboveTheLine: [1], belowTheLine: [1, 2, 3] });
			expect(reading).toStrictEqual({ counts: 'above', ballot: ['alice', 'bob'] });
		});
	});

	it('reads a paper whose options are in no group by its squares below the line alone', () => {
		const inNoGroup = senateBallotPaperReader({ options: ['alice', 'bob'], groups: [] });
		expect(inNoGroup({ aboveTheLine: [], belowTheLine: [2, 1] })).toStrictEqual({
			counts: 'below',
			ballot: ['bob', 'alice'],
		});
		expect(inNoGroup({ aboveTheLine: [], belowTheLine: [1] })).toBeUndefined();
	});

	it.each([
		['no option', { options: [], groups: [] }],
		['an empty identifier', { options: ['alice', ''], groups: [] }],
		['an identifier that is not a string', { options: ['alice', 7], groups: [] }],
		['an option twice', { options: ['alice', 'bob', 'alice'], groups: [] }],
		['a group of one option', { options: ['alice', 'bob'], groups: [['alice']] }],
		[
			'a group with an option it does not list',
			{ options: ['alice', 'bob'], groups: [['alice', 'erin']] },
		],
		[
			'a group whose options are not next to each other',
			{ options: ['alice', 'bob', 'carol'], groups: [['alice', 'carol']] },
		],
		['a group from the bottom up', { options: ['alice', 'bob'], groups: [['bob', 'alice']] }],
		[
			'groups out of the paper’s order',
			{
				options: ['alice', 'bob', 'carol', 'dave'],
				groups: [
					['carol', 'dave'],
					['alice', 'bob'],
				],
			},
		],
		[
			'an option in two groups',
			{
				options: ['alice', 'bob', 'carol'],
				groups: [
					['alice', 'bob'],
					['bob', 'carol'],
				],
			},
		],
	])('refuses a layout with %s', (_, refused) => {
		expect(() => senateBallotPaperReader(refused as SenateBallotPaperLayout)).toThrow(
			RangeError,
		);
	});

	it.each([
		['a mark that is not a whole number', { aboveTheLine: [], belowTheLine: [1.5] }],
		['a mark that is not a safe integer', { aboveTheLine: [2 ** 53], belowTheLine: [] }],
		[
			'a mark above the line that is not a whole number, on a paper that counts below it',
			{ aboveTheLine: [0.5], belowTheLine: [1, 2, 3, 4, 5, 6, 7] },
		],
		['a mark that is not a number', { aboveTheLine: [], belowTheLine: ['1'] }],
		[
			'more marks below the line than squares',
			{ aboveTheLine: [], belowTheLine: Array.from({ length: 8 }) },
		],
		[
			'more marks above the line than squares',
			{ aboveTheLine: [1, 2, 3, 4], belowTheLine: [] },
		],
	])('refuses %s', (_, marks) => {
		expect(() => read(marks as SenateBallotPaperMarks)).toThrow(RangeError);
	});
});
