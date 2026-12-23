// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each cross-check compares (docs/methods/cross-checks.md, "Spec versions"): the engine's count of a poll against an independent implementation's, allowing only for the differences in their rules that the page writes down.

import type {
	BallotsTransferred,
	OptionIdentifier,
	TieBroken,
} from '@polledanswer/schemas/trace/1';

import { eventsOf } from '../../golden/lib/counts.ts';
import { senateRounds, type SenateRound } from '../../golden/lib/senate.ts';
import type { AustralianSenateStvRules, Count, CountInput } from '../../src/count.ts';
import type { ConcreteStvCount, ConcreteStvTranscript } from './concrete-stv.ts';
import type { PrefVotingKey } from './implementations.ts';
import type { PrefVotingResult } from './pref-voting.ts';

/**
How fully a poll was compared: `full` when every number and the result were, `weaker` when the
result was compared only as one the implementation could give, since their rules for a tie differ,
and `none` when the result wasn't compared at all.
*/
export type Check = 'full' | 'weaker' | 'none';

/** A cross-check of one poll: how fully it was compared, and each difference found. */
export interface Comparison {
	/** How fully the poll was compared. */
	readonly check: Check;
	/** A message for each difference, or none. */
	readonly differences: readonly string[];
}

/** Compares the engine's count of a poll with pref_voting's. */
export type PrefVotingComparison = (counted: Count, result: PrefVotingResult) => Comparison;

/**
How the engine's count of a poll is compared with pref_voting's, under each spec version
cross-checked against it. A spec version the engine starts counting doesn't type-check until it has
a comparison here, or in ConcreteSTV's.
*/
export const prefVotingComparisons: Readonly<Record<PrefVotingKey, PrefVotingComparison>> = {
	'plurality/1': totalsAndWinners,
	'approval/1': totalsAndWinners,
	'score/1': totalsAndWinners,
	'instant-runoff/1': instantRunoff,
	'borda/1': totalsAndWinners,
	'schulze/1': (counted, result) => {
		return compared('full', [
			...headToHeadDifferences(counted, result),
			...setDifferences('the potential winners', tiedForFirst(counted), winnersOf(result)),
		]);
	},
	'ranked-pairs/1': rankedPairs,
	'copeland/1': (counted, result) => {
		return compared('full', [
			...headToHeadDifferences(counted, result),
			...totalsDifferences(counted, result),
			...setDifferences(
				'the options tied for first',
				tiedForFirst(counted),
				winnersOf(result),
			),
		]);
	},
};

/**
The options a count ties for first: the options of its tie-break at `tie-for-first`, when it has
one, and otherwise the option it elects.
@param counted - The engine's count of a poll that elects one option.
@returns The options tied for first, or the one option elected.
*/
export function tiedForFirst(counted: Count): OptionIdentifier[] {
	const tie = eventsOf(counted, 'TieBroken').find(
		({ tieBreakPoint }) => tieBreakPoint === 'tie-for-first',
	);
	return tie === undefined ? [...counted.result.elected] : tie.order.map(({ option }) => option);
}

// Each option's total, and the options tied for first, which pref_voting gives as its winners.
function totalsAndWinners(counted: Count, result: PrefVotingResult): Comparison {
	return compared('full', [
		...totalsDifferences(counted, result),
		...setDifferences('the options tied for first', tiedForFirst(counted), winnersOf(result)),
	]);
}

// Instant-runoff: pref_voting breaks a tie for last only by its tie-breaker, which is given the lot
// order, so a count whose tie for last an earlier round broke is checked against every option
// pref_voting elects under some order of elimination.
function instantRunoff(counted: Count, result: PrefVotingResult): Comparison {
	const [elected] = counted.result.elected;
	const isByEarlierRound = eventsOf(counted, 'TieBroken').some(
		(tie) => tie.tieBreakPoint === 'tie-for-last' && isSettledByRules(tie),
	);
	return isByEarlierRound
		? compared('weaker', memberDifferences(elected, result.everyWinner ?? []))
		: compared(
				'full',
				setDifferences(
					'the option elected',
					[...counted.result.elected],
					winnersOf(result),
				),
			);
}

