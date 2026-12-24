// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// ConcreteSTV's side of the cross-checks, offline: a poll written as a .stv file, transcripts read back from ConcreteSTV's format or refused, and the engine's counts of small polls compared with transcripts of what ConcreteSTV gave for them, with each rule difference that docs/methods/cross-checks.md writes down.

/* eslint-disable unicorn/no-null -- ConcreteSTV's transcripts write a count that transfers nothing with null. */

import { describe, expect, it } from 'vitest';

import { count, type AustralianSenateStvRules, type CountInput } from '../../src/count.ts';
import { concreteStvComparison, type Comparison } from './comparisons.ts';
import {
	concreteStvPoll,
	readConcreteStvTranscripts,
	type ConcreteStvTranscript,
} from './concrete-stv.ts';

// A count as ConcreteSTV's transcript writes it, with only the fields the cross-checks read.
interface RawCount {
	readonly reason: unknown;
	readonly transferValue?: string | null;
	readonly created?: string;
	readonly elected?: readonly number[];
	readonly notContinuing?: readonly number[];
	readonly votes: readonly number[];
	readonly papers?: readonly number[];
	readonly exhausted?: readonly [votes: number, papers: number];
	readonly rounding?: string;
}

// A transcript's line, as images/concrete-stv writes it.
function rawTranscript(
	quota: number,
	counts: readonly RawCount[],
	elected: readonly number[],
): string {
	const written = counts.map((raw) => {
		return {
			reason: raw.reason,
			portion: { transfer_value: raw.transferValue === undefined ? '1' : raw.transferValue },
			created_transfer_value:
				raw.created === undefined ? null : { transfer_value: raw.created },
			elected: (raw.elected ?? []).map((who) => ({ who, why: 'ReachedQuota' })),
			not_continuing: raw.notContinuing ?? [],
			status: {
				tallies: {
					candidate: raw.votes,
					exhausted: raw.exhausted?.[0] ?? 0,
					rounding: raw.rounding ?? '0',
				},
				papers: {
					candidate: raw.papers ?? raw.votes,
					exhausted: raw.exhausted?.[1] ?? 0,
					rounding: '0',
				},
			},
		};
	});
	return JSON.stringify({ transcript: { quota: { quota }, counts: written, elected } });
}

// A Senate poll whose options' lot order is their order.
function senatePoll(
	options: readonly string[],
	seats: number,
	ballots: readonly (readonly string[])[],
): CountInput<AustralianSenateStvRules> {
	return {
		rules: {
			method: 'au-stv-senate',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' }, seats },
		},
		options,
		ballots,
		lotOrder: options,
	};
}

// A poll's transcript, read from its line.
function transcriptOf(
	input: CountInput<AustralianSenateStvRules>,
	line: string,
): ConcreteStvTranscript {
	const [transcript] = readConcreteStvTranscripts(line, [concreteStvPoll(input)]);
	if (transcript === undefined || typeof transcript === 'string') {
		throw new TypeError('The line is a transcript.');
	}
	return transcript;
}

describe('concreteStvPoll', () => {
	it('writes the options in reverse lot order as the candidates, and each ballot as a paper marked below the line', () => {
		const poll = concreteStvPoll({
			...senatePoll(['a', '__proto__', 'c'], 2, [['a', 'c'], ['__proto__'], ['a', 'c']]),
			lotOrder: ['c', 'a', '__proto__'],
		});
		expect(poll.candidates).toStrictEqual(['__proto__', 'a', 'c']);
		expect(JSON.parse(poll.stv)).toStrictEqual({
			metadata: {
				name: { year: '', authority: 'Polled Answer', name: 'Cross-check', electorate: '' },
				candidates: [{ name: '__proto__' }, { name: 'a' }, { name: 'c' }],
				vacancies: 2,
			},
			atl: [],
			btl: [
				{ candidates: [1, 2], n: 2 },
				{ candidates: [0], n: 1 },
			],
			informal: 0,
		});
		expect(poll.stv).not.toContain('\n');
	});

	it("refuses a ballot that ranks an option the poll hasn't, or ranks options equally", () => {
		expect(() => concreteStvPoll(senatePoll(['a'], 1, [['b']]))).toThrow(
			"A ballot ranks b, which isn't one of the options.",
		);
		const equal = { ...senatePoll(['a', 'b'], 1, []), ballots: [[['a', 'b']]] };
		expect(() =>
			concreteStvPoll(equal as unknown as CountInput<AustralianSenateStvRules>),
		).toThrow('An Australian Senate STV ballot ranks no options equally.');
	});
});

