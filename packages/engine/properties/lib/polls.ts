// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// fast-check's generators of polls for the engine's property tests (CONTRIBUTING.md, "Property tests"): a poll under each spec version the engine counts, with its parameters drawn from their whole range and its ballots made valid as ballot types version 1 defines them (docs/methods/ballot-types/1.md), and polls whose voters cast sincere ballots from their preferences, as the voting criteria take them (docs/methods/criteria.md, "Voting criteria").

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';
import fc from 'fast-check';

import type {
	ApprovalRules,
	AustralianSenateStvRules,
	BallotOf,
	BordaRules,
	CopelandRules,
	CountInput,
	CountValue,
	InstantRunoffRules,
	PluralityRules,
	RangeValue,
	RankedBallot,
	RankedPairsRules,
	Rules,
	SchulzeRules,
	ScoredBallot,
	ScoreRules,
} from '../../src/count.ts';

// Options named like those in the worked examples, like an object's own properties, and like an
// array index, which an object lists before its other keys.
const identifiers: readonly OptionIdentifier[] = [
	'alice',
	'bob',
	'carol',
	'dave',
	'__proto__',
	'constructor',
	'toString',
	'1',
];

// A poll's options: from 1 to 6 of the identifiers, in any order.
const pollOptions = fc.uniqueArray(fc.constantFrom(...identifiers), { minLength: 1, maxLength: 6 });

// A poll's options when its voters cast sincere ballots: from 3 to 6. A poll of one or two options
// meets each voting criterion for voting methods that elect one whenever it has an option that more
// than half the voters prefer, which tells no voting method from another.
const sincerePollOptions = fc.uniqueArray(fc.constantFrom(...identifiers), {
	minLength: 3,
	maxLength: 6,
});

// A bound of `marked`: `'all'`, or from 1 to 8, which is more than a poll's options at times.
const bound = fc.oneof(fc.constant('all' as const), fc.integer({ min: 1, max: 8 }));

// Score's scales: any two safe integers, the lower first; small ones near 0, whose scores tie more
// often; and ones that reach either end of the safe integer range, whose totals go beyond it.
const scales: fc.Arbitrary<RangeValue> = fc.oneof(
	fc
		.uniqueArray(fc.maxSafeInteger(), { minLength: 2, maxLength: 2 })
		.map(([one = 0, other = 0]) => ({ min: Math.min(one, other), max: Math.max(one, other) })),
	fc
		.record({ min: fc.integer({ min: -5, max: 5 }), span: fc.integer({ min: 1, max: 5 }) })
		.map(({ min, span }) => ({ min, max: min + span })),
	fc.constantFrom<RangeValue>(
		{ min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER },
		{ min: 0, max: Number.MAX_SAFE_INTEGER },
		{ min: -Number.MAX_SAFE_INTEGER, max: 0 },
	),
);

// The rules of each voting method that counts ranked ballots and whose spec version fixes neither of
// a ranked ballot's parameters.
const bordaRules = rankedRules('borda');
const schulzeRules = rankedRules('schulze');
const rankedPairsRules = rankedRules('ranked-pairs');
const copelandRules = rankedRules('copeland');

/**
Polls under each spec version the engine counts, keyed as `specVersions` keys them
(packages/engine/src/spec-versions.ts), so that a spec version without its polls doesn't
type-check. Each has from 1 to 6 options, rules whose parameters are drawn from their whole range,
from 0 to 40 ballots that are valid under them, and any lot order.
*/
export const polls: {
	readonly [R in Rules as `${R['method']}/${R['specVersion']}`]: fc.Arbitrary<CountInput<R>>;
} = {
	'plurality/1': pollsUnder(pluralityRules, (options) => fc.constantFrom(...options)),
	'approval/1': pollsUnder(approvalRules, (options, { parameters }) =>
		marksOf(options, parameters.marked),
	),
	'score/1': pollsUnder(scoreRules, (options, { parameters }) =>
		scoredBallot(options, parameters),
	),
	'instant-runoff/1': pollsUnder(instantRunoffRules, rankedBallot),
	'borda/1': pollsUnder(bordaRules, rankedBallot),
	'schulze/1': pollsUnder(schulzeRules, rankedBallot),
	'ranked-pairs/1': pollsUnder(rankedPairsRules, rankedBallot),
	'copeland/1': pollsUnder(copelandRules, rankedBallot),
	'au-stv-senate/1': pollsUnder(senateRules, rankedBallot),
};

