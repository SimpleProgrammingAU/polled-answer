// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// pref_voting's side of the cross-checks (docs/methods/cross-checks.md): a poll written as the driver in images/pref-voting reads it, and the results it writes read back. Options go to the driver as their places in the poll's options, from 0, so that no option's identifier, such as `__proto__`, means anything to Python's JSON.

import assert from 'node:assert/strict';

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import type {
	AustralianSenateStvRules,
	CountInput,
	MultiChoiceBallot,
	RankedBallot,
	Rules,
	ScoredBallot,
	SingleChoiceBallot,
} from '../../src/count.ts';
import type { SpecVersions } from '../../src/spec-versions.ts';

/** A spec version the engine counts, as `<voting method>/<number>`. */
export type SpecVersionKey = keyof SpecVersions;

/** The spec versions cross-checked against ConcreteSTV. */
export type ConcreteStvKey = 'au-stv-senate/1';

/**
The spec versions cross-checked against pref_voting: every other one the engine counts, so that a
spec version it starts counting doesn't type-check until it's cross-checked against one or the
other.
*/
export type PrefVotingKey = Exclude<SpecVersionKey, ConcreteStvKey>;

/** The rules of a spec version cross-checked against pref_voting. */
export type PrefVotingRules = Exclude<Rules, AustralianSenateStvRules>;

/** A ballot as the driver reads it: a ranking of options and groups, or each option's score. */
export type DriverBallot =
	readonly (number | readonly number[])[] | readonly (readonly [option: number, score: number])[];

/** A poll as the driver reads it. */
export interface PrefVotingPoll {
	/** The voting method, which picks pref_voting's function. */
	readonly method: PrefVotingRules['method'];
	/** How many options the poll has, numbered from 0. */
	readonly options: number;
	/** The ballots, identical ones grouped, each with how many there are, in the order each first comes. */
	readonly ballots: readonly { readonly ballot: DriverBallot; readonly count: number }[];
	/** Under instant-runoff: the lot order reversed, since pref_voting eliminates the first of the tied options in it. */
	readonly tieBreaker?: readonly number[];
}

/**
Writes a poll as the driver reads it.
- A single-choice ballot is a ranking of its one option, which is first.
- A multi-choice ballot gives each option 1 when it selects it and 0 when it doesn't, as pref_voting's
  `approval` grades an option.
- A scored ballot gives every option a score: its own, or the scale's `min` when it leaves the option
  unscored, which is what Score's spec version 1 counts it as. pref_voting's `score_voting` would
  count it as nothing.
- A ranked ballot is the same ranking, each group a list.
@param input - The poll, as the engine counts it.
@returns The poll as the driver reads it.
*/
export function prefVotingPoll(input: CountInput<PrefVotingRules>): PrefVotingPoll {
	const { rules, options, ballots, lotOrder } = input;
	const places = new Map(options.map((option, place) => [option, place]));
	const placeOf = (option: OptionIdentifier): number => {
		const place = places.get(option);
		assert.ok(place !== undefined, `A ballot marks ${option}, which isn't one of the options.`);
		return place;
	};
	const write = writerOf(rules, options, placeOf);
	const groups = new Map<string, { readonly ballot: DriverBallot; count: number }>();
	for (const ballot of ballots) {
		const written = write(ballot);
		const key = JSON.stringify(written);
		const group = groups.get(key);
		if (group === undefined) {
			groups.set(key, { ballot: written, count: 1 });
		} else {
			group.count += 1;
		}
	}
	const poll = {
		method: rules.method,
		options: options.length,
		ballots: groups.values().toArray(),
	};
	return rules.method === 'instant-runoff'
		? { ...poll, tieBreaker: lotOrder.map((option) => placeOf(option)).toReversed() }
		: poll;
}