describe('readConcreteStvTranscripts', () => {
	const input = senatePoll(['a', 'b', 'c'], 1, []);
	const polls = [concreteStvPoll(input), concreteStvPoll(input)];

	it("reads each count's transfer, numbers and options, naming each candidate by its option", () => {
		const line = rawTranscript(
			3,
			[
				{ reason: 'FirstPreferenceCount', elected: [2], votes: [1, 0, 5], rounding: '0' },
				{
					reason: { ExcessDistribution: 2 },
					created: '2/5',
					elected: [1],
					notContinuing: [2],
					votes: [1, 3, 3],
					papers: [1, 5, 0],
					rounding: '-1',
					exhausted: [0, 0],
				},
				{
					reason: { Elimination: [0] },
					transferValue: null,
					notContinuing: [0],
					votes: [1, 3, 3],
				},
			],
			[2, 1],
		);
		const [transcript] = readConcreteStvTranscripts(`${line}\n`, [
			polls[0] ?? concreteStvPoll(input),
		]);
		expect(transcript).toStrictEqual({
			quota: '3',
			counts: [
				expect.objectContaining({
					from: undefined,
					transferValue: '1/1',
					elected: ['a'],
					excluded: [],
				}),
				expect.objectContaining({
					from: 'a',
					transferValue: '2/5',
					elected: ['b'],
					excluded: [],
					votesLostToRounding: '-1',
					ballots: new Map([
						['c', '1'],
						['b', '5'],
						['a', '0'],
					]),
				}),
				expect.objectContaining({ from: 'c', transferValue: undefined, excluded: ['c'] }),
			],
			elected: ['a', 'b'],
		});
	});

	it('reads what ConcreteSTV wrote for a poll it could not count', () => {
		const line = rawTranscript(1, [{ reason: 'FirstPreferenceCount', votes: [0, 0, 0] }], []);
		expect(readConcreteStvTranscripts(`! Error: no vacancies \n${line}`, polls)).toStrictEqual([
			'Error: no vacancies',
			expect.objectContaining({ quota: '1' }),
		]);
	});

	it.each([
		['', 'ConcreteSTV gives a line for each of the 2 polls.'],
		['{}\n{}\n{}', 'ConcreteSTV gives a line for each of the 2 polls.'],
		['{}\n{}', "A ConcreteSTV transcript has transcript where it's read."],
		[
			'{"transcript": {"counts": {}}}\n{}',
			"A ConcreteSTV transcript has a list where it's read.",
		],
	])('refuses %j', (text, message) => {
		expect(() => readConcreteStvTranscripts(text, polls)).toThrow(message);
	});

	it.each([
		[
			[{ reason: 'FirstPreferenceCount', votes: [0, 0] }],
			'A ConcreteSTV transcript gives a number for each candidate.',
		],
		[
			[{ reason: 'FirstPreferenceCount', votes: [0, 0, 1.5] }],
			'A ConcreteSTV transcript has 1.5 where a whole number is read.',
		],
		[
			[{ reason: 'FirstPreferenceCount', votes: [0, 0, 0], rounding: 'none' }],
			'A ConcreteSTV transcript has none where a whole number is read.',
		],
		[
			[{ reason: 'FirstPreferenceCount', votes: [0, 0, 0], transferValue: '0.5' }],
			'A ConcreteSTV transcript has 0.5 where a transfer value is read.',
		],
		[
			[{ reason: { ExcessDistribution: 3 }, votes: [0, 0, 0] }],
			"A ConcreteSTV transcript names a candidate 3, which the poll hasn't.",
		],
		[
			[{ reason: { Elimination: 'all' }, votes: [0, 0, 0] }],
			"A ConcreteSTV transcript has a list where it's read.",
		],
		[
			[{ reason: 'Recount', votes: [0, 0, 0] }],
			"A ConcreteSTV transcript has Elimination where it's read.",
		],
		[
			[{ reason: { ExcessDistribution: 'a' }, votes: [0, 0, 0] }],
			"A ConcreteSTV transcript names a candidate a, which the poll hasn't.",
		],
	])('refuses a transcript whose counts are %j', (counts, message) => {
		const line = rawTranscript(1, counts, []);
		expect(() => readConcreteStvTranscripts(`${line}\n${line}`, polls)).toThrow(message);
	});
});

