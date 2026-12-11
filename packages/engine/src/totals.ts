// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TotalsComputed } from '@polledanswer/schemas/trace/1';

import { groupBallots } from './ballots.ts';
import { add, integer, multiply, type Integer } from './integer.ts';

/**
What {@link sumTotals} adds up: a poll's options and ballots, and what each ballot gives each option.
@typeParam Ballot - The ballot type's shape.
*/
export interface Summing<Ballot> {
	/** The poll's options, each once, in the order the totals are to follow. */
	readonly options: readonly OptionIdentifier[];
	/** The poll's ballots, all of one ballot type. */
	readonly ballots: readonly Ballot[];
	/** What a ballot means, as `groupBallots` in ballots.ts takes it, so that ballots that mean the same are added up once. */
	readonly keyOf: (ballot: Ballot) => string;
	/** Each option a ballot marks, each once, with what the ballot gives it: a safe integer, such as 1 or a score. */
	readonly marksOf: (ballot: Ballot) => Iterable<readonly [OptionIdentifier, number]>;
	/** What a ballot gives each option it doesn't mark: a safe integer, such as 0 or the lowest score on a scale. */
	readonly unmarked: number;
}

/**
Adds up each option's total: the sum, over the poll's ballots, of what each ballot gives the option.
It handles each group of ballots that mean the same once, and computes every total exactly, however
large it grows.
@typeParam Ballot - The ballot type's shape.
@param summing - The options and ballots, and what each ballot gives each option.
@returns Each option's total, by its identifier, in the options' order.
@throws A {@link RangeError} when a ballot marks an option that isn't one of the poll's, rather than skipping it (ADR 0013), or gives one a number that isn't a safe integer.
@example
```ts
const totals = sumTotals({ options: ['alice', 'bob'], ballots: [['alice'], ['alice', 'bob']], keyOf: JSON.stringify, marksOf: (ballot) => ballot.map((option) => [option, 1] as const), unmarked: 0 }); // new Map([['alice', 2n], ['bob', 1n]])
```
*/
export function sumTotals<Ballot>({
	options,
	ballots,
	keyOf,
	marksOf,
	unmarked,
}: Summing<Ballot>): Map<OptionIdentifier, Integer> {
	const totals = new Map(options.map((option) => [option, integer(0)]));
	const unmarkedValue = integer(unmarked);
	for (const { ballot, ballots: size } of groupBallots(ballots, keyOf)) {
		const marks = new Map(marksOf(ballot));
		for (const option of marks.keys()) {
			if (!totals.has(option)) {
				throw new RangeError(
					`A ballot marks ${JSON.stringify(option)}, which isn't one of the poll's options.`,
				);
			}
		}
		for (const [option, total] of totals) {
			const mark = marks.get(option);
			const value = mark === undefined ? unmarkedValue : integer(mark);
			totals.set(option, add(total, multiply(size, value)));
		}
	}
	return totals;
}

/**
The trace's `TotalsComputed` event for each option's total, each written as a decimal string (ADR 0014).
@param totals - Each option's total, by its identifier, in the order the event is to list them.
@returns The event.
@example
```ts
totalsComputed(new Map([['alice', 32n], ['dave', -6n]])); // { type: 'TotalsComputed', totals: { alice: '32', dave: '-6' } }
```
*/
export function totalsComputed(totals: ReadonlyMap<OptionIdentifier, bigint>): TotalsComputed {
	return {
		type: 'TotalsComputed',
		totals: Object.fromEntries(
			totals.entries().map(([option, total]) => [option, String(total)]),
		),
	};
}
