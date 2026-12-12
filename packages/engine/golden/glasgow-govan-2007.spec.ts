// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden test of the Glasgow City Council election, Govan, 2007 (docs/methods/datasets.md): its ballots, as PrefLib's file gives them, counted as an election of one under each spec version that names it, against what that spec version's Golden datasets section records. Its three leading options go round in a cycle, so it's the one golden poll that reaches a tie-break point, under Copeland, which the worked examples' seed breaks.

import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import type { CountValue, RankedBallot } from '../src/count.ts';
import {
	countGolden,
	defeatsIn,
	defeatsTaken,
	eventsOf,
	headToHeadCountsIn,
	headToHeadCountsOf,
	scoresOf,
	totalsIn,
	type Beat,
} from './lib/counts.ts';
import { goldenFile } from './lib/files.ts';
import { goldenTests, type SpecVersionKey } from './lib/golden-tests.ts';
import { lotOf, workedExamplesSeed } from './lib/lot-order.ts';
import { readPreflib, type PreflibFile } from './lib/preflib.ts';

const golden = goldenTests['glasgow-city-council-election-govan-2007'];
const { dataset, specVersions } = golden;
const [ballotsFile] = golden.files;

const parameters = { marked: { min: 1, max: 'all' } as CountValue, equalRankings: false };

// The head-to-head counts, which Schulze's, Ranked Pairs' and Copeland's spec versions 1 each give in their Golden datasets sections.
const beats: readonly Beat[] = [
	['John Flanagan', 'Allison Hunter', 3654, 3568],
	['Allison Hunter', 'Stephen Dornan', 3578, 3557],
	['Stephen Dornan', 'John Flanagan', 2992, 2390],
	['John Flanagan', 'Shaukat Butt', 3226, 2201],
	['John Flanagan', 'Michael Cobley', 3953, 1482],
	['John Flanagan', 'Will Jess', 4029, 1608],
	['John Flanagan', 'Irene Lang', 4023, 1431],
	['John Flanagan', 'Patricia Mcintyre', 4145, 1041],
	['John Flanagan', 'George Douglas Mcnee', 4133, 967],
	['John Flanagan', 'Carolina Perez', 4155, 731],
	['John Flanagan', 'Alan L Hughes', 4198, 586],
	['Allison Hunter', 'Shaukat Butt', 3641, 3162],
	['Allison Hunter', 'Michael Cobley', 3826, 1214],
	['Allison Hunter', 'Will Jess', 3866, 1118],
	['Allison Hunter', 'Irene Lang', 3843, 1047],
	['Allison Hunter', 'Patricia Mcintyre', 3986, 878],
	['Allison Hunter', 'George Douglas Mcnee', 4015, 808],
	['Allison Hunter', 'Carolina Perez', 3999, 501],
	['Allison Hunter', 'Alan L Hughes', 4035, 560],
	['Stephen Dornan', 'Shaukat Butt', 3089, 2165],
	['Stephen Dornan', 'Michael Cobley', 3905, 1458],
	['Stephen Dornan', 'Will Jess', 3965, 1630],
	['Stephen Dornan', 'Irene Lang', 3944, 1458],
	['Stephen Dornan', 'Patricia Mcintyre', 4074, 1046],
	['Stephen Dornan', 'George Douglas Mcnee', 4060, 966],
	['Stephen Dornan', 'Carolina Perez', 4090, 743],
	['Stephen Dornan', 'Alan L Hughes', 4119, 593],
	['Shaukat Butt', 'Michael Cobley', 3392, 1464],
	['Shaukat Butt', 'Will Jess', 3471, 1635],
	['Shaukat Butt', 'Irene Lang', 3461, 1540],
	['Shaukat Butt', 'Patricia Mcintyre', 3562, 1086],
	['Shaukat Butt', 'George Douglas Mcnee', 3544, 1000],
	['Shaukat Butt', 'Carolina Perez', 3578, 762],
	['Shaukat Butt', 'Alan L Hughes', 3612, 630],
	['Michael Cobley', 'Will Jess', 1555, 1521],
	['Michael Cobley', 'Irene Lang', 1706, 1692],
	['Michael Cobley', 'Patricia Mcintyre', 1751, 1002],
	['Michael Cobley', 'George Douglas Mcnee', 1816, 969],
	['Michael Cobley', 'Carolina Perez', 1845, 771],
	['Michael Cobley', 'Alan L Hughes', 1856, 610],
	['Will Jess', 'Irene Lang', 1743, 1564],
	['Will Jess', 'Patricia Mcintyre', 1853, 1095],
	['Will Jess', 'George Douglas Mcnee', 1905, 921],
	['Will Jess', 'Carolina Perez', 1894, 665],
	['Will Jess', 'Alan L Hughes', 1886, 701],
	['Irene Lang', 'Patricia Mcintyre', 1880, 1168],
	['Irene Lang', 'George Douglas Mcnee', 1877, 996],
	['Irene Lang', 'Carolina Perez', 1800, 587],
	['Irene Lang', 'Alan L Hughes', 1850, 730],
	['Patricia Mcintyre', 'George Douglas Mcnee', 1164, 1067],
	['Patricia Mcintyre', 'Carolina Perez', 1276, 922],
	['Patricia Mcintyre', 'Alan L Hughes', 1136, 627],
	['George Douglas Mcnee', 'Carolina Perez', 1195, 847],
	['George Douglas Mcnee', 'Alan L Hughes', 1127, 689],
	['Carolina Perez', 'Alan L Hughes', 919, 778],
];

