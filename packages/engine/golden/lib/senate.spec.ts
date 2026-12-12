// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The Senate's golden dataset: a formal preferences file's layout and ballots, and the comparison of a count with a distribution of preferences, on a poll small enough to work out by hand. Of its 11 ballots and 2 seats, ALPHA is elected in round 1 with a surplus of 2, transferred at 1/3 in round 2, which loses a vote to rounding. DELTA is excluded, and its one ballot exhausts in round 3, which leaves GAMMA ahead of BETA for the last seat.

// The Northern Territory's candidates, as its formal preferences file names them.
// cspell:ignore CHIVERS WHYTE Lamaan LUYKEN

import { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { count, type RankedBallot } from '../../src/count.ts';
import {
	distributionMismatches,
	fifteenPlaces,
	readDistribution,
	readSenateBallots,
	senateFileLayout,
	senateRounds,
	type CountedPoll,
} from './senate.ts';

const leading =
	'State,Division,Vote Collection Point Name, Vote Collection Point ID, Batch No, Paper No';

describe('senateFileLayout', () => {
	it('reads the groups, then the candidates, each in its group or none', () => {
		const header = `${leading},A:Sustainable Australia Party,B:,A:CHIVERS Ian,A:WHYTE Lamaan,B:LAWRENCE Lance,B:LUYKEN Suzette,UG:KENNY Que`;
		expect(senateFileLayout(header.split(','))).toStrictEqual({
			options: [
				'A:CHIVERS Ian',
				'A:WHYTE Lamaan',
				'B:LAWRENCE Lance',
				'B:LUYKEN Suzette',
				'UG:KENNY Que',
			],
			groups: [
				['A:CHIVERS Ian', 'A:WHYTE Lamaan'],
				['B:LAWRENCE Lance', 'B:LUYKEN Suzette'],
			],
			groupColumns: 2,
		});
	});

	it("refuses a header that doesn't start with the six columns", () => {
		expect(() => senateFileLayout(['State', 'A:Party', 'A:ONE One', 'A:TWO Two'])).toThrow(
			'A formal preferences file starts with State, Division, Vote Collection Point Name, Vote Collection Point ID, Batch No, Paper No.',
		);
	});

	it('refuses a header with no candidates after its groups', () => {
		expect(() => senateFileLayout(`${leading},A:Party,B:Party`.split(','))).toThrow(
			'A formal preferences file has a column for each candidate after its groups.',
		);
	});

	it('refuses a candidate in a group that has no column', () => {
		expect(() =>
			senateFileLayout(`${leading},A:Party,A:ONE One,A:TWO Two,C:THREE Three`.split(',')),
		).toThrow('The candidate C:THREE Three names a group that has no column.');
	});
});

function linesOf(...lines: string[]): AsyncIterable<string> {
	return Readable.from(lines);
}

describe('readSenateBallots', () => {
	const header = `${leading},A:Party,A:ONE One,A:TWO Two,UG:THREE Three`;

	it('turns each paper into a ballot, those that mean the same sharing one array, and counts the informal', async () => {
		const read = await readSenateBallots(
			linesOf(
				header,
				// Above the line.
				'NT,Solomon,Darwin,1,1,1,1',
				// Below the line, every square, which means the same.
				'NT,Solomon,Darwin,1,1,2,,1,2,3',
				// Below the line, in another order.
				'NT,Solomon,Darwin,1,1,3,,3,1,2',
				// Nothing counted on either side.
				'NT,Solomon,Darwin,1,1,4,2,,,',
			),
		);
		const [first, second, third] = read.ballots;
		expect(read).toStrictEqual({
			layout: {
				options: ['A:ONE One', 'A:TWO Two', 'UG:THREE Three'],
				groups: [['A:ONE One', 'A:TWO Two']],
				groupColumns: 1,
			},
			ballots: [
				['A:ONE One', 'A:TWO Two'],
				['A:ONE One', 'A:TWO Two', 'UG:THREE Three'],
				['A:TWO Two', 'UG:THREE Three', 'A:ONE One'],
			],
			informal: 1,
		});
		expect(second).not.toBe(first);
		expect(third).not.toBe(second);
		const again = await readSenateBallots(
			linesOf(header, 'NT,Solomon,Darwin,1,1,2,,1,2,3', 'NT,Solomon,Darwin,1,1,5,,1,2,3'),
		);
		expect(again.ballots[1]).toBe(again.ballots[0]);
	});

	it('refuses a file with no header', async () => {
		await expect(readSenateBallots(linesOf())).rejects.toThrow(
			'A formal preferences file has a header.',
		);
	});
});

const [alpha, beta, gamma, delta] = ['A:ALPHA Ann', 'A:BETA Bob', 'UG:GAMMA Cat', 'UG:DELTA Dan'];

function repeated(ballot: RankedBallot, times: number): RankedBallot[] {
	return Array.from({ length: times }, () => ballot);
}

const { trace } = count({
	rules: {
		method: 'au-stv-senate',
		specVersion: 1,
		parameters: { marked: { min: 1, max: 'all' }, seats: 2 },
	},
	options: [alpha, beta, gamma, delta],
	ballots: [
		...repeated([alpha, beta], 4),
		...repeated([alpha], 2),
		[beta],
		...repeated([gamma, delta], 2),
		[delta],
		[gamma],
	],
	lotOrder: [alpha, beta, gamma, delta],
});

const columns =
	'State,No Of Vacancies,Total Formal Papers,Quota,Count,Ballot Position,Ticket,Surname,GivenNm,Papers,VoteTransferred,ProgressiveVoteTotal,Transfer Value,Status,Changed,Order Elected,Comment';

const one = '1.000000000000000000000000000';
const third = '0.333333333333333000000000000';
const zero = '0.000000000000000000000000000';

// Each row's count, ballot position, ticket, surname, given name, papers, votes moved, votes, transfer
// value, status, changed and order elected, as the AEC writes them.
const rows: readonly (readonly (string | number)[])[] = [
	[1, 2, ' A', 'ALPHA', 'Ann', 6, 6, 6, one, 'Elected', 'True', 1],
	[1, 3, ' A', 'BETA', 'Bob', 1, 1, 1, one, '', '', 0],
	[1, 4, 'UG', 'GAMMA', 'Cat', 3, 3, 3, one, '', '', 0],
	[1, 5, 'UG', 'DELTA', 'Dan', 1, 1, 1, one, '', '', 0],
	[1, 1001, ' ', 'Exhausted', '', 0, 0, 0, one, '', '', 0],
	[1, 1002, ' ', 'Gain/Loss', '', 0, 0, 0, zero, '', '', 0],
	[2, 2, ' A', 'ALPHA', 'Ann', -6, -2, 4, third, 'Elected', '', 1],
	[2, 3, ' A', 'BETA', 'Bob', 4, 1, 2, third, '', '', 0],
	[2, 4, 'UG', 'GAMMA', 'Cat', 0, 0, 3, zero, '', '', 0],
	[2, 5, 'UG', 'DELTA', 'Dan', 0, 0, 1, zero, 'Excluded', 'True', 0],
	[2, 1001, ' ', 'Exhausted', '', 2, 0, 0, third, '', '', 0],
	[2, 1002, ' ', 'Gain/Loss', '', 0, 1, 1, zero, '', '', 0],
	[3, 2, ' A', 'ALPHA', 'Ann', 0, 0, 4, zero, 'Elected', '', 1],
	[3, 3, ' A', 'BETA', 'Bob', 0, 0, 2, zero, '', '', 0],
	[3, 4, 'UG', 'GAMMA', 'Cat', 0, 0, 3, zero, 'Elected', 'True', 2],
	[3, 5, 'UG', 'DELTA', 'Dan', -1, -1, 0, one, 'Excluded', '', 0],
	[3, 1001, ' ', 'Exhausted', '', 1, 1, 1, one, '', '', 0],
	[3, 1002, ' ', 'Gain/Loss', '', 0, 0, 1, zero, '', '', 0],
];

// The distribution's lines, with these rows changed.
function distributionLines(
	change: (row: (string | number)[]) => (string | number)[] = (row) => row,
): string[] {
	return [
		columns,
		...rows.map((row) => {
			const [countNumber, position, ticket, surname, givenName, ...rest] = change([...row]);
			return [
				'NT',
				2,
				11,
				4,
				countNumber,
				position,
				ticket,
				surname,
				givenName,
				...rest,
				'"ALPHA ,A has 2 surplus vote(s)"',
			].join(',');
		}),
		'',
	];
}

const poll: CountedPoll = {
	options: [alpha, beta, gamma, delta],
	groupColumns: 1,
	ballots: 11,
	seats: 2,
};

function mismatches(change?: (row: (string | number)[]) => (string | number)[]): string[] {
	return distributionMismatches(trace, readDistribution(distributionLines(change)), poll);
}

// Changes one field of the row at a count and ballot position.
function changing(countNumber: number, position: number, index: number, value: string | number) {
	return (row: (string | number)[]): (string | number)[] =>
		row[0] === countNumber && row[1] === position ? row.with(index, value) : row;
}

// Marks BETA elected at count 1 as well as ALPHA.
function alsoElected(row: (string | number)[]): (string | number)[] {
	const elected = changing(1, 3, 9, 'Elected')(row);
	return changing(1, 3, 10, 'True')(elected);
}

describe('readDistribution', () => {
	it("reads the seats, formal papers and quota, and each count's rows", () => {
		const distribution = readDistribution(distributionLines());
		expect(distribution.vacancies).toBe(2);
		expect(distribution.totalFormalPapers).toBe(11);
		expect(distribution.quota).toBe('4');
		expect(distribution.counts.keys().toArray()).toStrictEqual([1, 2, 3]);
		expect(distribution.counts.get(2)?.[0]).toStrictEqual({
			count: 2,
			ballotPosition: 2,
			ticket: ' A',
			surname: 'ALPHA',
			givenName: 'Ann',
			papers: '-6',
			voteTransferred: '-2',
			progressiveVoteTotal: '4',
			transferValue: third,
			status: 'Elected',
			changed: '',
			orderElected: 1,
		});
	});

	it('reads a row cut short as empty in its missing fields', () => {
		const distribution = readDistribution([columns, 'NT,2,11,4,1,1001']);
		expect(distribution.counts.get(1)?.[0]?.surname).toBe('');
	});

	it('refuses a distribution with no rows, or a column missing', () => {
		expect(() => readDistribution([columns])).toThrow(
			'A distribution of preferences has a header row, then rows.',
		);
		expect(() => readDistribution([])).toThrow(
			'A distribution of preferences has a header row, then rows.',
		);
		expect(() => readDistribution([columns.replace('Quota', 'Quotas'), 'NT,2,11,4'])).toThrow(
			'A distribution of preferences has a column Quota.',
		);
	});

	it('refuses rows that disagree on the quota', () => {
		const lines = distributionLines();
		lines[2] = lines[2]?.replace('NT,2,11,4,', 'NT,2,11,5,') ?? '';
		expect(() => readDistribution(lines)).toThrow(
			'A distribution of preferences gives one Quota on every row.',
		);
	});
});

describe('senateRounds', () => {
	it('gives the quota, and each round with its transfer, totals, and options elected and excluded', () => {
		const { quota, rounds } = senateRounds(trace);
		expect(quota).toBe('4');
		const summaries: unknown[] = [];
		for (const { round, transfer, elected, excluded } of rounds) {
			summaries.push([round, transfer?.from, elected, excluded]);
		}
		expect(summaries).toStrictEqual([
			[1, undefined, [alpha], []],
			[2, alpha, [], [delta]],
			[3, delta, [gamma], []],
		]);
	});
});

describe('fifteenPlaces', () => {
	it.each([
		['1/1', '1.000000000000000'],
		['1/3', '0.333333333333333'],
		['1563/37166', '0.042054566001183'],
		['0/1', '0.000000000000000'],
	])('writes %s as %s', (transferValue, written) => {
		expect(fifteenPlaces(transferValue)).toBe(written);
	});
});

describe('distributionMismatches', () => {
	it('finds none in a distribution that matches the count at every count', () => {
		expect(mismatches()).toStrictEqual([]);
	});

	it.each([
		[
			"a candidate's votes",
			changing(2, 3, 7, 3),
			['Count 2, A:BETA Bob: the distribution gives its votes as 3, but the count 2.'],
		],
		[
			'the votes moved',
			changing(2, 3, 6, 2),
			['Count 2, A:BETA Bob: the distribution gives its votes moved as 2, but the count 1.'],
		],
		[
			'the papers received',
			changing(2, 3, 5, 5),
			['Count 2, A:BETA Bob: the distribution gives its papers as 5, but the count 4.'],
		],
		[
			'the papers moved away',
			changing(2, 2, 5, -5),
			['Count 2, A:ALPHA Ann: the distribution gives its papers as -5, but the count -6.'],
		],
		[
			'the transfer value',
			changing(2, 3, 8, '0.333333333333334000000000000'),
			[
				'Count 2, A:BETA Bob: the distribution gives its transfer value as 0.333333333333334, but the count 0.333333333333333.',
			],
		],
		[
			"a transfer value on a row whose papers the count doesn't move",
			changing(3, 2, 8, '1.000000000000000000000000000'),
			[
				'Count 3, A:ALPHA Ann: the distribution gives its transfer value as 1.000000000000000, but the count 0.000000000000000.',
			],
		],
		[
			'a transfer value past 15 places',
			changing(1, 3, 8, '1.000000000000000100000000000'),
			[
				'Count 1, A:BETA Bob: the distribution gives its transfer value as 1.000000000000000100000000000, but the count 1.000000000000000.',
			],
		],
		[
			'the exhausted papers',
			changing(2, 1001, 5, 3),
			['Count 2, Exhausted: the distribution gives its papers as 3, but the count 2.'],
		],
		[
			'the exhausted votes',
			changing(3, 1001, 7, 2),
			['Count 3, Exhausted: the distribution gives its votes as 2, but the count 1.'],
		],
		[
			'the exhausted votes moved',
			changing(3, 1001, 6, 0),
			['Count 3, Exhausted: the distribution gives its votes moved as 0, but the count 1.'],
		],
		[
			'the exhausted transfer value',
			changing(1, 1001, 8, zero),
			[
				'Count 1, Exhausted: the distribution gives its transfer value as 0.000000000000000, but the count 1.000000000000000.',
			],
		],
		[
			'the votes lost to rounding',
			changing(2, 1002, 7, 2),
			['Count 2, Gain/Loss: the distribution gives its votes as 2, but the count 1.'],
		],
		[
			'the votes lost to rounding moved',
			changing(2, 1002, 6, 0),
			['Count 2, Gain/Loss: the distribution gives its votes moved as 0, but the count 1.'],
		],
		[
			"a candidate's name",
			changing(1, 4, 4, 'Kat'),
			[
				'Count 1, ballot position 4: the distribution gives its candidate as UG:GAMMA Kat, but the count UG:GAMMA Cat.',
			],
		],
		[
			'a ballot position',
			changing(1, 5, 1, 6),
			[
				'Count 1: the distribution has no row for UG:DELTA Dan.',
				'Count 1, ballot position 6: the distribution gives its candidate as UG:DELTA Dan, but the count .',
				'Count 1, : the distribution gives its votes as 1, but the count 0.',
				'Count 1, : the distribution gives its votes moved as 1, but the count 0.',
				'Count 1, : the distribution gives its papers as 1, but the count 0.',
				'Count 1, : the distribution gives its transfer value as 1.000000000000000, but the count 0.000000000000000.',
			],
		],
		[
			'the order of election',
			changing(3, 4, 11, 3),
			[
				'Count 3, UG:GAMMA Cat: the distribution gives its place in the order of election as 3, but the count 2.',
			],
		],
		[
			'who is excluded',
			changing(2, 5, 10, ''),
			[
				'Count 2: the distribution gives the options whose status changes as , but the count Excluded UG:DELTA Dan.',
			],
		],
	])('finds a mismatch in %s', (_what, change, found) => {
		expect(mismatches(change)).toStrictEqual(found);
	});

	it('finds more options whose status changes at a count than the count gives', () => {
		expect(mismatches(alsoElected)).toStrictEqual([
			'Count 1: the distribution gives the options whose status changes as Elected A:ALPHA Ann; Elected A:BETA Bob, but the count Elected A:ALPHA Ann.',
		]);
	});

	it('finds a different quota, number of seats, formal papers and number of counts', () => {
		const lines = distributionLines()
			.filter((line) => !line.startsWith('NT,2,11,4,3,'))
			.map((line) => line.replace(/^NT,2,11,4,/v, 'NT,3,12,5,'));
		const distribution = readDistribution(lines);
		expect(distributionMismatches(trace, distribution, poll)).toStrictEqual([
			'The quota: the distribution gives it as 5, but the count 4.',
			'The seats: the distribution gives them as 3, but the count 2.',
			'The formal papers: the distribution gives them as 12, but the count 11.',
			'The counts: the distribution gives their number as 2, but the count 3.',
			'Round 3: the distribution has no count 3.',
		]);
	});

	it('finds a count that has no row for an option, the exhausted votes or the votes lost to rounding', () => {
		const lines = distributionLines().filter(
			(line) => !/^NT,2,11,4,2,(?:3|1001|1002),/v.test(line),
		);
		expect(distributionMismatches(trace, readDistribution(lines), poll)).toStrictEqual([
			'Count 2: the distribution has no row for A:BETA Bob.',
			'Count 2: the distribution has no row for the exhausted votes.',
			'Count 2: the distribution has no row for the votes lost to rounding.',
		]);
	});

	it('finds a round after the first that transfers no papers', () => {
		const events = trace.events.filter((event) => event.type !== 'BallotsTransferred');
		const distribution = readDistribution(distributionLines());
		expect(distributionMismatches({ ...trace, events }, distribution, poll)).toStrictEqual([
			'Round 2: the count transfers no papers.',
			'Round 3: the count transfers no papers.',
		]);
	});
});