// Ranked Pairs: pref_voting gives each option elected under some order of equally strong defeats.
// Without a tie-break among equally strong defeats, those are the options tied for first, and with
// one, the option elected is one of them. When it declines to count a poll, only the head-to-head
// counts are compared.
function rankedPairs(counted: Count, result: PrefVotingResult): Comparison {
	const headToHead = headToHeadDifferences(counted, result);
	if (result.winners === undefined) {
		return compared('none', headToHead);
	}
	const isOrdered = eventsOf(counted, 'TieBroken').some(
		({ tieBreakPoint }) => tieBreakPoint === 'equally-strong-defeats',
	);
	if (isOrdered) {
		return compared('weaker', [
			...headToHead,
			...memberDifferences(counted.result.elected[0], result.winners),
		]);
	}
	return compared('full', [
		...headToHead,
		...setDifferences('the options tied for first', tiedForFirst(counted), result.winners),
	]);
}

// Whether a tie-break's rules, rather than the lot order alone, settled the place of the option it
// chose, which comes last.
function isSettledByRules(tie: TieBroken): boolean {
	return tie.order.at(-1)?.settledBy === 'rules';
}

// The options pref_voting elects, or none when it declined to count the poll.
function winnersOf(result: PrefVotingResult): readonly OptionIdentifier[] {
	return result.winners ?? [];
}

// A comparison: how fully the poll was compared, and the differences found.
function compared(check: Check, differences: readonly string[]): Comparison {
	return { check, differences };
}

// The differences between each option's total in a count's `TotalsComputed` and pref_voting's.
function totalsDifferences(counted: Count, result: PrefVotingResult): string[] {
	const [computed] = eventsOf(counted, 'TotalsComputed');
	if (computed === undefined || result.totals === undefined) {
		return [
			'The engine and pref_voting each give every option a total, but one of them gives none.',
		];
	}
	const differences: string[] = [];
	for (const [option, theirs] of result.totals) {
		const ours = Object.hasOwn(computed.totals, option) ? computed.totals[option] : undefined;
		if (ours !== theirs) {
			differences.push(
				`${option}'s total: the engine gives ${String(ours)}, pref_voting ${theirs}.`,
			);
		}
	}
	return differences;
}

// The differences between a count's head-to-head counts and pref_voting's.
function headToHeadDifferences(counted: Count, result: PrefVotingResult): string[] {
	const [computed] = eventsOf(counted, 'HeadToHeadCountsComputed');
	if (computed === undefined || result.headToHead === undefined) {
		return [
			'The engine and pref_voting each give every head-to-head count, but one of them gives none.',
		];
	}
	const differences: string[] = [];
	for (const [over, row] of result.headToHead) {
		const counts = Object.hasOwn(computed.headToHeadCounts, over)
			? computed.headToHeadCounts[over]
			: undefined;
		const others = [...row].filter(([under]) => under !== over);
		for (const [under, theirs] of others) {
			const ours =
				counts !== undefined && Object.hasOwn(counts, under) ? counts[under] : undefined;
			if (ours !== theirs) {
				differences.push(
					`${over}'s head-to-head count over ${under}: the engine gives ${String(ours)}, pref_voting ${theirs}.`,
				);
			}
		}
	}
	return differences;
}

// The difference between two sets of options, if they differ.
function setDifferences(
	what: string,
	ours: readonly OptionIdentifier[],
	theirs: readonly OptionIdentifier[],
): string[] {
	const isSame = ours.length === theirs.length && ours.every((option) => theirs.includes(option));
	return isSame
		? []
		: [`${what}: the engine gives ${quoted(ours)}, pref_voting ${quoted(theirs)}.`];
}

// The difference when the option a count elects isn't one that pref_voting gives.
function memberDifferences(
	elected: OptionIdentifier | undefined,
	theirs: readonly OptionIdentifier[],
): string[] {
	return elected !== undefined && theirs.includes(elected)
		? []
		: [
				`The engine elects ${String(elected)}, which isn't one of pref_voting's ${quoted(theirs)}.`,
			];
}

// A list of options, each quoted as JSON writes it.
function quoted(options: readonly OptionIdentifier[]): string {
	return `[${options.map((option) => JSON.stringify(option)).join(', ')}]`;
}