// Schulze's spec version 1, "Golden datasets": the three cycle options' strengths over each other, each the winner's and the loser's count of its weakest defeat.
const strengths = [
	['John Flanagan', 'Allison Hunter', 3654, 3568],
	['John Flanagan', 'Stephen Dornan', 3578, 3557],
	['Allison Hunter', 'John Flanagan', 2992, 2390],
	['Allison Hunter', 'Stephen Dornan', 3578, 3557],
	['Stephen Dornan', 'John Flanagan', 2992, 2390],
	['Stephen Dornan', 'Allison Hunter', 2992, 2390],
] as const;

// Copeland's spec version 1, "Golden datasets", "Glasgow City Council election, Govan, 2007".
const copelandScores = [
	['Stephen Dornan', 8],
	['John Flanagan', 8],
	['Allison Hunter', 8],
	['Shaukat Butt', 4],
	['Michael Cobley', 2],
	['Will Jess', 0],
	['Irene Lang', -2],
	['Patricia Mcintyre', -4],
	['George Douglas Mcnee', -6],
	['Carolina Perez', -8],
	['Alan L Hughes', -10],
] as const;

// The three options tied for first, in the poll's order, and their lots, from the same section.
const lots = [
	['Stephen Dornan', '3bc43f2853873290834219f5bb0e7289486201b33f3bdb0912a8fcd9720ab0c3'],
	['John Flanagan', '746a471b0ed66a45eb5857838c999f02fb6a2914b4fc9de88c21fe41d123f486'],
	['Allison Hunter', 'a3511f521cfd265b16121e911f3b4960a0b90ae0fca895b5a4aad4c7ddae0976'],
] as const;

// Borda's spec version 1, "Golden datasets", "Glasgow City Council election, Govan, 2007".
const bordaScores = [
	['Allison Hunter', 21_858],
	['Stephen Dornan', 21_768],
	['John Flanagan', 21_299],
	['Shaukat Butt', 14_075],
	['Will Jess', -5039],
	['Michael Cobley', -5494],
	['Irene Lang', -6062],
	['Patricia Mcintyre', -12_975],
	['George Douglas Mcnee', -14_034],
	['Carolina Perez', -17_162],
	['Alan L Hughes', -18_234],
] as const;

// The poll, once its file is read.
const poll = {
	file: { alternatives: [], lines: [] } as PreflibFile,
	options: [] as readonly string[],
	ballots: [] as RankedBallot[],
};

async function readPoll(): Promise<typeof poll> {
	const file = readPreflib(readFileSync(await goldenFile(dataset, ballotsFile), 'utf8'));
	const ballots: RankedBallot[] = [];
	for (const { count, ranking } of file.lines) {
		for (let each = 0; each < count; each += 1) {
			ballots.push(ranking);
		}
	}
	return { file, options: file.alternatives, ballots };
}

beforeAll(async () => {
	Object.assign(poll, await readPoll());
});

// Whether a ballot ranks each option at most once, as the Conversion says every ballot does.
function hasNoOptionTwice(ballot: RankedBallot): boolean {
	const ranked = new Set(ballot);
	return ranked.size === ballot.length;
}

const checks: Readonly<Partial<Record<SpecVersionKey, () => void>>> = {
	'schulze/1': () => {
		const counted = countGolden(
			{ method: 'schulze', specVersion: 1, parameters },
			poll.options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(poll.options, beats));
		const [computed] = eventsOf(counted, 'StrengthsComputed');
		for (const [over, under, winnerCount, loserCount] of strengths) {
			expect(computed?.strengths[over]?.[under]).toStrictEqual({
				winnerCount: String(winnerCount),
				loserCount: String(loserCount),
			});
		}
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['John Flanagan']);
	},
	'ranked-pairs/1': () => {
		const counted = countGolden(
			{ method: 'ranked-pairs', specVersion: 1, parameters },
			poll.options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(poll.options, beats));
		expect(defeatsIn(counted)).toStrictEqual(
			defeatsTaken(beats, [['Allison Hunter', 'Stephen Dornan']]),
		);
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Stephen Dornan']);
	},
	'copeland/1': () => {
		const counted = countGolden(
			{ method: 'copeland', specVersion: 1, parameters },
			poll.options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(poll.options, beats));
		expect(totalsIn(counted)).toStrictEqual(scoresOf(copelandScores));
		for (const [option, lot] of lots) {
			expect(lotOf(workedExamplesSeed, option)).toBe(lot);
		}
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([
			{
				type: 'TieBroken',
				tieBreakPoint: 'tie-for-first',
				choosing: 1,
				order: lots.map(([option]) => ({ option, settledBy: 'lotOrder' })),
			},
		]);
		expect(counted.result.elected).toStrictEqual(['Stephen Dornan']);
	},
	'borda/1': () => {
		const counted = countGolden(
			{ method: 'borda', specVersion: 1, parameters },
			poll.options,
			poll.ballots,
		);
		expect(totalsIn(counted)).toStrictEqual(scoresOf(bordaScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Allison Hunter']);
	},
};

describe(dataset, () => {
	it('reads its ballots as the Conversion says', () => {
		expect(poll.ballots.length).toBe(9560);
		expect(poll.file.lines.length).toBe(2306);
		expect(poll.ballots.filter((ballot) => ballot.length === poll.options.length).length).toBe(
			369,
		);
		expect(
			poll.ballots.every((ballot) => ballot.every((entry) => typeof entry === 'string')),
		).toBe(true);
		expect(poll.ballots.every((ballot) => hasNoOptionTwice(ballot))).toBe(true);
	});

	it('is counted under every spec version that names it, and no other', () => {
		expect(Object.keys(checks)).toStrictEqual([...specVersions]);
	});

	it.each(specVersions)('gives %s its expected result', (key) => {
		checks[key]?.();
	});
});
