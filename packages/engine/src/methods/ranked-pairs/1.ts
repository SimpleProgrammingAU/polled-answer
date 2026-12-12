// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	DefeatKept,
	DefeatSetAside,
	OptionIdentifier,
	TraceEvent,
} from '@polledanswer/schemas/trace/1';

import {
	countHeadToHead,
	defeatsIn,
	headToHeadCountsComputed,
	type Defeat,
} from '../../head-to-head.ts';
import { subtract, type Integer } from '../../integer.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { CountInput, RankedPairsRules } from '../../rules.ts';
import { byLotOrder, electFirst } from '../../tie-breaks.ts';

/**
Counts a poll under Ranked Pairs' spec version 1 (docs/methods/specs/ranked-pairs/1.md). From each
option's head-to-head count over each other, one option beats another when its count over the other
is greater, which is a defeat of the other, and the defeat's margin is the first count less the
second. The defeats are taken from the largest margin to the smallest, and each is kept unless it
closes a cycle with the defeats kept before it, when it's set aside. Equally strong defeats, those
with the same margin, are taken together: those that close a cycle with the defeats kept before them
are set aside, and the rest are all kept unless, all kept, some would close a cycle. Then, at the
tie-break point Equally strong defeats, the lot order puts their options in order, which orders the
defeats. The option that no kept defeat beats is elected. Every count only subtracts and compares
whole numbers of ballots, so it needs no fractions. At its tie-break point Tie for first, the lot
order alone breaks a tie between two or more options that no kept defeat beats.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot ranks an option that isn't one of the poll's, or ranks one twice, rather than counting it some other way (ADR 0013), when the poll has no options, or when the lot order leaves out an option that ties.
@example
```ts
const { elected } = countRankedPairs({ rules: { method: 'ranked-pairs', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, equalRankings: false } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['bob', 'carol'], ['carol', 'alice'], ['alice']], lotOrder: ['bob', 'alice', 'carol'] }); // ['alice']
```
*/
export function countRankedPairs({
	options,
	ballots,
	lotOrder,
}: CountInput<RankedPairsRules>): MethodCount {
	const counts = countHeadToHead(options, ballots);
	const kept: Kept = {
		chains: new Map(options.map((option) => [option, new Set<OptionIdentifier>()])),
		beaten: new Set(),
	};
	const events: TraceEvent[] = [headToHeadCountsComputed(counts)];
	const groups = byMargin(defeatsIn(counts));
	for (const [margin, defeats] of groups) {
		events.push(...takeEquallyStrong(margin, defeats, kept, lotOrder));
	}
	const unbeaten = new Set(options.filter((option) => !kept.beaten.has(option)));
	const electing = electFirst(unbeaten, lotOrder);
	return { events: [...events, ...electing.events], elected: electing.elected };
}

/** Ranked Pairs' spec version 1, as the engine counts it: ranked ballots, with no parameter fixed or added. */
export const rankedPairs1: SpecVersion<RankedPairsRules> = {
	ballotType: 'ranked',
	fixedParameters: {},
	addedParameters: [],
	count: countRankedPairs,
};

// The defeats kept so far: the options each option leads to through a chain of them, each defeat's
// loser being the next one's winner, and the options they beat.
interface Kept {
	readonly chains: Map<OptionIdentifier, Set<OptionIdentifier>>;
	readonly beaten: Set<OptionIdentifier>;
}

// The defeats, grouped by their margins, from the largest margin to the smallest, each group in the
// order the defeats came in.
function byMargin(defeats: readonly Defeat[]): [Integer, Defeat[]][] {
	const groups = new Map<Integer, Defeat[]>();
	for (const defeat of defeats) {
		const margin = subtract(defeat.winnerCount, defeat.loserCount);
		const group = groups.get(margin);
		if (group === undefined) {
			groups.set(margin, [defeat]);
		} else {
			group.push(defeat);
		}
	}
	return [...groups].toSorted(([a], [b]) => byLargest(a, b));
}

// Takes equally strong defeats, as step 3 of Counting says, and gives their events in the order trace
// schema v1 fixes: first each that closes a cycle with the defeats kept before them, which is set
// aside, then the rest, either all kept, or in the order their tie-break point gives them, after its
// `TieBroken`. Where the spec version leaves the order open, the defeats go by their options.
function takeEquallyStrong(
	margin: Integer,
	defeats: readonly Defeat[],
	kept: Kept,
	lotOrder: readonly OptionIdentifier[],
): TraceEvent[] {
	const events: TraceEvent[] = [];
	const rest: Defeat[] = [];
	for (const defeat of defeats.toSorted(byOptions)) {
		if (isClosingCycle(defeat, kept)) {
			events.push(defeatEvent('DefeatSetAside', defeat, margin));
		} else {
			rest.push(defeat);
		}
	}
	if (!isAnyClosingCycle(rest, kept)) {
		for (const defeat of rest) {
			keep(defeat, kept);
			events.push(defeatEvent('DefeatKept', defeat, margin));
		}
		return events;
	}
	// The tie-break point Equally strong defeats: the lot order puts the options that win or lose
	// any of the rest in order, and the defeats follow it, one at a time.
	const order = byLotOrder(
		new Set(rest.flatMap(({ winner, loser }) => [winner, loser])),
		lotOrder,
	);
	events.push({
		type: 'TieBroken',
		tieBreakPoint: 'equally-strong-defeats',
		margin: String(margin),
		choosing: order.length,
		order,
	});
	const tiedOrder = order.map(({ option }) => option);
	const ordered = rest.toSorted((a, b) => byPlaces(a, b, tiedOrder));
	for (const defeat of ordered) {
		if (isClosingCycle(defeat, kept)) {
			events.push(defeatEvent('DefeatSetAside', defeat, margin));
		} else {
			keep(defeat, kept);
			events.push(defeatEvent('DefeatKept', defeat, margin));
		}
	}
	return events;
}

