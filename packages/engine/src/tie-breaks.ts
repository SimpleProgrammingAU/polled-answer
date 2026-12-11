// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TieBreakPlace } from '@polledanswer/schemas/trace/1';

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
