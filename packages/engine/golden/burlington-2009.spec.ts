// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden test of the Burlington mayoral election, 2009 (docs/methods/datasets.md): its ballots, converted as its Conversion says, counted under each spec version that names it, against what that spec version's Golden datasets section records.

import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import type { CountValue, RankedBallot } from '../src/count.ts';
import { burlingtonBallot } from './lib/burlington.ts';
import {
	countGolden,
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
import { goldenTests, type SpecVersionKey } from './lib/golden-tests.ts';
import { readPreflib, type PreflibFile, type PreflibRanking } from './lib/preflib.ts';

const golden = goldenTests['burlington-mayoral-election-2009'];
const { dataset, specVersions } = golden;
const [ballotsFile] = golden.files;

const marked: CountValue = { min: 1, max: 'all' };

// The options the official count still had continuing in each of its rounds, from the golden dataset's Expected result.
const continuing = [
	new Set(['Kurt Wright', 'Bob Kiss', 'Andy Montroll', 'Dan Smith', 'Write-In', 'James Simpson']),
	new Set(['Kurt Wright', 'Bob Kiss', 'Andy Montroll']),
	new Set(['Kurt Wright', 'Bob Kiss']),
];

// The six grouped rankings, in the file's order, and what each converts to, as the golden dataset's Conversion's table gives it.
const grouped: readonly (readonly [PreflibRanking, RankedBallot | undefined])[] = [
	[
		[['Bob Kiss', 'Write-In'], 'Kurt Wright', 'Andy Montroll', 'Dan Smith', 'James Simpson'],
		undefined,
	],
	[
		[['Kurt Wright', 'Write-In'], 'Dan Smith', 'Andy Montroll', 'James Simpson', 'Bob Kiss'],
		undefined,
	],
	[[['Kurt Wright', 'Write-In'], 'Andy Montroll', 'Bob Kiss', 'Dan Smith'], undefined],
	[
		['Andy Montroll', 'Dan Smith', ['James Simpson', 'Kurt Wright'], 'Bob Kiss'],
		['Andy Montroll', 'Dan Smith', 'Kurt Wright', 'Bob Kiss'],
	],
	[
		['Kurt Wright', 'Dan Smith', ['Bob Kiss', 'Andy Montroll']],
		['Kurt Wright', 'Dan Smith'],
	],
	[[['Kurt Wright', 'Write-In'], 'Andy Montroll'], undefined],
];

// Instant-runoff's spec version 1, "Golden datasets", "Burlington mayoral election, 2009".
const rounds: readonly RoundsRow[] = [
	['Kurt Wright', 2951, 2955, 2960, 3294, 4061],
	['Bob Kiss', 2585, 2599, 2605, 2981, 4313],
	['Andy Montroll', 2063, 2067, 2080, 2554, undefined],
	['Dan Smith', 1306, 1315, 1317, undefined, undefined],
	['Write-In', 36, 37, undefined, undefined, undefined],
	['James Simpson', 35, undefined, undefined, undefined, undefined],
	['Exhausted', 0, 3, 14, 147, 602],
];

// The head-to-head counts, which Schulze's, Ranked Pairs' and Copeland's spec versions 1 each give in their Golden datasets sections.
const beats: readonly Beat[] = [
	['Andy Montroll', 'Bob Kiss', 4064, 3476],
	['Andy Montroll', 'Kurt Wright', 4597, 3664],
	['Andy Montroll', 'Dan Smith', 4570, 2997],
	['Andy Montroll', 'James Simpson', 6262, 591],
	['Andy Montroll', 'Write-In', 6657, 100],
	['Bob Kiss', 'Kurt Wright', 4313, 4061],
	['Bob Kiss', 'Dan Smith', 3944, 3576],
	['Bob Kiss', 'James Simpson', 5515, 843],
	['Bob Kiss', 'Write-In', 6148, 113],
	['Kurt Wright', 'Dan Smith', 3971, 3793],
	['Kurt Wright', 'James Simpson', 5271, 1309],
	['Kurt Wright', 'Write-In', 6063, 162],
	['Dan Smith', 'James Simpson', 5570, 721],
	['Dan Smith', 'Write-In', 6057, 113],
	['James Simpson', 'Write-In', 3337, 161],
];

// Copeland's spec version 1, "Golden datasets", "Burlington mayoral election, 2009".
const copelandScores = [
	['Andy Montroll', 5],
	['Bob Kiss', 3],
	['Kurt Wright', 1],
	['Dan Smith', -1],
	['James Simpson', -3],
	['Write-In', -5],
] as const;

// Borda's spec version 1, "Golden datasets", "Burlington mayoral election, 2009".
const bordaScores = [
	['Andy Montroll', 15_322],
	['Bob Kiss', 10_739],
	['Kurt Wright', 8856],
	['Dan Smith', 8674],
	['James Simpson', -15_978],
	['Write-In', -27_613],
] as const;

// The poll, once its file is read.
const poll = {
	file: { alternatives: [], lines: [] } as PreflibFile,
	options: [] as readonly string[],
	ballots: [] as RankedBallot[],
	informal: 0,
};

async function readPoll(): Promise<typeof poll> {
	const file = readPreflib(readFileSync(await goldenFile(dataset, ballotsFile), 'utf8'));
	const ballots: RankedBallot[] = [];
	let informal = 0;
	for (const { count, ranking } of file.lines) {
		const ballot = burlingtonBallot(ranking, continuing);
		for (let each = 0; each < count; each += 1) {
			if (ballot === undefined) {
				informal += 1;
			} else {
				ballots.push(ballot);
			}
		}
	}
	return { file, options: file.alternatives, ballots, informal };
}

beforeAll(async () => {
	Object.assign(poll, await readPoll());
});

const checks: Readonly<Partial<Record<SpecVersionKey, () => void>>> = {
	'instant-runoff/1': () => {
		const counted = countGolden(
			{ method: 'instant-runoff', specVersion: 1, parameters: { marked } },
			poll.options,
			poll.ballots,
		);
		expect(roundsIn(counted)).toStrictEqual(roundsOf(rounds));
		expect(eventsOf(counted, 'OptionExcluded').map(({ option }) => option)).toStrictEqual([
			'James Simpson',
			'Write-In',
			'Dan Smith',
			'Andy Montroll',
		]);
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Bob Kiss']);
	},
	'schulze/1': () => {
		const counted = countGolden(
			{ method: 'schulze', specVersion: 1, parameters: { marked, equalRankings: false } },
			poll.options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(poll.options, beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Andy Montroll']);
	},
	'ranked-pairs/1': () => {
		const counted = countGolden(
			{
				method: 'ranked-pairs',
				specVersion: 1,
				parameters: { marked, equalRankings: false },
			},
			poll.options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(poll.options, beats));
		expect(defeatsIn(counted)).toStrictEqual(defeatsTaken(beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Andy Montroll']);
	},
	'copeland/1': () => {
		const counted = countGolden(
			{ method: 'copeland', specVersion: 1, parameters: { marked, equalRankings: false } },
			poll.options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(poll.options, beats));
		expect(totalsIn(counted)).toStrictEqual(scoresOf(copelandScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Andy Montroll']);
	},
	'borda/1': () => {
		const counted = countGolden(
			{ method: 'borda', specVersion: 1, parameters: { marked, equalRankings: false } },
			poll.options,
			poll.ballots,
		);
		expect(totalsIn(counted)).toStrictEqual(scoresOf(bordaScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Andy Montroll']);
	},
};

describe(dataset, () => {
	it('converts its ballots as the Conversion says', () => {
		expect(poll.file.lines.reduce((sum, { count }) => sum + count, 0)).toBe(8980);
		expect(poll.ballots.length).toBe(8976);
		expect(poll.informal).toBe(4);
		const groupedInFile = poll.file.lines
			.filter(({ ranking }) => ranking.some((entry) => typeof entry !== 'string'))
			.map(({ ranking }) => [ranking, burlingtonBallot(ranking, continuing)]);
		expect(groupedInFile).toStrictEqual(grouped);
	});

	it('is counted under every spec version that names it, and no other', () => {
		expect(Object.keys(checks)).toStrictEqual([...specVersions]);
	});

	it.each(specVersions)('gives %s its expected result', (key) => {
		checks[key]?.();
	});
});
