// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The builders of the counts that tests expect, each against what it stands for written out in full, since a mistake in one would change every example built with it.

import { describe, expect, it } from 'vitest';

import manifest from '../package.json' with { type: 'json' };
import {
	declared,
	elected,
	excluded,
	headToHead,
	started,
	tabled,
	tieForFirst,
	totalled,
} from './events.ts';

const engineVersion = manifest.version;

describe('the events several voting methods write', () => {
	it.each([
		[
			'totals',
			totalled({ alice: '4', bob: '-1' }),
			{ type: 'TotalsComputed', totals: { alice: '4', bob: '-1' } },
		],
		[
			'head-to-head counts',
			headToHead({ alice: { bob: 4 }, bob: { alice: 0 } }),
			{
				type: 'HeadToHeadCountsComputed',
				headToHeadCounts: { alice: { bob: '4' }, bob: { alice: '0' } },
			},
		],
		[
			'a tie for first',
			tieForFirst('bob', 'alice'),
			{
				type: 'TieBroken',
				tieBreakPoint: 'tie-for-first',
				choosing: 1,
				order: [
					{ option: 'bob', settledBy: 'lotOrder' },
					{ option: 'alice', settledBy: 'lotOrder' },
				],
			},
		],
		['the start of a round', started(2), { type: 'RoundStarted', round: 2 }],
		['an exclusion', excluded('dave'), { type: 'OptionExcluded', option: 'dave' }],
		['an election', elected('bob'), { type: 'OptionElected', option: 'bob' }],
	])('are written out as trace schema v1 has them: %s', (_, built, written) => {
		expect(built).toStrictEqual(written);
	});
});

describe('tabled', () => {
	it('writes each cell, in its row and column', () => {
		const table = { alice: { bob: 1, carol: 2 }, bob: {} };
		expect(tabled(table, (cell) => cell * 2)).toStrictEqual({
			alice: { bob: 2, carol: 4 },
			bob: {},
		});
	});
});

describe('declared', () => {
	it.each([
		['one option elected', 'bob', ['bob']],
		['several, in the order of election', ['bob', 'alice'], ['bob', 'alice']],
	])('ends the trace with the result, with %s', (_, winners, written) => {
		expect(declared(winners, [elected('bob')])).toStrictEqual({
			result: { engineVersion, elected: written },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{ type: 'OptionElected', option: 'bob' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: written } },
				],
			},
		});
	});
});