// How a poll's ballots are written, by its rules. Each rules' ballots are BallotOf those rules, which
// TypeScript can't see through the union, so each writer takes the ballot type its method counts.
function writerOf(
	rules: PrefVotingRules,
	options: readonly OptionIdentifier[],
	placeOf: (option: OptionIdentifier) => number,
): (ballot: unknown) => DriverBallot {
	const ranked = (ballot: RankedBallot): DriverBallot => {
		return ballot.map((entry) =>
			typeof entry === 'string' ? placeOf(entry) : entry.map((option) => placeOf(option)),
		);
	};
	switch (rules.method) {
		case 'plurality': {
			return (ballot) => [placeOf(ballot as SingleChoiceBallot)];
		}
		case 'approval': {
			return (ballot) => {
				const selected = new Set(ballot as MultiChoiceBallot);
				return options.map(
					(option, place) => [place, selected.has(option) ? 1 : 0] as const,
				);
			};
		}
		case 'score': {
			const { min } = rules.parameters.scale;
			return (ballot) => {
				const scores = ballot as ScoredBallot;
				return options.map((option, place) => {
					return [
						place,
						(Object.hasOwn(scores, option) ? scores[option] : undefined) ?? min,
					] as const;
				});
			};
		}
		default: {
			return (ballot) => ranked(ballot as RankedBallot);
		}
	}
}

/** What the driver gives for one poll, with its options' identifiers. */
export interface PrefVotingResult {
	/** The options pref_voting elects, tied for first, in the poll's order, or `undefined` when it declined to count the poll, as `ranked_pairs_with_test` does. */
	readonly winners: readonly OptionIdentifier[] | undefined;
	/** Under instant-runoff: each option elected under some order of eliminating the options tied for last, from `instant_runoff_put`. */
	readonly everyWinner?: readonly OptionIdentifier[];
	/** Each option's total, as a decimal string, under a voting method that gives one. */
	readonly totals?: ReadonlyMap<OptionIdentifier, string>;
	/** Each option's head-to-head count over each other option, as a decimal string, under a voting method that compares options head to head. */
	readonly headToHead?: ReadonlyMap<OptionIdentifier, ReadonlyMap<OptionIdentifier, string>>;
}

/**
Reads what the driver writes for some polls, giving each option its identifier back.
@param text - The driver's output: a JSON array with a result for each poll.
@param polls - The polls, in the order they were given to the driver.
@returns Each poll's result, in the same order.
@throws A {@link RangeError} when the output isn't a result for each poll, in the driver's format.
*/
export function readPrefVotingResults(
	text: string,
	polls: readonly CountInput<PrefVotingRules>[],
): PrefVotingResult[] {
	const results: unknown = JSON.parse(text);
	if (!Array.isArray(results) || results.length !== polls.length) {
		throw new RangeError(
			`pref_voting gives a result for each of the ${String(polls.length)} polls.`,
		);
	}
	return polls.map((poll, at) => resultOf(results[at], poll.options));
}

// One poll's result, checked against the driver's format and given its options' identifiers.
function resultOf(value: unknown, options: readonly OptionIdentifier[]): PrefVotingResult {
	if (!isRecord(value)) {
		throw new RangeError('A pref_voting result is an object.');
	}
	const optionAt = (place: unknown): OptionIdentifier => {
		const option = Number.isSafeInteger(place) ? options[place as number] : undefined;
		if (option === undefined) {
			throw new RangeError(
				`A pref_voting result names an option at ${String(place)}, which the poll hasn't.`,
			);
		}
		return option;
	};
	const optionsIn = (list: unknown): OptionIdentifier[] => {
		if (!Array.isArray(list)) {
			throw new RangeError('A pref_voting result lists options in an array.');
		}
		return list.map((place) => optionAt(place));
	};
	const { winners, everyWinner, totals, headToHead } = value;
	return {
		winners: winners === null ? undefined : optionsIn(winners),
		...(everyWinner !== undefined && { everyWinner: optionsIn(everyWinner) }),
		...(totals !== undefined && { totals: byOption(totals, options) }),
		...(headToHead !== undefined && {
			headToHead: new Map(
				options.map((option, place) => {
					const row = Array.isArray(headToHead)
						? (headToHead[place] as unknown)
						: undefined;
					return [option, byOption(row, options)];
				}),
			),
		}),
	};
}

// A decimal string for each option, from a list of them in the poll's order.
function byOption(
	list: unknown,
	options: readonly OptionIdentifier[],
): ReadonlyMap<OptionIdentifier, string> {
	if (
		!Array.isArray(list) ||
		list.length !== options.length ||
		list.some((each) => !(typeof each === 'string' && /^-?\d+$/v.test(each)))
	) {
		throw new RangeError(
			"A pref_voting result gives a decimal string for each of the poll's options.",
		);
	}
	return new Map(options.map((option, place) => [option, list[place] as string]));
}

// Whether a value parsed from JSON is an object, rather than an array, a string or another value.
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
