// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks against pref_voting (docs/methods/cross-checks.md): each spec version cross-checked against it, counted by the engine and by pref_voting on the golden datasets that name it and on generated polls, compared as lib/comparisons.ts says. It draws its seed at random, unless POLLED_ANSWER_CROSS_CHECK_SEED gives one, so it's outside the engine's rules, as the golden tests are.

import { createReadStream } from 'node:fs';

import { afterAll, describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { alaskaOptions, alaskaPoll } from '../golden/lib/alaska.ts';
import { burlingtonPoll } from '../golden/lib/burlington.ts';
import { linesIn } from '../golden/lib/csv.ts';
import { readDebianTally } from '../golden/lib/debian.ts';
import { goldenFile } from '../golden/lib/files.ts';
import { goldenTests } from '../golden/lib/golden-tests.ts';
import { lotOrderOf, workedExamplesSeed } from '../golden/lib/lot-order.ts';
import { preflibBallots, readPreflib } from '../golden/lib/preflib.ts';
import { count, type CountInput, type RankedBallot } from '../src/count.ts';
import { prefVotingComparisons } from './lib/comparisons.ts';
import { containerRunner, runImage } from './lib/containers.ts';
import { isPrefVotingKey, type PrefVotingKey } from './lib/implementations.ts';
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

// A poll's ballots and options, as a golden dataset's golden test reads them.
interface GoldenPoll {
	readonly options: readonly string[];
	readonly ballots: readonly RankedBallot[];
	readonly canRankEqually: boolean;
}

// The one file a single-seat golden dataset's golden test reads, fetched if it isn't kept yet.
async function onlyFile(dataset: keyof typeof goldenTests): Promise<string> {
	const [file] = goldenTests[dataset].files;
	return goldenFile(dataset, file);
}

// The single-seat golden datasets, each read as its golden test reads it.
const goldenPolls = {
	'burlington-mayoral-election-2009': async (): Promise<GoldenPoll> => {
		const file = await onlyFile('burlington-mayoral-election-2009');
		return { ...burlingtonPoll(readText(file)), canRankEqually: false };
	},
	'alaska-special-general-election-2022': async (): Promise<GoldenPoll> => {
		const file = await onlyFile('alaska-special-general-election-2022');
		const { ballots } = await alaskaPoll(linesIn(createReadStream(file)));
		return { options: alaskaOptions, ballots, canRankEqually: false };
	},
	'glasgow-city-council-election-govan-2007': async (): Promise<GoldenPoll> => {
		const read = readPreflib(
			readText(await onlyFile('glasgow-city-council-election-govan-2007')),
		);
		return { options: read.alternatives, ballots: preflibBallots(read), canRankEqually: false };
	},
	'debian-project-leader-election-2006': async (): Promise<GoldenPoll> => {
		const file = await onlyFile('debian-project-leader-election-2006');
		return { ...readDebianTally(readText(file)), canRankEqually: true };
	},
} as const;

// The rules a golden poll is counted under, by spec version, as its golden test counts it.
function goldenRules(key: string, canRankEqually: boolean): PrefVotingRules {
	const marked = { min: 1, max: 'all' } as const;
	const [method] = key.split('/', 1);
	return method === 'instant-runoff'
		? { method, specVersion: 1, parameters: { marked } }
		: ({
				method,
				specVersion: 1,
				parameters: { marked, equalRankings: canRankEqually },
			} as PrefVotingRules);
}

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
	it.each(Object.keys(goldenPolls) as (keyof typeof goldenPolls)[])(
		'counts %s as the engine does, under every spec version that names it',
		async (dataset) => {
			const { options, ballots, canRankEqually } = await goldenPolls[dataset]();
			const lotOrder = lotOrderOf(workedExamplesSeed, options);
			const keys = goldenTests[dataset].specVersions.filter((each) => isPrefVotingKey(each));
			for (const key of keys) {
				const rules = goldenRules(key, canRankEqually);
				const failures = crossCheck(key, [{ rules, options, ballots, lotOrder }]);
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
