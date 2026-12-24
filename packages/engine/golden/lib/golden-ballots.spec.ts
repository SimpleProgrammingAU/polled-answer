// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading each golden dataset's ballot set, and making the golden polls that count it, from small files written as its own file is, since the golden datasets' files aren't in the repository. Each reader's own spec tests its Conversion's cases.

// The AEC's file names.
// cspell:ignore formalpreferences

import { describe, expect, it } from 'vitest';

import { countAndCheckTrace } from '../../testing/counting.ts';
import { temporaryFile } from '../../testing/files.ts';
import { zipOf } from '../../testing/zips.ts';
import {
	goldenBallotSet,
	senateBallotSet,
	singleSeatDatasets,
	type SingleSeatDataset,
} from './golden-ballots.ts';
import { goldenTests, type GoldenKey } from './golden-tests.ts';
import { lotOrderOf, workedExamplesSeed } from './lot-order.ts';

const marked = { min: 1, max: 'all' };

// A file written as each single-seat golden dataset's is, what it holds, and whether its ballots can rank options equally.
const files: Readonly<
	Record<
		SingleSeatDataset,
		{
			readonly lines: readonly string[];
			readonly options: readonly string[];
			readonly ballots: readonly unknown[];
			readonly read: Readonly<Record<string, unknown>>;
			readonly equalRankings: boolean;
		}
	>
> = {
	'burlington-mayoral-election-2009': {
		lines: [
			'# ALTERNATIVE NAME 1: Kurt Wright',
			'# ALTERNATIVE NAME 2: Bob Kiss',
			'# ALTERNATIVE NAME 3: Andy Montroll',
			'2: 1,3',
			'1: {1,2},3',
			'1: 2',
		],
		options: ['Kurt Wright', 'Bob Kiss', 'Andy Montroll'],
		ballots: [['Kurt Wright', 'Andy Montroll'], ['Kurt Wright', 'Andy Montroll'], ['Bob Kiss']],
		// An overvote for two options that are both continuing makes a ballot informal.
		read: { informal: 1 },
		equalRankings: false,
	},
	'alaska-special-general-election-2022': {
		lines: [
			'"ballotID","rank1","rank2","rank3","rank4"',
			'"1","Peltola, Mary S.","Begich, Nick","skipped","skipped"',
			'"2","skipped","skipped","skipped","skipped"',
			'"3","Palin, Sarah","skipped","skipped","skipped"',
		],
		options: ['Begich, Nick', 'Palin, Sarah', 'Peltola, Mary S.'],
		ballots: [['Peltola, Mary S.', 'Begich, Nick'], ['Palin, Sarah']],
		read: { rows: 3, informal: 1 },
		equalRankings: false,
	},
	'glasgow-city-council-election-govan-2007': {
		lines: [
			'# ALTERNATIVE NAME 1: Stephen Dornan',
			'# ALTERNATIVE NAME 2: John Flanagan',
			'2: 2,1',
			'1: 1',
		],
		options: ['Stephen Dornan', 'John Flanagan'],
		ballots: [
			['John Flanagan', 'Stephen Dornan'],
			['John Flanagan', 'Stephen Dornan'],
			['Stephen Dornan'],
		],
		read: {
			lines: [
				{ count: 2, ranking: ['John Flanagan', 'Stephen Dornan'] },
				{ count: 1, ranking: ['Stephen Dornan'] },
			],
		},
		equalRankings: false,
	},
	'debian-project-leader-election-2006': {
		lines: [
			'     Option 1--------->: Ari Pollak',
			'   /  Option 2-------->: Steve McIntyre',
			'   |/  Option 3------->: None of the Above',
			'V: 21- 		1d7ba886',
			'V: 112 		5983810b',
		],
		options: ['Ari Pollak', 'Steve McIntyre', 'None of the Above'],
		ballots: [
			['Steve McIntyre', 'Ari Pollak'],
			[['Ari Pollak', 'Steve McIntyre'], 'None of the Above'],
		],
		read: {},
		equalRankings: true,
	},
};

