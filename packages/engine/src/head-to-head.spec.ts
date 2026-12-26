// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import type { IdenticalBallots, RankedBallot } from './ballots.ts';
import {
	countHeadToHead,
	defeatsIn,
	headToHeadCountsComputed,
	type HeadToHeadCounts,
} from './head-to-head.ts';
import { add } from './integer.ts';

vi.mock(import('./integer.ts'), { spy: true });

// Each option's head-to-head counts, as plain arrays, so that a failure shows them.
function listed(counts: HeadToHeadCounts<bigint>): [string, [string, bigint][]][] {
	return [...counts].map(([option, over]) => [option, [...over]]);
}

describe('countHeadToHead', () => {
	it("gives every ordered pair of two different options a count of 0 when there are no ballots, in the poll's order", () => {
		expect(listed(countHeadToHead(['carol', 'alice', 'bob'], []))).toStrictEqual([
			[
				'carol',
				[
					['alice', 0n],
					['bob', 0n],
				],
			],
			[
				'alice',
				[
					['carol', 0n],
					['bob', 0n],
				],
			],
			[
				'bob',
				[
					['carol', 0n],
					['alice', 0n],
				],
			],
		]);
	});

	it('ranks each option a ballot ranks above each it ranks lower and each it leaves unranked', () => {
		const counts = countHeadToHead(
			['alice', 'bob', 'carol', 'dave'],
			[{ ballot: ['bob', 'alice'], size: 1n }],
		);
		expect(listed(counts)).toStrictEqual([
			[
				'alice',
				[
					['bob', 0n],
					['carol', 1n],
					['dave', 1n],
				],
			],
			[
				'bob',
				[
					['alice', 1n],
					['carol', 1n],
					['dave', 1n],
				],
			],
			[
				'carol',
				[
					['alice', 0n],
					['bob', 0n],
					['dave', 0n],
				],
			],
			[
				'dave',
				[
					['alice', 0n],
					['bob', 0n],
					['carol', 0n],
				],
			],
		]);
	});

	it('ranks neither of two options in one group above the other', () => {
		const counts = countHeadToHead(
			['alice', 'bob', 'carol'],
			[{ ballot: [['alice', 'bob'], 'carol'], size: 1n }],
		);
		expect(listed(counts)).toStrictEqual([
			[
				'alice',
				[
					['bob', 0n],
					['carol', 1n],
				],
			],
			[
				'bob',
				[
					['alice', 0n],
					['carol', 1n],
				],
			],
			[
				'carol',
				[
					['alice', 0n],
					['bob', 0n],
				],
			],
		]);
	});

	it('counts every ballot of each group', () => {
		const ballots: IdenticalBallots<RankedBallot, bigint>[] = [
			{ ballot: [['alice', 'bob'], 'carol'], size: 2n },
			{ ballot: ['carol'], size: 3n },
		];
		const counts = countHeadToHead(['alice', 'bob', 'carol'], ballots);
		expect(counts.get('carol')?.get('alice')).toBe(3n);
		expect(counts.get('alice')?.get('carol')).toBe(2n);
		expect(counts.get('bob')?.get('carol')).toBe(2n);
	});

	// A comparison counts the same ballots under each of several sets of rules, so this has to stay
	// quick when a poll has many options and each ballot ranks few of them.
	it('adds no more for a ballot when the poll has more options that it leaves unranked', () => {
		const few = ['alice', 'bob', 'carol'];
		const many = [
			...few,
			...Array.from({ length: 47 }, (_, index) => `option-${String(index)}`),
		];
		const [additions, others] = [few, many].map((options) => {
			vi.mocked(add).mockClear();
			const counts = countHeadToHead(options, [{ ballot: ['alice', 'bob'], size: 1n }]);
			expect(counts.get('bob')?.size).toBe(options.length - 1);
			return vi.mocked(add).mock.calls.length;
		});
		expect(others).toBe(additions);
	});
});

describe('headToHeadCountsComputed', () => {
	it('writes each count as a decimal string, under each option, __proto__ included', () => {
		const counts = countHeadToHead(['__proto__', 'bob'], [{ ballot: ['__proto__'], size: 2n }]);
		const event = headToHeadCountsComputed(counts);
		expect(JSON.stringify(event)).toBe(
			'{"type":"HeadToHeadCountsComputed","headToHeadCounts":{"__proto__":{"bob":"2"},"bob":{"__proto__":"0"}}}',
		);
		expect(Object.getPrototypeOf(event.headToHeadCounts)).toBe(Object.prototype);
	});

	it('writes counts beyond the safe integer range exactly', () => {
		const large = 18_014_398_509_481_982n;
		const counts = new Map([
			['alice', new Map([['bob', large]])],
			['bob', new Map([['alice', 0n]])],
		]);
		expect(headToHeadCountsComputed(counts).headToHeadCounts).toStrictEqual({
			alice: { bob: '18014398509481982' },
			bob: { alice: '0' },
		});
	});
});

describe('defeatsIn', () => {
	it('gives each defeat once, and none for two options whose counts over each other are equal', () => {
		const counts = new Map([
			[
				'alice',
				new Map([
					['bob', 2n],
					['carol', 1n],
				]),
			],
			[
				'bob',
				new Map([
					['alice', 1n],
					['carol', 1n],
				]),
			],
			[
				'carol',
				new Map([
					['alice', 4n],
					['bob', 1n],
				]),
			],
		]);
		expect(defeatsIn(counts)).toStrictEqual([
			{ winner: 'alice', loser: 'bob', winnerCount: 2n, loserCount: 1n },
			{ winner: 'carol', loser: 'alice', winnerCount: 4n, loserCount: 1n },
		]);
	});

	it('gives none when there are no ballots', () => {
		expect(defeatsIn(countHeadToHead(['alice', 'bob', 'carol'], []))).toStrictEqual([]);
	});
});
