// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { countHeadToHead, defeatsIn, headToHeadCountsComputed } from '../../head-to-head.ts';
import { countByHighestTotal } from '../../highest-total.ts';
import { integer, subtract } from '../../integer.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { CopelandRules, CountInput } from '../../rules.ts';

/**
Counts a poll under Copeland's spec version 1 (docs/methods/specs/copeland/1.md). From each option's
head-to-head count over each other, one option beats another when its count over the other is
greater. Each option's Copeland score, its total, is the number of options it beats less the number
it's beaten by, so two options of which neither beats the other add nothing to either's score. The
option with the highest score is elected. Every score is a whole number, so the count needs no
fractions. At its tie-break point Tie for first, the lot order alone breaks the tie.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot ranks an option that isn't one of the poll's, or ranks one twice, rather than counting it some other way (ADR 0013), when the poll has no options, or when the lot order leaves out an option that ties for first.
@example
```ts
const { elected } = countCopeland({ rules: { method: 'copeland', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, equalRankings: false } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['bob', 'carol'], ['carol', 'alice'], ['alice']], lotOrder: ['bob', 'alice', 'carol'] }); // ['alice']
```
*/
export function countCopeland({
	options,
	ballots,
	lotOrder,
}: CountInput<CopelandRules>): MethodCount {
	const counts = countHeadToHead(options, ballots);
	const defeats = defeatsIn(counts);
	const scores = new Map(
		options.map((option) => {
			const beats = defeats.filter(({ winner }) => winner === option).length;
			const beatenBy = defeats.filter(({ loser }) => loser === option).length;
			return [option, subtract(integer(beats), integer(Math.min(beatenBy, 1)))];
		}),
	);
	const { events, elected } = countByHighestTotal(scores, lotOrder);
	return { events: [headToHeadCountsComputed(counts), ...events], elected };
}

/** Copeland's spec version 1, as the engine counts it: ranked ballots, with no parameter fixed or added. */
export const copeland1: SpecVersion<CopelandRules> = {
	ballotType: 'ranked',
	fixedParameters: {},
	addedParameters: [],
	count: countCopeland,
};
