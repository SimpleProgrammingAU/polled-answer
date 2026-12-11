// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import { rankedKey, type RankedBallot } from '../../ballots.ts';
import { countByHighestTotal } from '../../highest-total.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { BordaRules, CountInput } from '../../rules.ts';
import { sumTotals } from '../../totals.ts';

/**
Counts a poll under the Borda count's spec version 1 (docs/methods/specs/borda/1.md). On each
ballot, each option gets a point for each option the ballot ranks it above, and loses one for each
option the ballot ranks above it, where a ballot ranks each option it ranks above each it leaves
unranked, and ranks neither of two options in one group above the other. Each option's Borda score,
its total, is the sum of its points on every ballot, and the option with the highest score is
elected. Every point is a whole number, so the count needs no fractions. At its tie-break point Tie
for first, the lot order alone breaks the tie.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot ranks an option that isn't one of the poll's, or ranks one twice, rather than counting it some other way (ADR 0013), when the poll has no options, or when the lot order leaves out an option that ties for first.
@example
```ts
const { elected } = countBorda({ rules: { method: 'borda', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, equalRankings: true } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], [['bob', 'carol'], 'alice'], ['carol']], lotOrder: ['alice', 'bob', 'carol'] }); // ['carol']
```
*/
export function countBorda({ options, ballots, lotOrder }: CountInput<BordaRules>): MethodCount {
	const totals = sumTotals({
		options,
		ballots,
		keyOf: rankedKey,
		marksOf: (ballot) => pointsOf(ballot, options.length),
		// An option a ballot leaves unranked: the ballot ranks every option it ranks above it, and
		// none below it.
		unmarked: (ballot) => -ballot.flat().length,
	});
	return countByHighestTotal(totals, lotOrder);
}

/** The Borda count's spec version 1, as the engine counts it: ranked ballots, with no parameter fixed or added. */
export const borda1: SpecVersion<BordaRules> = {
	ballotType: 'ranked',
	fixedParameters: {},
	addedParameters: [],
	count: countBorda,
};

// Each option a ballot ranks, with its points on the ballot: the options it ranks the option
// above, less those it ranks above the option. Each place in the ranking is an option or a group
// ranked equally. Above an option are the options of the places before its own, and below it are
// the options of the places after its own and every option the ballot leaves unranked.
function* pointsOf(
	ranking: RankedBallot,
	optionCount: number,
): Generator<readonly [OptionIdentifier, number]> {
	let above = 0;
	for (const entry of ranking) {
		const place = typeof entry === 'string' ? [entry] : entry;
		const below = optionCount - above - place.length;
		for (const option of place) {
			yield [option, below - above];
		}
		above += place.length;
	}
}
