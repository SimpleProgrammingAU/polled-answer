// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { groupedBallots, scaledBallots } from './scenarios.ts';

describe('scaledBallots', () => {
	const ballots = [['alice'], ['bob', 'alice'], ['alice'], ['alice'], [['alice', 'bob']]];

	it('counts the ballots of each kind', () => {
		expect(scaledBallots(ballots)).toStrictEqual(
			new Map([
				['["alice"]', 3],
				['["bob","alice"]', 1],
				['[["alice","bob"]]', 1],
			]),
		);
	});

	it('divides and rounds each, and leaves out any that rounds to none', () => {
		expect(scaledBallots(ballots, 3)).toStrictEqual(new Map([['["alice"]', 1]]));
	});
});

describe('groupedBallots', () => {
	it('reads the groups, in any order', () => {
		const groups = [
			{ count: 1, ballot: ['bob', 'alice'] },
			{ count: 3, ballot: ['alice'] },
		];
		expect(groupedBallots(groups)).toStrictEqual(
			new Map([
				['["alice"]', 3],
				['["bob","alice"]', 1],
			]),
		);
	});

	it('rejects two groups with the same ballot', () => {
		const group = { count: 1, ballot: ['alice'] };
		expect(() => groupedBallots([group, group])).toThrow(
			new RangeError('A ballot set writes each different ballot once.'),
		);
	});
});
