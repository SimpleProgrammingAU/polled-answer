// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	ByOption,
	IntegerString,
	OptionIdentifier,
	TotalsComputed,
} from '@polledanswer/schemas/trace/1';

import { groupBallots } from './ballots.ts';
import { add, integer, multiply, type Integer } from './integer.ts';

/**
What {@link sumTotals} adds up: a poll's options and ballots, and what each ballot gives each option.
@typeParam Ballot - The ballot type's shape.
*/
export interface SumInput<Ballot> {
	/** The poll's options, each once, in the order the totals are to follow. */
	readonly options: readonly OptionIdentifier[];
	/** The poll's ballots, all of one ballot type. */
	readonly ballots: readonly Ballot[];
	/** What a ballot means, as `groupBallots` in ballots.ts takes it, so that ballots that mean the same are added up once. */
	readonly keyOf: (ballot: Ballot) => string;
	/** Each option a ballot marks, each once, with what the ballot gives it: a safe integer, such as 1 or a score. */
	readonly marksOf: (ballot: Ballot) => Iterable<readonly [OptionIdentifier, number]>;
	/**
	What a ballot gives each option it doesn't mark: a safe integer, such as 0 or the lowest score on a
	scale, or a function that gives one for each ballot, such as Borda's points for an option a ballot
	leaves unranked, which depend on how many options it ranks.
	*/
	readonly unmarked: number | ((ballot: Ballot) => number);
}

/**
Adds up each option's total: the sum, over the poll's ballots, of what each ballot gives the option.
It handles each group of ballots that mean the same once, and computes every total exactly, however
large it grows.
@typeParam Ballot - The ballot type's shape.
@param input - The options and ballots, and what each ballot gives each option.
@returns Each option's total, by its identifier, in the options' order.
@throws A {@link RangeError} when a ballot marks an option that isn't one of the poll's, or marks one twice, rather than counting it some other way (ADR 0013), or gives one something that isn't a safe integer.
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
}: SumInput<Ballot>): Map<OptionIdentifier, Integer> {
	const totals = new Map(options.map((option) => [option, integer(0)]));
	const unmarkedValueOf = valueOfUnmarked(unmarked);
	for (const { ballot, size } of groupBallots(ballots, keyOf)) {
		const marks = new Map<OptionIdentifier, Integer>();
		for (const [option, mark] of marksOf(ballot)) {
			if (!totals.has(option)) {
				throw new RangeError(
					`A ballot marks ${JSON.stringify(option)}, which isn't one of the poll's options.`,
				);
			}
			if (marks.has(option)) {
				throw new RangeError(`A ballot marks ${JSON.stringify(option)} twice.`);
			}
			marks.set(option, integer(mark));
		}
		const unmarkedValue = unmarkedValueOf(ballot);
		for (const [option, total] of totals) {
			const value = marks.get(option) ?? unmarkedValue;
			totals.set(option, add(total, multiply(size, value)));
		}
	}
	return totals;
}

// What a ballot gives each option it doesn't mark, as a function of the ballot. A number is checked
// once, before any ballot, so that it's refused even when there are none.
function valueOfUnmarked<Ballot>(
	unmarked: number | ((ballot: Ballot) => number),
): (ballot: Ballot) => Integer {
	if (typeof unmarked === 'number') {
		const value = integer(unmarked);
		return () => value;
	}
	return (ballot) => integer(unmarked(ballot));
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
	return { type: 'TotalsComputed', totals: writtenTotals(totals) };
}

/**
Writes a number for each option as a trace does, each as a decimal string (ADR 0014), such as each
option's total, or the ballots each receives in a transfer.
@param totals - The number for each option, by its identifier, in the order the trace is to list them.
@returns The same numbers, written, under each option's own identifier, `__proto__` included.
@example
```ts
writtenTotals(new Map([['alice', 3n], ['bob', 0n]])); // { alice: '3', bob: '0' }
```
*/
export function writtenTotals(
	totals: ReadonlyMap<OptionIdentifier, bigint>,
): ByOption<IntegerString> {
	const written = new Map<OptionIdentifier, IntegerString>();
	for (const [option, total] of totals) {
		written.set(option, String(total));
	}
	return Object.fromEntries(written);
}
