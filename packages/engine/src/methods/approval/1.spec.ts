// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Approval's spec version 1's worked examples (docs/methods/specs/approval/1.md, "Worked examples"), each counted in full: its result and its trace.

import { describe, expect, it } from 'vitest';

import { countExample, repeated } from '../../../testing/counting.ts';
import { declared, elected, tieForFirst, totalled } from '../../../testing/events.ts';
import type { ApprovalRules, Count, MultiChoiceBallot } from '../../count.ts';

const rules: ApprovalRules = {
	method: 'approval',
	specVersion: 1,
	parameters: { marked: { min: 1, max: 'all' } },
};

function counted(ballots: readonly MultiChoiceBallot[]): Count {
	return countExample(rules, ballots);
}

describe("Approval's spec version 1", () => {
	it('elects a clear winner', () => {
		const ballots = [
			...repeated(['bob', 'alice'], 3),
			...repeated(['alice'], 4),
			...repeated(['carol'], 5),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('alice', [
				totalled({ alice: '7', bob: '3', carol: '5', dave: '0' }),
				elected('alice'),
			]),
		);
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [['alice', 'carol'], ['alice'], ['bob', 'carol'], ['dave']];
		expect(counted(ballots)).toStrictEqual(
			declared('alice', [
				totalled({ alice: '2', bob: '1', carol: '2', dave: '1' }),
				tieForFirst('alice', 'carol'),
				elected('alice'),
			]),
		);
	});

	it('ties every option for first when there are no ballots', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				totalled({ alice: '0', bob: '0', carol: '0', dave: '0' }),
				tieForFirst('bob', 'alice', 'carol', 'dave'),
				elected('bob'),
			]),
		);
	});
});
