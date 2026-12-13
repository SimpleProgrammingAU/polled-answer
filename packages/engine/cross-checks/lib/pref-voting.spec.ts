// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// pref_voting's side of the cross-checks, offline: each ballot type written as the driver in images/pref-voting reads it, identical ballots grouped, instant-runoff's tie-breaker, and the driver's results read back or refused.

import { describe, expect, it } from 'vitest';

import type { CountInput } from '../../src/count.ts';
import { prefVotingPoll, readPrefVotingResults, type PrefVotingRules } from './pref-voting.ts';

const options = ['alice', '__proto__', 'carol'];
const lotOrder = ['carol', 'alice', '__proto__'];
const marked = { min: 1, max: 'all' } as const;

describe('prefVotingPoll', () => {
	it("writes a single-choice ballot as a ranking of its option, by the option's place, grouping identical ballots", () => {
		const poll = prefVotingPoll({
			rules: { method: 'plurality', specVersion: 1, parameters: {} },
			options,
			ballots: ['__proto__', 'carol', '__proto__'],
			lotOrder,
		});
		expect(poll).toStrictEqual({
			method: 'plurality',
			options: 3,
			ballots: [
				{ ballot: [1], count: 2 },
				{ ballot: [2], count: 1 },
			],
		});
	});

	it('writes a multi-choice ballot as 1 for each option it selects and 0 for each it does not', () => {
		const poll = prefVotingPoll({
			rules: { method: 'approval', specVersion: 1, parameters: { marked } },
			options,
			ballots: [['carol', 'alice']],
			lotOrder,
		});
		expect(poll.ballots).toStrictEqual([
			{
				ballot: [
					[0, 1],
					[1, 0],
					[2, 1],
				],
				count: 1,
			},
		]);
	});

	it("writes a scored ballot with every option's score, the scale's min for an unscored option", () => {
		const poll = prefVotingPoll({
			rules: {
				method: 'score',
				specVersion: 1,
				parameters: { marked, scale: { min: -3, max: Number.MAX_SAFE_INTEGER } },
			},
			options,
			ballots: [Object.fromEntries([['__proto__', Number.MAX_SAFE_INTEGER]])],
			lotOrder,
		});
		expect(poll.ballots).toStrictEqual([
			{
				ballot: [
					[0, -3],
					[1, Number.MAX_SAFE_INTEGER],
					[2, -3],
				],
				count: 1,
			},
		]);
	});

	it('writes a ranked ballot as its ranking, with each group a list', () => {
		const poll = prefVotingPoll({
			rules: {
				method: 'schulze',
				specVersion: 1,
				parameters: { marked, equalRankings: true },
			},
			options,
			ballots: [['carol', ['alice', '__proto__']]],
			lotOrder,
		});
		expect(poll).toStrictEqual({
			method: 'schulze',
			options: 3,
			ballots: [{ ballot: [2, [0, 1]], count: 1 }],
		});
	});

	it("gives instant-runoff the lot order reversed, since pref_voting eliminates its tie-breaker's first option first", () => {
		const poll = prefVotingPoll({
			rules: { method: 'instant-runoff', specVersion: 1, parameters: { marked } },
			options,
			ballots: [],
			lotOrder,
		});
		expect(poll).toStrictEqual({
			method: 'instant-runoff',
			options: 3,
			ballots: [],
			tieBreaker: [1, 0, 2],
		});
	});

	it("refuses a ballot that marks an option the poll hasn't", () => {
		expect(() => {
			return prefVotingPoll({
				rules: { method: 'plurality', specVersion: 1, parameters: {} },
				options,
				ballots: ['dave'],
				lotOrder,
			});
		}).toThrow("A ballot marks dave, which isn't one of the options.");
	});
});

describe('readPrefVotingResults', () => {
	const poll: CountInput<PrefVotingRules> = {
		rules: { method: 'copeland', specVersion: 1, parameters: { marked, equalRankings: false } },
		options,
		ballots: [],
		lotOrder,
	};

	it("gives back each option's identifier in a result", () => {
		const output = JSON.stringify([
			{
				winners: [1],
				everyWinner: [0, 1],
				totals: ['1', '-2', '0'],
				headToHead: [
					['0', '2', '1'],
					['1', '0', '3'],
					['4', '5', '0'],
				],
			},
		]);
		const [result] = readPrefVotingResults(output, [poll]);
		expect(result?.winners).toStrictEqual(['__proto__']);
		expect(result?.everyWinner).toStrictEqual(['alice', '__proto__']);
		expect(result?.totals).toStrictEqual(
			new Map([
				['alice', '1'],
				['__proto__', '-2'],
				['carol', '0'],
			]),
		);
		expect(result?.headToHead?.get('carol')?.get('__proto__')).toBe('5');
	});

	it('reads no winners when pref_voting declines to count the poll, and leaves out what it gives none of', () => {
		expect(readPrefVotingResults('[{"winners": null}]', [poll])).toStrictEqual([
			{ winners: undefined },
		]);
	});

	it.each([
		['{}', 'pref_voting gives a result for each of the 1 polls.'],
		['[]', 'pref_voting gives a result for each of the 1 polls.'],
		['[[]]', 'A pref_voting result is an object.'],
		['[null]', 'A pref_voting result is an object.'],
		['[{"winners": 0}]', 'A pref_voting result lists options in an array.'],
		['[{"winners": [3]}]', "A pref_voting result names an option at 3, which the poll hasn't."],
		[
			'[{"winners": [0.5]}]',
			"A pref_voting result names an option at 0.5, which the poll hasn't.",
		],
		[
			'[{"winners": [0], "totals": ["1", "2"]}]',
			"A pref_voting result gives a decimal string for each of the poll's options.",
		],
		[
			'[{"winners": [0], "totals": [1, 2, 3]}]',
			"A pref_voting result gives a decimal string for each of the poll's options.",
		],
		[
			'[{"winners": [0], "totals": "1"}]',
			"A pref_voting result gives a decimal string for each of the poll's options.",
		],
		[
			'[{"winners": [0], "headToHead": "0"}]',
			"A pref_voting result gives a decimal string for each of the poll's options.",
		],
	])('refuses %s', (output, message) => {
		expect(() => readPrefVotingResults(output, [poll])).toThrow(message);
	});
});
