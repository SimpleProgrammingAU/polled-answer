// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// POST /v1/chances, through the API as buildApp builds it. testApp checks every response against openapi.json. The engine's own specs test the chances.

import { chancesOf, type ChancesInput } from '@polledanswer/engine';
import fc from 'fast-check';
import type { InjectOptions } from 'fastify';
import { describe, expect, it } from 'vitest';

import { sampleSizes, sandboxLimits } from './limits.ts';
import { sampleLotOrders } from './lot-order.ts';
import { testApp } from './test-app.ts';
import { anyBody, anyRules, lotOrder, named, options, polls, rankings } from './test-sandbox.ts';

const { rules: instantRunoff } = polls['instant-runoff/1'];
const { rules: copeland } = polls['copeland/1'];

/** A request for each option's chance, with the instant-runoff poll's rules, options and ballots unless it says otherwise. */
function asking(body: Readonly<Record<string, unknown>>): InjectOptions {
	return {
		method: 'POST',
		url: '/v1/chances',
		payload: { rules: instantRunoff, options, ballots: rankings, ...body },
	};
}

describe('POST /v1/chances', () => {
	it.each(Object.values(polls))(
		'gives what the engine does for $rules.method, under its spec version $rules.specVersion',
		async ({ rules, ballots }) => {
			await using api = await testApp();
			const response = await api.inject(asking({ rules, ballots }));
			const sample = sampleLotOrders(options, sampleSizes.small);
			expect(response.statusCode).toBe(200);
			expect(response.json()).toStrictEqual(
				chancesOf({ rules, options, ballots, sample } as ChancesInput),
			);
		},
	);

	it('takes a scenario as it is but for its lot order, and shows that Copeland leaves a cycle to it', async () => {
		await using api = await testApp();
		const scenario = await api.inject({ url: '/v1/scenarios/condorcet-cycle' });
		const { ballotSets } = scenario.json<{
			ballotSets: { comparison: { rules: { method: string }[]; lotOrder?: string[] } }[];
		}>();
		const { rules = [], lotOrder: _, ...shared } = ballotSets[0]?.comparison ?? {};
		const byMethod: Record<string, unknown> = {};
		for (const each of rules) {
			const response = await api.inject(asking({ ...shared, rules: each }));
			byMethod[each.method] = response.json<{ chances: unknown }>().chances;
		}
		const curry = { Curry: '1/1', Pizza: '0/1', Sushi: '0/1' };
		expect(byMethod).toStrictEqual({
			'instant-runoff': curry,
			schulze: curry,
			'ranked-pairs': curry,
			copeland: { Curry: '1/3', Pizza: '1/3', Sushi: '1/3' },
		});
	});

	// With no ballots, instant-runoff eliminates the options one by one, and the lot order puts them all in order. Seven options have 5040 orders, more than the sample holds.
	it('says when the chances come from a sample of lot orders, the same one for the same request', async () => {
		await using api = await testApp();
		const request = asking({ options: named(7), ballots: [] });
		const first = await api.inject(request);
		const second = await api.inject(request);
		expect(first.json()).toMatchObject({ exact: false, lotOrders: sampleSizes.small });
		expect(second.body).toBe(first.body);
	});

	it('answers a poll as large as its limits allow', async () => {
		const names = named(sandboxLimits.options);
		const ballots = Array.from({ length: sandboxLimits.ballots }, () => ['0']);
		await using api = await testApp();
		const response = await api.inject(asking({ options: names, ballots }));
		expect(response.json()).toMatchObject({ chances: { 0: '1/1', 1: '0/1' }, exact: true });
	});

	it('keeps an option named __proto__', async () => {
		await using api = await testApp();
		const names = ['__proto__', 'constructor'];
		const response = await api.inject(asking({ rules: copeland, options: names, ballots: [] }));
		expect(response.body).toContain('"chances":{"__proto__":"1/2","constructor":"1/2"}');
	});

	it.each([
		['a lot order', { lotOrder }, '/body/lotOrder', 'must NOT have additional properties'],
		[
			'a spec version the engine does not count',
			{ rules: { ...copeland, specVersion: 2 } },
			'/body/rules/specVersion',
			'The engine counts no spec version 2 of copeland.',
		],
		['no options', { options: [] }, '/body/options', 'A poll needs at least one option.'],
		[
			'an option twice',
			{ options: ['alice', 'bob', 'alice'] },
			'/body/options/2',
			"A poll's options must each be different.",
		],
		[
			'an invalid ballot',
			{ ballots: [['alice'], ['bob', 'erin']] },
			'/body/ballots/1/1',
			'"erin" isn\'t one of the poll\'s options.',
		],
	])('refuses %s, at the place in the request', async (_, change, path, message) => {
		await using api = await testApp();
		const response = await api.inject(asking(change));
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: { code: 'invalid_request', details: [{ path, message }] },
		});
	});

	it('answers any JSON body with chances or an invalid_request, never an internal error', async () => {
		await using api = await testApp();
		await fc.assert(
			fc.asyncProperty(anyBody(anyRules), async (payload) => {
				const response = await api.inject({
					method: 'POST',
					url: '/v1/chances',
					headers: { 'content-type': 'application/json' },
					payload: JSON.stringify(payload),
				});
				expect([200, 400]).toContain(response.statusCode);
			}),
		);
	});
});
