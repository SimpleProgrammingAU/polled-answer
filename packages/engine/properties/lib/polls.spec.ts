// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { checkBallot, count, type CountInput } from '../../src/count.ts';
import { polls, readBound, sincerePolls, type RankedRules, type SincerePoll } from './polls.ts';

describe('polls', () => {
	const generators: readonly (readonly [string, fc.Arbitrary<CountInput>])[] =
		Object.entries(polls);

	it.each(generators)(
		'under %s, make only ballots that checkBallot accepts, in polls that count accepts',
		(_, generator) => {
			fc.assert(
				fc.property(generator, (input) => {
					const { rules, options, ballots } = input;
					for (const ballot of ballots) {
						expect(checkBallot({ rules, options, ballot })).toStrictEqual([]);
					}
					// It throws on any options, lot order or rules that it doesn't take.
					expect(count(input).result.elected.length).toBeGreaterThanOrEqual(1);
				}),
			);
		},
	);
});

describe('sincerePolls', () => {
	const generators: readonly (readonly [string, fc.Arbitrary<SincerePoll<RankedRules>>])[] =
		Object.entries(sincerePolls);

	it.each(generators)(
		"under %s, cast a ballot for each voter that ranks every option once, in the voter's order, which checkBallot accepts",
		(_, generator) => {
			fc.assert(
				fc.property(generator, ({ input, preferences }) => {
					const { rules, options, ballots } = input;
					expect(ballots).toStrictEqual(preferences);
					expect(readBound(rules.parameters.marked.max, options.length)).toBe(
						options.length,
					);
					for (const order of preferences) {
						expect(order).toHaveLength(options.length);
						expect(new Set(order)).toStrictEqual(new Set(options));
						expect(checkBallot({ rules, options, ballot: order })).toStrictEqual([]);
					}
				}),
			);
		},
	);
});

describe('readBound', () => {
	it.each([
		['all', 3, 3],
		[2, 3, 2],
		[3, 3, 3],
		[8, 3, 3],
	] as const)('reads %s, in a poll of %i options, as %i', (bound, options, read) => {
		expect(readBound(bound, options)).toBe(read);
	});
});
