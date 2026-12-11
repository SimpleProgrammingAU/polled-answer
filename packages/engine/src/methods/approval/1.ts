// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { multiChoiceKey } from '../../ballots.ts';
import type { CountInput, MethodCount } from '../../count.ts';
import { electHighestTotal } from '../../highest-total.ts';
import type { ApprovalRules } from '../../rules.ts';
import { sumTotals, totalsComputed } from '../../totals.ts';

/**
Counts a poll under Approval's spec version 1 (docs/methods/specs/approval/1.md). Each option's
total is the number of ballots that select it, and the option with the highest total is elected.
At its tie-break point Tie for first, the lot order alone breaks the tie.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot selects an option that isn't one of the poll's.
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
	const { elected, events } = electHighestTotal(totals, lotOrder, 'tie-for-first');
	return { events: [totalsComputed(totals), ...events], elected: [elected] };
}
