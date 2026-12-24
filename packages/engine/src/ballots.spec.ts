// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
	gradedKey,
	groupBallots,
	multiChoiceKey,
	rankedKey,
	scoredKey,
	singleChoiceKey,
	type GradedBallot,
	type MultiChoiceBallot,
	type RankedBallot,
	type ScoredBallot,
} from './ballots.ts';

describe('groupBallots', () => {
	it('gives no groups for no ballots', () => {
		expect(groupBallots([], singleChoiceKey)).toStrictEqual([]);
	});

	it('groups single-choice ballots by the option each marks, in the order each first appears', () => {
		expect(
			groupBallots(['carol', 'alice', 'carol', 'carol', 'bob'], singleChoiceKey),
		).toStrictEqual([
			{ ballot: 'carol', size: 3n },
			{ ballot: 'alice', size: 1n },
			{ ballot: 'bob', size: 1n },
		]);
	});

	it('groups multi-choice ballots whatever order they list their options in', () => {
		const ballots: MultiChoiceBallot[] = [
			['bob', 'alice'],
			['alice'],
			['alice', 'bob'],
			['alice', 'bob', 'carol'],
			['carol', 'alice', 'bob'],
		];
		expect(groupBallots(ballots, multiChoiceKey)).toStrictEqual([
			{ ballot: ['bob', 'alice'], size: 2n },
			{ ballot: ['alice'], size: 1n },
			{ ballot: ['alice', 'bob', 'carol'], size: 2n },
		]);
	});

	it('groups scored ballots whatever order their members are in, but not when a score differs', () => {
		const ballots: ScoredBallot[] = [
			{ alice: 5, bob: 0 },
			{ bob: 0, alice: 5 },
			{ alice: 5, bob: 1 },
			{ alice: 5 },
		];
		expect(groupBallots(ballots, scoredKey)).toStrictEqual([
			{ ballot: { alice: 5, bob: 0 }, size: 2n },
			{ ballot: { alice: 5, bob: 1 }, size: 1n },
			{ ballot: { alice: 5 }, size: 1n },
		]);
	});

	it('groups graded ballots whatever order their members are in, but not when a grade differs', () => {
		const ballots: GradedBallot[] = [
			{ alice: 'Good', bob: 'Poor' },
			{ bob: 'Poor', alice: 'Good' },
			{ alice: 'Poor', bob: 'Good' },
			{ alice: 'Good' },
		];
		expect(groupBallots(ballots, gradedKey)).toStrictEqual([
			{ ballot: { alice: 'Good', bob: 'Poor' }, size: 2n },
			{ ballot: { alice: 'Poor', bob: 'Good' }, size: 1n },
			{ ballot: { alice: 'Good' }, size: 1n },
		]);
	});

	it('groups ranked ballots by the order they rank their options in, whatever order a group of equal rankings lists them in', () => {
		const ballots: RankedBallot[] = [
			['alice', 'bob'],
			['bob', 'alice'],
			['alice', 'bob'],
			[['carol', 'alice'], 'bob'],
			[['alice', 'carol'], 'bob'],
			['alice', 'carol', 'bob'],
		];
		expect(groupBallots(ballots, rankedKey)).toStrictEqual([
			{ ballot: ['alice', 'bob'], size: 2n },
			{ ballot: ['bob', 'alice'], size: 1n },
			{ ballot: [['carol', 'alice'], 'bob'], size: 2n },
			{ ballot: ['alice', 'carol', 'bob'], size: 1n },
		]);
	});

	it('tells apart identifiers that only an object or a JSON string could confuse', () => {
		const ballots: ScoredBallot[] = [
			JSON.parse('{ "__proto__": 1 }') as ScoredBallot,
			{ constructor: 1 },
			{ '"': 1 },
			{ '","': 1 },
			{},
		];
		expect(groupBallots(ballots, scoredKey).map(({ size }) => size)).toStrictEqual([
			1n,
			1n,
			1n,
			1n,
			1n,
		]);
		expect(
			groupBallots([['a,b'], ['a', 'b'], ['a"', 'b'], ['a', '"b']], multiChoiceKey),
		).toHaveLength(4);
		expect(
			groupBallots([['a,b'], ['a', 'b'], [['a', 'b']], ['a"', 'b'], ['a', '"b']], rankedKey),
		).toHaveLength(5);
	});

	it("puts every ballot in exactly one group, of ballots that mean the same as the group's", () => {
		const option = fc.constantFrom('alice', 'bob', 'carol', '__proto__', 'constructor');
		const ballot = fc.dictionary(option, fc.integer({ min: -2, max: 2 }), { maxKeys: 5 });
		fc.assert(
			fc.property(fc.array(ballot, { maxLength: 30 }), (ballots) => {
				const groups = groupBallots(ballots, scoredKey);
				const sizes = groups.reduce((sum, { size }) => sum + size, 0n);
				expect(sizes).toBe(BigInt(ballots.length));
				const keys = new Set(groups.map(({ ballot: first }) => scoredKey(first)));
				expect(keys.size).toBe(groups.length);
				for (const { ballot: first, size } of groups) {
					const same = ballots.filter((each) => scoredKey(each) === scoredKey(first));
					expect(BigInt(same.length)).toBe(size);
				}
			}),
		);
	});
});

describe('the keys', () => {
	it('are the same for ballots that mean the same, and differ for those that do not', () => {
		expect(singleChoiceKey('alice')).not.toBe(singleChoiceKey('bob'));
		expect(multiChoiceKey(['carol', 'alice', 'bob'])).toBe(
			multiChoiceKey(['bob', 'carol', 'alice']),
		);
		expect(multiChoiceKey(['alice'])).not.toBe(multiChoiceKey(['alice', 'bob']));
		expect(scoredKey({ alice: 1, bob: 2 })).toBe(scoredKey({ bob: 2, alice: 1 }));
		expect(scoredKey({ alice: 1, bob: 2 })).not.toBe(scoredKey({ alice: 2, bob: 1 }));
		expect(gradedKey({ alice: 'Good', bob: 'Poor' })).toBe(
			gradedKey({ bob: 'Poor', alice: 'Good' }),
		);
		expect(gradedKey({ alice: 'Good' })).not.toBe(gradedKey({ alice: 'Poor' }));
		expect(rankedKey([['bob', 'carol'], 'alice'])).toBe(rankedKey([['carol', 'bob'], 'alice']));
		expect(rankedKey(['alice', 'bob'])).not.toBe(rankedKey(['bob', 'alice']));
		expect(rankedKey(['alice', 'bob'])).not.toBe(rankedKey([['alice', 'bob']]));
	});

	it('are the same for a multi-choice ballot with a repeat, whatever its order', () => {
		expect(multiChoiceKey(['bob', 'alice', 'alice'])).toBe(
			multiChoiceKey(['alice', 'bob', 'alice']),
		);
	});
});
