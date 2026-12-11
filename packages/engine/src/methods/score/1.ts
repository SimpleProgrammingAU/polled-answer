// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { scoredKey } from '../../ballots.ts';
import { countByHighestTotal } from '../../highest-total.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { CountInput, ScoreRules } from '../../rules.ts';
import { sumTotals } from '../../totals.ts';

/**
Counts a poll under Score's spec version 1 (docs/methods/specs/score/1.md). Each option's total is
the sum of its scores on every ballot, where a ballot that leaves it unscored counts it as the
scale's `min`. Every total is computed exactly, however large it grows, and the option with the
highest total is elected. At its tie-break point Tie for first, the lot order alone breaks the tie.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot scores an option that isn't one of the poll's, a score or the scale's `min` isn't a safe integer, the poll has no options, or the lot order leaves out an option that ties for first.
@example
```ts
const { elected } = countScore({ rules: { method: 'score', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, scale: { min: -2, max: 2 } } }, options: ['alice', 'bob'], ballots: [{ alice: 2 }, { bob: 1 }, { bob: 1 }], lotOrder: ['alice', 'bob'] }); // ['bob']
```
*/
export function countScore({
	rules,
	options,
	ballots,
	lotOrder,
}: CountInput<ScoreRules>): MethodCount {
	const totals = sumTotals({
		options,
		ballots,
		keyOf: scoredKey,
		marksOf: (ballot) => Object.entries(ballot),
		unmarked: rules.parameters.scale.min,
	});
	return countByHighestTotal(totals, lotOrder);
}

/** Score's spec version 1, as the engine counts it: scored ballots, with no parameter fixed or added. */
export const score1: SpecVersion<ScoreRules> = {
	ballotType: 'scored',
	fixedParameters: {},
	addedParameters: [],
	count: countScore,
};
