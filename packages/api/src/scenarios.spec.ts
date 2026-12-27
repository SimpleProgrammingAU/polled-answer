// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// GET /v1/scenarios and GET /v1/scenarios/{scenarioId}, through the API as buildApp builds it. testApp checks every response against openapi.json. What each scenario elects is sent to the sandbox here, as a client would send it, and scripts/scenarios.spec.ts checks that it shows what it says.

import { readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import stored from '../scenarios.json' with { type: 'json' };
import type { Page } from './pagination.ts';
import type { Scenario } from './scenario.ts';
import { testApp, type TestApp } from './test-app.ts';

// A page of the list, as a client reads it.
async function page(api: TestApp, query = ''): Promise<Page<Omit<Scenario, 'ballotSets'>>> {
	const response = await api.inject({ method: 'GET', url: `/v1/scenarios${query}` });
	expect(response.statusCode).toBe(200);
	return response.json<Page<Omit<Scenario, 'ballotSets'>>>();
}

// A scenario in full, as a client reads it.
async function scenarioIn(api: TestApp, id: string): Promise<Scenario> {
	const response = await api.inject({ method: 'GET', url: `/v1/scenarios/${id}` });
	expect(response.statusCode).toBe(200);
	return response.json<Scenario>();
}

// What a route of the sandbox answers with.
async function sent<Answer>(api: TestApp, route: string, payload: object): Promise<Answer> {
	const response = await api.inject({ method: 'POST', url: `/v1/${route}`, payload });
	expect(response.statusCode, response.body.slice(0, 500)).toBe(200);
	return response.json<Answer>();
}

const ids = stored.map(({ id }) => id);

describe('GET /v1/scenarios', () => {
	it('lists every scenario in docs/methods/scenarios/, by identifier, on one page', async () => {
		await using api = await testApp();
		const directory = path.resolve(import.meta.dirname, '../../../docs/methods/scenarios');
		const { items, nextCursor } = await page(api);
		const names = readdirSync(directory).map((name) => path.basename(name, '.json'));
		expect(new Set(items.map(({ id }) => id))).toEqual(new Set(names));
		expect(items.map(({ id }) => id)).toEqual(ids);
		expect(ids.slice(1).every((id, index) => id > String(ids[index]))).toBe(true);
		expect(nextCursor).toBeNull();
	});

	it('gives each in full, but for its ballot sets', async () => {
		await using api = await testApp();
		const { items } = await page(api);
		for (const listed of items) {
			const { ballotSets, ...scenario } = await scenarioIn(api, listed.id);
			expect(ballotSets.length).toBeGreaterThan(0);
			expect(listed).toEqual(scenario);
		}
	});

	it('gives a real election’s credit and licence', async () => {
		await using api = await testApp();
		const { items } = await page(api);
		expect(items.find(({ id }) => id === 'debian-2006')?.dataset).toEqual({
			goldenDataset: 'debian-project-leader-election-2006',
			url: 'https://www.debian.org/vote/2006/vote_002_tally.txt',
			credit: 'The Debian project',
			licence: {
				name: 'Open Publication License, Draft v1.0 or later',
				url: 'https://www.debian.org/opl',
				notice: expect.stringMatching(
					/^Copyright © 2006-2020 SPI and others\. /v,
				) as unknown,
			},
			changes: expect.stringMatching(/^This is a modified version\. /v) as unknown,
		});
	});

	it('gives the same list, two at a time', async () => {
		await using api = await testApp();
		const listed: string[] = [];
		let query = '?limit=2';
		while (query !== '') {
			const { items, nextCursor } = await page(api, query);
			listed.push(...items.map(({ id }) => id));
			query = nextCursor === null ? '' : `?limit=2&cursor=${nextCursor}`;
		}
		expect(listed).toEqual(ids);
	});
});

describe('GET /v1/scenarios/{scenarioId}', () => {
	it.each(ids)('gives %s, whose comparisons elect what it says', async (id) => {
		await using api = await testApp();
		const { ballotSets } = await scenarioIn(api, id);
		for (const { comparison, counts } of ballotSets) {
			const compared = await sent<{ counts: unknown[]; lotOrder: string[] }>(
				api,
				'compare',
				comparison,
			);
			expect(compared.lotOrder).toEqual(comparison.lotOrder);
			// Only Copeland leaves a scenario's winner to the lot order, in the Condorcet cycle.
			expect(compared.counts).toEqual(
				counts.map(({ elected, ...counted }) => {
					return {
						...counted,
						result: expect.objectContaining({ elected }) as unknown,
						lotOrderBrokeTie: id === 'condorcet-cycle' && counted.method === 'copeland',
					};
				}),
			);
			for (const [index, rules] of comparison.rules.entries()) {
				const { result } = await sent<{ result: { elected: string[] } }>(api, 'tally', {
					...comparison,
					rules,
				});
				expect(result.elected).toEqual(counts[index]?.elected);
			}
		}
	});

	it('gives every ballot, as its ballot type has it', async () => {
		await using api = await testApp();
		const { ballotSets } = await scenarioIn(api, 'debian-2006');
		const [ballotSet] = ballotSets;
		expect(ballotSet?.comparison.ballots).toHaveLength(421);
		// One that ranks some options equally, in a group.
		expect(ballotSet?.comparison.ballots).toContainEqual(
			expect.arrayContaining([expect.any(Array)]),
		);
	});

	it.each(['spoiler', 'Spoiler-effect', '__proto__', '%20'])(
		'answers 404 to %s, which is no scenario',
		async (id) => {
			await using api = await testApp();
			const response = await api.inject({ method: 'GET', url: `/v1/scenarios/${id}` });
			expect(response.statusCode).toBe(404);
			expect(response.json()).toEqual({
				error: { code: 'not_found', message: 'No such scenario.' },
			});
		},
	);

	it('rejects a query', async () => {
		await using api = await testApp();
		const url = '/v1/scenarios/spoiler-effect?limit=1';
		const response = await api.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(400);
	});
});