/**
Compares the engine's count of an Australian Senate STV poll with ConcreteSTV's, round by round:
each option's votes, the exhausted votes and the votes lost to rounding, the options elected, and
from the second round the option whose ballots are transferred, their transfer value and the
ballots each option gains or loses. Then the number of rounds, the quota, the order in which options
are excluded, and the order of election. ConcreteSTV gives an exclusion of an option with no ballots
a count of its own, which the spec version doesn't make a round, so such a count is taken as part of
the one before it.

Two kinds of poll are compared less fully, but ConcreteSTV must still give each round compared:
- A poll with fewer options than seats, which no Senate election has, is compared only in its quota
  and its first round: ConcreteSTV elects every continuing option only when they're as many as the
  unfilled seats, as subsection 273(18) has it, where the spec version elects them whenever they're
  no more.
- A poll in which three or more options tie in the order of election, and an earlier round tells any
  of them apart, is compared up to the round of the tie, whose options elected are compared in any
  order: ConcreteSTV settles such a tie by an earlier round only when all of them differ there.
@param input - The poll.
@param counted - The engine's count.
@param transcript - ConcreteSTV's transcript of the same poll, or what it wrote when it couldn't count it.
@returns How fully the poll was compared, and each difference.
*/
export function concreteStvComparison(
	input: CountInput<AustralianSenateStvRules>,
	counted: Count,
	transcript: ConcreteStvTranscript | string,
): Comparison {
	if (typeof transcript === 'string') {
		return compared('none', [`ConcreteSTV couldn't count the poll: ${transcript}`]);
	}
	const isShort = input.options.length < input.rules.parameters.seats;
	const { quota, rounds } = senateRounds(counted.trace);
	const tie = eventsOf(counted, 'TieBroken').find((event) => isToldApartEarlier(event, rounds));
	const lastRound = isShort ? 1 : (tie?.round ?? Infinity);
	const roundsCompared = rounds.filter(({ round }) => round <= lastRound);
	const theirRounds = concreteStvRounds(transcript.counts);
	const differences = differenceOf('The quota', quota, transcript.quota);
	for (const [at, round] of roundsCompared.entries()) {
		const theirs = theirRounds[at];
		if (theirs === undefined) {
			break;
		}
		const where = `Round ${String(round.round)}`;
		differences.push(...roundDifferences(where, round, theirs, theirRounds[at - 1]));
		if (isShort) {
			continue;
		}
		const isTied = round.round === tie?.round;
		const order = (options: readonly OptionIdentifier[]): string =>
			quoted(isTied ? options.toSorted(byCodeUnits) : options);
		differences.push(
			...differenceOf(
				`${where}, the options elected`,
				order(round.elected),
				order(theirs.elected),
			),
		);
	}
	if (isShort || tie !== undefined) {
		const given = Math.min(theirRounds.length, roundsCompared.length);
		differences.push(...differenceOf('The rounds compared', roundsCompared.length, given));
		return compared(isShort ? 'none' : 'weaker', differences);
	}
	const excluded = eventsOf(counted, 'OptionExcluded').map(({ option }) => option);
	const theirExclusions = transcript.counts.flatMap((count) => count.excluded);
	return compared('full', [
		...differences,
		...differenceOf('The number of rounds', rounds.length, theirRounds.length),
		...differenceOf('The options excluded', quoted(excluded), quoted(theirExclusions)),
		...differenceOf(
			'The order of election',
			quoted(counted.result.elected),
			quoted(transcript.elected),
		),
	]);
}

// The difference between what the engine gives and what ConcreteSTV does, if there's one.
function differenceOf(what: string, ours: unknown, theirs: unknown): string[] {
	return String(ours) === String(theirs)
		? []
		: [`${what}: the engine gives ${String(ours)}, ConcreteSTV ${String(theirs)}.`];
}

