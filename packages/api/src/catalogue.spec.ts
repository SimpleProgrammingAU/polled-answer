// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { votingMethodsCounted, type CatalogueMethod } from './catalogue.ts';

// Where everything here is read about.
const url = 'https://example.com/';

// A voting method with spec versions of these numbers, each of which sets no parameters.
function votingMethod(id: string, ...specVersions: number[]): CatalogueMethod {
	return {
		id,
		name: id,
		family: { id: 'plurality', name: 'Plurality voting', url },
		ballotType: { id: 'single-choice', name: 'Single choice', url },
		elects: 'one',
		criteria: [],
		specVersions: specVersions.map((specVersion) => ({ specVersion, url, parameters: [] })),
	};
}

// Which spec versions of each voting method are counted, when the engine counts these.
function countedOf(
	catalogue: readonly CatalogueMethod[],
	...counted: Parameters<typeof votingMethodsCounted>[1]
): Record<string, boolean[]> {
	const listed = votingMethodsCounted(catalogue, counted).map(
		({ id, specVersions }) => [id, specVersions.map((one) => one.counted)] as const,
	);
	return Object.fromEntries(listed);
}

describe('votingMethodsCounted', () => {
	it('says which spec versions the engine counts, and which it does not count yet', () => {
		const catalogue = [votingMethod('plurality', 1, 2), votingMethod('approval', 1)];
		expect(countedOf(catalogue, { method: 'plurality', specVersion: 1 })).toEqual({
			plurality: [true, false],
			approval: [false],
		});
	});

	it('leaves a voting method with no spec version without one', () => {
		expect(countedOf([votingMethod('star')])).toEqual({ star: [] });
	});

	it('keeps the rest of each voting method, and the order', () => {
		const catalogue = [votingMethod('score', 1), votingMethod('approval', 1)];
		const listed = votingMethodsCounted(catalogue, []);
		expect(listed).toEqual(
			catalogue.map((one) => {
				return {
					...one,
					specVersions: [{ specVersion: 1, counted: false, url, parameters: [] }],
				};
			}),
		);
	});
});
