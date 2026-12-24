// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden test of the Debian Project Leader election, 2006 (docs/methods/datasets.md): its tally sheet's ballots, which rank options equally and leave options unranked, counted under each spec version that names it, against what that spec version's Golden datasets section records.

import { describe, expect, test } from 'vitest';

import scenario from '../../../docs/methods/scenarios/debian-2006.json' with { type: 'json' };
import type { Count, RankedBallot } from '../src/count.ts';
import { countAndCheckTrace } from '../testing/counting.ts';
import {
	defeatsIn,
	defeatsTaken,
	eventsOf,
	headToHeadCountsIn,
	headToHeadCountsOf,
	scoresOf,
	totalsIn,
	type Beat,
	type Tie,
} from './lib/counts.ts';
import { goldenFile } from './lib/files.ts';
import { goldenBallotSet } from './lib/golden-ballots.ts';
import { goldenTests, type GoldenKey } from './lib/golden-tests.ts';
import { groupedBallots, scaledBallots } from './lib/scenarios.ts';

const golden = goldenTests['debian-project-leader-election-2006'];
const { dataset, specVersions } = golden;
const [ballotsFile] = golden.files;

// The head-to-head counts, which Schulze's, Ranked Pairs' and Copeland's spec versions 1 each give in their Golden datasets sections, and the two options that neither beats.
const beats: readonly Beat[] = [
	['Anthony Towns', 'Steve McIntyre', 190, 184],
	['Anthony Towns', 'Jeroen van Wolffelaar', 230, 144],
	['Anthony Towns', 'Andreas Schuldei', 242, 135],
	['Anthony Towns', 'Bill Allombert', 281, 99],
	['Anthony Towns', 'None of the Above', 339, 71],
	['Anthony Towns', 'Ari Pollak', 334, 46],
	['Anthony Towns', 'Jonathan aka Ted Walther', 365, 16],
	['Steve McIntyre', 'Jeroen van Wolffelaar', 230, 123],
	['Steve McIntyre', 'Andreas Schuldei', 233, 124],
	['Steve McIntyre', 'Bill Allombert', 278, 68],
	['Steve McIntyre', 'None of the Above', 344, 53],
	['Steve McIntyre', 'Ari Pollak', 332, 34],
	['Steve McIntyre', 'Jonathan aka Ted Walther', 354, 16],
	['Jeroen van Wolffelaar', 'Bill Allombert', 228, 119],
	['Jeroen van Wolffelaar', 'None of the Above', 319, 75],
	['Jeroen van Wolffelaar', 'Ari Pollak', 310, 40],
	['Jeroen van Wolffelaar', 'Jonathan aka Ted Walther', 341, 20],
	['Andreas Schuldei', 'Bill Allombert', 240, 117],
	['Andreas Schuldei', 'None of the Above', 321, 75],
	['Andreas Schuldei', 'Ari Pollak', 320, 45],
	['Andreas Schuldei', 'Jonathan aka Ted Walther', 352, 16],
	['Bill Allombert', 'None of the Above', 294, 87],
	['Bill Allombert', 'Ari Pollak', 275, 48],
	['Bill Allombert', 'Jonathan aka Ted Walther', 321, 21],
	['None of the Above', 'Ari Pollak', 202, 158],
	['None of the Above', 'Jonathan aka Ted Walther', 301, 73],
	['Ari Pollak', 'Jonathan aka Ted Walther', 246, 61],
];
const ties: readonly Tie[] = [['Jeroen van Wolffelaar', 'Andreas Schuldei', 166]];

// Copeland's spec version 1, "Golden datasets", "Debian Project Leader election, 2006".
const copelandScores = [
	['Anthony Towns', 7],
	['Steve McIntyre', 5],
	['Jeroen van Wolffelaar', 2],
	['Andreas Schuldei', 2],
	['Bill Allombert', -1],
	['None of the Above', -3],
	['Ari Pollak', -5],
	['Jonathan aka Ted Walther', -7],
] as const;

// Borda's spec version 1, "Golden datasets", "Debian Project Leader election, 2006".
const bordaScores = [
	['Steve McIntyre', 1347],
	['Anthony Towns', 1286],
	['Andreas Schuldei', 764],
	['Jeroen van Wolffelaar', 751],
	['Bill Allombert', 110],
	['None of the Above', -984],
	['Ari Pollak', -1217],
	['Jonathan aka Ted Walther', -2057],
] as const;

// Each test that asks for the ballot set gets the same one, whose file is read once.
const it = test.extend('ballotSet', { scope: 'file' }, async () =>
	goldenBallotSet(dataset, await goldenFile(dataset, ballotsFile)),
);

// How many options a ballot marks, those ranked equally included.
function marks(ballot: RankedBallot): number {
	return ballot.reduce((sum, entry) => sum + (typeof entry === 'string' ? 1 : entry.length), 0);
}

// What each spec version's count of the poll is to give.
const checks: Readonly<
	Record<GoldenKey<typeof dataset>, (counted: Count, options: readonly string[]) => void>
> = {
	'schulze/1': (counted, options) => {
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats, ties));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Anthony Towns']);
	},
	'ranked-pairs/1': (counted, options) => {
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats, ties));
		expect(defeatsIn(counted)).toStrictEqual(defeatsTaken(beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Anthony Towns']);
	},
	'copeland/1': (counted, options) => {
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats, ties));
		expect(totalsIn(counted)).toStrictEqual(scoresOf(copelandScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Anthony Towns']);
	},
	'borda/1': (counted) => {
		expect(totalsIn(counted)).toStrictEqual(scoresOf(bordaScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Steve McIntyre']);
	},
};

describe(dataset, () => {
	it('reads its ballots as the Conversion says', ({ ballotSet }) => {
		const { options, ballots } = ballotSet;
		expect(ballots.length).toBe(421);
		const equal = ballots.filter((ballot) => ballot.some((entry) => typeof entry !== 'string'));
		expect(equal.length).toBe(158);
		expect(ballots.filter((ballot) => marks(ballot) === options.length).length).toBe(294);
	});

	it('is a scenario, with every ballot', ({ ballotSet }) => {
		const [whole] = scenario.ballotSets;
		const { options, ballots } = ballotSet;
		expect(scenario.dataset.goldenDataset).toBe(dataset);
		expect(whole?.options).toStrictEqual(options);
		expect(groupedBallots(whole?.ballots ?? [])).toStrictEqual(scaledBallots(ballots));
	});

	it('is counted under every spec version that names it, and no other', () => {
		expect(Object.keys(checks)).toStrictEqual([...specVersions]);
	});

	it.for(specVersions)('gives %s its expected result', (key, { ballotSet }) => {
		checks[key](countAndCheckTrace(ballotSet.pollUnder(key)), ballotSet.options);
	});
});
