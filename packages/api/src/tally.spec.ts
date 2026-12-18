// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// POST /v1/tally, through the API as buildApp builds it. testApp checks every response against openapi.json.

import path from 'node:path';
import { Writable } from 'node:stream';

import { count, countedSpecVersions, type CountInput } from '@polledanswer/engine';
import type * as Engine from '@polledanswer/engine';
import fc from 'fast-check';
import type { InjectOptions } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { maxDetails } from './errors.ts';
import { BooleanValue, CountValue, LabelsValue, RangeValue, SizeValue } from './method-files.ts';
import { testApp } from './test-app.ts';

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

/** A logger's stream, which keeps what it's given, and the text it has kept. */
function collecting(): { readonly stream: Writable; readonly text: () => string } {
	const logged: string[] = [];
	const stream = new Writable({
		write: (chunk: Buffer, _encoding, done) => {
			logged.push(chunk.toString());
			done();
		},
	});
	return { stream, text: () => logged.join('') };
}

const options = ['alice', 'bob', 'carol'];
const lotOrder = ['carol', 'bob', 'alice'];
const any = { min: 1, max: 'all' };
const everyOption = { min: 'all', max: 'all' };
const rankings = [
	['alice', 'bob', 'carol'],
	['bob', 'carol', 'alice'],
	['carol', 'alice', 'bob'],
	['alice', 'carol', 'bob'],
	['bob', 'alice', 'carol'],
];

// A poll for each spec version the engine counts, by its voting method and number, with ballots of its ballot type.
const polls: Readonly<
	Record<string, { readonly parameters: object; readonly ballots: readonly unknown[] }>
> = {
	'plurality/1': { parameters: {}, ballots: ['alice', 'bob', 'alice'] },
	'approval/1': { parameters: { marked: any }, ballots: [['alice', 'bob'], ['bob'], ['carol']] },
	'score/1': {
		parameters: { marked: any, scale: { min: 0, max: 5 } },
		ballots: [
			{ alice: 5, bob: 2 },
			{ bob: 4, carol: 5 },
		],
	},
	'instant-runoff/1': {
		parameters: { marked: any },
		ballots: [['alice', 'bob'], ['bob', 'carol'], ['carol'], ['alice'], ['bob']],
	},
	'borda/1': { parameters: { marked: everyOption, equalRankings: false }, ballots: rankings },
	'schulze/1': {
		parameters: { marked: any, equalRankings: true },
		ballots: [...rankings, [['alice', 'bob'], 'carol']],
	},
	'ranked-pairs/1': {
		parameters: { marked: any, equalRankings: true },
		ballots: [...rankings, ['carol']],
	},
	'copeland/1': { parameters: { marked: any, equalRankings: false }, ballots: rankings },
	'au-stv-senate/1': {
		parameters: { marked: any, seats: 2 },
		ballots: [...rankings, ['carol', 'bob']],
	},
};

const plurality = { method: 'plurality', specVersion: 1, parameters: {} };
const scoreRules = { method: 'score', specVersion: 1, parameters: polls['score/1']?.parameters };

// Any JSON body, and bodies in the request's shape with values of any kind, for the property that no body gets an internal error.
const anyValue = fc.jsonValue({ maxDepth: 3 });
const anyIdentifiers = fc.array(fc.oneof(fc.constantFrom(...options), fc.string()), {
	maxLength: 4,
});
const anyCount = fc.record({ min: fc.oneof(fc.integer(), fc.constant('all')), max: fc.integer() });
const anyParameters = fc.dictionary(
	fc.constantFrom('marked', 'equalRankings', 'scale', 'seats', 'grades'),
	fc.oneof(anyValue, anyCount),
);
const anyMethod = fc.oneof(
	fc.constantFrom(...countedSpecVersions.map(({ method }) => method)),
	fc.string(),
);
const anyRules = fc.record({
	method: anyMethod,
	specVersion: fc.oneof(fc.integer({ min: 0, max: 3 }), anyValue),
	parameters: anyParameters,
});
const anyBallot = fc.oneof(anyValue, anyIdentifiers, fc.dictionary(fc.string(), fc.integer()));
const anyBody = fc.oneof(
	anyValue,
	fc.record(
		{
			rules: anyRules,
			options: anyIdentifiers,
			ballots: fc.array(anyBallot, { maxLength: 5 }),
			lotOrder: anyIdentifiers,
		},
		{ requiredKeys: ['rules', 'options', 'ballots'] },
	),
);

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

/** A JSON file in docs/methods/, by its path there. */
function methodFile(...segments: string[]): unknown {
	const methods = path.resolve(import.meta.dirname, '../../../docs/methods');
	return JSON.parse(readText(path.join(methods, ...segments)));
}

/** A parameter, as a method spec's files define one. */
interface DefinedParameter {
	readonly id: string;
	readonly kind: string;
}

