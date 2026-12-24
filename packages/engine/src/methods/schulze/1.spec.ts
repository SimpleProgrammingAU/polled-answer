// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Schulze's spec version 1's worked examples (docs/methods/specs/schulze/1.md, "Worked examples"), each counted in full: its result and its trace. Where an example gives no table of strengths, the trace's are worked out from its defeats. Then polls that reach what the examples don't: two defeats whose winners' counts are equal, and a poll with one option.

/* eslint-disable unicorn/no-null -- Trace schema v1 writes a strength that's nothing as null. */

import type { Strength, StrengthsComputed } from '@polledanswer/schemas/trace/1';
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
import {
	declared,
	elected,
	headToHead,
	tabled,
	tieForFirst,
	type Table,
} from '../../../testing/events.ts';
import type { Count, RankedBallot } from '../../count.ts';
import { countSchulze } from './1.ts';

// Counts a poll with the examples' options and lot order, with optional preferences and no equal
// rankings, unless it's given its own.
function counted(
	ballots: readonly RankedBallot[],
	{ marked = optionalPreferences, canRankEqually = false, ...poll }: RankedExamplePoll = {},
): Count {
	const parameters = { marked, equalRankings: canRankEqually };
	return countExample({ method: 'schulze', specVersion: 1, parameters }, ballots, poll);
}

// A strength as a table writes it, as in `6–3`, or `–` for nothing.
function strength(written: string): Strength | null {
	if (written === '–') {
		return null;
	}
	const [winnerCount = '', loserCount = ''] = written.split('–', 2);
	return { winnerCount, loserCount };
}

function strengths(rows: Table<string>): StrengthsComputed {
	return { type: 'StrengthsComputed', strengths: tabled(rows, strength) };
}

// The head-to-head counts of the examples whose ballots go round in a cycle, or tie for first.
const cycleCounts = {
	alice: { bob: 6, carol: 4, dave: 9 },
	bob: { alice: 3, carol: 7, dave: 9 },
	carol: { alice: 5, bob: 2, dave: 9 },
	dave: { alice: 0, bob: 0, carol: 0 },
};
const tiedCounts = {
	alice: { bob: 2, carol: 1, dave: 3 },
	bob: { alice: 1, carol: 2, dave: 3 },
	carol: { alice: 2, bob: 1, dave: 3 },
	dave: { alice: 0, bob: 0, carol: 0 },
};

