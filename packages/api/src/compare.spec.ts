// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// POST /v1/compare, through the API as buildApp builds it. testApp checks every response against openapi.json.

import { countedSpecVersions } from '@polledanswer/engine';
import fc from 'fast-check';
import type { InjectOptions } from 'fastify';
import { describe, expect, it } from 'vitest';

import { maxDetails, type ErrorBody } from './errors.ts';
import { sandboxLimits } from './limits.ts';
import { testApp } from './test-app.ts';
import {
	anyBody,
	anyNumber,
	anyRules,
	collecting,
	lotOrder,
	options,
	polls,
	rankings,
	type SandboxRules,
} from './test-sandbox.ts';

// Rules under each voting method that counts ranked ballots. Instant-runoff and Australian Senate STV never let a ballot rank options equally, and nor does Copeland here.
const instantRunoff = polls['instant-runoff/1'].rules;
const borda = {
	method: 'borda',
	specVersion: 1,
	parameters: { marked: anyNumber, equalRankings: true },
} as const;
const schulze = polls['schulze/1'].rules;
const rankedPairs = polls['ranked-pairs/1'].rules;
const copeland = polls['copeland/1'].rules;
const senate = polls['au-stv-senate/1'].rules;
const ranked: readonly SandboxRules[] = [
	instantRunoff,
	borda,
	schulze,
	rankedPairs,
	copeland,
	senate,
];

/** Australian Senate STV's rules, for a poll with so many seats. */
function senateFor(seats: number): SandboxRules {
	return { ...senate, parameters: { marked: anyNumber, seats } };
}

/** What `POST /v1/compare` answers with. */
interface Comparison {
	readonly counts: readonly {
		readonly method: string;
		readonly specVersion: number;
		readonly result?: { readonly elected: readonly string[] };
		readonly lotOrderBrokeTie?: boolean;
		readonly error?: ErrorBody['error'];
	}[];
	readonly lotOrder: readonly string[];
}

/** A request to compare, under every voting method that counts ranked ballots unless it says otherwise. */
function comparing(body: Readonly<Record<string, unknown>>): InjectOptions {
	return {
		method: 'POST',
		url: '/v1/compare',
		payload: { rules: ranked, options, ballots: rankings, lotOrder, ...body },
	};
}

/** So many ballots that each rank the options in this order. */
function times(size: number, ballot: readonly string[]): (readonly string[])[] {
	return Array.from({ length: size }, () => ballot);
}

/** The options each count elects, by its voting method. */
function electedBy({ counts }: Comparison): unknown {
	return Object.fromEntries(counts.map(({ method, result }) => [method, result?.elected]));
}

