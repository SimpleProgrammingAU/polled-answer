// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks against ConcreteSTV (docs/methods/cross-checks.md): Australian Senate STV's spec version 1, counted by the engine and by ConcreteSTV on generated polls and on each state's and territory's poll of the 2025 Senate golden dataset, and compared round by round as lib/comparisons.ts says. It draws its seed at random, unless POLLED_ANSWER_CROSS_CHECK_SEED gives one, so it's outside the engine's rules, as the golden tests are.

// The AEC's file names.
// cspell:ignore formalpreferences

import { afterAll, describe, expect, it } from 'vitest';

import { linesIn } from '../golden/lib/csv.ts';
import { goldenFile } from '../golden/lib/files.ts';
import { lotOrderOf, workedExamplesSeed } from '../golden/lib/lot-order.ts';
import { readSenateBallots } from '../golden/lib/senate.ts';
import { zipEntry } from '../golden/lib/zip.ts';
import { count, type AustralianSenateStvRules, type CountInput } from '../src/count.ts';
import { concreteStvComparison, type Check } from './lib/comparisons.ts';
import { concreteStvPoll, readConcreteStvTranscripts } from './lib/concrete-stv.ts';
import { containerRunner, runImage } from './lib/containers.ts';
import { crossCheckSeed, generatedPolls, seedVariable } from './lib/samples.ts';

const seed = crossCheckSeed(process.env, () => Math.floor(Math.random() * 2 ** 31));

// How fully the polls were compared, for the summary.
const checks: Record<Check, number> = { full: 0, weaker: 0, none: 0 };

// Each state's and territory's seats, in the 2025 Senate golden dataset, the smallest polls first.
const states = [
	['NT', 2],
	['ACT', 2],
	['TAS', 6],
	['SA', 6],
	['WA', 6],
	['QLD', 6],
	['VIC', 6],
	['NSW', 6],
] as const;

// Counts polls with the engine and with ConcreteSTV, compares each, adds up how fully each was
// compared, and gives each poll that differs, with its differences.
function crossCheck(
	inputs: readonly CountInput<AustralianSenateStvRules>[],
): { readonly poll: CountInput; readonly differences: readonly string[] }[] {
	const polls = inputs.map((input) => concreteStvPoll(input));
	const lines = polls.map(({ stv }) => `${stv}\n`).join('');
	const transcripts = readConcreteStvTranscripts(
		runImage('concrete-stv', lines, containerRunner()),
		polls,
	);
	return inputs.flatMap((input, at) => {
		const { check, differences } = concreteStvComparison(
			input,
			count(input),
			transcripts[at] ?? '',
		);
		checks[check] += 1;
		return differences.length > 0 ? [{ poll: input, differences }] : [];
	});
}

afterAll(() => {
	const { full, weaker, none } = checks;
	process.stdout.write(
		`\nConcreteSTV cross-checks, seed ${String(seed)} (${seedVariable}):\nau-stv-senate/1: ${String(full)} compared fully, ${String(weaker)} weaker, ${String(none)} not compared\n`,
	);
});

describe('ConcreteSTV', () => {
	it(`counts generated polls under au-stv-senate/1 as the engine does (seed ${String(seed)})`, () => {
		const inputs = generatedPolls(
			'au-stv-senate/1',
			seed,
		) as CountInput<AustralianSenateStvRules>[];
		const failures = crossCheck(inputs);
		expect(
			failures
				.slice(0, 5)
				.map(({ poll, differences }) => ({ poll: JSON.stringify(poll), differences })),
			`${String(failures.length)} of ${String(inputs.length)} polls differ`,
		).toStrictEqual([]);
	});

	it.each(states)(
		'counts the 2025 Senate golden poll of %s as the engine does',
		async (state, seats) => {
			const dataset = 'australian-senate-election-2025';
			const zip = await goldenFile(
				dataset,
				`aec-senate-formalpreferences-31496-${state}.zip`,
			);
			const entry = await zipEntry(zip, `aec-senate-formalpreferences-31496-${state}.csv`);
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