describe("Schulze's spec version 1", () => {
	it('elects the Condorcet winner, the only potential winner', () => {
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
				strengths({
					alice: { bob: '–', carol: '7–5', dave: '12–0' },
					bob: { alice: '8–4', carol: '7–5', dave: '12–0' },
					carol: { alice: '–', bob: '–', dave: '12–0' },
					dave: { alice: '–', bob: '–', carol: '–' },
				}),
				elected('bob'),
			]),
		);
	});

	it("follows the strongest paths round a Condorcet cycle, so that the cycle's weakest defeat gives way", () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['bob', 'carol', 'alice', 'dave'], 3),
			...repeated(['carol', 'alice', 'bob', 'dave'], 2),
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('alice', [
				headToHead(cycleCounts),
				strengths({
					alice: { bob: '6–3', carol: '6–3', dave: '9–0' },
					bob: { alice: '5–4', carol: '7–2', dave: '9–0' },
					carol: { alice: '5–4', bob: '5–4', dave: '9–0' },
					dave: { alice: '–', bob: '–', carol: '–' },
				}),
				elected('alice'),
			]),
		);
	});

	it("measures a defeat by its winner's count first, ranking each ranked option above each unranked one", () => {
		const ballots = [
			...repeated(['alice'], 3),
			...repeated(['bob', 'alice', 'carol'], 2),
			...repeated(['carol', 'bob'], 4),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 3, carol: 5, dave: 5 },
					bob: { alice: 6, carol: 2, dave: 6 },
					carol: { alice: 4, bob: 4, dave: 6 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				strengths({
					alice: { bob: '4–2', carol: '5–4', dave: '5–0' },
					bob: { alice: '6–3', carol: '5–4', dave: '6–0' },
					carol: { alice: '4–2', bob: '4–2', dave: '6–0' },
					dave: { alice: '–', bob: '–', carol: '–' },
				}),
				elected('bob'),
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
				// alice's strength over dave is 5–2, through carol, which is stronger than its own
				// defeat of dave, 3–2.
				strengths({
					alice: { bob: '3–2', carol: '5–2', dave: '5–2' },
					bob: { alice: '–', carol: '–', dave: '3–0' },
					carol: { alice: '–', bob: '–', dave: '5–2' },
					dave: { alice: '–', bob: '–', carol: '–' },
				}),
				elected('alice'),
			]),
		);
	});

	it('breaks a tie for first between potential winners by the lot order', () => {
		const ballots: RankedBallot[] = [
			['alice', 'bob', 'carol', 'dave'],
			['bob', 'carol', 'alice', 'dave'],
			['carol', 'alice', 'bob', 'dave'],
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('bob', [
				headToHead(tiedCounts),
				strengths({
					alice: { bob: '2–1', carol: '2–1', dave: '3–0' },
					bob: { alice: '2–1', carol: '2–1', dave: '3–0' },
					carol: { alice: '2–1', bob: '2–1', dave: '3–0' },
					dave: { alice: '–', bob: '–', carol: '–' },
				}),
				tieForFirst('bob', 'alice', 'carol'),
				elected('bob'),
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
				strengths({
					alice: { bob: '–', carol: '–', dave: '–' },
					bob: { alice: '–', carol: '–', dave: '–' },
					carol: { alice: '–', bob: '–', dave: '–' },
					dave: { alice: '–', bob: '–', carol: '–' },
				}),
				tieForFirst('bob', 'alice', 'carol', 'dave'),
				elected('bob'),
			]),
		);
	});

	// A cycle whose three defeats each have a winner's count of 5, so that their losers' counts
	// decide which is weakest. Measured by their winners' counts alone, all three options would be
	// potential winners, and the lot order would elect bob.
	it("measures two defeats whose winners' counts are equal by their losers' counts, fewer being stronger", () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol'], 2),
			...repeated(['bob', 'carol', 'alice'], 3),
			...repeated(['carol', 'alice', 'bob'], 1),
			...repeated(['alice'], 2),
			...repeated(['carol'], 1),
		];
		expect(counted(ballots, { options: ['alice', 'bob', 'carol'] })).toStrictEqual(
			declared('alice', [
				headToHead({
					alice: { bob: 5, carol: 4 },
					bob: { alice: 3, carol: 5 },
					carol: { alice: 5, bob: 2 },
				}),
				strengths({
					alice: { bob: '5–3', carol: '5–3' },
					bob: { alice: '5–4', carol: '5–2' },
					carol: { alice: '5–4', bob: '5–4' },
				}),
				elected('alice'),
			]),
		);
	});

	it('elects the only option of a poll with one, which has no strength over another', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [
				headToHead({ alice: {} }),
				strengths({ alice: {} }),
				elected('alice'),
			]),
		);
	});
});

describe('countSchulze', () => {
	const rules = {
		method: 'schulze',
		specVersion: 1,
		parameters: { marked: optionalPreferences, equalRankings: true },
	} as const;

	it("refuses a ballot that ranks an option that isn't the poll's", () => {
		const ballots = [['alice'], ['bob', 'erin']];
		expect(() => countSchulze({ rules, options, ballots, lotOrder })).toThrow(
			`A ballot ranks "erin", which isn't one of the poll's options.`,
		);
	});

	it('refuses a poll with no options', () => {
		expect(() => countSchulze({ rules, options: [], ballots: [], lotOrder: [] })).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});
