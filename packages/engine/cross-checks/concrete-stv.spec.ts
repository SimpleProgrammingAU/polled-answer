// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks against ConcreteSTV (docs/methods/cross-checks.md): Australian Senate STV's spec version 1, counted by the engine and by ConcreteSTV on generated polls and on each state's and territory's poll of the 2025 Senate golden dataset, and compared round by round as lib/comparisons.ts says. It draws its seed at random, unless POLLED_ANSWER_CROSS_CHECK_SEED gives one, so it's outside the engine's rules, as the golden tests are.

// The AEC's file names.
// cspell:ignore formalpreferences

import { afterAll, describe, expect, it } from 'vitest';

import { linesIn } from '../golden/lib/csv.ts';
import { goldenFile } from '../golden/lib/files.ts';
import { goldenTests } from '../golden/lib/golden-tests.ts';
import { lotOrderOf, workedExamplesSeed } from '../golden/lib/lot-order.ts';
import { readSenateBallots } from '../golden/lib/senate.ts';
import { zipEntry } from '../golden/lib/zip.ts';
import { senateZip } from '../performance/lib/senate-zips.ts';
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

const dataset = 'australian-senate-election-2025';

// How fully the polls were compared, for the summary.
const checks = new Map<string, Checks>();

// Each state's and territory's formal preferences zip in the golden dataset, with its state and its
// seats: the golden dataset's files, which list the largest first, reversed, so that a failure
// shows soonest.
const states = goldenTests[dataset].files
	.filter((file) => file.startsWith('aec-senate-formalpreferences-'))
	.map((file) => ({ file, ...senateZip(file) }))
	.toReversed();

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

	it.each(states.map((state) => [state.state, state] as const))(
		'counts the 2025 Senate golden poll of %s as the engine does',
		async (_state, { file, seats, csv }) => {
			const entry = await zipEntry(await goldenFile(dataset, file), csv);
			const { layout, ballots } = await readSenateBallots(linesIn(entry));
			const input: CountInput<AustralianSenateStvRules> = {
				rules: {
					method: 'au-stv-senate',
					specVersion: 1,
					parameters: { marked: { min: 1, max: 'all' }, seats },
				},
				options: layout.options,
				ballots,
				lotOrder: lotOrderOf(workedExamplesSeed, layout.options),
			};
			const failures = crossCheck([input]);
			expect(failures.flatMap(({ differences }) => differences)).toStrictEqual([]);
		},
	);
});
