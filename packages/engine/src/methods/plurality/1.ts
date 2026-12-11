// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { singleChoiceKey } from '../../ballots.ts';
import type { CountInput, MethodCount } from '../../count.ts';
import { electHighestTotal } from '../../highest-total.ts';
import type { PluralityRules } from '../../rules.ts';
import { sumTotals, totalsComputed } from '../../totals.ts';

/**
Counts a poll under Plurality's spec version 1 (docs/methods/specs/plurality/1.md). Each option's
total is the number of ballots that mark it, and the option with the highest total is elected. At
its tie-break point Tie for first, the lot order alone breaks the tie.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot marks an option that isn't one of the poll's.
@example
```ts
const { elected } = countPlurality({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob'], ballots: ['bob', 'alice', 'bob'], lotOrder: ['alice', 'bob'] }); // ['bob']
```
*/
export function countPlurality({
	options,
	ballots,
	lotOrder,
}: CountInput<PluralityRules>): MethodCount {
	const totals = sumTotals({
		options,
		ballots,
		keyOf: singleChoiceKey,
		marksOf: (ballot) => [[ballot, 1]],
		unmarked: 0,
	});
	const { elected, events } = electHighestTotal(totals, lotOrder, 'tie-for-first');
	return { events: [totalsComputed(totals), ...events], elected: [elected] };
}