/** {@link polls}, as a list of each spec version's key with its polls, for `it.each`. */
export const pollsBySpecVersion: readonly (readonly [string, fc.Arbitrary<CountInput>])[] =
	Object.entries(polls);

/**
Voters' preferences: each voter's order of every one of a poll's options, most preferred first,
with no two options preferred equally (docs/methods/criteria.md, "Voting criteria").
*/
export type Preferences = readonly (readonly OptionIdentifier[])[];

/**
A poll whose voters each cast a sincere ballot, and their preferences: a ranked ballot that ranks
every option, in the order its voter prefers them (docs/methods/criteria.md, "Voting criteria").
@typeParam R - The poll's rules.
*/
export interface SincerePoll<R extends Rules> {
	/** The poll, with a ballot for each voter, in the voters' order. */
	readonly input: CountInput<R>;
	/** Each voter's preferences, in the same order as the ballots. */
	readonly preferences: Preferences;
}

/**
The voting methods that count ranked ballots and whose spec versions 1 fix neither of a ranked
ballot's parameters, which are `BordaParameters` under each of them.
*/
export type OpenRankedRules = BordaRules | SchulzeRules | RankedPairsRules | CopelandRules;

/** The rules of each spec version that has sincere polls: those whose voting methods pass a voting criterion. */
export type SincereRules = InstantRunoffRules | OpenRankedRules;

/**
Polls whose voters cast sincere ballots, under each spec version the engine counts whose voting
method passes a voting criterion, as its catalogue entry lists them. Each has from 3 to 6 options,
rules that let a ballot rank every option, the voters' preferences, a ballot for each voter, and any
lot order. Every one of those voting methods counts ranked ballots. One that counts another ballot
type has none yet, since its sincere ballots would need each voter's preferences made into that
ballot type.
*/
export const sincerePolls: {
	readonly [R in SincereRules as `${R['method']}/${R['specVersion']}`]: fc.Arbitrary<
		SincerePoll<R>
	>;
} = {
	'instant-runoff/1': sincerePollsUnder(instantRunoffRules),
	'borda/1': sincerePollsUnder(bordaRules),
	'schulze/1': sincerePollsUnder(schulzeRules),
	'ranked-pairs/1': sincerePollsUnder(rankedPairsRules),
	'copeland/1': sincerePollsUnder(copelandRules),
};

// Voters' preferences over a poll's options. The voters come in from 3 to 9 factions, each of from
// 1 to 5 voters who share an order, so that a Condorcet winner, a Condorcet loser, a majority and a
// tie each come up often, and a Condorcet winner that no majority prefers to every other option
// does too. The voters of a faction are next to each other.
function preferences(options: readonly OptionIdentifier[]): fc.Arbitrary<Preferences> {
	const faction = fc.record({
		order: anyOrderOf(options),
		voters: fc.integer({ min: 1, max: 5 }),
	});
	return fc
		.array(faction, { minLength: 3, maxLength: 9 })
		.map((factions) =>
			factions.flatMap(({ order, voters }) => Array.from({ length: voters }, () => order)),
		);
}

/**
Every item of a list, each once, in any order.
@typeParam Item - What the list holds.
@param items - The list.
@returns The list's items, shuffled.
*/
export function anyOrderOf<Item>(items: readonly Item[]): fc.Arbitrary<Item[]> {
	return fc.shuffledSubarray([...items], { minLength: items.length, maxLength: items.length });
}

