// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ScoredBallot } from './ballots.ts';
import { sumTotals, totalsComputed, writtenTotals } from './totals.ts';

// Each scored ballot's members, as Score marks them.
function scored(
	options: readonly string[],
	ballots: readonly ScoredBallot[],
	unmarked = 0,
): Map<string, bigint> {
	return sumTotals({
		options,
		ballots,
		keyOf: JSON.stringify,
		marksOf: (ballot) => Object.entries(ballot),
		unmarked,
	});
}

describe('sumTotals', () => {
	it("starts every option at 0, in the options' order", () => {
		expect([...scored(['carol', 'alice'], [])]).toStrictEqual([
			['carol', 0n],
			['alice', 0n],
		]);
	});

	it('adds what each ballot gives each option, and what it gives those it leaves unmarked', () => {
		const ballots = [{ alice: 3 }, { alice: 3 }, { bob: -1 }];
		expect([...scored(['alice', 'bob'], ballots, -2)]).toStrictEqual([
			['alice', 4n],
			['bob', -5n],
		]);
	});

	it('gives the options a ballot leaves unmarked what a function of the ballot gives, once for each group of ballots that mean the same', () => {
		const asked: (readonly string[])[] = [];
		const totals = sumTotals({
			options: ['alice', 'bob', 'carol'],
			ballots: [['alice'], ['bob', 'carol'], ['alice']],
			keyOf: JSON.stringify,
			marksOf: (ballot) => ballot.map((option) => [option, 2] as const),
			unmarked: (ballot) => {
				asked.push(ballot);
				return -ballot.length;
			},
		});
		expect([...totals]).toStrictEqual([
			['alice', 2n],
			['bob', 0n],
			['carol', 0n],
		]);
		expect(asked).toStrictEqual([['alice'], ['bob', 'carol']]);
	});

	it("counts options named like an object's own properties", () => {
		const options = ['__proto__', 'constructor', 'toString'];
		const ballots = [JSON.parse('{ "__proto__": 2, "constructor": 1 }') as ScoredBallot];
		expect([...scored(options, ballots, -1)]).toStrictEqual([
			['__proto__', 2n],
			['constructor', 1n],
			['toString', -1n],
		]);
	});

	it("refuses a ballot that marks an option that isn't the poll's, rather than skip it", () => {
		expect(() => scored(['alice'], [{ erin: 1 }])).toThrow(RangeError);
		expect(() => scored(['alice'], [JSON.parse('{ "__proto__": 1 }') as ScoredBallot])).toThrow(
			RangeError,
		);
	});

	it('refuses a ballot that marks an option twice, rather than count it twice or once', () => {
		const ballots = [['alice', 'alice']];
		expect(() => {
			return sumTotals({
				options: ['alice', 'bob'],
				ballots,
				keyOf: JSON.stringify,
				marksOf: (ballot) => ballot.map((option) => [option, 1] as const),
				unmarked: 0,
			});
		}).toThrow(RangeError);
	});

	it('gives the totals that adding up each ballot on its own gives', () => {
		const options = ['alice', 'bob', '__proto__', 'constructor'];
		const largest = Number.MAX_SAFE_INTEGER;
		const score = fc.constantFrom(-largest, -2, 0, 3, largest);
		const ballot = fc
			.subarray(options)
			.chain((marked) =>
				fc.tuple(...marked.map((option) => fc.tuple(fc.constant(option), score))),
			)
			.map((pairs): ScoredBallot => Object.fromEntries(pairs));
		fc.assert(
			fc.property(fc.array(ballot, { maxLength: 30 }), score, (ballots, unmarked) => {
				const oneByOne = options.map((option): [string, bigint] => {
					const scores = ballots.map((each) =>
						BigInt(Object.hasOwn(each, option) ? (each[option] ?? 0) : unmarked),
					);
					return [option, scores.reduce((sum, each) => sum + each, 0n)];
				});
				expect([...scored(options, ballots, unmarked)]).toStrictEqual(oneByOne);
			}),
		);
	});

	it('refuses a mark that is not a safe integer', () => {
		expect(() => scored(['alice'], [{ alice: 2.5 }])).toThrow(RangeError);
	});

	it('refuses a value for an unmarked option that is not a safe integer, from a number or a function', () => {
		expect(() => scored(['alice'], [], 2 ** 53)).toThrow(RangeError);
		expect(() => {
			return sumTotals({
				options: ['alice', 'bob'],
				ballots: [['alice']],
				keyOf: JSON.stringify,
				marksOf: (ballot) => ballot.map((option) => [option, 1] as const),
				unmarked: () => 0.5,
			});
		}).toThrow(RangeError);
	});
});

describe('totalsComputed', () => {
	it("writes each total as a decimal string, under the option's own name", () => {
		const { totals } = totalsComputed(new Map([['__proto__', -18_014_398_509_481_982n]]));
		expect(Object.hasOwn(totals, '__proto__')).toBe(true);
		expect(JSON.stringify(totals)).toBe('{"__proto__":"-18014398509481982"}');
	});
});

describe('writtenTotals', () => {
	it("writes each number as a decimal string, under the option's own name, in the map's order", () => {
		const written = writtenTotals(
			new Map([
				['carol', 0n],
				['__proto__', 12n],
				['alice', -3n],
			]),
		);
		expect(Object.hasOwn(written, '__proto__')).toBe(true);
		expect(JSON.stringify(written)).toBe('{"carol":"0","__proto__":"12","alice":"-3"}');
	});
});
