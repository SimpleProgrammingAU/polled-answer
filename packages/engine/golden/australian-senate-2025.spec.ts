// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden test of the Australian Senate election, 2025 (docs/methods/datasets.md): each state's and territory's formal preferences, converted by the Senate ballot papers rules, counted under au-stv-senate's spec version 1, and checked at every round against the AEC's distribution of preferences, and against the spec version's own Golden datasets section.

// The AEC's file names, and its candidates, as the golden dataset's options name them.
// cspell:ignore formalpreferences Steph Larissa Slade Tyron Marielle Jacqui Mansell SHELDON BRAGG AYRES FARUQI Mehreen STACEY CICCONE Raffaele PATERSON HODGINS ANANDA RAJAH SCARR MULHOLLAND WHITEAKER BROCKMAN GHOSH Varun STEELE Jordon WHITTEN GROGAN RUSTON HANSON CHANDLER McKIM DOWLING LAMBIE COLBECK POCOCK GALLAGHER McCARTHY Malarndirri Jacinta Nampijinpa LUYKEN HEWES WYLD STAGGARD LUCKMAN

import assert from 'node:assert/strict';

import type { TieBroken } from '@polledanswer/schemas/trace/1';
import { beforeAll, describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { countGolden, eventsOf } from './lib/counts.ts';
import { csvFields, linesIn, type ByteCount } from './lib/csv.ts';
import { goldenFile } from './lib/files.ts';
import { goldenTests } from './lib/golden-tests.ts';
import {
	distributionMismatches,
	readDistribution,
	readSenateBallots,
	senateRounds,
	type Distribution,
} from './lib/senate.ts';
import { zipEntry } from './lib/zip.ts';

const { dataset, files, specVersions } = goldenTests['australian-senate-election-2025'];

// How a count ends: its last option elected with the quota, or as the one of the last two continuing options with more votes (subsection 273(17)).
type Ending = 'With the quota' | 'Under subsection 273(17)';

// A tie for exclusion: the round it's at, the two options with equal votes, the earlier round that breaks it, and each option's votes then. The second option is excluded.
interface ExclusionTie {
	readonly round: number;
	readonly votes: number;
	readonly earlierRound: number;
	readonly kept: readonly [option: string, votes: number];
	readonly excluded: readonly [option: string, votes: number];
}

interface SenatePoll {
	readonly state: string;
	readonly seats: number;
	readonly ballots: number;
	readonly informal: number;
	readonly csvBytes: number;
	readonly quota: number;
	readonly rounds: number;
	readonly ends: Ending;
	readonly elected: readonly string[];
	readonly tie?: ExclusionTie;
}

// Seats, Ballots, Informal and CSV bytes are the golden dataset's Ballots table's (docs/methods/datasets.md, "Australian Senate election, 2025"). Quota, Rounds, Ends, the options elected and the ties are au-stv-senate's spec version 1's, "Golden datasets". The smallest come first, so that a failure shows soonest.
const polls: readonly SenatePoll[] = [
	{
		state: 'NT',
		seats: 2,
		ballots: 106_807,
		informal: 3586,
		csvBytes: 5_935_982,
		quota: 35_603,
		rounds: 24,
		ends: 'With the quota',
		elected: ['C:McCARTHY Malarndirri', 'D:PRICE Jacinta Nampijinpa'],
		tie: {
			round: 8,
			votes: 77,
			earlierRound: 6,
			kept: ['F:HEWES Caine', 77],
			excluded: ['B:LUYKEN Suzette', 68],
		},
	},
	{
		state: 'ACT',
		seats: 2,
		ballots: 293_474,
		informal: 5263,
		csvBytes: 15_760_053,
		quota: 97_825,
		rounds: 22,
		ends: 'With the quota',
		elected: ['B:POCOCK David', 'D:GALLAGHER Katy'],
	},
	{
		state: 'TAS',
		seats: 6,
		ballots: 371_790,
		informal: 12_670,
		csvBytes: 23_418_716,
		quota: 53_113,
		rounds: 127,
		ends: 'With the quota',
		elected: [
			'K:BROWN Carol',
			'B:CHANDLER Claire',
			'F:McKIM Nick',
			'K:DOWLING Richard',
			'G:LAMBIE Jacqui',
			'B:COLBECK Richard Mansell',
		],
		tie: {
			round: 71,
			votes: 1280,
			earlierRound: 66,
			kept: ['K:LUCKMAN Greg', 1264],
			excluded: ['J:STAGGARD Daryl', 1220],
		},
	},
	{
		state: 'SA',
		seats: 6,
		ballots: 1_164_072,
		informal: 38_042,
		csvBytes: 70_791_382,
		quota: 166_297,
		rounds: 136,
		ends: 'With the quota',
		elected: [
			'D:SMITH Marielle',
			'C:ANTIC Alex',
			'D:GROGAN Karen',
			'C:RUSTON Anne',
			'N:HANSON-YOUNG Sarah',
			'D:WALKER Charlotte',
		],
		tie: {
			round: 61,
			votes: 701,
			earlierRound: 58,
			kept: ['C:WYLD Damian', 700],
			excluded: ['G:DAY Bob', 697],
		},
	},
	{
		state: 'WA',
		seats: 6,
		ballots: 1_622_016,
		informal: 43_331,
		csvBytes: 101_052_928,
		quota: 231_717,
		rounds: 169,
		ends: 'Under subsection 273(17)',
		elected: [
			'L:WHITEAKER Ellie',
			'Q:BROCKMAN Slade',
			'L:GHOSH Varun',
			'I:STEELE-JOHN Jordon',
			"Q:O'SULLIVAN Matt",
			'M:WHITTEN Tyron',
		],
	},
	{
		state: 'QLD',
		seats: 6,
		ballots: 3_224_436,
		informal: 101_604,
		csvBytes: 213_061_555,
		quota: 460_634,
		rounds: 243,
		ends: 'With the quota',
		elected: [
			'I:SCARR Paul',
			'J:GREEN Nita',
			'I:McDONALD Susan',
			'J:MULHOLLAND Corinne',
			'P:WATERS Larissa',
			'Q:ROBERTS Malcolm',
		],
	},
	{
		state: 'VIC',
		seats: 6,
		ballots: 4_101_762,
		informal: 130_300,
		csvBytes: 269_933_804,
		quota: 585_967,
		rounds: 289,
		ends: 'Under subsection 273(17)',
		elected: [
			'I:CICCONE Raffaele',
			'A:PATERSON James',
			'I:WALSH Jess',
			'A:HUME Jane',
			'Q:HODGINS-MAY Steph',
			'I:ANANDA-RAJAH Michelle',
		],
	},
	{
		state: 'NSW',
		seats: 6,
		ballots: 4_986_832,
		informal: 232_509,
		csvBytes: 324_178_916,
		quota: 712_405,
		rounds: 249,
		ends: 'Under subsection 273(17)',
		elected: [
			'A:SHELDON Tony',
			'N:BRAGG Andrew',
			'A:AYRES Tim',
			'N:COLLINS Jessica',
			'R:FARUQI Mehreen',
			'F:STACEY Warwick',
		],
	},
];

const distributionsFile = 'SenateDopDownload-31496.zip';
const informalFile = 'SenateInformalByStateDownload-31496.csv';

function preferencesFile(state: string): string {
	return `aec-senate-formalpreferences-31496-${state}.zip`;
}

// Each state's distribution of preferences, and its row of the informal counts.
const distributions = new Map<string, Distribution>();
const informalRows = new Map<string, readonly string[]>();

beforeAll(async () => {
	const zip = await goldenFile(dataset, distributionsFile);
	for (const { state } of polls) {
		const entry = await zipEntry(zip, `SenateStateDOPDownload-31496-${state}.csv`);
		const lines = await Array.fromAsync(linesIn(entry));
		distributions.set(state, readDistribution(lines));
	}
	const informal = readText(await goldenFile(dataset, informalFile));
	// Its first line names the event, and its second the columns.
	const [, header, ...rows] = informal.split(/\r?\n/v).filter((line) => line !== '');
	expect(header).toBe(
		'StateAb,StateNm,FormalVotes,InformalVotes,TotalVotes,InformalPercent,InformalSwing',
	);
	for (const row of rows) {
		const fields = csvFields(row);
		informalRows.set(fields[0] ?? '', fields);
	}
});

// How the count ended: whether its last option elected had the quota in the last round, and, when it hadn't, that one other option was still continuing.
function endingOf(
	totals: Readonly<Record<string, string>>,
	quota: number,
	elected: readonly string[],
	options: readonly string[],
	excluded: ReadonlySet<string>,
): Ending | undefined {
	const last = elected.at(-1);
	if (last === undefined) {
		return undefined;
	}
	if (Number(totals[last]) >= quota) {
		return 'With the quota';
	}
	const continuing = options.filter(
		(option) => !elected.includes(option) && !excluded.has(option),
	);
	return continuing.length === 1 ? 'Under subsection 273(17)' : undefined;
}

describe(dataset, () => {
	it('reads the files the golden dataset lists, and is counted under its spec version', () => {
		const read = [
			...polls.map(({ state }) => preferencesFile(state)),
			distributionsFile,
			informalFile,
		];
		expect(new Set(read)).toStrictEqual(new Set(files));
		expect(read.length).toBe(files.length);
		expect(specVersions).toStrictEqual(['au-stv-senate/1']);
	});

	it.each(polls.map((poll) => [poll.state, poll] as const))(
		'counts %s as the AEC distributes its preferences',
		async (_state, poll) => {
			const distribution = distributions.get(poll.state);
			const informalRow = informalRows.get(poll.state);
			assert.ok(distribution !== undefined && informalRow !== undefined);
			expect(distribution.vacancies).toBe(poll.seats);
			expect(distribution.totalFormalPapers).toBe(poll.ballots);
			expect(distribution.counts.size).toBe(poll.rounds);
			expect(informalRow.slice(2, 4)).toStrictEqual([
				String(poll.ballots),
				String(poll.informal),
			]);

			const zip = await goldenFile(dataset, preferencesFile(poll.state));
			const entry = await zipEntry(
				zip,
				`aec-senate-formalpreferences-31496-${poll.state}.csv`,
			);
			const counted: ByteCount = { bytes: 0 };
			const { layout, ballots, informal } = await readSenateBallots(linesIn(entry, counted));
			expect(counted.bytes).toBe(poll.csvBytes);
			expect(ballots.length).toBe(poll.ballots);
			expect(informal).toBe(0);

			const count = countGolden(
				{
					method: 'au-stv-senate',
					specVersion: 1,
					parameters: { marked: { min: 1, max: 'all' }, seats: poll.seats },
				},
				layout.options,
				ballots,
			);
			expect(
				distributionMismatches(count.trace, distribution, {
					options: layout.options,
					groupColumns: layout.groupColumns,
					ballots: ballots.length,
					seats: poll.seats,
				}),
			).toStrictEqual([]);

			const { quota, rounds } = senateRounds(count.trace);
			expect(quota).toBe(String(poll.quota));
			expect(rounds.length).toBe(poll.rounds);
			expect(count.result.elected).toStrictEqual(poll.elected);
			const excluded = new Set(eventsOf(count, 'OptionExcluded').map(({ option }) => option));
			const lastTotals = rounds.at(-1)?.totals?.totals ?? {};
			expect(endingOf(lastTotals, poll.quota, poll.elected, layout.options, excluded)).toBe(
				poll.ends,
			);

			const ties: TieBroken[] = [];
			if (poll.tie !== undefined) {
				const { round, votes, earlierRound, kept, excluded: out } = poll.tie;
				const tied = rounds[round - 1]?.totals?.totals;
				expect([tied?.[kept[0]], tied?.[out[0]]]).toStrictEqual([
					String(votes),
					String(votes),
				]);
				const earlier = rounds[earlierRound - 1]?.totals?.totals;
				expect([earlier?.[kept[0]], earlier?.[out[0]]]).toStrictEqual([
					String(kept[1]),
					String(out[1]),
				]);
				expect(rounds[round - 1]?.excluded).toStrictEqual([out[0]]);
				ties.push({
					type: 'TieBroken',
					tieBreakPoint: 'tie-for-exclusion',
					round,
					choosing: 1,
					order: [
						{ option: kept[0], settledBy: 'rules' },
						{ option: out[0], settledBy: 'rules' },
					],
				});
			}
			expect(eventsOf(count, 'TieBroken')).toStrictEqual(ties);
		},
	);
});