// The parameters each spec version the engine counts takes, each with its kind, from its method spec's files: its ballot type's that it doesn't fix, and those it adds (docs/methods/README.md, "A spec version").
function parametersTaken(): ReadonlyMap<string, string> {
	const ballotTypes = methodFile('ballot-types', '1.json') as {
		readonly parameters: readonly DefinedParameter[];
		readonly ballotTypes: readonly {
			readonly id: string;
			readonly parameters: readonly string[];
		}[];
	};
	const kinds = new Map(ballotTypes.parameters.map(({ id, kind }) => [id, kind]));
	const taken = new Map<string, string>();
	for (const { method, specVersion } of countedSpecVersions) {
		const entry = methodFile('specs', method, 'method.json') as { readonly ballotType: string };
		const version = methodFile('specs', method, `${String(specVersion)}.json`) as {
			readonly parameters: readonly DefinedParameter[];
			readonly fixedParameters?: Readonly<Record<string, unknown>>;
		};
		const ballotType = ballotTypes.ballotTypes.find(({ id }) => id === entry.ballotType);
		const fixed = new Set(Object.keys(version.fixedParameters ?? {}));
		if (ballotType !== undefined) {
			for (const id of ballotType.parameters) {
				if (!fixed.has(id)) {
					taken.set(id, kinds.get(id) ?? 'none');
				}
			}
		}
		for (const { id, kind } of version.parameters) {
			taken.set(id, kind);
		}
	}
	return taken;
}

// Each kind's schema, from the parameter format.
const kindSchemas: Readonly<Record<string, object>> = {
	boolean: BooleanValue,
	count: CountValue,
	range: RangeValue,
	labels: LabelsValue,
	size: SizeValue,
};

// A schema as the OpenAPI document writes it, without its description, which a parameter gives its own. @fastify/swagger writes a `const` as an `enum` of one value.
function asDocumented(schema: unknown): unknown {
	if (Array.isArray(schema)) {
		return schema.map((item) => asDocumented(item));
	}
	if (typeof schema !== 'object' || schema === null) {
		return schema;
	}
	const entries = Object.entries(schema).map(([key, value]): [string, unknown] =>
		key === 'const' ? ['enum', [value]] : [key, asDocumented(value)],
	);
	return Object.fromEntries(entries);
}

function undescribed(schema: object): unknown {
	const { description: _, ...rest } = schema as { readonly description?: unknown };
	return asDocumented(structuredClone(rest));
}

describe('POST /v1/tally', () => {
	it('takes the parameters of each spec version the engine counts, each in its kind, and no others', () => {
		const document = methodFile('..', '..', 'packages', 'api', 'openapi.json') as {
			readonly paths: {
				readonly '/v1/tally': {
					readonly post: {
						readonly requestBody: {
							readonly content: {
								readonly 'application/json': {
									readonly schema: {
										readonly properties: {
											readonly rules: {
												readonly properties: {
													readonly parameters: {
														readonly properties: Readonly<
															Record<string, object>
														>;
													};
												};
											};
										};
									};
								};
							};
						};
					};
				};
			};
		};
		const { properties } =
			document.paths['/v1/tally'].post.requestBody.content['application/json'].schema
				.properties.rules.properties.parameters;
		const taken = parametersTaken();
		expect(new Set(Object.keys(properties))).toStrictEqual(new Set(taken.keys()));
		for (const [id, kind] of taken) {
			expect(undescribed(properties[id] ?? {}), id).toStrictEqual(
				undescribed(kindSchemas[kind] ?? {}),
			);
		}
	});

	it('has a poll here for each spec version the engine counts', () => {
		const counts = countedSpecVersions.map(
			({ method, specVersion }) => `${method}/${String(specVersion)}`,
		);
		expect(Object.keys(polls)).toStrictEqual(counts);
	});

	it.each(countedSpecVersions)(
		'counts $method under its spec version $specVersion as the engine does',
		async ({ method, specVersion }) => {
			const poll = polls[`${method}/${String(specVersion)}`];
			const rules = { method, specVersion, parameters: poll?.parameters };
			const body = { rules, options, ballots: poll?.ballots, lotOrder };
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
		const request = tallying({
			rules: {
				method: 'schulze',
				specVersion: 1,
				parameters: polls['schulze/1']?.parameters,
			},
			ballots: polls['schulze/1']?.ballots,
		});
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
			{ rules: { ...plurality, parameters: { marked: any } } },
			'/body/rules/parameters/marked',
			'A single-choice ballot takes no parameter "marked", and the poll\'s spec version adds none of that name.',
		],
		[
			'a parameter its spec version fixes',
			{
				rules: {
					method: 'instant-runoff',
					specVersion: 1,
					parameters: { marked: any, equalRankings: true },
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
		const rules = { method: 'approval', specVersion: 1, parameters: { marked: any } };
		const ballot = Array.from({ length: 40 }, (_, index) => `erin-${String(index)}`);
		const response = await api.inject(tallying({ rules, ballots: [ballot] }));
		expect(response.json<{ error: { details: unknown[] } }>().error.details).toHaveLength(
			maxDetails,
		);
	});

	it('answers any JSON body with a count or an invalid_request, never an internal error', async () => {
		await using api = await testApp();
		await fc.assert(
			fc.asyncProperty(anyBody, async (payload) => {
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
