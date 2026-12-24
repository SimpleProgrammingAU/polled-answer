// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden test of the Alaska special general election, 2022 (docs/methods/datasets.md): its cast vote record's rankings, converted by its Conversion's five rules, counted under each spec version that names it, against what that spec version's Golden datasets section records.

import { describe, expect, test } from 'vitest';

import scenario from '../../../docs/methods/scenarios/alaska-2022.json' with { type: 'json' };
import type { Count } from '../src/count.ts';
import { countAndCheckTrace } from '../testing/counting.ts';
import { alaskaOptions as options } from './lib/alaska.ts';
import {
	defeatsIn,
	defeatsTaken,
	eventsOf,
	headToHeadCountsIn,
	headToHeadCountsOf,
	roundsIn,
	roundsOf,
	scoresOf,
	totalsIn,
	type Beat,
	type RoundsRow,
} from './lib/counts.ts';
import { goldenFile } from './lib/files.ts';
import { goldenBallotSet } from './lib/golden-ballots.ts';
import { goldenTests, type GoldenKey } from './lib/golden-tests.ts';
import { groupedBallots, scaledBallots } from './lib/scenarios.ts';

const golden = goldenTests['alaska-special-general-election-2022'];
const { dataset, specVersions } = golden;
const [ballotsFile] = golden.files;

// Instant-runoff's spec version 1, "Golden datasets", "Alaska special general election, 2022".
const rounds: readonly RoundsRow[] = [
	['Peltola, Mary S.', 75_799, 91_266],
	['Palin, Sarah', 58_973, 86_026],
	['Begich, Nick', 53_810, undefined],
	['Exhausted', 0, 11_290],
];

// The head-to-head counts, which Schulze's, Ranked Pairs' and Copeland's spec versions 1 each give in their Golden datasets sections.
const beats: readonly Beat[] = [
	['Begich, Nick', 'Peltola, Mary S.', 87_859, 79_451],
	['Begich, Nick', 'Palin, Sarah', 101_217, 63_618],
	['Peltola, Mary S.', 'Palin, Sarah', 91_266, 86_026],
];

// Copeland's spec version 1, "Golden datasets", "Alaska special general election, 2022".
const copelandScores = [
	['Begich, Nick', 2],
	['Peltola, Mary S.', 0],
	['Palin, Sarah', -2],
] as const;

// Borda's spec version 1, "Golden datasets", "Alaska special general election, 2022".
const bordaScores = [
	['Begich, Nick', 46_007],
	['Peltola, Mary S.', -3168],
	['Palin, Sarah', -42_839],
] as const;

// Each test that asks for the ballot set gets the same one, whose file is read once.
const it = test.extend('ballotSet', { scope: 'file' }, async () =>
	goldenBallotSet(dataset, await goldenFile(dataset, ballotsFile)),
);

// What each spec version's count of the poll is to give.
const checks: Readonly<Record<GoldenKey<typeof dataset>, (counted: Count) => void>> = {
	'instant-runoff/1': (counted) => {
		expect(roundsIn(counted)).toStrictEqual(roundsOf(rounds));
		expect(eventsOf(counted, 'OptionExcluded').map(({ option }) => option)).toStrictEqual([
			'Begich, Nick',
		]);
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Peltola, Mary S.']);
	},
	'schulze/1': (counted) => {
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
	'ranked-pairs/1': (counted) => {
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
		expect(defeatsIn(counted)).toStrictEqual(defeatsTaken(beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
	'copeland/1': (counted) => {
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
		expect(totalsIn(counted)).toStrictEqual(scoresOf(copelandScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
	'borda/1': (counted) => {
		expect(totalsIn(counted)).toStrictEqual(scoresOf(bordaScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
};

describe(dataset, () => {
	it('converts its ballots as the Conversion says', ({ ballotSet }) => {
		const { ballots, read } = ballotSet;
		expect(read.rows).toBe(192_289);
		expect(ballots.length).toBe(188_582);
		expect(read.informal).toBe(3707);
	});

	it('is a scenario, with one ballot for each 1,000 with each ranking, rounded', ({
		ballotSet,
	}) => {
		const [scaled] = scenario.ballotSets;
		expect(scenario.dataset.goldenDataset).toBe(dataset);
		expect(scaled?.options).toStrictEqual(options);
		const ballots = groupedBallots(scaled?.ballots ?? []);
		expect(ballots).toStrictEqual(scaledBallots(ballotSet.ballots, 1000));
		expect(ballots.values().reduce((sum, count) => sum + count, 0)).toBe(189);
	});

	it('is counted under every spec version that names it, and no other', () => {
		expect(Object.keys(checks)).toStrictEqual([...specVersions]);
	});

	it.for(specVersions)('gives %s its expected result', (key, { ballotSet }) => {
		checks[key](countAndCheckTrace(ballotSet.pollUnder(key)));
	});
});
