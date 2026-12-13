// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Random polls, one under each spec version the engine counts, for measuring how fast it counts in a browser (CONTRIBUTING.md, "Performance targets"). It keeps to the engine's rules on the clock, randomness and the locale (packages/engine/README.md, "Rules"), as the scripts and the page that time the counts needn't. Each ballot marks a random number of the poll's options, from one to all of them, in a random order, so almost no two ballots are the same and grouping identical ballots saves a count almost nothing: they're harder to count than a real poll's. The random numbers start from the same value for every poll and every run, so every measurement counts the same ballots, and polls of the same ballot type have the same ballots. That value isn't a poll's seed, which a lot order is drawn from: a random poll's lot order is its options, in order.

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import type {
	BallotOf,
	CountInput,
	MultiChoiceBallot,
	RankedBallot,
	Rules,
	ScoredBallot,
	SingleChoiceBallot,
} from '../../src/count.ts';
import type { SpecVersions } from '../../src/spec-versions.ts';

/** How large a random poll is. */
export interface PollSize {
	/** How many ballots it has: a safe integer of at least 1. */
	readonly ballots: number;
	/** How many options it has: a safe integer of at least 1. */
	readonly options: number;
}

// Draws a random whole number from 0 up to, but not including, `below`.
type Draw = (below: number) => number;

// Where every poll's random numbers start.
const generatorStart = 0x4b_41_4e_30;

// Makes the draws for one poll: Mulberry32, a 32-bit generator small enough to write here. The
// engine's rules ban Math.random, which couldn't be started from a known value anyway.
function drawsFrom(value: number): Draw {
	let state = value;
	return (below) => {
		state = (state + 0x6d_2b_79_f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		const unit = ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
		return Math.floor(unit * below);
	};
}

// The identifier of a random poll's option, counting from 0: `option-1` for the first.
function optionAt(index: number): OptionIdentifier {
	return `option-${String(index + 1)}`;
}

// From one to all of a poll's options, how many and in what order both drawn.
function someOptions(draw: Draw, options: number): OptionIdentifier[] {
	const remaining = Array.from({ length: options }, (_, index) => index);
	const marked = 1 + draw(options);
	const chosen: number[] = [];
	while (chosen.length < marked) {
		chosen.push(...remaining.splice(draw(remaining.length), 1));
	}
	return chosen.map((index) => optionAt(index));
}

// Score's scale, which a scored ballot's scores are drawn from.
const scale = { min: 0, max: 5 };

// Each kind of ballot, drawn for a poll with this many options.
function singleChoice(draw: Draw, options: number): SingleChoiceBallot {
	return optionAt(draw(options));
}

function multiChoice(draw: Draw, options: number): MultiChoiceBallot {
	return someOptions(draw, options);
}

function scored(draw: Draw, options: number): ScoredBallot {
	const scores = scale.max - scale.min + 1;
	const marks = someOptions(draw, options);
	return Object.fromEntries(marks.map((option) => [option, scale.min + draw(scores)]));
}

function ranked(draw: Draw, options: number): RankedBallot {
	return someOptions(draw, options);
}

// How a random poll under one spec version is made, from its size.
type PollMaker = (size: PollSize) => CountInput;

// Makes the random polls under one spec version's rules, whose ballots `ballot` draws.
function maker<R extends Rules>(
	rules: R,
	ballot: (draw: Draw, options: number) => BallotOf<R>,
): PollMaker {
	return ({ ballots, options }) => {
		const draw = drawsFrom(generatorStart);
		const identifiers = Array.from({ length: options }, (_, index) => optionAt(index));
		return {
			rules,
			options: identifiers,
			ballots: Array.from({ length: ballots }, () => ballot(draw, options)),
			lotOrder: identifiers,
		};
	};
}

const marked = { min: 1, max: 'all' } as const;

// Each spec version's random polls, by its key in the engine's table of them, which the type makes
// this list in full: a spec version added there is a type error here until it has a random poll.
const makers = {
	'plurality/1': maker({ method: 'plurality', specVersion: 1, parameters: {} }, singleChoice),
	'approval/1': maker(
		{ method: 'approval', specVersion: 1, parameters: { marked } },
		multiChoice,
	),
	'score/1': maker({ method: 'score', specVersion: 1, parameters: { marked, scale } }, scored),
	'instant-runoff/1': maker(
		{ method: 'instant-runoff', specVersion: 1, parameters: { marked } },
		ranked,
	),
	'borda/1': maker(
		{ method: 'borda', specVersion: 1, parameters: { marked, equalRankings: false } },
		ranked,
	),
	'schulze/1': maker(
		{ method: 'schulze', specVersion: 1, parameters: { marked, equalRankings: false } },
		ranked,
	),
	'ranked-pairs/1': maker(
		{ method: 'ranked-pairs', specVersion: 1, parameters: { marked, equalRankings: false } },
		ranked,
	),
	'copeland/1': maker(
		{ method: 'copeland', specVersion: 1, parameters: { marked, equalRankings: false } },
		ranked,
	),
	'au-stv-senate/1': maker(
		{ method: 'au-stv-senate', specVersion: 1, parameters: { marked, seats: 6 } },
		ranked,
	),
} satisfies Readonly<Record<keyof SpecVersions, PollMaker>>;

/** A random poll, under one spec version the engine counts. */
export interface RandomPoll {
	/** The spec version's key in the engine's table of them, such as `plurality/1`. */
	readonly key: string;
	/** The poll, as `count` takes it. */
	readonly poll: CountInput;
}

/**
Makes a random poll under each spec version the engine counts, one at a time, so that only the one
being counted is held. Its options are `option-1`, `option-2` and so on, and its lot order is the
same. Approval, Score and the ranked ballots mark every option a ballot may (`marked` is 1 to all),
Score's scale is 0 to 5, no ranked ballot ranks two options equally, and Australian Senate STV fills
six seats.
@param size - How many ballots and options each poll has.
@returns Each spec version's random poll, with its key, in the order the engine lists them.
@throws A {@link RangeError} when the number of ballots or options isn't a safe integer of at least 1.
*/
export function* randomPolls(size: PollSize): Generator<RandomPoll, void, undefined> {
	const { ballots, options } = size;
	if (!isSize(ballots) || !isSize(options)) {
		throw new RangeError(
			`A random poll has at least one ballot and one option, each a safe integer, not ${String(ballots)} ballots and ${String(options)} options.`,
		);
	}
	for (const [key, make] of Object.entries(makers)) {
		yield { key, poll: make(size) };
	}
}

// Whether a number of ballots or options is one a random poll can have.
function isSize(value: number): boolean {
	return Number.isSafeInteger(value) && value >= 1;
}
