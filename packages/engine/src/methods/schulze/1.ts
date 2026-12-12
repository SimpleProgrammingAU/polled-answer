// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	ByOption,
	OptionIdentifier,
	Strength,
	StrengthsComputed,
} from '@polledanswer/schemas/trace/1';

import {
	countHeadToHead,
	defeatsIn,
	headToHeadCountsComputed,
	type Defeat,
	type HeadToHeadCounts,
} from '../../head-to-head.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { CountInput, SchulzeRules } from '../../rules.ts';
import { electFirst } from '../../tie-breaks.ts';

/**
Counts a poll under Schulze's spec version 1 (docs/methods/specs/schulze/1.md). From each option's
head-to-head count over each other, one option beats another when its count over the other is
greater, which is a defeat of the other. One defeat is stronger than another when its winner's count
is greater, or, when those are equal, when its loser's count is smaller. An option's strength over
another is that of its strongest path of defeats to it, a path being as strong as its weakest
defeat, or nothing when it has none. Each option whose strength over every other is at least as
strong as that one's over it is a potential winner. Every count only compares whole numbers of
ballots, so it needs no fractions. At its tie-break point Tie for first, the lot order alone breaks
a tie between two or more potential winners.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the option it elects.
@throws A {@link RangeError} when a ballot ranks an option that isn't one of the poll's, or ranks one twice, rather than counting it some other way (ADR 0013), when the poll has no options, or when the lot order leaves out a potential winner.
@example
```ts
const { elected } = countSchulze({ rules: { method: 'schulze', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, equalRankings: false } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['bob', 'carol'], ['carol', 'alice'], ['alice']], lotOrder: ['bob', 'alice', 'carol'] }); // ['alice']
```
*/
export function countSchulze({
	options,
	ballots,
	lotOrder,
}: CountInput<SchulzeRules>): MethodCount {
	const counts = countHeadToHead(options, ballots);
	const strengths = strengthsOf(counts);
	const potential = new Set<OptionIdentifier>();
	for (const [option, over] of counts) {
		if (isPotentialWinner(option, over.keys(), strengths)) {
			potential.add(option);
		}
	}
	const { events, elected } = electFirst(potential, lotOrder);
	return {
		events: [headToHeadCountsComputed(counts), strengthsComputed(counts, strengths), ...events],
		elected,
	};
}

/** Schulze's spec version 1, as the engine counts it: ranked ballots, with no parameter fixed or added. */
export const schulze1: SpecVersion<SchulzeRules> = {
	ballotType: 'ranked',
	fixedParameters: {},
	addedParameters: [],
	count: countSchulze,
};

// Each option's strength over each other option to which it has a path of defeats: the weakest
// defeat on its strongest path. An option with no path to another, whose strength over it is
// nothing, has no entry for it.
type Strengths = ReadonlyMap<OptionIdentifier, ReadonlyMap<OptionIdentifier, Defeat>>;

// Each option's strength over each other option, by the strongest paths of defeats, as the
// Floyd–Warshall algorithm finds widest paths: first each defeat alone, then, letting each option in
// turn be a step on the way, each path from one option through it to another, kept wherever it's
// stronger than the strongest path so far. A path back to where it started is no strength.
function strengthsOf(counts: HeadToHeadCounts): Strengths {
	const strengths = new Map<OptionIdentifier, Map<OptionIdentifier, Defeat>>();
	for (const option of counts.keys()) {
		strengths.set(option, new Map());
	}
	for (const defeat of defeatsIn(counts)) {
		strengths.get(defeat.winner)?.set(defeat.loser, defeat);
	}
	// `via` is the step on the way, and `viaOver` its strengths over the options it has paths to. Each
	// `from` option's `fromOver` gains a path through it to each of those, where that's stronger.
	for (const [via, viaOver] of strengths) {
		for (const [from, fromOver] of strengths) {
			const toVia = fromOver.get(via);
			if (toVia === undefined) {
				continue;
			}
			for (const [to, onward] of viaOver) {
				const path = isStronger(toVia, onward) ? onward : toVia;
				if (to !== from && isStronger(path, fromOver.get(to))) {
					fromOver.set(to, path);
				}
			}
		}
	}
	return strengths;
}

// Whether one strength is stronger than another: a defeat whose winner's count is greater, or, when
// those are equal, whose loser's count is smaller. Nothing, `undefined`, is weaker than any defeat,
// and as strong as nothing.
function isStronger(strength: Defeat | undefined, other: Defeat | undefined): boolean {
	return (
		strength !== undefined &&
		(other === undefined ||
			strength.winnerCount > other.winnerCount ||
			(strength.winnerCount === other.winnerCount && strength.loserCount < other.loserCount))
	);
}

// Whether an option is a potential winner: its strength over each other option is at least as strong
// as that option's strength over it.
function isPotentialWinner(
	option: OptionIdentifier,
	others: Iterable<OptionIdentifier>,
	strengths: Strengths,
): boolean {
	for (const other of others) {
		const over = strengths.get(option)?.get(other);
		if (isStronger(strengths.get(other)?.get(option), over)) {
			return false;
		}
	}
	return true;
}

// The trace's `StrengthsComputed` event: for every ordered pair of two different options, in the
// order of the head-to-head counts, the first's strength over the second, written as its weakest
// defeat's two counts, each a decimal string (ADR 0014), or `null` for nothing.
function strengthsComputed(counts: HeadToHeadCounts, strengths: Strengths): StrengthsComputed {
	const written = new Map<OptionIdentifier, ByOption<Strength | null>>();
	for (const [option, over] of counts) {
		const row = new Map<OptionIdentifier, Strength | null>();
		for (const other of over.keys()) {
			row.set(other, writtenStrength(strengths.get(option)?.get(other)));
		}
		written.set(option, Object.fromEntries(row));
	}
	return { type: 'StrengthsComputed', strengths: Object.fromEntries(written) };
}

// A strength as the trace writes it.
function writtenStrength(strength: Defeat | undefined): Strength | null {
	if (strength === undefined) {
		// eslint-disable-next-line unicorn/no-null -- Trace schema v1 writes a strength that's nothing as null.
		return null;
	}
	return { winnerCount: String(strength.winnerCount), loserCount: String(strength.loserCount) };
}
