// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// POST /v1/tally, through the API as buildApp builds it. testApp checks every response against openapi.json.

import { count, countedSpecVersions, type CountInput } from '@polledanswer/engine';
import type * as Engine from '@polledanswer/engine';
import fc from 'fast-check';
import type { InjectOptions } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

import { maxDetails } from './errors.ts';
import { requestLimits, sandboxLimits } from './limits.ts';
import { testApp } from './test-app.ts';
import {
	anyBody,
	anyNumber,
	anyRules,
	collecting,
	lotOrder,
	named,
	options,
	polls,
} from './test-sandbox.ts';

// An error for the engine's count to throw, as a bug in it would, in place of counting.
const bug = vi.hoisted((): { error: Error | undefined } => ({ error: undefined }));

vi.mock('@polledanswer/engine', async (importOriginal) => {
	const engine = await importOriginal<typeof Engine>();
	return {
		...engine,
		count: (input: Parameters<typeof engine.count>[0]) => {
			if (bug.error !== undefined) {
				throw bug.error;
			}
			return engine.count(input);
		},
	};
});

const { rules: plurality } = polls['plurality/1'];
const { rules: scoreRules } = polls['score/1'];

/** A request to count, with the plurality poll's rules, options and lot order unless it says otherwise. */
function tallying(body: Readonly<Record<string, unknown>>): InjectOptions {
	return {
		method: 'POST',
		url: '/v1/tally',
		payload: { rules: plurality, options, ballots: ['alice'], lotOrder, ...body },
	};
}

/** A request to count one scored ballot, written as JSON text, for one that JSON.stringify wouldn't write, among alice and bob. */
function scoring(ballot: string): InjectOptions {
	return {
		method: 'POST',
		url: '/v1/tally',
		headers: { 'content-type': 'application/json' },
		payload: `{"rules":${JSON.stringify(scoreRules)},"options":["alice","bob"],"ballots":[${ballot}],"lotOrder":["bob","alice"]}`,
	};
}

/** What the engine gives for a count, which holds only what JSON can write. */
function counted(input: CountInput): unknown {
	return count(input);
}

