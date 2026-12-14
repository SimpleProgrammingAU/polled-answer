// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks' seed and generated polls: a run's seed, given or drawn, and the same polls from the same seed.

import { describe, expect, it } from 'vitest';

import { checkBallot } from '../../src/count.ts';
import { crossCheckSeed, generatedPolls, pollsOfEachKind, seedVariable } from './samples.ts';

describe('crossCheckSeed', () => {
	it.each([{}, { [seedVariable]: '' }])('draws a seed when %j gives none', (environment) => {
		expect(crossCheckSeed(environment, () => 0.5)).toBe(2 ** 30);
		expect(crossCheckSeed(environment, () => 0)).toBe(0);
		expect(crossCheckSeed(environment, () => 1 - 2 ** -53)).toBe(2 ** 31 - 1);
	});

	it.each([
		['42', 42],
		['-7', -7],
	])('takes %s as the seed it gives', (given, seed) => {
		expect(crossCheckSeed({ [seedVariable]: given }, () => 0)).toBe(seed);
	});

	it.each(['1e3', 'seven', '9007199254740993'])('refuses %s', (given) => {
		expect(() => crossCheckSeed({ [seedVariable]: given }, () => 0)).toThrow(
			`${seedVariable} is a whole number, not ${given}.`,
		);
	});
});

describe('generatedPolls', () => {
	it("draws the property tests' polls under a spec version, and its sincere polls when it has them", () => {
		expect(generatedPolls('plurality/1', 1, 3)).toHaveLength(3);
		expect(generatedPolls('borda/1', 1, 3)).toHaveLength(6);
		expect(pollsOfEachKind).toBe(1000);
	});

	it('draws the same polls from the same seed', () => {
		expect(generatedPolls('score/1', 5, 4)).toStrictEqual(generatedPolls('score/1', 5, 4));
	});

	it('draws polls whose ballots are valid', () => {
		for (const { rules, options, ballots } of generatedPolls('instant-runoff/1', 9, 20)) {
			for (const ballot of ballots) {
				expect(checkBallot({ rules, options, ballot })).toStrictEqual([]);
			}
		}
	});
});
