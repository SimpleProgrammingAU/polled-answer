// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
	groupBallots,
	multiChoiceKey,
	scoredKey,
	singleChoiceKey,
	type MultiChoiceBallot,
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
			{ ballot: 'carol', ballots: 3n },
			{ ballot: 'alice', ballots: 1n },
			{ ballot: 'bob', ballots: 1n },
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
			{ ballot: ['bob', 'alice'], ballots: 2n },
			{ ballot: ['alice'], ballots: 1n },
			{ ballot: ['alice', 'bob', 'carol'], ballots: 2n },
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
			{ ballot: { alice: 5, bob: 0 }, ballots: 2n },
			{ ballot: { alice: 5, bob: 1 }, ballots: 1n },
			{ ballot: { alice: 5 }, ballots: 1n },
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
		expect(groupBallots(ballots, scoredKey).map(({ ballots: size }) => size)).toStrictEqual([
			1n,
			1n,
			1n,
			1n,
			1n,
		]);
		expect(
			groupBallots([['a,b'], ['a', 'b'], ['a"', 'b'], ['a', '"b']], multiChoiceKey),
		).toHaveLength(4);
	});

	it("puts every ballot in exactly one group, of ballots that mean the same as the group's", () => {
		const option = fc.constantFrom('alice', 'bob', 'carol', '__proto__', 'constructor');
		const ballot = fc.dictionary(option, fc.integer({ min: -2, max: 2 }), { maxKeys: 5 });
		fc.assert(
			fc.property(fc.array(ballot, { maxLength: 30 }), (ballots) => {
				const groups = groupBallots(ballots, scoredKey);
				const sizes = groups.reduce((sum, { ballots: size }) => sum + size, 0n);
				expect(sizes).toBe(BigInt(ballots.length));
				const keys = new Set(groups.map(({ ballot: first }) => scoredKey(first)));
				expect(keys.size).toBe(groups.length);
				for (const { ballot: first, ballots: size } of groups) {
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
	});
});