describe('POST /v1/tally', () => {
	it('has a poll to count for each spec version the engine counts', () => {
		const counts = countedSpecVersions.map(
			({ method, specVersion }) => `${method}/${String(specVersion)}`,
		);
		expect(Object.keys(polls)).toStrictEqual(counts);
	});

	it.each(Object.values(polls))(
		'counts $rules.method under its spec version $rules.specVersion as the engine does',
		async ({ rules, ballots }) => {
			const body = { rules, options, ballots, lotOrder };
			await using api = await testApp();
			const response = await api.inject({ method: 'POST', url: '/v1/tally', payload: body });
			expect(response.statusCode).toBe(200);
			expect(response.json()).toStrictEqual({
				...(counted(body as CountInput) as object),
				lotOrder,
			});
		},
	);

	it('gives the same answer, byte for byte, to the same request with the same lot order', async () => {
		await using api = await testApp();
		const request = tallying({ ...polls['schulze/1'] });
		const first = await api.inject(request);
		const second = await api.inject(request);
		expect(first.statusCode).toBe(200);
		expect(second.body).toBe(first.body);
	});

	it('draws a lot order for a request that gives none, and gives it with the count it broke ties in', async () => {
		await using api = await testApp();
		// Every ballot marks a different option, so the lot order elects one.
		const body = { rules: plurality, options, ballots: options };
		const response = await api.inject({ method: 'POST', url: '/v1/tally', payload: body });
		const { lotOrder: drawn, ...answer } = response.json<{ lotOrder: string[] }>();
		expect(new Set(drawn)).toStrictEqual(new Set(options));
		expect(drawn).toHaveLength(options.length);
		expect(answer).toStrictEqual(counted({ ...body, lotOrder: drawn } as CountInput));
		expect(answer).toMatchObject({ result: { elected: [drawn[0]] } });
	});

	it('counts no ballots, which the lot order decides', async () => {
		await using api = await testApp();
		const response = await api.inject(tallying({ ballots: [] }));
		expect(response.json()).toMatchObject({ result: { elected: ['carol'] }, lotOrder });
	});

	it('counts an option named __proto__ in a scored ballot, and keeps it in the trace', async () => {
		await using api = await testApp();
		const response = await api.inject({
			method: 'POST',
			url: '/v1/tally',
			headers: { 'content-type': 'application/json' },
			// Written as text, since an object literal's __proto__ sets its prototype.
			payload: `{"rules":${JSON.stringify(scoreRules)},"options":["alice","__proto__","constructor"],"ballots":[{"__proto__":5,"alice":1},{"constructor":4}],"lotOrder":["constructor","alice","__proto__"]}`,
		});
		expect(response.statusCode).toBe(200);
		expect(response.body).toContain('"totals":{"alice":"1","__proto__":"5","constructor":"4"}');
		expect(response.json()).toMatchObject({ result: { elected: ['__proto__'] } });
	});

	it.each([
		[
			'a voting method the engine does not count',
			{ rules: { ...plurality, method: 'sortition' } },
			'/body/rules/method',
			'must be equal to one of the allowed values',
		],
		[
			'a spec version the engine does not count',
			{ rules: { ...plurality, specVersion: 2 } },
			'/body/rules/specVersion',
			'The engine counts no spec version 2 of plurality.',
		],
		[
			'a parameter its spec version takes, left out',
			{ rules: { method: 'approval', specVersion: 1, parameters: {} } },
			'/body/rules/parameters/marked',
			'A multi-choice ballot takes the parameter marked, which is missing.',
		],
		[
			'a parameter its spec version does not take',
			{ rules: { ...plurality, parameters: { marked: anyNumber } } },
			'/body/rules/parameters/marked',
			'A single-choice ballot takes no parameter "marked", and the poll\'s spec version adds none of that name.',
		],
		[
			'a parameter its spec version fixes',
			{
				rules: {
					method: 'instant-runoff',
					specVersion: 1,
					parameters: { marked: anyNumber, equalRankings: true },
				},
			},
			'/body/rules/parameters/equalRankings',
			"The poll's spec version fixes equalRankings, so the poll's rules don't set it.",
		],
		[
			'a parameter outside the parameter format',
			{
				rules: {
					method: 'approval',
					specVersion: 1,
					parameters: { marked: { min: 0, max: 2 } },
				},
			},
			'/body/rules/parameters/marked/min',
			'must match a schema in anyOf',
		],
		[
			'a parameter the format takes, but the poll can not',
			{
				rules: {
					method: 'approval',
					specVersion: 1,
					parameters: { marked: { min: 3, max: 2 } },
				},
			},
			'/body/rules/parameters/marked',
			"The parameter marked's min must be no more than its max, each read against the poll's 3 options.",
		],
		[
			'no options',
			{ options: [], lotOrder: [] },
			'/body/options',
			'A poll needs at least one option.',
		],
		[
			'an option twice',
			{ options: ['alice', 'bob', 'alice'] },
			'/body/options/2',
			"A poll's options must each be different.",
		],
		[
			'an empty identifier',
			{ options: ['alice', ''] },
			'/body/options/1',
			"An option's identifier is a string that isn't empty.",
		],
		[
			'a lot order missing an option',
			{ lotOrder: ['carol', 'bob'] },
			'/body/lotOrder',
			"The lot order must hold each of the poll's options once.",
		],
		[
			'a lot order with an option the poll lacks',
			{ lotOrder: ['carol', 'erin', 'bob', 'alice'] },
			'/body/lotOrder/1',
			"The lot order must hold each of the poll's options once.",
		],
		[
			'a ballot of no ballot type',
			{ ballots: ['alice', 5] },
			'/body/ballots/1',
			'must be string,array,object',
		],
		[
			'a score that is not an integer, as the engine says',
			{ rules: scoreRules, ballots: [{ alice: 2.5 }] },
			'/body/ballots/0/alice',
			'"alice"\'s score, 2.5, isn\'t an integer.',
		],
		[
			'a score that is a string, as the engine says',
			{ rules: scoreRules, ballots: [{ alice: '5' }] },
			'/body/ballots/0/alice',
			'"alice"\'s score is a string, not a number.',
		],
		[
			'a score in the form of no ballot type',
			{ rules: scoreRules, ballots: [{ alice: [5] }] },
			'/body/ballots/0/alice',
			'must be number,string',
		],
		[
			'a field the request does not take',
			{ seed: '00' },
			'/body/seed',
			'must NOT have additional properties',
		],
	])('refuses %s, at the place in the request', async (_, change, path, message) => {
		await using api = await testApp();
		const response = await api.inject(tallying(change));
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: { code: 'invalid_request', details: [{ path, message }] },
		});
	});

	it('refuses an invalid ballot with every rule it breaks, each where it breaks it', async () => {
		await using api = await testApp();
		const rules = {
			method: 'approval',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 1 } },
		};
		const response = await api.inject(
			tallying({ rules, ballots: [['alice'], ['bob', 'bob', 'erin'], 'carol'] }),
		);
		expect(response.statusCode).toBe(400);
		expect(response.json()).toStrictEqual({
			error: {
				code: 'invalid_request',
				message: 'A ballot is invalid.',
				details: [
					{
						path: '/body/ballots/1/1',
						message: '"bob" appears in the ballot more than once.',
					},
					{
						path: '/body/ballots/1/2',
						message: '"erin" isn\'t one of the poll\'s options.',
					},
					{ path: '/body/ballots/1', message: 'It selects 2 options, not 1.' },
				],
			},
		});
	});

	it('reports the first invalid ballot, as the engine finds it, whatever a later ballot holds', async () => {
		await using api = await testApp();
		const response = await api.inject(
			tallying({ rules: scoreRules, ballots: [{ erin: 1 }, { alice: 2.5 }] }),
		);
		expect(response.json()).toMatchObject({
			error: {
				details: [
					{
						path: '/body/ballots/0/erin',
						message: '"erin" isn\'t one of the poll\'s options.',
					},
				],
			},
		});
	});

	it('refuses a scored ballot whose JSON repeats an option, and counts it without the repeat', async () => {
		await using api = await testApp();
		const repeated = await api.inject(scoring('{"alice":1,"bob":2,"alice":5}'));
		expect(repeated.statusCode).toBe(400);
		expect(repeated.json()).toMatchObject({
			error: {
				details: [
					{
						path: '/body/ballots/0/alice',
						message: 'Its object already has a member of this name.',
					},
				],
			},
		});
		const once = await api.inject(scoring('{"alice":1,"bob":2}'));
		expect(once.statusCode).toBe(200);
		expect(once.json()).toMatchObject({ result: { elected: ['bob'] } });
	});

	it(`gives no more than ${String(maxDetails)} of the rules a ballot breaks`, async () => {
		await using api = await testApp();
		const rules = { method: 'approval', specVersion: 1, parameters: { marked: anyNumber } };
		const ballot = Array.from({ length: 40 }, (_, index) => `erin-${String(index)}`);
		const response = await api.inject(tallying({ rules, ballots: [ballot] }));
		expect(response.json<{ error: { details: unknown[] } }>().error.details).toHaveLength(
			maxDetails,
		);
	});

	// Each took from 2.5 seconds to more than two minutes to count before the sandbox had limits, with three short ballots (KAN-519).
	it.each([
		['schulze/1', 1000],
		['schulze/1', 2500],
		['instant-runoff/1', 1000],
		['instant-runoff/1', 3000],
	] as const)(
		'refuses a poll under %s with %i options, without counting it',
		async (key, size) => {
			const { rules } = polls[key];
			await using api = await testApp();
			const response = await api.inject({
				method: 'POST',
				url: '/v1/tally',
				payload: { rules, options: named(size), ballots: [['0'], ['1', '2'], ['2', '0']] },
			});
			expect(response.statusCode).toBe(400);
			expect(response.json()).toMatchObject({
				error: {
					code: 'invalid_request',
					details: [
						{ path: '/body/options', message: 'must NOT have more than 50 items' },
					],
				},
			});
		},
	);

	it('counts a poll as large as its limits allow, each name of as many characters as one may have', async () => {
		// Characters beyond U+FFFF, which take two UTF-16 code units each and count once.
		const longest = named(sandboxLimits.options).map((name) =>
			name.padStart(sandboxLimits.identifierLength - 1, '-').concat('\u{1F5F3}'),
		);
		const { rules } = polls['schulze/1'];
		const ballots = Array.from({ length: sandboxLimits.ballots }, (_, index) => [
			longest[index % longest.length],
		]);
		await using api = await testApp();
		const everyOption = await api.inject(
			tallying({ rules, options: longest, ballots: [longest], lotOrder: longest }),
		);
		expect(everyOption.json()).toMatchObject({ result: { elected: [longest[0]] } });
		const everyBallot = await api.inject(
			tallying({ rules: plurality, options, ballots: ballots.map(() => 'bob') }),
		);
		expect(everyBallot.json()).toMatchObject({ result: { elected: ['bob'] } });
	});

	const tooLong = 'x'.repeat(sandboxLimits.identifierLength + 1);
	const tooMany = named(sandboxLimits.options + 1);
	const longName = 'must NOT have more than 100 characters';
	const manyItems = 'must NOT have more than 50 items';
	it.each([
		['options', { options: tooMany }, '/options', manyItems],
		['entries in a lot order', { lotOrder: tooMany }, '/lotOrder', manyItems],
		['entries in a ballot', { ballots: [tooMany] }, '/ballots/0', manyItems],
		['options in a group', { ballots: [[tooMany]] }, '/ballots/0/0', manyItems],
		[
			'scores in a ballot',
			{ ballots: [Object.fromEntries(tooMany.map((name) => [name, 1]))] },
			'/ballots/0',
			'must NOT have more than 50 properties',
		],
		[
			'ballots',
			{ ballots: Array.from({ length: sandboxLimits.ballots + 1 }, () => 'alice') },
			'/ballots',
			'must NOT have more than 10000 items',
		],
		["characters in an option's name", { options: ['bob', tooLong] }, '/options/1', longName],
		['characters in a lot order', { lotOrder: [tooLong] }, '/lotOrder/0', longName],
		['characters in a single choice', { ballots: [tooLong] }, '/ballots/0', longName],
		['characters in a ranking', { ballots: [[tooLong]] }, '/ballots/0/0', longName],
		['characters in a group', { ballots: [[[tooLong]]] }, '/ballots/0/0/0', longName],
		[
			'characters in a scored name',
			{ ballots: [{ [tooLong]: 1 }] },
			'/ballots/0',
			`has a member whose name ${longName}`,
		],
		['characters in a grade', { ballots: [{ alice: tooLong }] }, '/ballots/0/alice', longName],
	])(
		'refuses more %s than a request may hold, once, where they are',
		async (_, change, at, message) => {
			await using api = await testApp();
			const response = await api.inject(tallying(change));
			expect(response.statusCode).toBe(400);
			expect(response.json()).toStrictEqual({
				error: {
					code: 'invalid_request',
					message: 'The request does not match its schema.',
					details: [{ path: `/body${at}`, message }],
				},
			});
		},
	);

	it('refuses a body larger than 512 KB', async () => {
		await using api = await testApp();
		const request = JSON.stringify(tallying({}).payload);
		const largest = await api.inject({
			method: 'POST',
			url: '/v1/tally',
			headers: { 'content-type': 'application/json' },
			payload: request.padEnd(requestLimits.bodyLimit),
		});
		expect(largest.statusCode).toBe(200);
		const larger = await api.inject({
			method: 'POST',
			url: '/v1/tally',
			headers: { 'content-type': 'application/json' },
			payload: request.padEnd(requestLimits.bodyLimit + 1),
		});
		expect(larger.statusCode).toBe(413);
		expect(larger.json()).toMatchObject({ error: { code: 'invalid_request' } });
	});

	it('answers any JSON body with a count or an invalid_request, never an internal error', async () => {
		await using api = await testApp();
		await fc.assert(
			fc.asyncProperty(anyBody(anyRules), async (payload) => {
				const response = await api.inject({
					method: 'POST',
					url: '/v1/tally',
					headers: { 'content-type': 'application/json' },
					payload: JSON.stringify(payload),
				});
				expect([200, 400]).toContain(response.statusCode);
			}),
		);
	});

	it("logs nothing from a request's ballots or options, whether it's counted or refused", async () => {
		const logs = collecting();
		await using api = await testApp({ logger: { level: 'info', stream: logs.stream } });
		const secretOptions = ['alice-in-secret', 'bob-in-secret'];
		const secret = { rules: scoreRules, options: secretOptions, lotOrder: secretOptions };
		const requests = [
			tallying({ ...secret, ballots: [{ 'alice-in-secret': 5 }] }),
			tallying({ ...secret, ballots: [{ 'erin-in-secret': 5 }] }),
			tallying({ ...secret, ballots: [{ 'alice-in-secret': 2.5 }] }),
			tallying({ ...secret, options: ['alice-in-secret', 'alice-in-secret'] }),
		];
		const statuses = [];
		for (const request of requests) {
			const response = await api.inject(request);
			statuses.push(response.statusCode);
		}
		expect(statuses).toStrictEqual([200, 400, 400, 400]);
		expect(logs.text()).toContain('request rejected');
		expect(logs.text()).not.toContain('in-secret');
	});

	it("answers an error of the engine's own, which only a bug throws, as internal, and logs it in full", async () => {
		const logs = collecting();
		await using api = await testApp({ logger: { level: 'info', stream: logs.stream } });
		bug.error = new RangeError('A count needs at least one option to elect.');
		try {
			const response = await api.inject(tallying({}));
			expect(response.statusCode).toBe(500);
			expect(response.json()).toStrictEqual({
				error: { code: 'internal', message: 'Something went wrong.' },
			});
		} finally {
			bug.error = undefined;
		}
		expect(logs.text()).toContain('"msg":"request failed"');
		expect(logs.text()).toContain('A count needs at least one option to elect.');
	});
});
