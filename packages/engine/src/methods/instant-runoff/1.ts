// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TieBreakPlace, TraceEvent } from '@polledanswer/schemas/trace/1';

import { groupBallots, rankedKey, type RankedBallot } from '../../ballots.ts';
import { add, integer, multiply, type Integer } from '../../integer.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { CountInput, InstantRunoffRules } from '../../rules.ts';
import { byLotOrder } from '../../tie-breaks.ts';
import { totalsComputed, writtenTotals } from '../../totals.ts';

/**
Counts a poll under Instant-runoff's spec version 1 (docs/methods/specs/instant-runoff/1.md), in
rounds. In each round, every ballot counts for the continuing option it ranks highest, and a ballot
that ranks none is exhausted. An option is elected when it's the only continuing option, or when
twice its total is greater than the continuing ballots, so the count needs no fractions. Otherwise
the option with the lowest total is excluded, which the spec version calls eliminating it, and its
ballots count for the continuing options they rank next. At its tie-break point Tie for last, the
earlier rounds, then the lot order, choose which option is excluded.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot ranks options equally or ranks an option that isn't one of the poll's, anywhere in its ranking, rather than counting it some other way (ADR 0013), when the poll has no options, or when the lot order leaves out an option that ties for last.
@example
```ts
const { elected } = countInstantRunoff({ rules: { method: 'instant-runoff', specVersion: 1, parameters: { marked: { min: 1, max: 'all' } } }, options: ['alice', 'bob', 'carol'], ballots: [['alice'], ['bob', 'alice'], ['carol', 'bob'], ['carol']], lotOrder: ['bob', 'alice', 'carol'] }); // ['carol']
```
*/
export function countInstantRunoff({
	options,
	ballots,
	lotOrder,
}: CountInput<InstantRunoffRules>): MethodCount {
	const pollOptions = new Set(options);
	// The ballots that count for each continuing option, in the poll's order, which the trace follows.
	const countingFor = new Map(
		options.map((option): [OptionIdentifier, Placed[]] => [option, []]),
	);
	// Each group of ballots that mean the same, placed before the first option it ranks.
	const unplaced: Placed[] = [];
	for (const { ballot, size } of groupBallots(ballots, rankedKey)) {
		checkRanking(ballot, pollOptions);
		unplaced.push({ ranking: ballot, size, at: -1 });
	}
	let { exhausted } = moveOn(unplaced, countingFor);
	const events: TraceEvent[] = [];
	// Each earlier round's totals, which a tie for last looks back on.
	const earlier: ReadonlyMap<OptionIdentifier, Integer>[] = [];
	let excluded: Excluded | undefined;
	for (let round = 1; ; round += 1) {
		events.push({ type: 'RoundStarted', round });
		if (excluded?.ballots !== undefined && excluded.ballots.length > 0) {
			const moved = moveOn(excluded.ballots, countingFor);
			exhausted = add(exhausted, moved.exhausted);
			events.push({
				type: 'BallotsTransferred',
				from: excluded.option,
				received: writtenTotals(moved.received),
				exhausted: String(moved.exhausted),
			});
		}
		const totals = totalsOf(countingFor);
		events.push({ ...totalsComputed(totals), exhaustedBallots: String(exhausted) });
		const elected = electedIn(totals);
		if (elected !== undefined) {
			events.push({ type: 'OptionElected', option: elected });
			return { events, elected: [elected] };
		}
		const exclusion = excludedIn(round, totals, earlier, lotOrder);
		events.push(...exclusion.events);
		excluded = { option: exclusion.option, ballots: countingFor.get(exclusion.option) };
		countingFor.delete(exclusion.option);
		earlier.push(totals);
	}
}

/** Instant-runoff's spec version 1, as the engine counts it: ranked ballots, with `equalRankings` fixed at `false`, and no parameter added. */
export const instantRunoff1: SpecVersion<InstantRunoffRules> = {
	ballotType: 'ranked',
	fixedParameters: { equalRankings: false },
	addedParameters: [],
	count: countInstantRunoff,
};

// Ballots that mean the same, where the count has placed them: one of their rankings, how many
// there are, and the place in that ranking of the option they count for, or -1 before round 1.
interface Placed {
	readonly ranking: RankedBallot;
	readonly size: Integer;
	readonly at: number;
}

