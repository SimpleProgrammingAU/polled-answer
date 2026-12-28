// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { servedScenario, type StoredScenario } from './scenario.ts';

// A poll's rules under a voting method that counts ranked ballots.
function rulesOf(method: string) {
	const marked = { min: 1, max: 'all' };
	return { method, specVersion: 1, parameters: { marked } };
}

const stored: StoredScenario = {
	id: 'outing',
	name: 'Outing',
	shows: 'A tie.',
	explanation: 'Two and two.',
	sources: [{ id: 'doe-2020', citation: 'Doe, J. (2020). Votes.' }],
	ballotSets: [
		{
			id: 'ranked',
			description: 'Every ballot.',
			options: ['Museum', 'Zoo'],
			lotOrder: ['Zoo', 'Museum'],
			ballots: [
				{ count: 2, ballot: ['Museum', 'Zoo'] },
				{ count: 1, ballot: [['Zoo', 'Museum']] },
			],
			counts: [
				{ rules: rulesOf('borda'), elected: ['Museum'] },
				{ rules: rulesOf('schulze'), elected: ['Museum'] },
			],
		},
	],
};

describe('servedScenario', () => {
	it('gives the scene of a scenario that has one', () => {
		const scene = 'Four students choose an outing.';
		expect(servedScenario({ ...stored, scene })).toHaveProperty('scene', scene);
		expect(servedScenario(stored)).not.toHaveProperty('scene');
	});

	it('gives each ballot set as a comparison, with every ballot, and what each voting method elects', () => {
		const { ballotSets, ...scenario } = stored;
		expect(ballotSets).toHaveLength(1);
		expect(servedScenario(stored)).toStrictEqual({
			...scenario,
			ballotSets: [
				{
					id: 'ranked',
					description: 'Every ballot.',
					comparison: {
						rules: [rulesOf('borda'), rulesOf('schulze')],
						options: ['Museum', 'Zoo'],
						ballots: [['Museum', 'Zoo'], ['Museum', 'Zoo'], [['Zoo', 'Museum']]],
						lotOrder: ['Zoo', 'Museum'],
					},
					counts: [
						{ method: 'borda', specVersion: 1, elected: ['Museum'] },
						{ method: 'schulze', specVersion: 1, elected: ['Museum'] },
					],
				},
			],
		});
	});
});