describe('goldenBallotSet', () => {
	it.each(singleSeatDatasets)(
		"reads %s's ballots, and makes the poll that each spec version naming it counts",
		async (dataset) => {
			const { lines, options, ballots, read, equalRankings } = files[dataset];
			const file = temporaryFile('ballots', lines.join('\n'));
			const ballotSet = await goldenBallotSet(dataset, file);
			const lotOrder = lotOrderOf(workedExamplesSeed, options);
			expect(ballotSet).toMatchObject({ options, ballots, lotOrder, read });
			const { specVersions } = goldenTests[dataset];
			for (const key of specVersions) {
				const poll = ballotSet.pollUnder(key);
				const [method] = key.split('/', 1);
				// Instant-runoff's spec version fixes that a ballot ranks no options equally.
				const parameters =
					key === 'instant-runoff/1' ? { marked } : { marked, equalRankings };
				const rules = { method, specVersion: 1, parameters };
				expect(poll, key).toStrictEqual({ rules, options, ballots, lotOrder });
				expect(countAndCheckTrace(poll).result.elected, key).toHaveLength(1);
			}
		},
	);

	it('makes a poll only under a spec version that names the golden dataset and has rules', () => {
		// @ts-expect-error -- Schulze has no spec version 2.
		const uncounted: GoldenKey = 'schulze/2';
		// @ts-expect-error -- Instant-runoff's spec version 1 doesn't name Debian's election.
		const unnamed: GoldenKey<'debian-project-leader-election-2006'> = 'instant-runoff/1';
		const named: GoldenKey<'burlington-mayoral-election-2009'> = 'instant-runoff/1';
		expect([uncounted, unnamed, named]).toHaveLength(3);
	});

	it("refuses a file that isn't there, rather than fetching it", async () => {
		const missing = `${temporaryFile('ballots', '')}-missing`;
		for (const dataset of singleSeatDatasets) {
			await expect(goldenBallotSet(dataset, missing), dataset).rejects.toThrow('ENOENT');
		}
	});
});

describe('senateBallotSet', () => {
	const csv = [
		'State,Division,Vote Collection Point Name, Vote Collection Point ID, Batch No, Paper No,A:Party,A:ONE One,A:TWO Two,UG:THREE Three,UG:FOUR Four',
		'NT,Solomon,Darwin,1,1,1,1',
		'NT,Solomon,Darwin,1,1,2,,2,3,1,4',
		'NT,Solomon,Darwin,1,1,3,2,,,,',
		'',
	].join('\r\n');
	const zip = zipOf([
		{ name: 'aec-senate-formalpreferences-31496-NT.csv', data: Buffer.from(csv) },
	]);

	it("reads a territory's ballots, and makes the poll that fills its seats", async () => {
		const ballotSet = await senateBallotSet('NT', temporaryFile('any-name.zip', zip));
		const options = ['A:ONE One', 'A:TWO Two', 'UG:THREE Three', 'UG:FOUR Four'];
		const ballots = [
			['A:ONE One', 'A:TWO Two'],
			['UG:THREE Three', 'A:ONE One', 'A:TWO Two', 'UG:FOUR Four'],
		];
		const lotOrder = lotOrderOf(workedExamplesSeed, options);
		expect(ballotSet).toMatchObject({
			options,
			ballots,
			lotOrder,
			read: { informal: 1, layout: { groupColumns: 1 }, seats: 2, csvBytes: csv.length },
		});
		const poll = ballotSet.pollUnder('au-stv-senate/1');
		expect(poll).toStrictEqual({
			rules: { method: 'au-stv-senate', specVersion: 1, parameters: { marked, seats: 2 } },
			options,
			ballots,
			lotOrder,
		});
		expect(countAndCheckTrace(poll).result.elected).toHaveLength(2);
	});

	it("refuses another state's zip", async () => {
		const file = temporaryFile('aec-senate-formalpreferences-31496-NT.zip', zip);
		await expect(senateBallotSet('NSW', file)).rejects.toThrow(
			'The zip holds no file "aec-senate-formalpreferences-31496-NSW.csv".',
		);
	});
});
