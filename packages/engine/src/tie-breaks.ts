// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TieBreakPlace, TraceEvent } from '@polledanswer/schemas/trace/1';

import type { MethodCount } from './method-count.ts';

/**
Puts tied options in the poll's lot order, earliest first, as the lot order breaks whatever a
tie-break point's rules leave (docs/methods/tie-breaks/1.md, "The lot order"). Each place is
settled by the lot order. A tie-break point whose rules settle some places first puts those in
front of these.
@param tied - The options still tied, which the lot order is to put in order.
@param lotOrder - Every one of the poll's options, once each, in its lot order.
@returns The tied options, earliest in the lot order first.
@throws A {@link RangeError} when the lot order doesn't hold each tied option exactly once, so that the tie-break would skip one or place it twice.
@example
```ts
byLotOrder(new Set(['alice', 'bob']), ['bob', 'alice', 'carol', 'dave']); // [{ option: 'bob', settledBy: 'lotOrder' }, { option: 'alice', settledBy: 'lotOrder' }]
```
*/
export function byLotOrder(
	tied: ReadonlySet<OptionIdentifier>,
	lotOrder: readonly OptionIdentifier[],
): TieBreakPlace[] {
	const order = lotOrder
		.filter((option) => tied.has(option))
		.map((option): TieBreakPlace => ({ option, settledBy: 'lotOrder' }));
	const placed = new Set(order.map(({ option }) => option));
	if (placed.size !== tied.size || order.length !== placed.size) {
		throw new RangeError('The lot order must hold each tied option exactly once.');
	}
	return order;
}

/**
Elects one of the options a count puts first to a poll's one seat: the only one, or, when two or
more are tied for first, the earliest of them in the poll's lot order, which alone breaks the tie at
the spec version's tie-break point Tie for first, `tie-for-first`. A count whose Tie for first the
lot order alone breaks can end this way, once it knows which options it puts first.
@param first - The options that the count puts first, such as those with the highest total.
@param lotOrder - Every one of the poll's options, once each, in its lot order.
@returns The events that elect it, a `TieBroken` when there's a tie and then its `OptionElected`, and the option elected.
@throws A {@link RangeError} when no option is first, so there's none to elect, or when the lot order doesn't hold each that is exactly once.
@example
```ts
const { elected } = electFirst(new Set(['alice', 'carol']), ['bob', 'carol', 'alice']); // ['carol']
```
*/
export function electFirst(
	first: ReadonlySet<OptionIdentifier>,
	lotOrder: readonly OptionIdentifier[],
): MethodCount {
	const order = byLotOrder(first, lotOrder);
	const [earliest] = order;
	if (earliest === undefined) {
		throw new RangeError('A count needs at least one option to elect.');
	}
	const events: TraceEvent[] = [];
	if (order.length > 1) {
		events.push({ type: 'TieBroken', tieBreakPoint: 'tie-for-first', choosing: 1, order });
	}
	events.push({ type: 'OptionElected', option: earliest.option });
	return { events, elected: [earliest.option] };
}
