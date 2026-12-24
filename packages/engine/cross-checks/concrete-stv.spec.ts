// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks against ConcreteSTV (docs/methods/cross-checks.md): Australian Senate STV's spec version 1, counted by the engine and by ConcreteSTV on generated polls and on each state's and territory's poll of the 2025 Senate golden dataset, and compared round by round as lib/comparisons.ts says. It draws its seed at random, unless POLLED_ANSWER_CROSS_CHECK_SEED gives one, so it's outside the engine's rules, as the golden tests are.

import { afterAll, describe, expect, it } from 'vitest';

import { goldenFile } from '../golden/lib/files.ts';
import { senateBallotSet } from '../golden/lib/golden-ballots.ts';
import { preferencesZip, senateStates } from '../golden/lib/senate-zips.ts';
import { count, type AustralianSenateStvRules, type CountInput } from '../src/count.ts';
import { concreteStvComparison } from './lib/comparisons.ts';
import { concreteStvPoll, readConcreteStvTranscripts } from './lib/concrete-stv.ts';
import { containerRunner, runImage } from './lib/containers.ts';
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

// How fully the polls were compared, for the summary.
const checks = new Map<string, Checks>();

// Counts polls with the engine and with ConcreteSTV, compares each, adds up how fully each was
// compared, and gives each poll that differs, with its differences.
function crossCheck(inputs: readonly CountInput<AustralianSenateStvRules>[]): Failure[] {
	const polls = inputs.map((input) => concreteStvPoll(input));
	const lines = polls.map(({ stv }) => `${stv}\n`).join('');
	const output = runImage('concrete-stv', lines, containerRunner());
	return compareEach(
		inputs,
		readConcreteStvTranscripts(output, polls),
		(input, transcript) => concreteStvComparison(input, count(input), transcript),
		checksOf(checks, 'au-stv-senate/1'),
	);
}

afterAll(() => {
	process.stdout.write(summaryOf('ConcreteSTV', seed, checks));
});

describe('ConcreteSTV', () => {
	// CI picks this by the word "generated" in its title (.github/workflows/ci.yml).
	it(`counts generated polls under au-stv-senate/1 as the engine does (seed ${String(seed)})`, () => {
		const inputs = generatedPolls(
			'au-stv-senate/1',
			seed,
		) as CountInput<AustralianSenateStvRules>[];
		const failures = crossCheck(inputs);
		expect(shownFailures(failures), failuresMessage(failures, inputs.length)).toStrictEqual([]);
	});

	// The largest state comes last, so that a failure shows soonest.
	it.each(senateStates.toReversed())(
		'counts the 2025 Senate golden poll of %s as the engine does',
		async (state) => {
			const zip = await goldenFile('australian-senate-election-2025', preferencesZip(state));
			const { pollUnder } = await senateBallotSet(state, zip);
			const failures = crossCheck([pollUnder('au-stv-senate/1')]);
			expect(failures.flatMap(({ differences }) => differences)).toStrictEqual([]);
		},
	);
});
