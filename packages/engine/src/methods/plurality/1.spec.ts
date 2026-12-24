// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Plurality's spec version 1's worked examples (docs/methods/specs/plurality/1.md, "Worked examples"), each counted in full: its result and its trace.

import { describe, expect, it } from 'vitest';

import { countExample, repeated } from '../../../testing/counting.ts';
import { declared, elected, tieForFirst, totalled } from '../../../testing/events.ts';
import type { Count, PluralityRules } from '../../count.ts';

const rules: PluralityRules = { method: 'plurality', specVersion: 1, parameters: {} };

function counted(ballots: readonly string[]): Count {
	return countExample(rules, ballots);
}

describe("Plurality's spec version 1", () => {
	it('elects a clear winner', () => {
		const ballots = [...repeated('carol', 5), ...repeated('alice', 4), ...repeated('bob', 3)];
		expect(counted(ballots)).toStrictEqual(
			declared('carol', [
				totalled({ alice: '4', bob: '3', carol: '5', dave: '0' }),
				elected('carol'),
			]),
		);
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [...repeated('alice', 3), ...repeated('bob', 3), 'carol'];
		expect(counted(ballots)).toStrictEqual(
			declared('bob', [
				totalled({ alice: '3', bob: '3', carol: '1', dave: '0' }),
				tieForFirst('bob', 'alice'),
				elected('bob'),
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