/**
Reads a bound of `marked` for a poll: `'all'`, or an integer above the poll's number of options,
stands for that number (docs/methods/ballot-types/1.md, "Options marked").
@param bound - The bound: a safe integer of at least 1, or `'all'`.
@param options - How many options the poll has.
@returns How many options the bound stands for.
*/
export function readBound(bound: number | 'all', options: number): number {
	return bound === 'all' ? options : Math.min(bound, options);
}

// Polls under rules made with a `marked` value drawn for each poll's options, with ballots that
// `ballotOf` makes for them.
function pollsUnder<R extends Rules>(
	rulesWith: (markedValues: fc.Arbitrary<CountValue>) => fc.Arbitrary<R>,
	ballotOf: (options: readonly OptionIdentifier[], rules: R) => fc.Arbitrary<BallotOf<R>>,
): fc.Arbitrary<CountInput<R>> {
	return pollOptions.chain((options) => {
		return rulesWith(markedFor(options.length)).chain((rules) => {
			const poll = fc.record({
				ballots: fc.array(ballotOf(options, rules), { maxLength: 40 }),
				lotOrder: anyOrderOf(options),
			});
			return poll.map(({ ballots, lotOrder }) => ({ rules, options, ballots, lotOrder }));
		});
	});
}

// Polls whose voters cast sincere ballots, under rules made with a `marked` value that lets a ballot
// rank every one of each poll's options.
function sincerePollsUnder<R extends SincereRules>(
	rulesWith: (markedValues: fc.Arbitrary<CountValue>) => fc.Arbitrary<R>,
): fc.Arbitrary<SincerePoll<R>> {
	return sincerePollOptions.chain((options) => {
		const poll = fc.record({
			rules: rulesWith(everyMarked(options.length)),
			voters: preferences(options),
			lotOrder: anyOrderOf(options),
		});
		return poll.map(({ rules, voters, lotOrder }) => {
			// A sincere ranked ballot is its voter's order of every option. Each of these rules counts
			// ranked ballots, which TypeScript can't see through `BallotOf` of a type parameter.
			const ballots: readonly RankedBallot[] = voters;
			const input = { rules, options, ballots, lotOrder } as CountInput<R>;
			return { input, preferences: voters };
		});
	});
}

// A `marked` value for a poll of so many options, its `min` no more than its `max`, read as ballot
// types version 1 reads them.
function markedFor(options: number): fc.Arbitrary<CountValue> {
	return fc
		.record({ min: bound, max: bound })
		.filter(({ min, max }) => readBound(min, options) <= readBound(max, options));
}

// A `marked` value for a poll of so many options that lets a ballot mark every option.
function everyMarked(options: number): fc.Arbitrary<CountValue> {
	const every = fc.oneof(fc.constant('all' as const), fc.integer({ min: options, max: 8 }));
	return fc.record({ min: bound, max: every });
}

// Plurality's rules, which have no parameters, and so no use for `marked`.
function pluralityRules(): fc.Arbitrary<PluralityRules> {
	return fc.constant({ method: 'plurality', specVersion: 1, parameters: {} });
}

// Approval's rules, with a `marked` value.
function approvalRules(markedValues: fc.Arbitrary<CountValue>): fc.Arbitrary<ApprovalRules> {
	return markedValues.map((marked) => {
		const rules: ApprovalRules = { method: 'approval', specVersion: 1, parameters: { marked } };
		return rules;
	});
}

// Score's rules, with a `marked` value and any of the scales.
function scoreRules(markedValues: fc.Arbitrary<CountValue>): fc.Arbitrary<ScoreRules> {
	return fc.record({ marked: markedValues, scale: scales }).map((parameters) => {
		const rules: ScoreRules = { method: 'score', specVersion: 1, parameters };
		return rules;
	});
}

// Instant-runoff's rules, with a `marked` value. Its spec version fixes `equalRankings`.
function instantRunoffRules(
	markedValues: fc.Arbitrary<CountValue>,
): fc.Arbitrary<InstantRunoffRules> {
	return markedValues.map((marked) => {
		const rules: InstantRunoffRules = {
			method: 'instant-runoff',
			specVersion: 1,
			parameters: { marked },
		};
		return rules;
	});
}

