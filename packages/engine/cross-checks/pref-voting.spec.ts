// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks against pref_voting (docs/methods/cross-checks.md): each spec version cross-checked against it, counted by the engine and by pref_voting on the golden datasets that name it and on generated polls, compared as lib/comparisons.ts says. It draws its seed at random, unless POLLED_ANSWER_CROSS_CHECK_SEED gives one, so it's outside the engine's rules, as the golden tests are.

import { afterAll, describe, expect, it } from 'vitest';

import { goldenFile } from '../golden/lib/files.ts';
import { goldenBallotSet, singleSeatDatasets } from '../golden/lib/golden-ballots.ts';
import { goldenTests } from '../golden/lib/golden-tests.ts';
import { count, type CountInput } from '../src/count.ts';
import { prefVotingComparisons } from './lib/comparisons.ts';
import { containerRunner, runImage } from './lib/containers.ts';
import type { PrefVotingKey } from './lib/implementations.ts';
import { prefVotingPoll, readPrefVotingResults, type PrefVotingRules } from './lib/pref-voting.ts';
import {
	checksOf,
	compareEach,
	failuresMessage,
	shownFailures,
	summaryOf,
	type Checks,
	type Failure,
} from './lib/runs.ts';
import { crossCheckSeed, generatedPolls } from './lib/samples.ts';

const seed = crossCheckSeed(process.env, Math.random);

// Each spec version cross-checked against pref_voting.
const keys = Object.keys(prefVotingComparisons) as PrefVotingKey[];

// How fully each spec version's polls were compared, for the summary.
const checks = new Map<string, Checks>();

// Counts polls with the engine and with pref_voting, compares each, adds up how fully each was
// compared, and gives each poll that differs, with its differences.
function crossCheck(key: PrefVotingKey, inputs: readonly CountInput<PrefVotingRules>[]): Failure[] {
	const polls = JSON.stringify(inputs.map((input) => prefVotingPoll(input)));
	const results = readPrefVotingResults(
		runImage('pref-voting', polls, containerRunner()),
		inputs,
	);
	const compare = prefVotingComparisons[key];
	return compareEach(
		inputs,
		results,
		(input, result) => compare(count(input), result),
		checksOf(checks, key),
	);
}

afterAll(() => {
	process.stdout.write(summaryOf('pref_voting', seed, checks));
});

describe('pref_voting', () => {
	it.each(singleSeatDatasets)(
		'counts %s as the engine does, under every spec version that names it',
		async (dataset) => {
			const { files, specVersions } = goldenTests[dataset];
			const [file] = files;
			const { pollUnder } = await goldenBallotSet(dataset, await goldenFile(dataset, file));
			for (const key of specVersions) {
				const failures = crossCheck(key, [pollUnder(key)]);
				expect(
					failures.flatMap(({ differences }) => differences),
					key,
				).toStrictEqual([]);
			}
		},
	);

	// CI picks these by the word "generated" in their titles (.github/workflows/ci.yml).
	it.each(keys)(
		`counts generated polls under %s as the engine does (seed ${String(seed)})`,
		(key) => {
			const inputs = generatedPolls(key, seed) as CountInput<PrefVotingRules>[];
			const failures = crossCheck(key, inputs);
			expect(shownFailures(failures), failuresMessage(failures, inputs.length)).toStrictEqual(
				[],
			);
		},
	);
});
