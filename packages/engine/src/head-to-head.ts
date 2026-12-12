// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	ByOption,
	HeadToHeadCountsComputed,
	IntegerString,
	OptionIdentifier,
} from '@polledanswer/schemas/trace/1';

import { groupBallots, rankedKey, type RankedBallot } from './ballots.ts';
import { add, integer, type Integer } from './integer.ts';
import { writtenTotals } from './totals.ts';

/**
Each option's head-to-head count over each other option: by the first option's identifier, then by
the second's, how many ballots rank the first above the second. Every ordered pair of two different
options is there, in the poll's order.
@typeParam N - What each count is: an `Integer`, as a count works them out, or any `bigint`.
*/
export type HeadToHeadCounts<N extends bigint = Integer> = ReadonlyMap<
	OptionIdentifier,
	ReadonlyMap<OptionIdentifier, N>
>;

/**
A defeat: one option beating another, since its head-to-head count over the other is greater than
the other's over it.
@typeParam N - What each count is: an `Integer`, as a count works them out, or any `bigint`.
*/
export interface Defeat<N extends bigint = Integer> {
	/** The option that beats the other. */
	readonly winner: OptionIdentifier;
	/** The option beaten. */
	readonly loser: OptionIdentifier;
	/** The winner's head-to-head count over the loser. */
	readonly winnerCount: N;
	/** The loser's head-to-head count over the winner, which is smaller. */
	readonly loserCount: N;
}

/**
Counts each option's head-to-head count over each other option, as Schulze's, Ranked Pairs' and
Copeland's spec versions 1 each do first (docs/methods/specs/schulze/1.md, "Counting"). A ballot
ranks one option above another when it ranks the first higher than the second, or ranks the first
and leaves the second unranked. It ranks neither of two options in one group above the other, nor
either of two it leaves unranked. It handles each group of ballots that mean the same once.
@param options - The poll's options, each once, in the order the counts are to follow.
@param ballots - The poll's ranked ballots.
@returns Each option's head-to-head count over each other option, `0` included.
@throws A {@link RangeError} when a ballot ranks an option that isn't one of the poll's, or ranks one twice, rather than counting it some other way (ADR 0013).
@example
```ts
const counts = countHeadToHead(['alice', 'bob', 'carol'], [['alice'], [['bob', 'carol'], 'alice']]); // new Map([['alice', new Map([['bob', 1n], ['carol', 1n]])], ['bob', new Map([['alice', 1n], ['carol', 0n]])], ['carol', new Map([['alice', 1n], ['bob', 0n]])]])
```
*/
export function countHeadToHead(
	options: readonly OptionIdentifier[],
	ballots: readonly RankedBallot[],
): HeadToHeadCounts {
	const zero = integer(0);
	const counts = new Map(
		options.map((option): [OptionIdentifier, Map<OptionIdentifier, Integer>] => {
			const others = options.filter((other) => other !== option);
			return [option, new Map(others.map((other) => [other, zero]))];
		}),
	);
	for (const { ballot, size } of groupBallots(ballots, rankedKey)) {
		const placeOf = placesOf(ballot, counts);
		for (const [option, over] of counts) {
			const place = placeOf.get(option);
			if (place === undefined) {
				continue;
			}
			for (const [other, count] of over) {
				const otherPlace = placeOf.get(other);
				if (otherPlace === undefined || otherPlace > place) {
					over.set(other, add(count, size));
				}
			}
		}
	}
	return counts;
}

/**
The trace's `HeadToHeadCountsComputed` event for each option's head-to-head counts, each written as a
decimal string (ADR 0014).
@param counts - Each option's head-to-head count over each other option, in the order the event is
to list them. They're only written, so any `bigint`s do.
@returns The event, with each option under its own identifier, `__proto__` included.
@example
```ts
headToHeadCountsComputed(new Map([['alice', new Map([['bob', 2n]])], ['bob', new Map([['alice', 1n]])]])); // { type: 'HeadToHeadCountsComputed', headToHeadCounts: { alice: { bob: '2' }, bob: { alice: '1' } } }
```
*/
export function headToHeadCountsComputed(
	counts: HeadToHeadCounts<bigint>,
): HeadToHeadCountsComputed {
	const written = new Map<OptionIdentifier, ByOption<IntegerString>>();
	for (const [option, over] of counts) {
		written.set(option, writtenTotals(over));
	}
	return { type: 'HeadToHeadCountsComputed', headToHeadCounts: Object.fromEntries(written) };
}

/**
Finds every defeat: each two options of which one's head-to-head count over the other is greater
than the other's over it. Two options whose counts over each other are equal give none.
@typeParam N - What each count is, which each defeat's counts are too.
@param counts - Each option's head-to-head count over each other option.
@returns Each defeat once, by its winner in the counts' order, then by its loser in the winner's.
@example
```ts
defeatsIn(new Map([['alice', new Map([['bob', 2n], ['carol', 1n]])], ['bob', new Map([['alice', 1n], ['carol', 0n]])], ['carol', new Map([['alice', 1n], ['bob', 3n]])]])); // [{ winner: 'alice', loser: 'bob', winnerCount: 2n, loserCount: 1n }, { winner: 'carol', loser: 'bob', winnerCount: 3n, loserCount: 0n }]
```
*/
export function defeatsIn<N extends bigint>(counts: HeadToHeadCounts<N>): Defeat<N>[] {
	const defeats: Defeat<N>[] = [];
	for (const [winner, over] of counts) {
		for (const [loser, winnerCount] of over) {
			const loserCount = counts.get(loser)?.get(winner);
			if (loserCount !== undefined && winnerCount > loserCount) {
				defeats.push({ winner, loser, winnerCount, loserCount });
			}
		}
	}
	return defeats;
}

// Each option a ballot ranks, with its place in the ranking, from 0, where options in one group share
// a place. Refuses an option that isn't the poll's, or one ranked twice, before the count reads any
// of the ballot (ADR 0013).
function placesOf(
	ranking: RankedBallot,
	pollOptions: ReadonlyMap<OptionIdentifier, unknown>,
): Map<OptionIdentifier, number> {
	const placeOf = new Map<OptionIdentifier, number>();
	for (const [place, entry] of ranking.entries()) {
		const ranked = typeof entry === 'string' ? [entry] : entry;
		for (const option of ranked) {
			if (!pollOptions.has(option)) {
				throw new RangeError(
					`A ballot ranks ${JSON.stringify(option)}, which isn't one of the poll's options.`,
				);
			}
			if (placeOf.has(option)) {
				throw new RangeError(`A ballot ranks ${JSON.stringify(option)} twice.`);
			}
			placeOf.set(option, place);
		}
	}
	return placeOf;
}
