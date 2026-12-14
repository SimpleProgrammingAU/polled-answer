// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The generated polls the cross-checks count (CONTRIBUTING.md, "Cross-checks"): the property tests' polls, and their sincere polls where a spec version has them, drawn from a seed that each run prints, so that a run can be repeated.

import assert from 'node:assert/strict';

import fc from 'fast-check';

import type { SpecVersionKey } from '../../golden/lib/golden-tests.ts';
import { pollsBySpecVersion, sincerePolls } from '../../properties/lib/polls.ts';
import type { CountInput } from '../../src/count.ts';
import { isWholeNumber } from './json.ts';

/** The environment variable that gives a run's seed, to repeat a run. */
export const seedVariable = 'POLLED_ANSWER_CROSS_CHECK_SEED';

/** How many polls of each kind, the property tests' polls and their sincere polls, a spec version's cross-check counts. */
export const pollsOfEachKind = 1000;

// The property tests' polls, and their sincere polls, by spec version.
const pollsOf = new Map(pollsBySpecVersion);
const sincerePollsOf = new Map(
	Object.entries(sincerePolls).map(([key, sincere]) => {
		const inputs: fc.Arbitrary<CountInput> = sincere.map(({ input }): CountInput => input);
		return [key, inputs];
	}),
);

/**
Gives a run's seed: the one {@link seedVariable} gives, or else a new one, from 0 to 2³¹ − 1.
@param environment - The environment variables.
@param random - Draws a number from 0 up to 1, as `Math.random` does, for a new seed.
@returns The seed.
@throws A {@link RangeError} when the variable gives something other than a safe integer.
*/
export function crossCheckSeed(environment: NodeJS.ProcessEnv, random: () => number): number {
	const given = environment[seedVariable];
	if (given === undefined || given === '') {
		return Math.floor(random() * 2 ** 31);
	}
	const seed = Number(given);
	if (!isWholeNumber(given) || !Number.isSafeInteger(seed)) {
		throw new RangeError(`${seedVariable} is a whole number, not ${given}.`);
	}
	return seed;
}

/**
Draws the polls a spec version's cross-check counts: the property tests' polls under it, then its
sincere polls, when it has them. The same seed always draws the same polls.
@param key - The spec version.
@param seed - The run's seed.
@param each - How many polls of each kind to draw.
@returns The polls.
*/
export function generatedPolls(
	key: SpecVersionKey,
	seed: number,
	each = pollsOfEachKind,
): CountInput[] {
	const drawn = pollsOf.get(key);
	assert.ok(drawn !== undefined, `The property tests draw polls under ${key}.`);
	const sincere = sincerePollsOf.get(key);
	return [
		...fc.sample(drawn, { seed, numRuns: each }),
		...(sincere === undefined ? [] : fc.sample(sincere, { seed, numRuns: each })),
	];
}
