// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks against pref_voting (docs/methods/cross-checks.md): each spec version cross-checked against it, counted by the engine and by pref_voting on the golden datasets that name it and on generated polls, compared as lib/comparisons.ts says. It draws its seed at random, unless POLLED_ANSWER_CROSS_CHECK_SEED gives one, so it's outside the engine's rules, as the golden tests are.

import assert from 'node:assert/strict';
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
import { prefVotingComparisons, type Check } from './lib/comparisons.ts';
import { containerRunner, runImage } from './lib/containers.ts';
import {
	prefVotingPoll,
	readPrefVotingResults,
	type PrefVotingKey,
	type PrefVotingRules,
} from './lib/pref-voting.ts';
import { crossCheckSeed, generatedPolls, seedVariable } from './lib/samples.ts';

const seed = crossCheckSeed(process.env, () => Math.floor(Math.random() * 2 ** 31));

// Each spec version cross-checked against pref_voting.
const keys = Object.keys(prefVotingComparisons) as PrefVotingKey[];

// How fully each spec version's polls were compared, for the summary.
const checks = new Map<string, Record<Check, number>>();

// A poll's ballots and options, as a golden dataset's golden test reads them.
interface GoldenPoll {
	readonly options: readonly string[];
	readonly ballots: readonly RankedBallot[];
	readonly canRankEqually: boolean;
}

// The single-seat golden datasets, each read as its golden test reads it.
const goldenPolls = {
	'burlington-mayoral-election-2009': async (): Promise<GoldenPoll> => {
		const file = await goldenFile('burlington-mayoral-election-2009', '00005-00000002.toi');
		return { ...burlingtonPoll(readText(file)), canRankEqually: false };
	},
	'alaska-special-general-election-2022': async (): Promise<GoldenPoll> => {
		const file = await goldenFile(
			'alaska-special-general-election-2022',
			'Alaska_20220816_USHouse_Special.csv',
		);
		const { ballots } = await alaskaPoll(linesIn(createReadStream(file)));
		return { options: alaskaOptions, ballots, canRankEqually: false };
	},
	'glasgow-city-council-election-govan-2007': async (): Promise<GoldenPoll> => {
		const file = await goldenFile(
			'glasgow-city-council-election-govan-2007',
			'00008-00000009.soi',
		);
		const read = readPreflib(readText(file));
		return { options: read.alternatives, ballots: preflibBallots(read), canRankEqually: false };
	},
	'debian-project-leader-election-2006': async (): Promise<GoldenPoll> => {
		const file = await goldenFile('debian-project-leader-election-2006', 'vote_002_tally.txt');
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
function crossCheck(
	key: PrefVotingKey,
	inputs: readonly CountInput<PrefVotingRules>[],
): { readonly poll: CountInput; readonly differences: readonly string[] }[] {
	const polls = JSON.stringify(inputs.map((input) => prefVotingPoll(input)));
	const output = runImage('pref-voting', polls, containerRunner());
	const results = readPrefVotingResults(output, inputs);
	const ofKey = checks.get(key) ?? { full: 0, weaker: 0, none: 0 };
	checks.set(key, ofKey);
	const compare = prefVotingComparisons[key];
	return inputs.flatMap((input, at) => {
		const result = results[at];
		assert.ok(result !== undefined);
		const { check, differences } = compare(count(input), result);
		ofKey[check] += 1;
		return differences.length > 0 ? [{ poll: input, differences }] : [];
	});
}

afterAll(() => {
	const lines = [...checks].map(
		([key, { full, weaker, none }]) =>
			`${key}: ${String(full)} compared fully, ${String(weaker)} weaker, ${String(none)} not compared`,
	);
	process.stdout.write(
		`\npref_voting cross-checks, seed ${String(seed)} (${seedVariable}):\n${lines.join('\n')}\n`,
	);
});

describe('pref_voting', () => {
	it.each(Object.keys(goldenPolls) as (keyof typeof goldenPolls)[])(
		'counts %s as the engine does, under every spec version that names it',
		async (dataset) => {
			const { options, ballots, canRankEqually } = await goldenPolls[dataset]();
			const lotOrder = lotOrderOf(workedExamplesSeed, options);
			const keys = goldenTests[dataset].specVersions.filter(
				(key): key is PrefVotingKey => key !== 'au-stv-senate/1',
			);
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

	it.each(keys)(
		`counts generated polls under %s as the engine does (seed ${String(seed)})`,
		(key) => {
			const inputs = generatedPolls(key, seed) as CountInput<PrefVotingRules>[];
			const failures = crossCheck(key, inputs);
			expect(
				failures
					.slice(0, 5)
					.map(({ poll, differences }) => ({ poll: JSON.stringify(poll), differences })),
				`${String(failures.length)} of ${String(inputs.length)} polls differ`,
			).toStrictEqual([]);
		},
	);
});