// The differences in a round between the engine's count and ConcreteSTV's: each option's votes, the
// exhausted votes, the votes lost to rounding, and from the second round its transfer.
function roundDifferences(
	where: string,
	round: SenateRound,
	theirs: ConcreteStvCount,
	previous: ConcreteStvCount | undefined,
): string[] {
	const { totals, transfer } = round;
	const differences = [...theirs.votes].flatMap(([option, votes]) =>
		differenceOf(`${where}, ${option}'s votes`, votesIn(round, option), votes),
	);
	differences.push(
		...differenceOf(
			`${where}, the exhausted votes`,
			totals?.exhaustedVotes,
			theirs.exhaustedVotes,
		),
		...differenceOf(
			`${where}, the votes lost to rounding`,
			totals?.votesLostToRounding,
			theirs.votesLostToRounding,
		),
	);
	if (previous === undefined) {
		return differences;
	}
	if (transfer === undefined) {
		return [
			...differences,
			`${where}: the engine transfers no ballots, ConcreteSTV transfers ${String(theirs.from)}'s.`,
		];
	}
	differences.push(
		...differenceOf(
			`${where}, the option whose ballots are transferred`,
			transfer.from,
			theirs.from,
		),
		...differenceOf(
			`${where}, the transfer value`,
			transfer.transferValue,
			theirs.transferValue,
		),
	);
	// Every count gives each option's ballots, as readConcreteStvTranscripts checks.
	for (const [option, ballots] of theirs.ballots) {
		const gained = BigInt(ballots) - BigInt(String(previous.ballots.get(option)));
		differences.push(
			...differenceOf(
				`${where}, the ballots ${option} gains`,
				ballotsGained(transfer, option),
				gained,
			),
		);
	}
	const exhausted = BigInt(theirs.exhaustedBallots) - BigInt(previous.exhaustedBallots);
	differences.push(
		...differenceOf(`${where}, the exhausted ballots`, transfer.exhausted, exhausted),
	);
	return differences;
}

// Whether a tie broken is one of three or more options in the order of election whose votes weren't
// all equal in some earlier round. What settled each place doesn't show that: an earlier round that
// splits the tie into groups of two or more orders the groups, but leaves every place to the lot
// order.
function isToldApartEarlier(tie: TieBroken, rounds: readonly SenateRound[]): boolean {
	const earlier = rounds.slice(
		0,
		rounds.findIndex(({ round }) => round === tie.round),
	);
	return (
		tie.tieBreakPoint === 'tie-in-the-order-of-election' &&
		tie.order.length > 2 &&
		earlier.some((round) => {
			const votes = new Set(tie.order.map(({ option }) => votesIn(round, option)));
			return votes.size > 1;
		})
	);
}

// An option's votes after a round, or 0 when the round's totals leave it out.
function votesIn({ totals }: SenateRound, option: OptionIdentifier): string | undefined {
	return totals !== undefined && Object.hasOwn(totals.totals, option)
		? totals.totals[option]
		: '0';
}

// Orders two strings by their UTF-16 code units.
function byCodeUnits(first: string, second: string): number {
	return Number(first > second) - Number(first < second);
}

// ConcreteSTV's counts as the spec version's rounds: each exclusion of an option with no ballots,
// which ConcreteSTV gives a count of its own, joined to the count before it, whose votes it leaves
// as they were.
function concreteStvRounds(counts: readonly ConcreteStvCount[]): ConcreteStvCount[] {
	const rounds: ConcreteStvCount[] = [];
	for (const count of counts) {
		const previous = rounds.at(-1);
		if (
			previous !== undefined &&
			count.from !== undefined &&
			count.transferValue === undefined
		) {
			rounds[rounds.length - 1] = {
				...previous,
				elected: [...previous.elected, ...count.elected],
				excluded: [...previous.excluded, ...count.excluded],
			};
			continue;
		}
		rounds.push(count);
	}
	return rounds;
}

// The ballots an option gains in a round's transfer, or loses when they're transferred from it.
function ballotsGained(transfer: BallotsTransferred, option: OptionIdentifier): bigint {
	if (option !== transfer.from) {
		const received = new Map(Object.entries(transfer.received));
		return BigInt(received.get(option) ?? '0');
	}
	const moved = Object.values(transfer.received).reduce(
		(sum, received) => sum + BigInt(received),
		BigInt(transfer.exhausted),
	);
	return -moved;
}
