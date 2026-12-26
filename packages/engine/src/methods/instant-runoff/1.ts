// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TieBreakPlace, TraceEvent } from '@polledanswer/schemas/trace/1';

import type { RankedBallot } from '../../ballots.ts';
import { add, integer, multiply, type Integer } from '../../integer.ts';
import type { SpecVersion } from '../../method-count.ts';
import type { InstantRunoffRules } from '../../rules.ts';
import { byLotOrder, excludeLast } from '../../tie-breaks.ts';
import { totalsComputed, writtenTotals } from '../../totals.ts';

/**
Instant-runoff's spec version 1 (docs/methods/specs/instant-runoff/1.md), as the engine counts it:
ranked ballots, with `equalRankings` fixed at `false`, and no parameter added. It counts in rounds.
In each round, every ballot counts for the continuing option it ranks highest, and a ballot that
ranks none is exhausted. An option is elected when it's the only continuing option, or when twice
its total is greater than the continuing ballots, so the count needs no fractions. Otherwise the
option with the lowest total is excluded, which the spec version calls eliminating it, and its
ballots count for the continuing options they rank next. At its tie-break point Tie for last, the
earlier rounds, then the lot order, choose which option is excluded.
@example
```ts
import { count } from '@polledanswer/engine';
const { result } = count({ rules: { method: 'instant-runoff', specVersion: 1, parameters: { marked: { min: 1, max: 'all' } } }, options: ['alice', 'bob', 'carol'], ballots: [['alice'], ['bob', 'alice'], ['carol', 'bob'], ['carol']], lotOrder: ['bob', 'alice', 'carol'] });
const { elected } = result; // ['carol']
```
@since 0.1.0
*/
export const instantRunoff1: SpecVersion<InstantRunoffRules> = {
	ballotType: 'ranked',
	fixedParameters: { equalRankings: false },
	addedParameters: [],
	count({ options, ballots }) {
		// Each group of ballots that mean the same, placed before the first option it ranks.
		const unplaced = ballots.map(({ ballot, size }): Placed => {
			return {
				ranking: ballot,
				size,
				at: -1,
			};
		});
		return (lotOrder) => {
			// Where each continuing option stands, in the poll's order, which the trace follows.
			const continuing = new Map<OptionIdentifier, Standing>();
			for (const option of options) {
				continuing.set(option, { ballots: [], received: integer(0), total: integer(0) });
			}
			let exhausted = moveOn(unplaced, continuing);
			const events: TraceEvent[] = [];
			// Each earlier round's totals, which a tie for last looks back on.
			const earlier: ReadonlyMap<OptionIdentifier, Integer>[] = [];
			let excluded: Excluded | undefined;
			for (let round = 1; ; round += 1) {
				events.push({ type: 'RoundStarted', round });
				if (excluded?.ballots !== undefined && excluded.ballots.length > 0) {
					const newlyExhausted = moveOn(excluded.ballots, continuing);
					exhausted = add(exhausted, newlyExhausted);
					events.push({
						type: 'BallotsTransferred',
						from: excluded.option,
						received: writtenTotals(eachOf(continuing, ({ received }) => received)),
						exhausted: String(newlyExhausted),
					});
				}
				const totals = eachOf(continuing, ({ total }) => total);
				events.push({ ...totalsComputed(totals), exhaustedBallots: String(exhausted) });
				const elected = electedIn(totals);
				if (elected !== undefined) {
					events.push({ type: 'OptionElected', option: elected });
					return { events, elected: [elected] };
				}
				// A tie for last looks back on the earlier rounds, then to the lot order.
				const exclusion = excludeLast(lowestOf(totals), round, (tied) =>
					tieForLast(tied, earlier, lotOrder),
				);
				events.push(...exclusion.events);
				excluded = {
					option: exclusion.option,
					ballots: continuing.get(exclusion.option)?.ballots,
				};
				continuing.delete(exclusion.option);
				earlier.push(totals);
			}
		};
	},
};

// Ballots that mean the same, where the count has placed them: one of their rankings, how many
// there are, and the place in that ranking of the option they count for, or -1 before round 1.
interface Placed {
	readonly ranking: RankedBallot;
	readonly size: Integer;
	readonly at: number;
}

// Where a continuing option stands: the ballots that count for it, how many of them the last move
// brought it, and its total, which is how many they all are.
interface Standing {
	readonly ballots: Placed[];
	received: Integer;
	total: Integer;
}

// The option a round excluded, and the ballots that counted for it, which the next round transfers.
// The ballots are never `undefined`, since the option was continuing, but a Map can't say so.
interface Excluded {
	readonly option: OptionIdentifier;
	readonly ballots: readonly Placed[] | undefined;
}

