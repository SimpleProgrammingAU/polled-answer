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
@since 0.1.0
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
@since 0.1.0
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

/**
The option a round excludes, and the events that exclude it.
@since 0.3.0
*/
export interface Exclusion {
	/** The option excluded. */
	readonly option: OptionIdentifier;
	/** The events that exclude it: a `TieBroken` when there's a tie, then its `OptionExcluded`. */
	readonly events: readonly TraceEvent[];
}

/**
Excludes the option that a round puts last, or, when two or more tie for last, the one that the
tie-break puts last of them, at the tie-break point Tie for last. A count whose rounds exclude the
option with the lowest total can end each round this way.
@param last - The options that the round puts last, such as those with the lowest total.
@param round - The round, from 1.
@param breakTie - Puts options that tie in order, best first, each with what settled its place. It's asked only when two or more tie.
@returns The option excluded, and the events that exclude it.
@throws A {@link RangeError} when no option is last, so there's none to exclude, or whatever `breakTie` throws, such as {@link byLotOrder}'s when the lot order doesn't hold each tied option exactly once.
@example
```ts
const { option } = excludeLast(new Set(['alice', 'carol']), 2, (tied) => byLotOrder(tied, ['bob', 'carol', 'alice'])); // 'alice'
```
@since 0.3.0
*/
export function excludeLast(
	last: ReadonlySet<OptionIdentifier>,
	round: number,
	breakTie: (tied: ReadonlySet<OptionIdentifier>) => readonly TieBreakPlace[],
): Exclusion {
	const order = last.size > 1 ? breakTie(last) : [];
	const [alone] = last;
	const option = order.at(-1)?.option ?? alone;
	if (option === undefined) {
		throw new RangeError('A round needs at least one option to exclude.');
	}
	const events: TraceEvent[] = [];
	if (order.length > 0) {
		events.push({
			type: 'TieBroken',
			tieBreakPoint: 'tie-for-last',
			round,
			choosing: 1,
			order,
		});
	}
	events.push({ type: 'OptionExcluded', option });
	return { option, events };
}