// Makes the rules of a voting method that counts ranked ballots and whose spec version 1 fixes
// neither of a ranked ballot's parameters, with a `marked` value and either value of
// `equalRankings`.
function rankedRules<Method extends OpenRankedRules['method']>(
	method: Method,
): (
	markedValues: fc.Arbitrary<CountValue>,
) => fc.Arbitrary<Extract<OpenRankedRules, { readonly method: Method }>> {
	return (markedValues) => {
		const parameterValues = fc.record({ marked: markedValues, equalRankings: fc.boolean() });
		return parameterValues.map((parameters) => {
			const rules = { method, specVersion: 1, parameters } as const;
			// The four have the same parameters, so these are the rules of the method named.
			return rules as Extract<OpenRankedRules, { readonly method: Method }>;
		});
	};
}

// Australian Senate STV's rules, with a `marked` value, filling from 1 to 7 seats, more than some
// polls have options. Its spec version fixes `equalRankings`.
function senateRules(
	markedValues: fc.Arbitrary<CountValue>,
): fc.Arbitrary<AustralianSenateStvRules> {
	const seats = fc.integer({ min: 1, max: 7 });
	return fc.record({ marked: markedValues, seats }).map((parameters) => {
		const rules: AustralianSenateStvRules = {
			method: 'au-stv-senate',
			specVersion: 1,
			parameters,
		};
		return rules;
	});
}

// As many of the options as `marked` allows, in any order: a multi-choice ballot's selections, or
// the options a ranked or scored ballot marks.
function marksOf(
	options: readonly OptionIdentifier[],
	marked: CountValue,
): fc.Arbitrary<OptionIdentifier[]> {
	const sizes = fc.integer({
		min: readBound(marked.min, options.length),
		max: readBound(marked.max, options.length),
	});
	return sizes.chain((size) =>
		fc.shuffledSubarray([...options], { minLength: size, maxLength: size }),
	);
}

// A scored ballot: as many of the options as `marked` allows, each with a score on the scale.
function scoredBallot(
	options: readonly OptionIdentifier[],
	{ marked, scale }: { readonly marked: CountValue; readonly scale: RangeValue },
): fc.Arbitrary<ScoredBallot> {
	const score = fc.integer(scale);
	const marks = marksOf(options, marked).chain((scored) =>
		fc.tuple(...scored.map((option) => fc.tuple(fc.constant(option), score))),
	);
	return marks.map((pairs) => Object.fromEntries(pairs));
}

// A ranked ballot under a poll's rules: as many of the options as `marked` allows, in any order.
// When the poll allows equal rankings, it cuts the order into places, each an option or a group of
// two or more ranked equally.
function rankedBallot(
	options: readonly OptionIdentifier[],
	{
		parameters: { marked, equalRankings: canRankEqually = false },
	}: {
		readonly parameters: { readonly marked: CountValue; readonly equalRankings?: boolean };
	},
): fc.Arbitrary<RankedBallot> {
	const ranked = marksOf(options, marked);
	if (!canRankEqually) {
		return ranked;
	}
	return ranked.chain((order) => {
		const joins = fc.array(fc.boolean(), { minLength: order.length, maxLength: order.length });
		return joins.map((joined) => placesOf(order, joined));
	});
}

// Cuts an order of options into places: each option starts a place of its own, unless `joined`
// says it joins the place before it, so that a place of two or more is a group ranked equally.
function placesOf(order: readonly OptionIdentifier[], joined: readonly boolean[]): RankedBallot {
	const places: [OptionIdentifier, ...OptionIdentifier[]][] = [];
	for (const [at, option] of order.entries()) {
		const place = places.at(-1);
		if (place !== undefined && joined[at] === true) {
			place.push(option);
		} else {
			places.push([option]);
		}
	}
	return places.map(([first, ...rest]) => (rest.length === 0 ? first : [first, ...rest]));
}