// Moves ballots to the continuing option each ranks highest after its place, adding them to where
// that option stands, and gives how many are exhausted, since they rank none. Each option's total
// only gains what it receives, so that a round never adds up the ballots that stay where they are.
function moveOn(
	ballots: readonly Placed[],
	continuing: ReadonlyMap<OptionIdentifier, Standing>,
): Integer {
	for (const standing of continuing.values()) {
		standing.received = integer(0);
	}
	let exhausted = integer(0);
	for (const placed of ballots) {
		const next = nextPlace(placed, continuing);
		if (next === undefined) {
			exhausted = add(exhausted, placed.size);
		} else {
			const { standing, at } = next;
			standing.ballots.push({ ranking: placed.ranking, size: placed.size, at });
			standing.received = add(standing.received, placed.size);
		}
	}
	for (const standing of continuing.values()) {
		standing.total = add(standing.total, standing.received);
	}
	return exhausted;
}

// Where the continuing option that ballots rank highest after their place stands, with its place in
// their ranking, or `undefined` when they rank none, so that they're exhausted. An option excluded
// earlier is passed over. Each ballot is valid, so every entry is one of the poll's options, never a
// group, and only the end of the ranking isn't a string.
function nextPlace(
	{ ranking, at }: Placed,
	continuing: ReadonlyMap<OptionIdentifier, Standing>,
): { readonly standing: Standing; readonly at: number } | undefined {
	let place = at + 1;
	for (let entry = ranking[place]; typeof entry === 'string'; entry = ranking[place]) {
		const standing = continuing.get(entry);
		if (standing !== undefined) {
			return { standing, at: place };
		}
		place += 1;
	}
	return undefined;
}

// One number from where each continuing option stands, such as its total, in the poll's order. It's
// a map of its own, which later rounds don't change.
function eachOf(
	continuing: ReadonlyMap<OptionIdentifier, Standing>,
	numberOf: (standing: Standing) => Integer,
): ReadonlyMap<OptionIdentifier, Integer> {
	const numbers = new Map<OptionIdentifier, Integer>();
	for (const [option, standing] of continuing) {
		numbers.set(option, numberOf(standing));
	}
	return numbers;
}

// The sum of some whole numbers.
function sumOf(values: Iterable<Integer>): Integer {
	let sum = integer(0);
	for (const value of values) {
		sum = add(sum, value);
	}
	return sum;
}

// The option a round elects, if it elects one: the only continuing option, or the one whose total,
// doubled, is greater than the continuing ballots. Those are the ballots that count for a
// continuing option, so they're the sum of the totals.
function electedIn(totals: ReadonlyMap<OptionIdentifier, Integer>): OptionIdentifier | undefined {
	const continuingBallots = sumOf(totals.values());
	const two = integer(2);
	for (const [option, total] of totals) {
		if (totals.size === 1 || multiply(two, total) > continuingBallots) {
			return option;
		}
	}
	return undefined;
}

// Breaks a tie for last (docs/methods/specs/instant-runoff/1.md, "Tie for last"): the tied options,
// best first, ending with the one the count excludes, each with what settled its place.
function tieForLast(
	tied: ReadonlySet<OptionIdentifier>,
	earlier: readonly ReadonlyMap<OptionIdentifier, Integer>[],
	lotOrder: readonly OptionIdentifier[],
): TieBreakPlace[] {
	// Earlier rounds: the latest in which one tied option's total was lower than each other's.
	for (const totals of earlier.toReversed()) {
		const lowest = lowestOf(new Map([...totals].filter(([option]) => tied.has(option))));
		const [excluded] = lowest;
		if (excluded !== undefined && lowest.size === 1) {
			const others = byLotOrder(
				new Set([...tied].filter((option) => option !== excluded)),
				lotOrder,
			);
			// Of two tied options, settling the last place settles both.
			const settledBy = tied.size === 2 ? 'rules' : 'lotOrder';
			return [
				...others.map(({ option }): TieBreakPlace => ({ option, settledBy })),
				{ option: excluded, settledBy: 'rules' },
			];
		}
	}
	// The lot order: the latest tied option in it is excluded.
	return byLotOrder(tied, lotOrder);
}

// The options that share the lowest total.
function lowestOf(totals: ReadonlyMap<OptionIdentifier, Integer>): Set<OptionIdentifier> {
	let lowest: Integer | undefined;
	const options = new Set<OptionIdentifier>();
	for (const [option, total] of totals) {
		if (lowest === undefined || total < lowest) {
			lowest = total;
			options.clear();
		}
		if (total === lowest) {
			options.add(option);
		}
	}
	return options;
}