describe('POST /v1/compare', () => {
	it('is tested here with rules under every voting method the engine counts ranked ballots for', () => {
		const counting = countedSpecVersions.filter(({ ballotType }) => ballotType === 'ranked');
		expect(new Set(ranked.map(({ method }) => method))).toStrictEqual(
			new Set(counting.map(({ method }) => method)),
		);
	});

	it.each([
		['ballots that every one of them counts', rankings],
		['a ballot that some of them can not count', [...rankings, [['alice', 'bob'], 'carol']]],
		['no ballots', []],
	])(
		'gives each voting method what POST /v1/tally gives for it alone, with %s',
		async (_, ballots) => {
			await using api = await testApp();
			const response = await api.inject(comparing({ ballots }));
			expect(response.statusCode).toBe(200);
			const { counts } = response.json<Comparison>();
			const alone = [];
			for (const rules of ranked) {
				const tallied = await api.inject({
					method: 'POST',
					url: '/v1/tally',
					payload: { rules, options, ballots, lotOrder },
				});
				const { result, error } = tallied.json<{ result?: unknown; error?: unknown }>();
				const { method, specVersion } = rules;
				const counted = { result, lotOrderBrokeTie: expect.any(Boolean) as unknown };
				alone.push({ method, specVersion, ...(error === undefined ? counted : { error }) });
			}
			expect(counts).toStrictEqual(alone);
		},
	);

	it.each(Object.values(polls))(
		'counts $rules.method by itself, under its spec version $rules.specVersion',
		async ({ rules, ballots }) => {
			await using api = await testApp();
			const response = await api.inject(comparing({ rules: [rules], ballots }));
			const { method, specVersion } = rules;
			expect(response.json()).toMatchObject({
				counts: [{ method, specVersion, result: {} }],
				lotOrder,
			});
		},
	);

	it('elects a different option under each of three voting methods, from the same ballots', async () => {
		const ballots = [
			...times(4, ['alice', 'carol', 'bob']),
			...times(8, ['bob', 'alice', 'carol']),
			...times(3, ['carol', 'alice', 'bob']),
			...times(2, ['carol', 'bob', 'alice']),
		];
		await using api = await testApp();
		// No tie is broken under any of them, so the lot order makes no difference.
		for (const order of [lotOrder, lotOrder.toReversed()]) {
			const response = await api.inject(
				comparing({ rules: [instantRunoff, borda, schulze], ballots, lotOrder: order }),
			);
			expect(electedBy(response.json())).toStrictEqual({
				'instant-runoff': ['carol'],
				borda: ['alice'],
				schulze: ['bob'],
			});
		}
	});

	it('says whether the lot order broke a tie in each count, whether or not that chose the winner', async () => {
		// Every option beats one other and loses to one, so Copeland ties all three. Under instant-runoff, bob and carol tie to be eliminated, and alice wins either way.
		const cycle = [
			...times(4, ['alice', 'bob', 'carol']),
			...times(3, ['bob', 'carol', 'alice']),
			...times(2, ['carol', 'alice', 'bob']),
		];
		const tieForLast = [['alice'], ['alice'], ['bob', 'alice'], ['carol', 'alice']];
		await using api = await testApp();
		const brokeTie = async (rules: readonly SandboxRules[], ballots: unknown) => {
			const response = await api.inject(comparing({ rules, ballots }));
			const { counts } = response.json<Comparison>();
			return counts.map((each) => [each.method, each.lotOrderBrokeTie]);
		};
		expect(await brokeTie([copeland, schulze, instantRunoff], cycle)).toStrictEqual([
			['copeland', true],
			['schulze', false],
			['instant-runoff', false],
		]);
		expect(await brokeTie([instantRunoff, schulze], tieForLast)).toStrictEqual([
			['instant-runoff', true],
			['schulze', false],
		]);
	});

	it.each([
		['Instant-runoff', instantRunoff],
		['Australian Senate STV', senateFor(1)],
	])(
		'says that the lot order broke no tie when the rules of %s chose the option to exclude',
		async (_, rules) => {
			// Once erin is out, bob, carol and dave tie for last, and dave goes because he had the fewest votes before that. Only the trace needs an order for the other two.
			const ballots = [
				...times(6, ['alice']),
				...times(3, ['bob']),
				...times(3, ['carol']),
				...times(2, ['dave', 'alice']),
				['erin', 'dave', 'alice'],
			];
			const five = ['alice', 'bob', 'carol', 'dave', 'erin'];
			await using api = await testApp();
			for (const order of [five, five.toReversed()]) {
				const request = { rules, options: five, ballots, lotOrder: order };
				const tallied = await api.inject({
					method: 'POST',
					url: '/v1/tally',
					payload: request,
				});
				expect(tallied.body).toContain('"settledBy":"lotOrder"');
				const response = await api.inject(comparing({ ...request, rules: [rules] }));
				expect(response.json()).toMatchObject({
					counts: [{ result: { elected: ['alice'] }, lotOrderBrokeTie: false }],
				});
			}
		},
	);

	it('draws one lot order for every count when the request gives none, and gives it', async () => {
		// With no ballots, the lot order alone decides, so every count with one seat elects its first option.
		const body = { options, ballots: [], rules: ranked.filter((rules) => rules !== senate) };
		await using api = await testApp();
		const response = await api.inject({ method: 'POST', url: '/v1/compare', payload: body });
		const { counts, lotOrder: drawn } = response.json<Comparison>();
		expect(new Set(drawn)).toStrictEqual(new Set(options));
		expect(counts.map(({ result }) => result?.elected)).toStrictEqual(
			counts.map(() => [drawn[0]]),
		);
	});

	it('counts one voting method more than once, such as for other numbers of seats, in the order given', async () => {
		const seats = [2, 1, 3, 2];
		const rules = seats.map((each) => senateFor(each));
		await using api = await testApp();
		const response = await api.inject(comparing({ rules }));
		const { counts } = response.json<Comparison>();
		expect(counts.map(({ result }) => result?.elected.length)).toStrictEqual(seats);
	});

	it('counts options named __proto__ and constructor, and gives them in results and errors', async () => {
		const named = ['__proto__', 'constructor', 'alice'];
		const ballots = [['__proto__', 'alice'], ['__proto__'], ['constructor']];
		const everyOption = { marked: { min: 'all', max: 'all' }, equalRankings: false };
		await using api = await testApp();
		const response = await api.inject(
			comparing({
				rules: [instantRunoff, schulze, { ...borda, parameters: everyOption }],
				options: named,
				ballots,
				lotOrder: named.toReversed(),
			}),
		);
		expect(response.json()).toMatchObject({
			counts: [
				{ method: 'instant-runoff', result: { elected: ['__proto__'] } },
				{ method: 'schulze', result: { elected: ['__proto__'] } },
				{ method: 'borda', error: { details: [{ path: '/body/ballots/0' }] } },
			],
			lotOrder: ['alice', 'constructor', '__proto__'],
		});
	});

	it('gives the error of each count whose rules a ballot breaks, at the first ballot that breaks them', async () => {
		const ballots = [['alice', 'bob', 'carol'], ['bob'], [['alice', 'bob'], 'carol']];
		const everyOption = { marked: { min: 'all', max: 'all' }, equalRankings: true };
		const rules = [instantRunoff, { ...borda, parameters: everyOption }, schulze];
		await using api = await testApp();
		const response = await api.inject(comparing({ rules, ballots }));
		expect(response.statusCode).toBe(200);
		const { counts } = response.json<Comparison>();
		expect(counts.map(({ error }) => error)).toStrictEqual([
			{
				code: 'invalid_request',
				message: 'A ballot is invalid.',
				details: [
					{
						path: '/body/ballots/2/0',
						message: "It ranks options equally, which the poll's rules don't allow.",
					},
				],
			},
			{
				code: 'invalid_request',
				message: 'A ballot is invalid.',
				details: [{ path: '/body/ballots/1', message: 'It ranks 1 option, not all 3.' }],
			},
			undefined,
		]);
		expect(counts[2]).toHaveProperty('result.elected');
	});

	it('still answers 200 when no voting method can count the ballots, with an error for each', async () => {
		await using api = await testApp();
		const response = await api.inject(comparing({ ballots: [['alice', 'erin']] }));
		expect(response.statusCode).toBe(200);
		const { counts } = response.json<Comparison>();
		expect(counts).toHaveLength(ranked.length);
		for (const each of counts) {
			expect(each).not.toHaveProperty('result');
			expect(each).toMatchObject({
				error: {
					code: 'invalid_request',
					details: [
						{
							path: '/body/ballots/0/1',
							message: '"erin" isn\'t one of the poll\'s options.',
						},
					],
				},
			});
		}
	});

	it(`gives no more than ${String(maxDetails)} of the rules a ballot breaks in one count`, async () => {
		const ballot = Array.from({ length: 40 }, (_, index) => `erin-${String(index)}`);
		await using api = await testApp();
		const response = await api.inject(comparing({ ballots: [ballot] }));
		const { counts } = response.json<Comparison>();
		expect(counts.map(({ error }) => error?.details?.length)).toStrictEqual(
			ranked.map(() => maxDetails),
		);
	});

	it('refuses voting methods that count different ballot types, though the ballots are valid under each', async () => {
		const approval = polls['approval/1'].rules;
		const ballots = [['alice', 'bob'], ['bob']];
		await using api = await testApp();
		for (const rules of [approval, schulze]) {
			const alone = await api.inject(comparing({ rules: [rules], ballots }));
			expect(alone.json()).toHaveProperty('counts.0.result');
		}
		const response = await api.inject(
			comparing({ rules: [schulze, approval, borda, polls['score/1'].rules], ballots }),
		);
		expect(response.statusCode).toBe(400);
		expect(response.json()).toStrictEqual({
			error: {
				code: 'invalid_request',
				message: 'Every voting method in a comparison must count the same ballot type.',
				details: [
					{
						path: '/body/rules/1/method',
						message:
							'approval counts multi-choice ballots, but schulze counts ranked ones.',
					},
					{
						path: '/body/rules/3/method',
						message: 'score counts scored ballots, but schulze counts ranked ones.',
					},
				],
			},
		});
	});

	it.each([
		['no rules', { rules: [] }, '/body/rules', 'must NOT have fewer than 1 items'],
		[
			'more rules than a comparison may have',
			{ rules: Array.from({ length: sandboxLimits.rules + 1 }, () => schulze) },
			'/body/rules',
			'must NOT have more than 10 items',
		],
		[
			// Before the sandbox had limits, this ran Node out of memory (KAN-519).
			'thousands of rules and a very long name',
			{
				rules: Array.from({ length: 2000 }, () => borda),
				ballots: [['x'.repeat(200_000)]],
			},
			'/body/rules',
			'must NOT have more than 10 items',
		],
		[
			'a voting method the engine does not count',
			{ rules: [schulze, { ...schulze, method: 'sortition' }] },
			'/body/rules/1/method',
			'must be equal to one of the allowed values',
		],
		[
			'a spec version the engine does not count',
			{ rules: [schulze, { ...schulze, specVersion: 2 }] },
			'/body/rules/1/specVersion',
			'The engine counts no spec version 2 of schulze.',
		],
		[
			'a parameter one spec version fixes, whatever the ballots',
			{
				rules: [schulze, { ...instantRunoff, parameters: schulze.parameters }],
				ballots: [['erin']],
			},
			'/body/rules/1/parameters/equalRankings',
			"The poll's spec version fixes equalRankings, so the poll's rules don't set it.",
		],
		[
			'an option twice',
			{ options: ['alice', 'bob', 'alice'] },
			'/body/options/2',
			"A poll's options must each be different.",
		],
		[
			'a lot order missing an option',
			{ lotOrder: ['carol', 'bob'] },
			'/body/lotOrder',
			"The lot order must hold each of the poll's options once.",
		],
		[
			'a ballot of no ballot type',
			{ ballots: [['alice'], 5] },
			'/body/ballots/1',
			'must be string,array,object',
		],
	])('refuses the whole request for %s', async (_, change, path, message) => {
		await using api = await testApp();
		const response = await api.inject(comparing(change));
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: { code: 'invalid_request', details: [{ path, message }] },
		});
	});

	it('answers any JSON body with a comparison or an invalid_request, never an internal error', async () => {
		const bodies = anyBody(fc.array(anyRules, { maxLength: 3 }));
		await using api = await testApp();
		await fc.assert(
			fc.asyncProperty(bodies, async (payload) => {
				const response = await api.inject({
					method: 'POST',
					url: '/v1/compare',
					headers: { 'content-type': 'application/json' },
					payload: JSON.stringify(payload),
				});
				expect([200, 400]).toContain(response.statusCode);
			}),
		);
	});

	it("logs nothing from a request's ballots or options, whether they're counted or not", async () => {
		const logs = collecting();
		await using api = await testApp({ logger: { level: 'info', stream: logs.stream } });
		const secret = {
			options: ['alice-in-secret', 'bob'],
			lotOrder: ['bob', 'alice-in-secret'],
		};
		const requests = [
			comparing({ ...secret, ballots: [['alice-in-secret']] }),
			comparing({ ...secret, ballots: [['erin-in-secret']] }),
			comparing({ ...secret, ballots: [], options: ['alice-in-secret', 'alice-in-secret'] }),
		];
		const statuses = [];
		for (const request of requests) {
			const response = await api.inject(request);
			statuses.push(response.statusCode);
		}
		expect(statuses).toStrictEqual([200, 200, 400]);
		expect(logs.text()).toContain('request rejected');
		expect(logs.text()).not.toContain('in-secret');
	});

	it.each([
		[
			'its rules',
			{ rules: [{ ...schulze, method: 'sortition' }] },
			'Rules/properties/method/enum',
		],
		['a ballot', { ballots: [5] }, 'Ballot/type'],
	])(
		'logs where in the schema a request fails within %s, which is a shared schema',
		async (_, change, place) => {
			const logs = collecting();
			await using api = await testApp({ logger: { level: 'info', stream: logs.stream } });
			await api.inject(comparing(change));
			expect(logs.text()).toContain(`"schemaPaths":["body ${place}"]`);
		},
	);

	it("answers an error of the engine's own, which only a bug throws, as internal, and logs it in full", async () => {
		const logs = collecting();
		await using api = await testApp(
			{ logger: { level: 'info', stream: logs.stream } },
			{ countWorker: new URL('test-bug-worker.ts', import.meta.url) },
		);
		const response = await api.inject(comparing({}));
		expect(response.statusCode).toBe(500);
		expect(response.json()).toStrictEqual({
			error: { code: 'internal', message: 'Something went wrong.' },
		});
		expect(logs.text()).toContain('"msg":"request failed"');
		expect(logs.text()).toContain('A count needs at least one option to elect.');
		expect(logs.text()).toContain('test-bug-worker.ts');
	});
});