// Whether a defeat closes a cycle: the kept defeats include a chain from its loser to its winner.
function isClosingCycle({ winner, loser }: Defeat, kept: Kept): boolean {
	return kept.chains.get(loser)?.has(winner) === true;
}

// Whether, with all of some defeats kept as well as those kept already, any of them would close a
// cycle, which keeping them on a copy of the kept defeats shows.
function isAnyClosingCycle(defeats: readonly Defeat[], kept: Kept): boolean {
	const trial: Kept = {
		chains: new Map([...kept.chains].map(([option, leadsTo]) => [option, new Set(leadsTo)])),
		beaten: new Set(kept.beaten),
	};
	for (const defeat of defeats) {
		keep(defeat, trial);
	}
	return defeats.some((defeat) => isClosingCycle(defeat, trial));
}

// Keeps a defeat: each option that leads to its winner, and its winner, now also leads to its loser
// and to each option its loser leads to.
function keep({ winner, loser }: Defeat, kept: Kept): void {
	const reached = new Set(kept.chains.get(loser));
	reached.add(loser);
	for (const [option, leadsTo] of kept.chains) {
		if (option === winner || leadsTo.has(winner)) {
			for (const each of reached) {
				leadsTo.add(each);
			}
		}
	}
	kept.beaten.add(loser);
}

// A defeat's event, once the count has kept it or set it aside.
function defeatEvent(
	type: (DefeatKept | DefeatSetAside)['type'],
	{ winner, loser }: Defeat,
	margin: Integer,
): DefeatKept | DefeatSetAside {
	return { type, winner, loser, margin: String(margin) };
}

// Orders margins from the largest to the smallest. Each group's margin is a key of its own, so no two
// are equal.
function byLargest(a: Integer, b: Integer): number {
	return a > b ? -1 : 1;
}

// Orders defeats by their winners' identifiers, then by their losers', as trace schema v1 orders
// them wherever the spec version leaves their order open.
function byOptions(a: Defeat, b: Defeat): number {
	return byUtf8(a.winner, b.winner) || byUtf8(a.loser, b.loser);
}

// Orders defeats as the tie-break point Equally strong defeats does: each defeat's two options are
// taken in the order it gave them, and defeats go by their earlier options, then by their later.
function byPlaces(a: Defeat, b: Defeat, tiedOrder: readonly OptionIdentifier[]): number {
	const [aEarlier, aLater] = defeatPlaces(a, tiedOrder);
	const [bEarlier, bLater] = defeatPlaces(b, tiedOrder);
	return aEarlier - bEarlier || aLater - bLater;
}

// A defeat's two options' places in an order of options, the earlier first, whichever of them won.
function defeatPlaces(
	{ winner, loser }: Defeat,
	tiedOrder: readonly OptionIdentifier[],
): readonly [number, number] {
	const places = [tiedOrder.indexOf(winner), tiedOrder.indexOf(loser)];
	return [Math.min(...places), Math.max(...places)];
}

// Orders two identifiers by their UTF-8 bytes, which is the order of their code points: the first
// code point where they differ decides, and an identifier that's the start of a longer one comes
// first. Iterating a string steps through its code points, each a string of one UTF-16 code unit or,
// beyond U+FFFF, two, which comes after every code point of one. Two code points of the same length
// compare as their code units do. JavaScript's own comparison of strings goes by code units, and so
// puts a code point beyond U+FFFF, whose first unit is below U+E000, before those from U+E000 to
// U+FFFF. A lone surrogate, which no valid UTF-8 holds, is a code point of its own, as WTF-8 writes
// it.
function byUtf8(a: string, b: string): number {
	const left = codePointsOf(a);
	const right = codePointsOf(b);
	for (const [at, point] of left.entries()) {
		const other = right[at];
		if (other === undefined) {
			return 1;
		}
		if (point.length !== other.length) {
			return point.length - other.length;
		}
		if (point !== other) {
			return point < other ? -1 : 1;
		}
	}
	return left.length - right.length;
}

// An identifier's code points, in order, each a string.
function codePointsOf(identifier: string): string[] {
	// eslint-disable-next-line @typescript-eslint/no-misused-spread -- UTF-8 order compares code points, which spreading a string gives, not the characters a reader sees.
	return [...identifier];
}
