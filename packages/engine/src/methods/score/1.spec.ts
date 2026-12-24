// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Score's spec version 1's worked examples (docs/methods/specs/score/1.md, "Worked examples"), each counted in full: its result and its trace. Then totals beyond JavaScript's safe integer range, which the spec version computes exactly.

import { describe, expect, it } from 'vitest';

import { countExample, repeated, type ExamplePoll } from '../../../testing/counting.ts';
import { declared, elected, tieForFirst, totalled } from '../../../testing/events.ts';
import type { Count, RangeValue, ScoredBallot } from '../../count.ts';

const marked = { min: 1, max: 'all' } as const;

// Counts a poll with the examples' options, lot order and scale, unless it's given its own.
function counted(
	ballots: readonly ScoredBallot[],
	{ scale = { min: 0, max: 5 }, ...poll }: ExamplePoll & { readonly scale?: RangeValue } = {},
): Count {
	const rules = { method: 'score', specVersion: 1, parameters: { marked, scale } } as const;
	return countExample(rules, ballots, poll);
}

describe("Score's spec version 1", () => {
	it('elects a clear winner', () => {
		const ballots = [
			...repeated({ bob: 5, alice: 4, carol: 0 }, 3),
			...repeated({ alice: 5, bob: 1, carol: 0 }, 4),
			...repeated({ carol: 5, bob: 0, alice: 0 }, 5),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('alice', [
				totalled({ alice: '32', bob: '19', carol: '25', dave: '0' }),
				elected('alice'),
			]),
		);
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [
			{ carol: 5, dave: 3 },
			{ dave: 5, carol: 3 },
			{ alice: 4, bob: 2 },
		];
		expect(counted(ballots)).toStrictEqual(
			declared('carol', [
				totalled({ alice: '4', bob: '2', carol: '8', dave: '8' }),
				tieForFirst('carol', 'dave'),
				elected('carol'),
			]),
		);
	});

	it("counts an unscored option as the scale's min, on a negative scale", () => {
		const ballots = [
			{ alice: 1, bob: 1 },
			{ alice: 2, bob: 1 },
			{ bob: 0, carol: 2 },
		];
		expect(counted(ballots, { scale: { min: -2, max: 2 } })).toStrictEqual(
			declared('bob', [
				totalled({ alice: '1', bob: '2', carol: '-2', dave: '-6' }),
				elected('bob'),
			]),
		);
	});

	it('ties every option for first when there are no ballots', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				totalled({ alice: '0', bob: '0', carol: '0', dave: '0' }),
				tieForFirst('bob', 'alice', 'carol', 'dave'),
				elected('bob'),
			]),
		);
	});

	it("counts totals beyond JavaScript's safe integer range exactly, and writes them as ADR 0014 says", () => {
		// Three times the largest safe integer, which a double can't hold: adding the scores up as
		// numbers would give 27021597764222972.
		const largest = Number.MAX_SAFE_INTEGER;
		const ballots = [
			{ alice: largest, bob: largest },
			{ alice: largest, bob: -largest },
			{ alice: largest },
		];
		const { result, trace } = counted(ballots, {
			scale: { min: -largest, max: largest },
			options: ['alice', 'bob', 'carol'],
		});
		expect(String(largest + largest + largest)).not.toBe('27021597764222973');
		expect(result.elected).toStrictEqual(['alice']);
		expect(trace.events[0]).toStrictEqual({
			type: 'TotalsComputed',
			totals: {
				alice: '27021597764222973',
				bob: '-9007199254740991',
				carol: '-27021597764222973',
			},
		});
	});
});
