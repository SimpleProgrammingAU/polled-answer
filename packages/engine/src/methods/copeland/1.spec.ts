// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Copeland's spec version 1's worked examples (docs/methods/specs/copeland/1.md, "Worked examples"), each counted in full: its result and its trace, whose `TotalsComputed` gives each option's Copeland score. Then a poll with one option.

import { describe, expect, it } from 'vitest';

import {
	countExample,
	fullPreferences,
	exampleLotOrder as lotOrder,
	optionalPreferences,
	exampleOptions as options,
	repeated,
	type RankedExamplePoll,
} from '../../../testing/counting.ts';
import { declared, elected, headToHead, tieForFirst, totalled } from '../../../testing/events.ts';
import type { Count, RankedBallot } from '../../count.ts';
import { countCopeland } from './1.ts';

// Counts a poll with the examples' options and lot order, with optional preferences and no equal
// rankings, unless it's given its own.
function counted(
	ballots: readonly RankedBallot[],
	{ marked = optionalPreferences, canRankEqually = false, ...poll }: RankedExamplePoll = {},
): Count {
	const parameters = { marked, equalRankings: canRankEqually };
	return countExample({ method: 'copeland', specVersion: 1, parameters }, ballots, poll);
}

describe("Copeland's spec version 1", () => {
	it('elects the Condorcet winner, with the highest Copeland score', () => {
		const ballots = [
			...repeated(['bob', 'alice', 'carol', 'dave'], 3),
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['carol', 'bob', 'alice', 'dave'], 5),
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 4, carol: 7, dave: 12 },
					bob: { alice: 8, carol: 7, dave: 12 },
					carol: { alice: 5, bob: 5, dave: 12 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				totalled({ alice: '1', bob: '3', carol: '-1', dave: '-3' }),
				elected('bob'),
			]),
		);
	});

	it('breaks the tie a Condorcet cycle leaves by the lot order, whichever of the tied options beats which', () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['bob', 'carol', 'alice', 'dave'], 3),
			...repeated(['carol', 'alice', 'bob', 'dave'], 2),
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 6, carol: 4, dave: 9 },
					bob: { alice: 3, carol: 7, dave: 9 },
					carol: { alice: 5, bob: 2, dave: 9 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				totalled({ alice: '1', bob: '1', carol: '1', dave: '-3' }),
				tieForFirst('bob', 'alice', 'carol'),
				elected('bob'),
			]),
		);
	});

	it('adds nothing to either score for two options of which neither beats the other', () => {
		const ballots: RankedBallot[] = [['alice'], ['bob', 'dave'], ['carol', 'dave', 'alice']];
		expect(counted(ballots)).toStrictEqual(
			declared('dave', [
				headToHead({
					alice: { bob: 2, carol: 1, dave: 1 },
					bob: { alice: 1, carol: 1, dave: 1 },
					carol: { alice: 1, bob: 1, dave: 1 },
					dave: { alice: 2, bob: 1, carol: 1 },
				}),
				totalled({ alice: '0', bob: '-1', carol: '0', dave: '1' }),
				elected('dave'),
			]),
		);
	});

	it('ranks neither of two options ranked equally above the other', () => {
		const ballots = [
			...repeated(['alice', ['bob', 'carol']], 3),
			...repeated([['bob', 'dave'], 'alice'], 2),
			...repeated(['carol'], 2),
		];
		expect(counted(ballots, { canRankEqually: true })).toStrictEqual(
			declared('alice', [
				headToHead({
					alice: { bob: 3, carol: 5, dave: 3 },
					bob: { alice: 2, carol: 2, dave: 3 },
					carol: { alice: 2, bob: 2, dave: 5 },
					dave: { alice: 2, bob: 0, carol: 2 },
				}),
				totalled({ alice: '3', bob: '0', carol: '0', dave: '-3' }),
				elected('alice'),
			]),
		);
	});

	it('ties every option for first when there are no ballots', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 0, carol: 0, dave: 0 },
					bob: { alice: 0, carol: 0, dave: 0 },
					carol: { alice: 0, bob: 0, dave: 0 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				totalled({ alice: '0', bob: '0', carol: '0', dave: '0' }),
				tieForFirst('bob', 'alice', 'carol', 'dave'),
				elected('bob'),
			]),
		);
	});

	it('elects the only option of a poll with one, with a Copeland score of 0', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [
				headToHead({ alice: {} }),
				totalled({ alice: '0' }),
				elected('alice'),
			]),
		);
	});
});

describe('countCopeland', () => {
	const rules = {
		method: 'copeland',
		specVersion: 1,
		parameters: { marked: optionalPreferences, equalRankings: true },
	} as const;

	it("refuses a ballot that ranks an option that isn't the poll's", () => {
		const ballots = [['alice'], ['bob', 'erin']];
		expect(() => countCopeland({ rules, options, ballots, lotOrder })).toThrow(
			`A ballot ranks "erin", which isn't one of the poll's options.`,
		);
	});

	it('refuses a poll with no options', () => {
		expect(() => countCopeland({ rules, options: [], ballots: [], lotOrder: [] })).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});
