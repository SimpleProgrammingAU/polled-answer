// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionElected, OptionIdentifier, TraceEvent } from '@polledanswer/schemas/trace/1';

import type { MethodCount } from './method-count.ts';
import { byLotOrder } from './tie-breaks.ts';
import { totalsComputed } from './totals.ts';

/**
Elects the option with the highest total to a poll's one seat, as Plurality's, Approval's,
Score's and the Borda count's spec versions 1 each do once they have every option's total. When
two or more options share the highest total, the lot order alone breaks the tie at their tie-break
point Tie for first, `tie-for-first`, electing the earliest of them. The count's events are its
`TotalsComputed`, a `TieBroken` when there's a tie, and the `OptionElected`.
@param totals - Each option's total, by its identifier, in the order the trace is to list them.
They're only compared and written, never added up, so any `bigint`s do, such as `Integer`s.
@param lotOrder - Every one of the poll's options, once each, in its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when there are no totals, so no option to elect, or when the lot order leaves out an option that ties for first.
@example
```ts
const { elected } = countByHighestTotal(new Map([['alice', 3n], ['bob', 3n], ['carol', 1n]]), ['bob', 'alice', 'carol']); // ['bob']
```
*/
export function countByHighestTotal(
	totals: ReadonlyMap<OptionIdentifier, bigint>,
	lotOrder: readonly OptionIdentifier[],
): MethodCount {
	let highest: bigint | undefined;
	const tied = new Set<OptionIdentifier>();
	for (const [option, total] of totals) {
		if (highest === undefined || total > highest) {
			highest = total;
			tied.clear();
		}
		if (total === highest) {
			tied.add(option);
		}
	}
	const order = byLotOrder(tied, lotOrder);
	const [first] = order;
	if (first === undefined) {
		throw new RangeError('A count needs at least one option to elect.');
	}
	const events: TraceEvent[] = [totalsComputed(totals)];
	if (order.length > 1) {
		events.push({ type: 'TieBroken', tieBreakPoint: 'tie-for-first', choosing: 1, order });
	}
	const elected: OptionElected = { type: 'OptionElected', option: first.option };
	return { events: [...events, elected], elected: [first.option] };
}
