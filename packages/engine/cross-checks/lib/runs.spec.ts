// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What a cross-check run does with an implementation's results: compares each poll, adds up how fully each was compared, and reports the polls that differ and the run's summary.

import { describe, expect, it } from 'vitest';

import type { CountInput } from '../../src/count.ts';
import type { Comparison } from './comparisons.ts';
import {
	checksOf,
	compareEach,
	failuresMessage,
	shownFailures,
	summaryOf,
	type Checks,
	type Failure,
} from './runs.ts';

// A plurality poll with one ballot for an option.
function poll(option: string): CountInput {
	return {
		rules: { method: 'plurality', specVersion: 1, parameters: {} },
		options: [option],
		ballots: [[option]],
		lotOrder: [option],
	};
}

// A failure in a poll named by a number, with one difference.
function failureAt(at: number): Failure {
	return { poll: poll(String(at)), differences: [`Difference ${String(at)}.`] };
}

describe('compareEach', () => {
	it('compares each poll with its result, adds up its check, and gives each poll that differs', () => {
		const inputs = [poll('a'), poll('b'), poll('c')];
		const comparisons: Comparison[] = [
			{ check: 'full', differences: [] },
			{ check: 'weaker', differences: ['The winners differ.'] },
			{ check: 'none', differences: [] },
		];
		const checks: Checks = { full: 0, weaker: 0, none: 1 };
		const failures = compareEach(
			inputs,
			comparisons,
			(_input, comparison) => comparison,
			checks,
		);
		expect(failures).toStrictEqual([{ poll: inputs[1], differences: ['The winners differ.'] }]);
		expect(checks).toStrictEqual({ full: 1, weaker: 1, none: 2 });
	});

	it('refuses results that are not one for each poll', () => {
		const comparison: Comparison = { check: 'full', differences: [] };
		expect(() =>
			compareEach([poll('a')], [], () => comparison, { full: 0, weaker: 0, none: 0 }),
		).toThrow('The implementation gives a result for each poll.');
	});
});

describe('checksOf', () => {
	it("starts a spec version's checks at none, and keeps them", () => {
		const checks = new Map<string, Checks>();
		checksOf(checks, 'plurality/1').full += 2;
		checksOf(checks, 'plurality/1').none += 1;
		expect(checks).toStrictEqual(new Map([['plurality/1', { full: 2, weaker: 0, none: 1 }]]));
	});
});

describe('the reports', () => {
	const failures = Array.from({ length: 7 }, (_, at) => failureAt(at));

	it('show the first five polls that differ, as JSON', () => {
		const shown = shownFailures(failures);
		expect(shown).toHaveLength(5);
		expect(shown[0]).toStrictEqual({
			poll: JSON.stringify(poll('0')),
			differences: ['Difference 0.'],
		});
		expect(failuresMessage(failures, 1000)).toBe('7 of 1000 polls differ');
	});

	it("summarise a run's seed and each spec version's checks", () => {
		const checks = new Map<string, Checks>([
			['schulze/1', { full: 2000, weaker: 0, none: 0 }],
			['ranked-pairs/1', { full: 1678, weaker: 85, none: 241 }],
		]);
		expect(summaryOf('pref_voting', 17, checks)).toBe(
			'\npref_voting cross-checks, seed 17 (POLLED_ANSWER_CROSS_CHECK_SEED):\nschulze/1: 2000 compared fully, 0 weaker, 0 not compared\nranked-pairs/1: 1678 compared fully, 85 weaker, 241 not compared\n',
		);
	});
});
