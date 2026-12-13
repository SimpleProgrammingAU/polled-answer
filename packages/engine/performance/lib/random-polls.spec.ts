// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The random polls that measure how fast the engine counts in a browser: one under each spec version, valid, the same every time, and hard to group.

import { describe, expect, it } from 'vitest';

import { checkBallot, count, type CountInput } from '../../src/count.ts';
import { specVersions } from '../../src/spec-versions.ts';
import { randomPolls, type PollSize } from './random-polls.ts';

// The random poll under a spec version, by its key.
function pollOf(size: PollSize, key: string): CountInput {
	const found = randomPolls(size).find((random) => random.key === key);
	if (found === undefined) {
		throw new Error(`There's no random poll under ${key}.`);
	}
	return found.poll;
}

// How many options a ballot marks, whatever its ballot type.
function markedBy(ballot: unknown): number {
	if (typeof ballot === 'string') {
		return 1;
	}
	return Array.isArray(ballot) ? ballot.length : Object.keys(ballot as object).length;
}

describe('randomPolls', () => {
	it('makes a poll under each spec version the engine counts, in its order, under its key', () => {
		const polls = [...randomPolls({ ballots: 1, options: 1 })];
		expect(polls.map(({ key }) => key)).toStrictEqual(Object.keys(specVersions));
		for (const { key, poll } of polls) {
			expect(`${poll.rules.method}/${String(poll.rules.specVersion)}`).toBe(key);
		}
	});

	it('gives each poll the ballots and options asked for, with its options as its lot order', () => {
		const polls = randomPolls({ ballots: 7, options: 3 });
		for (const { poll } of polls) {
			expect(poll.ballots).toHaveLength(7);
			expect(poll.options).toStrictEqual(['option-1', 'option-2', 'option-3']);
			expect(poll.lotOrder).toStrictEqual(poll.options);
		}
	});

	it('makes only valid ballots', () => {
		const polls = randomPolls({ ballots: 300, options: 6 });
		for (const { key, poll } of polls) {
			const { rules, options, ballots } = poll;
			const problems = ballots.flatMap((ballot) => checkBallot({ rules, options, ballot }));
			expect(problems, key).toStrictEqual([]);
		}
	});

	it('makes polls the engine counts', () => {
		const polls = randomPolls({ ballots: 200, options: 8 });
		for (const { key, poll } of polls) {
			expect(count(poll).result.elected.length, key).toBeGreaterThan(0);
		}
	});

	it('makes the same polls every time', () => {
		const size = { ballots: 50, options: 5 };
		expect([...randomPolls(size)]).toStrictEqual([...randomPolls(size)]);
	});

	it('marks from one option to all of them', () => {
		const polls = randomPolls({ ballots: 500, options: 4 });
		for (const { key, poll } of polls) {
			const marked = new Set(poll.ballots.map((ballot) => markedBy(ballot)));
			const expected = key === 'plurality/1' ? [1] : [1, 2, 3, 4];
			expect(
				[...marked].toSorted((a, b) => a - b),
				key,
			).toStrictEqual(expected);
		}
	});

	it('makes almost every ballot different, so grouping saves a count almost nothing', () => {
		const { ballots } = pollOf({ ballots: 1000, options: 30 }, 'instant-runoff/1');
		const different = new Set(ballots.map((ballot) => JSON.stringify(ballot)));
		expect(different.size).toBeGreaterThan(990);
	});

	it('scores on a scale of 0 to 5', () => {
		const { ballots } = pollOf({ ballots: 500, options: 3 }, 'score/1');
		const scores = new Set(
			ballots.flatMap((ballot) => Object.values(ballot as Record<string, number>)),
		);
		expect([...scores].toSorted((a, b) => a - b)).toStrictEqual([0, 1, 2, 3, 4, 5]);
	});

	it.each([
		{ ballots: 0, options: 5 },
		{ ballots: 10, options: 0 },
		{ ballots: 1.5, options: 5 },
		{ ballots: 10, options: NaN },
	])('refuses $ballots ballots and $options options', (size) => {
		expect(() => [...randomPolls(size)]).toThrow(RangeError);
	});
});
