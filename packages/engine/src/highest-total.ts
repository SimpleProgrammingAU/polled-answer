// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionElected, OptionIdentifier, TieBroken } from '@polledanswer/schemas/trace/1';

import { byLotOrder } from './tie-breaks.ts';

/** The option with the highest total, and the events that elect it. */
export interface HighestTotal {
	/** The option elected. */
	readonly elected: OptionIdentifier;
	/** A `TieBroken`, when several options share the highest total, then the option's `OptionElected`. */
	readonly events: readonly (TieBroken | OptionElected)[];
}

/**
Elects the option with the highest total to a poll's one seat. When two or more options share the
highest total, the lot order alone breaks the tie, electing the earliest of them, as Plurality's,
Approval's and Score's spec versions 1 each say at their tie-break point Tie for first.
@param totals - Each option's total, by its identifier. They're only compared, so any `bigint`s do, such as `Integer`s.
@param lotOrder - Every one of the poll's options, once each, in its lot order.
@param tieBreakPoint - The identifier of the tie-break point where the options tie for first, as the spec version declares it.
@returns The option elected, and the events that elect it.
@throws A {@link RangeError} when there are no totals, so no option to elect, or when the lot order leaves out an option that ties for first.
@example
```ts
const { elected } = electHighestTotal(new Map([['alice', 3n], ['bob', 3n], ['carol', 1n]]), ['bob', 'alice', 'carol'], 'tie-for-first'); // 'bob'
```
*/
export function electHighestTotal(
	totals: ReadonlyMap<OptionIdentifier, bigint>,
	lotOrder: readonly OptionIdentifier[],
	tieBreakPoint: string,
): HighestTotal {
	let highest: bigint | undefined;
	for (const total of totals.values()) {
		if (highest === undefined || total > highest) {
			highest = total;
		}
	}
	const tied = new Set(
		totals
			.entries()
			.filter(([, total]) => total === highest)
			.map(([option]) => option),
	);
	const order = byLotOrder(tied, lotOrder);
	const [first] = order;
	if (first === undefined) {
		throw new RangeError('A count needs at least one option to elect.');
	}
	const elected: OptionElected = { type: 'OptionElected', option: first.option };
	if (order.length === 1) {
		return { elected: first.option, events: [elected] };
	}
	const tieBroken: TieBroken = { type: 'TieBroken', tieBreakPoint, choosing: 1, order };
	return { elected: first.option, events: [tieBroken, elected] };
}