describe('concreteStvComparison', () => {
	// Options a, b and c, with lot order a, b, c, so the candidates c, b and a: a reaches the quota, 3,
	// in round 1, and its surplus elects b in round 2.
	const surplus = senatePoll(['a', 'b', 'c'], 2, [
		...Array.from({ length: 5 }, () => ['a', 'b']),
		['c'],
		['c'],
		['b'],
	]);
	const firstCount: RawCount = { reason: 'FirstPreferenceCount', elected: [2], votes: [2, 1, 5] };
	const surplusCount: RawCount = {
		reason: { ExcessDistribution: 2 },
		created: '2/5',
		elected: [1],
		notContinuing: [2],
		votes: [2, 3, 3],
		papers: [2, 6, 0],
	};
	const surplusCounts = [firstCount, surplusCount];

	it('finds no difference when ConcreteSTV gives the same rounds', () => {
		const transcript = transcriptOf(surplus, rawTranscript(3, surplusCounts, [2, 1]));
		expect(concreteStvComparison(surplus, count(surplus), transcript)).toStrictEqual({
			check: 'full',
			differences: [],
		});
	});

	it('reports each way a round, the quota, the exclusions and the order of election can differ', () => {
		const transcript = transcriptOf(
			surplus,
			rawTranscript(
				4,
				[
					{ ...firstCount, votes: [2, 1, 6], exhausted: [1, 0], rounding: '1' },
					{
						...surplusCount,
						reason: { ExcessDistribution: 1 },
						created: '1/5',
						elected: [],
						papers: [2, 5, 1],
						exhausted: [0, 1],
						notContinuing: [0],
					},
					{ reason: { Elimination: [0] }, votes: [0, 3, 3] },
				],
				[1, 2],
			),
		);
		expect(
			concreteStvComparison(surplus, count(surplus), transcript).differences,
		).toStrictEqual([
			'The quota: the engine gives 3, ConcreteSTV 4.',
			"Round 1, a's votes: the engine gives 5, ConcreteSTV 6.",
			'Round 1, the exhausted votes: the engine gives 0, ConcreteSTV 1.',
			'Round 1, the votes lost to rounding: the engine gives 0, ConcreteSTV 1.',
			'Round 2, the option whose ballots are transferred: the engine gives a, ConcreteSTV b.',
			'Round 2, the transfer value: the engine gives 2/5, ConcreteSTV 1/5.',
			'Round 2, the ballots b gains: the engine gives 5, ConcreteSTV 4.',
			'Round 2, the exhausted ballots: the engine gives 0, ConcreteSTV 1.',
			'Round 2, the options elected: the engine gives ["b"], ConcreteSTV [].',
			'The number of rounds: the engine gives 2, ConcreteSTV 3.',
			'The options excluded: the engine gives [], ConcreteSTV ["c"].',
			'The order of election: the engine gives ["a", "b"], ConcreteSTV ["b", "a"].',
		]);
	});

	it('reports a count that ends before the engine does', () => {
		const transcript = transcriptOf(surplus, rawTranscript(3, [firstCount], [2]));
		expect(
			concreteStvComparison(surplus, count(surplus), transcript).differences,
		).toStrictEqual([
			'The number of rounds: the engine gives 2, ConcreteSTV 1.',
			'The order of election: the engine gives ["a", "b"], ConcreteSTV ["a"].',
		]);
	});

	it('reports a round in which the engine transfers no ballots', () => {
		const counted = count(surplus);
		const events = counted.trace.events.filter(({ type }) => type !== 'BallotsTransferred');
		const transcript = transcriptOf(surplus, rawTranscript(3, surplusCounts, [2, 1]));
		const comparison = concreteStvComparison(
			surplus,
			{ ...counted, trace: { ...counted.trace, events } },
			transcript,
		);
		expect(comparison.differences).toStrictEqual([
			"Round 2: the engine transfers no ballots, ConcreteSTV transfers a's.",
		]);
	});

	it('takes an exclusion of an option with no ballots, which ConcreteSTV counts, as part of the round before it', () => {
		// d has no ballots and is excluded at once, then c, whose ballot elects a.
		const input = senatePoll(['a', 'b', 'c', 'd'], 1, [['a'], ['a'], ['b'], ['c', 'a']]);
		const line = rawTranscript(
			3,
			[
				{ reason: 'FirstPreferenceCount', votes: [0, 1, 1, 2] },
				{
					reason: { Elimination: [0] },
					transferValue: null,
					notContinuing: [0],
					votes: [0, 1, 1, 2],
				},
				{
					reason: { Elimination: [1] },
					elected: [3],
					notContinuing: [1],
					votes: [0, 0, 1, 3],
				},
			],
			[3],
		);
		expect(concreteStvComparison(input, count(input), transcriptOf(input, line))).toStrictEqual(
			{
				check: 'full',
				differences: [],
			},
		);
	});

	it('compares only the quota and round 1 of a poll with fewer options than seats', () => {
		const input = senatePoll(['a'], 2, [['a']]);
		const line = rawTranscript(
			1,
			[
				{ reason: 'FirstPreferenceCount', elected: [], votes: [1] },
				{ reason: { Elimination: [0] }, votes: [0] },
			],
			[],
		);
		expect(concreteStvComparison(input, count(input), transcriptOf(input, line))).toStrictEqual(
			{
				check: 'none',
				differences: [],
			},
		);
		const differing = rawTranscript(2, [{ reason: 'FirstPreferenceCount', votes: [0] }], []);
		expect(
			concreteStvComparison(input, count(input), transcriptOf(input, differing)).differences,
		).toStrictEqual([
			'The quota: the engine gives 1, ConcreteSTV 2.',
			"Round 1, a's votes: the engine gives 1, ConcreteSTV 0.",
		]);
		const empty = rawTranscript(1, [], []);
		expect(
			concreteStvComparison(input, count(input), transcriptOf(input, empty)).differences,
		).toStrictEqual(['The rounds compared: the engine gives 1, ConcreteSTV 0.']);
	});

	it('compares up to a tie of three or more in the order of election that an earlier round tells any apart in, and their election in any order', () => {
		// Round 2 elects every continuing option, as subsection 273(18) does: 1, alice and constructor
		// on 1 vote each, where constructor had 0 in round 1, and __proto__ and carol on 0.
		const options = ['alice', '1', 'constructor', 'carol', 'bob', '__proto__'];
		const input: CountInput<AustralianSenateStvRules> = {
			...senatePoll(options, 6, [
				['bob', 'carol', 'alice', '__proto__', 'constructor', '1'],
				['bob', 'alice', '__proto__', '1', 'constructor', 'carol'],
				['bob', 'constructor', '1', 'alice', 'carol', '__proto__'],
				['alice', 'carol', '__proto__', '1', 'constructor', 'bob'],
				['bob', '__proto__', 'constructor', 'carol', '1', 'alice'],
				['bob', 'constructor', '__proto__', 'alice', '1', 'carol'],
				['1', 'carol', 'bob', 'constructor', '__proto__', 'alice'],
			]),
			lotOrder: ['1', '__proto__', 'carol', 'bob', 'constructor', 'alice'],
		};
		const firstPreferences: RawCount = {
			reason: 'FirstPreferenceCount',
			elected: [2],
			votes: [1, 0, 5, 0, 0, 1],
		};
		const line = rawTranscript(
			2,
			[
				firstPreferences,
				{
					reason: { ExcessDistribution: 2 },
					created: '3/5',
					elected: [5, 1, 0, 4, 3],
					notContinuing: [2],
					votes: [1, 1, 2, 0, 0, 1],
					papers: [2, 2, 0, 1, 1, 1],
					rounding: '2',
				},
			],
			[2, 5, 1, 0, 4, 3],
		);
		expect(concreteStvComparison(input, count(input), transcriptOf(input, line))).toStrictEqual(
			{
				check: 'weaker',
				differences: [],
			},
		);
		const short = rawTranscript(2, [firstPreferences], [2]);
		expect(
			concreteStvComparison(input, count(input), transcriptOf(input, short)),
		).toStrictEqual({
			check: 'weaker',
			differences: ['The rounds compared: the engine gives 2, ConcreteSTV 1.'],
		});
	});

	it('compares only up to a tie that an earlier round splits into groups, though the lot order settles every place', () => {
		// Round 2 elects b, c, d and e on 2 votes each. In round 1, d and e had 2, and b and c 1, so the
		// spec version elects d and e earlier, where ConcreteSTV goes by the lot order alone.
		const input = senatePoll(['a', 'b', 'c', 'd', 'e'], 5, [
			['a', 'b'],
			['a', 'b'],
			['a', 'c'],
			['a', 'c'],
			['a'],
			['a'],
			['b'],
			['c'],
			['d'],
			['d'],
			['e'],
			['e'],
		]);
		const line = rawTranscript(
			3,
			[
				{ reason: 'FirstPreferenceCount', elected: [4], votes: [2, 2, 1, 1, 6] },
				{
					reason: { ExcessDistribution: 4 },
					created: '1/2',
					elected: [3, 2, 1, 0],
					notContinuing: [4],
					votes: [2, 2, 2, 2, 3],
					papers: [2, 2, 3, 3, 0],
					exhausted: [1, 2],
				},
			],
			[4, 3, 2, 1, 0],
		);
		const counted = count(input);
		expect(counted.result.elected).toStrictEqual(['a', 'd', 'e', 'b', 'c']);
		expect(concreteStvComparison(input, counted, transcriptOf(input, line))).toStrictEqual({
			check: 'weaker',
			differences: [],
		});
	});

	it('compares a tie of three or more that no earlier round tells apart fully, its order included', () => {
		// Round 2 elects b, c and d on 2 votes each, and each had 1 in round 1.
		const input = senatePoll(['a', 'b', 'c', 'd'], 4, [
			['a', 'b'],
			['a', 'b'],
			['a', 'c'],
			['a', 'c'],
			['a', 'd'],
			['a', 'd'],
			['b'],
			['c'],
			['d'],
		]);
		const comparisonElecting = (tied: readonly number[]): Comparison => {
			const line = rawTranscript(
				2,
				[
					{ reason: 'FirstPreferenceCount', elected: [3], votes: [1, 1, 1, 6] },
					{
						reason: { ExcessDistribution: 3 },
						created: '2/3',
						elected: tied,
						notContinuing: [3],
						votes: [2, 2, 2, 2],
						papers: [3, 3, 3, 0],
						rounding: '1',
					},
				],
				[3, ...tied],
			);
			return concreteStvComparison(input, count(input), transcriptOf(input, line));
		};
		expect(comparisonElecting([2, 1, 0])).toStrictEqual({ check: 'full', differences: [] });
		expect(comparisonElecting([1, 2, 0])).toStrictEqual({
			check: 'full',
			differences: [
				'Round 2, the options elected: the engine gives ["b", "c", "d"], ConcreteSTV ["c", "b", "d"].',
				'The order of election: the engine gives ["a", "b", "c", "d"], ConcreteSTV ["a", "c", "b", "d"].',
			],
		});
	});

	it("reports a poll ConcreteSTV couldn't count", () => {
		expect(concreteStvComparison(surplus, count(surplus), 'Error: no vacancies')).toStrictEqual(
			{
				check: 'none',
				differences: ["ConcreteSTV couldn't count the poll: Error: no vacancies"],
			},
		);
	});
});
