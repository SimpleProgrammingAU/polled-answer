// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	ByOption,
	HeadToHeadCountsComputed,
	IntegerString,
	OptionIdentifier,
} from '@polledanswer/schemas/trace/1';

import type { IdenticalBallots, RankedBallot } from './ballots.ts';
import { add, integer, subtract, type Integer } from './integer.ts';
import { writtenTotals } from './totals.ts';

/**
Each option's head-to-head count over each other option: by the first option's identifier, then by
the second's, how many ballots rank the first above the second. Every ordered pair of two different
options is there, in the poll's order.
@typeParam N - What each count is: an `Integer`, as a count works them out, or any `bigint`.
@since 0.1.0
*/
export type HeadToHeadCounts<N extends bigint = Integer> = ReadonlyMap<
	OptionIdentifier,
	ReadonlyMap<OptionIdentifier, N>
>;

/**
A defeat: one option beating another, since its head-to-head count over the other is greater than
the other's over it.
@typeParam N - What each count is: an `Integer`, as a count works them out, or any `bigint`.
@since 0.1.0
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
either of two it leaves unranked. It handles each group of ballots that mean the same once, and looks
only at the options they rank, so a poll of many options that each ballot ranks few of stays quick.
It takes the ballots as valid, and doesn't check them again.
@param options - The poll's options, each once, in the order the counts are to follow.
@param ballots - The poll's ranked ballots, each valid, in groups that each mean the same.
@returns Each option's head-to-head count over each other option, `0` included.
@example
```ts
const counts = countHeadToHead(['alice', 'bob', 'carol'], [{ ballot: ['alice'], size: 2n }, { ballot: [['bob', 'carol'], 'alice'], size: 1n }]); // new Map([['alice', new Map([['bob', 2n], ['carol', 2n]])], ['bob', new Map([['alice', 1n], ['carol', 0n]])], ['carol', new Map([['alice', 1n], ['bob', 0n]])]])
```
@since 0.1.0
*/
export function countHeadToHead(
	options: readonly OptionIdentifier[],
	ballots: readonly IdenticalBallots<RankedBallot, bigint>[],
): HeadToHeadCounts {
	const standings = new Map<OptionIdentifier, Standing>();
	for (const { ballot, size } of ballots) {
		const ballotCount = integer(size);
		const higher: Standing[] = [];
		for (const entry of ballot) {
			const place = typeof entry === 'string' ? [entry] : entry;
			const equal: Standing[] = [];
			for (const option of place) {
				const standing = standingOf(option, standings);
				standing.ranked = add(standing.ranked, ballotCount);
				addTo(standing.below, higher, ballotCount);
				addTo(standing.equal, equal, ballotCount);
				equal.push(standing);
			}
			// A loop, not a spread, which could pass more arguments than a call takes.
			for (const standing of equal) {
				higher.push(standing);
			}
		}
	}
	return new Map(
		options.map((option): [OptionIdentifier, ReadonlyMap<OptionIdentifier, Integer>] => {
			const others = options.filter((other) => other !== option);
			const standing = standings.get(option);
			return [
				option,
				new Map(others.map((other) => [other, countOver(standing, standings.get(other))])),
			];
		}),
	);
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
@since 0.1.0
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
@since 0.1.0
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

// How an option that some ballot ranks stands against each other one. It holds how many ballots rank
// it and, at each other option's index, how many rank it below that option, and how many rank the two
// equally. A ballot that ranks two options equally is in the list of only one of them.
interface Standing {
	readonly index: number;
	ranked: Integer;
	readonly below: Integer[];
	readonly equal: Integer[];
}

// Where an option stands. One that no ballot has ranked yet is added, with the next index.
function standingOf(
	option: OptionIdentifier,
	standings: Map<OptionIdentifier, Standing>,
): Standing {
	const known = standings.get(option);
	if (known !== undefined) {
		return known;
	}
	const standing: Standing = {
		index: standings.size,
		ranked: integer(0),
		below: [],
		equal: [],
	};
	standings.set(option, standing);
	return standing;
}

// Adds a number of ballots to one of an option's lists, at each of some other options' indexes.
function addTo(counts: Integer[], others: readonly Standing[], ballotCount: Integer): void {
	for (const { index } of others) {
		counts[index] = add(counts[index] ?? integer(0), ballotCount);
	}
}

// An option's head-to-head count over another: the ballots that rank it, less those that rank it
// below the other or the two equally. The rest rank it higher, or leave the other unranked. An option
// that no ballot ranks has no standing.
function countOver(option: Standing | undefined, other: Standing | undefined): Integer {
	if (option === undefined) {
		return integer(0);
	}
	if (other === undefined) {
		return option.ranked;
	}
	let count = option.ranked;
	const notOver = [
		option.below[other.index],
		option.equal[other.index],
		other.equal[option.index],
	];
	for (const ballotCount of notOver) {
		if (ballotCount !== undefined) {
			count = subtract(count, ballotCount);
		}
	}
	return count;
}
