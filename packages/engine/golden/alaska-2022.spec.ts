// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden test of the Alaska special general election, 2022 (docs/methods/datasets.md): its cast vote record's rankings, converted by its Conversion's five rules, counted under each spec version that names it, against what that spec version's Golden datasets section records.

import { createReadStream } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import type { CountValue, RankedBallot } from '../src/count.ts';
import { alaskaBallot, alaskaRankColumns } from './lib/alaska.ts';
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
import { csvFields, linesIn } from './lib/csv.ts';
import { goldenFile } from './lib/files.ts';
import { goldenTests, type SpecVersionKey } from './lib/golden-tests.ts';

const golden = goldenTests['alaska-special-general-election-2022'];
const { dataset, specVersions } = golden;
const [ballotsFile] = golden.files;

const marked: CountValue = { min: 1, max: 'all' };

// The candidates, as the file writes them, which the Conversion makes the options.
const options = ['Begich, Nick', 'Palin, Sarah', 'Peltola, Mary S.'];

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

// The poll, once its file is read.
const poll = { rows: 0, informal: 0, ballots: [] as RankedBallot[] };

async function readPoll(): Promise<typeof poll> {
	const file = await goldenFile(dataset, ballotsFile);
	const lines = linesIn(createReadStream(file));
	const read: typeof poll = { rows: 0, informal: 0, ballots: [] };
	let rankColumns: number[] | undefined;
	for await (const line of lines) {
		const fields = csvFields(line);
		if (rankColumns === undefined) {
			rankColumns = alaskaRankColumns.map((column) => fields.indexOf(column));
			expect(rankColumns).not.toContain(-1);
			continue;
		}
		read.rows += 1;
		const ballot = alaskaBallot(rankColumns.map((column) => fields[column] ?? ''));
		if (ballot === undefined) {
			read.informal += 1;
		} else {
			read.ballots.push(ballot);
		}
	}
	return read;
}

beforeAll(async () => {
	Object.assign(poll, await readPoll());
});

const checks: Readonly<Partial<Record<SpecVersionKey, () => void>>> = {
	'instant-runoff/1': () => {
		const counted = countGolden(
			{ method: 'instant-runoff', specVersion: 1, parameters: { marked } },
			options,
			poll.ballots,
		);
		expect(roundsIn(counted)).toStrictEqual(roundsOf(rounds));
		expect(eventsOf(counted, 'OptionExcluded').map(({ option }) => option)).toStrictEqual([
			'Begich, Nick',
		]);
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Peltola, Mary S.']);
	},
	'schulze/1': () => {
		const counted = countGolden(
			{ method: 'schulze', specVersion: 1, parameters: { marked, equalRankings: false } },
			options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
	'ranked-pairs/1': () => {
		const counted = countGolden(
			{
				method: 'ranked-pairs',
				specVersion: 1,
				parameters: { marked, equalRankings: false },
			},
			options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
		expect(defeatsIn(counted)).toStrictEqual(defeatsTaken(beats));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
	'copeland/1': () => {
		const counted = countGolden(
			{ method: 'copeland', specVersion: 1, parameters: { marked, equalRankings: false } },
			options,
			poll.ballots,
		);
		expect(headToHeadCountsIn(counted)).toStrictEqual(headToHeadCountsOf(options, beats));
		expect(totalsIn(counted)).toStrictEqual(scoresOf(copelandScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
	'borda/1': () => {
		const counted = countGolden(
			{ method: 'borda', specVersion: 1, parameters: { marked, equalRankings: false } },
			options,
			poll.ballots,
		);
		expect(totalsIn(counted)).toStrictEqual(scoresOf(bordaScores));
		expect(eventsOf(counted, 'TieBroken')).toStrictEqual([]);
		expect(counted.result.elected).toStrictEqual(['Begich, Nick']);
	},
};

describe(dataset, () => {
	it('converts its ballots as the Conversion says', () => {
		expect(poll.rows).toBe(192_289);
		expect(poll.ballots.length).toBe(188_582);
		expect(poll.informal).toBe(3707);
	});

	it('is counted under every spec version that names it, and no other', () => {
		expect(Object.keys(checks)).toStrictEqual([...specVersions]);
	});

	it.each(specVersions)('gives %s its expected result', (key) => {
		checks[key]?.();
	});
});
