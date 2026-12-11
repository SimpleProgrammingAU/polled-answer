// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { multiChoiceKey } from '../../ballots.ts';
import { countByHighestTotal } from '../../highest-total.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { ApprovalRules, CountInput } from '../../rules.ts';
import { sumTotals } from '../../totals.ts';

/**
Counts a poll under Approval's spec version 1 (docs/methods/specs/approval/1.md). Each option's
total is the number of ballots that select it, and the option with the highest total is elected.
At its tie-break point Tie for first, the lot order alone breaks the tie.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot selects an option that isn't one of the poll's or selects one twice, the poll has no options, or the lot order leaves out an option that ties for first.
@example
```ts
const { elected } = countApproval({ rules: { method: 'approval', specVersion: 1, parameters: { marked: { min: 1, max: 'all' } } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['bob'], ['carol']], lotOrder: ['carol', 'alice', 'bob'] }); // ['bob']
```
*/
export function countApproval({
	options,
	ballots,
	lotOrder,
}: CountInput<ApprovalRules>): MethodCount {
	const totals = sumTotals({
		options,
		ballots,
		keyOf: multiChoiceKey,
		marksOf: (ballot) => ballot.map((option) => [option, 1] as const),
		unmarked: 0,
	});
	return countByHighestTotal(totals, lotOrder);
}

/** Approval's spec version 1, as the engine counts it: multi-choice ballots, with no parameter fixed or added. */
export const approval1: SpecVersion<ApprovalRules> = {
	ballotType: 'multi-choice',
	fixedParameters: {},
	addedParameters: [],
	count: countApproval,
};
