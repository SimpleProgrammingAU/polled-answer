// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the golden tests share, on polls small enough to count by hand: the expected values they write from a spec version's tables, and what they read from a count's trace to compare with them.

import { describe, expect, it } from 'vitest';

import type { CountValue, RankedBallot } from '../../src/count.ts';
import {
	countGolden,
	defeatsIn,
	defeatsTaken,
	eventsOf,
	headToHeadCountsIn,
	headToHeadCountsOf,
	roundsIn,
	roundsOf,
	scoresOf,
	totalsIn,
	type Beat,
} from './counts.ts';

const marked: CountValue = { min: 1, max: 'all' };
const options = ['alice', 'bob', 'carol'];

function repeated(ballot: RankedBallot, times: number): RankedBallot[] {
	return Array.from({ length: times }, () => ballot);
}

// Alice beats Bob 5–2 and Carol 4–3, and Bob beats Carol 6–1. Borda gives Alice 4, Bob 2 and Carol −6.
const ballots = [
	...repeated(['alice', 'bob', 'carol'], 4),
	...repeated(['bob', 'carol', 'alice'], 2),
	['carol', 'alice', 'bob'],
];
const beats: readonly Beat[] = [
	['alice', 'bob', 5, 2],
	['alice', 'carol', 4, 3],
	['bob', 'carol', 6, 1],
];

describe('countGolden', () => {
	it('counts a poll with the lot order of the worked examples', () => {
		const counted = countGolden(
			{ method: 'borda', specVersion: 1, parameters: { marked, equalRankings: false } },
			options,
			ballots,
		);
		expect(counted.result.elected).toStrictEqual(['alice']);
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(totalsIn(counted)).toStrictEqual(
			scoresOf([
				['alice', 4],
				['bob', 2],
				['carol', -6],
			]),
		);
	});
});

describe('headToHeadCountsOf', () => {
	it('writes each ordered pair, from the beats and the ties', () => {
		const tied: readonly Beat[] = [
			['alice', 'bob', 5, 2],
			['bob', 'carol', 6, 1],
		];
		expect(headToHeadCountsOf(options, tied, [['alice', 'carol', 3]])).toStrictEqual({
			alice: { bob: '5', carol: '3' },
			bob: { alice: '2', carol: '6' },
			carol: { alice: '3', bob: '1' },
		});
	});

	it('refuses a pair given twice, or a pair left out', () => {
		expect(() => headToHeadCountsOf(options, [...beats, ['carol', 'bob', 1, 6]])).toThrow(
			'carol over bob once',
		);
		expect(() => headToHeadCountsOf(options, beats.slice(1))).toThrow(
			"alice's head-to-head counts",
		);
	});

	it("matches a count's", () => {
		const counted = countGolden(
			{ method: 'schulze', specVersion: 1, parameters: { marked, equalRankings: false } },
			options,
			ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
	});
});

describe('defeatsTaken', () => {
	it('takes the largest margin first, then orders by winner and by loser, as UTF-8', () => {
		const equal: readonly Beat[] = [
			['bob', 'dave', 3, 1],
			['alice', 'dave', 3, 1],
			['alice', 'carol', 3, 1],
			['carol', 'dave', 5, 0],
		];
		expect(defeatsTaken(equal, [['alice', 'dave']])).toStrictEqual([
			['carol', 'dave', '5', true],
			['alice', 'carol', '2', true],
			['alice', 'dave', '2', false],
			['bob', 'dave', '2', true],
		]);
	});

	it("matches a Ranked Pairs count's", () => {
		const counted = countGolden(
			{
				method: 'ranked-pairs',
				specVersion: 1,
				parameters: { marked, equalRankings: false },
			},
			options,
			ballots,
		);
		expect(defeatsIn(counted)).toStrictEqual(defeatsTaken(beats));
		expect(defeatsIn(counted)).toStrictEqual([
			['bob', 'carol', '5', true],
			['alice', 'bob', '3', true],
			['alice', 'carol', '1', true],
		]);
	});
});

describe('roundsOf', () => {
	it("writes each round's totals of the continuing options, and its exhausted ballots", () => {
		const rounds = roundsOf([
			['alice', 3, 3],
			['bob', 3, 4],
			['carol', 1, undefined],
			['Exhausted', 0, 0],
		]);
		expect(rounds).toStrictEqual([
			{ totals: { alice: '3', bob: '3', carol: '1' }, exhaustedBallots: '0' },
			{ totals: { alice: '3', bob: '4' }, exhaustedBallots: '0' },
		]);
	});

	it("refuses a table that doesn't end with its exhausted ballots", () => {
		const message = 'A table of rounds ends with its row of exhausted ballots.';
		expect(() => roundsOf([])).toThrow(message);
		expect(() => roundsOf([['alice', 3]])).toThrow(message);
	});

	it("matches an instant-runoff count's", () => {
		const counted = countGolden(
			{ method: 'instant-runoff', specVersion: 1, parameters: { marked } },
			options,
			[...repeated(['alice'], 3), ...repeated(['bob', 'alice'], 3), ['carol', 'bob']],
		);
		expect(roundsIn(counted)).toStrictEqual(
			roundsOf([
				['alice', 3, 3],
				['bob', 3, 4],
				['carol', 1, undefined],
				['Exhausted', 0, 0],
			]),
		);
		expect(counted.result.elected).toStrictEqual(['bob']);
	});
});