// The option a round excluded, and the ballots that counted for it, which the next round transfers.
// The ballots are never `undefined`, since the option was continuing, but a Map can't say so.
interface Excluded {
	readonly option: OptionIdentifier;
	readonly ballots: readonly Placed[] | undefined;
}

// What a move of ballots to the options they rank next gives: how many of them each continuing
// option receives, `0` included, in the poll's order, and how many are exhausted.
interface Moved {
	readonly received: ReadonlyMap<OptionIdentifier, Integer>;
	readonly exhausted: Integer;
}

// Refuses a ranking that ranks options equally or ranks an option that isn't one of the poll's,
// wherever in the ranking it does, before the count reads any of it, so that the count fails
// rather than counting it some other way (ADR 0013).
function checkRanking(ranking: RankedBallot, pollOptions: ReadonlySet<OptionIdentifier>): void {
	for (const entry of ranking) {
		if (typeof entry !== 'string') {
			throw new RangeError(
				"A ballot ranks options equally, which Instant-runoff's spec version 1 doesn't allow.",
			);
		}
		if (!pollOptions.has(entry)) {
			throw new RangeError(
				`A ballot ranks ${JSON.stringify(entry)}, which isn't one of the poll's options.`,
			);
		}
	}
}

// Moves ballots to the continuing option each ranks highest after its place, adding them to the
// ballots that count for it, or counts them as exhausted when they rank none.
function moveOn(ballots: readonly Placed[], countingFor: Map<OptionIdentifier, Placed[]>): Moved {
	const arrived = new Map(
		[...countingFor.keys()].map((option): [OptionIdentifier, Placed[]] => [option, []]),
	);
	let exhausted = integer(0);
	for (const placed of ballots) {
		const next = nextPlace(placed, countingFor);
		if (next === undefined) {
			exhausted = add(exhausted, placed.size);
		} else {
			const moved: Placed = { ranking: placed.ranking, size: placed.size, at: next.at };
			// Each is there, since `nextPlace` gives only a continuing option.
			countingFor.get(next.option)?.push(moved);
			arrived.get(next.option)?.push(moved);
		}
	}
	return { received: totalsOf(arrived), exhausted };
}

// The continuing option that ballots rank highest after their place, with its place in their
// ranking, or `undefined` when they rank none, so that they're exhausted. An option excluded
// earlier is passed over. `checkRanking` has made sure that every entry is one of the poll's
// options, never a group.
function nextPlace(
	{ ranking, at }: Placed,
	countingFor: ReadonlyMap<OptionIdentifier, unknown>,
): { readonly option: OptionIdentifier; readonly at: number } | undefined {
	for (let place = at + 1; place < ranking.length; place += 1) {
		const entry = ranking[place];
		if (typeof entry === 'string' && countingFor.has(entry)) {
			return { option: entry, at: place };
		}
	}
	return undefined;
}

// How many ballots each option has, in the order the map gives the options.
function totalsOf(
	placedFor: ReadonlyMap<OptionIdentifier, readonly Placed[]>,
): Map<OptionIdentifier, Integer> {
	const totals = new Map<OptionIdentifier, Integer>();
	for (const [option, placed] of placedFor) {
		totals.set(option, sumOf(placed.map(({ size }) => size)));
	}
	return totals;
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

// The option a round excludes, the one with the lowest total, and the events that exclude it: a
// `TieBroken` when two or more share that total, then the `OptionExcluded`.
function excludedIn(
	round: number,
	totals: ReadonlyMap<OptionIdentifier, Integer>,
	earlier: readonly ReadonlyMap<OptionIdentifier, Integer>[],
	lotOrder: readonly OptionIdentifier[],
): { readonly option: OptionIdentifier; readonly events: readonly TraceEvent[] } {
	const tied = lowestOf(totals);
	// When two or more options share the lowest total, Tie for last puts them in order, ending with
	// the one it excludes. An option alone at the lowest total is excluded with no tie-break.
	const order = tied.size > 1 ? tieForLast(tied, earlier, lotOrder) : [];
	const [alone] = tied;
	const option = order.at(-1)?.option ?? alone;
	if (option === undefined) {
		throw new RangeError('A count needs at least one option to elect.');
	}
	const tieBroken: TraceEvent[] =
		order.length > 0
			? [{ type: 'TieBroken', tieBreakPoint: 'tie-for-last', round, choosing: 1, order }]
			: [];
	return { option, events: [...tieBroken, { type: 'OptionExcluded', option }] };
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
