// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Contract tests: the committed openapi.json must match the routes, be valid OpenAPI 3.1, describe everything it shows and leave responses open. Each route's own spec checks its real responses against it, through test-app.ts, as these tests do.

import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { once } from 'node:events';
import { connect, type AddressInfo, type Socket } from 'node:net';
import path from 'node:path';

import { Validator } from '@seriousme/openapi-schema-validator';
import { Ajv2020 } from 'ajv/dist/2020.js';
import Fastify, { type FastifyInstance } from 'fastify';
import { Type } from 'typebox';
import { afterAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { buildApp } from './app.ts';
import { escapeToken } from './json-pointer.ts';
import { addressLimits, countingLimits, stopTime } from './limits.ts';
import { dialect } from './schema-rules.ts';
import { checked, testApp } from './test-app.ts';
import {
	collecting,
	largestComparison,
	lotOrder,
	named,
	noAddressLimits,
	options,
	polls,
} from './test-sandbox.ts';

interface Document {
	readonly jsonSchemaDialect?: string;
	readonly components: { readonly schemas: Readonly<Record<string, unknown>> };
	readonly paths: Readonly<
		Record<
			string,
			Readonly<
				Record<
					string,
					{
						readonly summary?: string;
						readonly description?: string;
						readonly responses: Readonly<
							Record<
								string,
								{
									readonly description: string;
									readonly content?: Readonly<Record<string, unknown>>;
								}
							>
						>;
						readonly parameters?: readonly {
							readonly name: string;
							readonly description?: string;
						}[];
					}
				>
			>
		>
	>;
}

const document = JSON.parse(
	readText(path.resolve(import.meta.dirname, '..', 'openapi.json')),
) as Document;

/** An Ajv2020 that checks bodies against a document, as a client would, for the request bodies test-app.ts doesn't check. It checks no formats, since none of those bodies has one. */
function contractChecker(of: unknown): Ajv2020 {
	const checker = new Ajv2020({ strict: false });
	checker.addSchema(of as object, 'openapi');
	return checker;
}

function pointer(...segments: string[]): string {
	return segments.map((segment) => escapeToken(segment)).join('/');
}

/** Checks a body against the schema at `segments` in the document `checker` holds. */
function isValidIn(checker: Ajv2020, body: unknown, ...segments: string[]): boolean {
	const validate = checker.compile({ $ref: `openapi#/${pointer(...segments)}` });
	const isValid = validate(body);
	if (!isValid) {
		console.error(validate.errors);
	}
	return isValid;
}

function descriptionOf(value: unknown): unknown {
	return typeof value === 'object' && value !== null && 'description' in value
		? value.description
		: undefined;
}

function isReference(value: unknown): boolean {
	return typeof value === 'object' && value !== null && '$ref' in value;
}

/** Finds what an OpenAPI document shows without describing it, by where it is. */
function undescribed(of: Document): string[] {
	const found: string[] = [];
	// @fastify/swagger says "Default Response" for a response it has no description for.
	const need = (text: unknown, where: string): void => {
		if (text === 'Default Response' || typeof text !== 'string' || text.trim() === '') {
			found.push(where);
		}
	};
	for (const [url, pathItem] of Object.entries(of.paths)) {
		for (const [method, operation] of Object.entries(pathItem)) {
			const at = `${method.toUpperCase()} ${url}`;
			need(operation.summary, `${at} summary`);
			need(operation.description, `${at} description`);
			if (operation.parameters !== undefined) {
				for (const parameter of operation.parameters) {
					need(parameter.description, `${at} parameter ${parameter.name}`);
				}
			}
			for (const [status, response] of Object.entries(operation.responses)) {
				need(response.description, `${at} response ${status}`);
			}
		}
	}
	for (const [name, schema] of Object.entries(of.components.schemas)) {
		need(descriptionOf(schema), `component ${name}`);
	}
	// Every property, wherever the document lists one.
	const walk = (value: unknown, at: string): void => {
		if (typeof value !== 'object' || value === null) {
			return;
		}
		for (const [key, child] of Object.entries(value as Readonly<Record<string, unknown>>)) {
			const childAt = `${at}/${escapeToken(key)}`;
			if (key === 'properties' && typeof child === 'object' && child !== null) {
				for (const [name, property] of Object.entries(
					child as Readonly<Record<string, unknown>>,
				)) {
					if (!isReference(property)) {
						need(descriptionOf(property), `${childAt}/${escapeToken(name)}`);
					}
				}
			}
			walk(child, childAt);
		}
	};
	walk(of, '#');
	return found;
}

const app = await buildApp();
await app.ready();

// What the OpenAPI document needs to say about each route the tests add (docs/api-conventions.md).
const documented = { summary: 'A test route', description: 'A route the tests add.' } as const;

const EchoBody = Type.Object(
	{
		count: Type.Integer({ description: 'A count.' }),
		name: Type.String({ description: 'A name.' }),
		tags: Type.Array(Type.String(), { description: 'Some tags.' }),
		note: Type.Union([Type.String(), Type.Null()], { description: 'A note, or null.' }),
	},
	{ additionalProperties: false, description: 'What the echo route sends back.' },
);

const IdempotencyKey = Type.Object({
	'Idempotency-Key': Type.String({ examples: ['k1'], description: 'A key.' }),
});
const Trace = Type.Object({ 'X-Trace': Type.Optional(Type.String({ description: 'A trace.' })) });
const ThingParameters = Type.Object(
	{ id: Type.String({ description: "The thing's id." }) },
	{ additionalProperties: false },
);

// Shared schemas with URL $ids, as trace and record schemas will have (ADR 0010).
const Report = {
	$id: 'https://polledanswer.com/schemas/test/1',
	$schema: dialect,
	description: 'A report of events.',
	type: 'object',
	properties: {
		events: {
			description: 'What happened, in order.',
			type: 'array',
			items: { $ref: '#/$defs/Event' },
		},
	},
	required: ['events'],
	additionalProperties: false,
	$defs: {
		Event: {
			description: 'Something that happened.',
			type: 'object',
			properties: { kind: { description: 'What kind of event it was.', type: 'string' } },
			required: ['kind'],
			additionalProperties: false,
		},
	},
} as const;
const reportFilterId = 'https://polledanswer.com/schemas/test/filter/1';
const ReportFilter = Type.Object(
	{ kind: Type.Optional(Type.String({ description: 'Only events of this kind.' })) },
	{
		$id: reportFilterId,
		$schema: dialect,
		additionalProperties: false,
		description: 'Which events to report.',
	},
);

// The app with routes of the kinds later phases add: with a body, a path parameter and a header, and one that fails. None lists the error responses.
const probe = await buildApp();
probe.post('/echo', { schema: { ...documented, body: EchoBody } }, (request) => request.body);
probe.addSchema(Report);
probe.addSchema(ReportFilter);
probe.post(
	'/reports',
	{
		schema: {
			...documented,
			querystring: Type.Ref(reportFilterId),
			body: Type.Ref(Report.$id),
			response: { 200: Type.Ref(Report.$id) },
		},
	},
	(request) => request.body,
);
probe.post(
	'/empty',
	{ schema: { ...documented, body: Type.Object({}, { additionalProperties: false }) } },
	() => ({ isEmpty: true }),
);
// Fastify's other name for querystring, which its types don't list.
const aliased = {
	...documented,
	query: Type.Object(
		{ a: Type.Optional(Type.String({ description: 'A.' })) },
		{ additionalProperties: false },
	),
};
probe.get('/v1/aliased', { schema: aliased }, () => ({ isAliased: true }));
probe.get(
	'/things/:id',
	{ schema: { ...documented, params: ThingParameters } },
	(request) => request.params,
);
// A route of the API's, which the conventions' defaults apply to.
probe.get(
	'/v1/things/:id',
	{ schema: { ...documented, params: ThingParameters } },
	(request) => request.params,
);
const keyed = () => ({ isKeyed: true });
probe.get('/keyed', { schema: { ...documented, headers: IdempotencyKey } }, keyed);
probe.get(
	'/keyed-and-traced',
	{ schema: { ...documented, headers: Type.Intersect([IdempotencyKey, Trace]) } },
	keyed,
);
probe.get('/boom', { schema: documented }, () => {
	throw new Error('connection refused to 10.0.0.5');
});
await probe.ready();
// Its responses, checked against its own document, which lists the routes it adds.
const checkedProbe = checked(probe, probeDocument());

afterAll(async () => {
	await app.close();
	await probe.close();
});

describe('openapi.json', () => {
	it('is what the routes generate (run `pnpm gen:openapi` if not)', () => {
		expect(app.swagger()).toEqual(document);
	});

	it('declares JSON Schema 2020-12 as its dialect (ADR 0009)', () => {
		expect(document.jsonSchemaDialect).toBe(dialect);
	});

	it.each([
		['it', () => document],
		["the probe's, with routes of every kind", () => probe.swagger()],
	])('is valid OpenAPI 3.1, as is %s', async (_, of) => {
		const validator = new Validator();
		const result = await validator.validate(structuredClone(of()) as Record<string, unknown>);
		expect(result.errors).toBeUndefined();
		expect(result.valid).toBe(true);
	});

	it.each([
		['it', () => document],
		["the probe's, with routes of every kind", () => probeDocument()],
	])('describes everything it shows, as does %s', (_, of) => {
		expect(undescribed(of())).toEqual([]);
	});

	it('gives every operation the error responses', () => {
		const operations = Object.values(document.paths).flatMap((pathItem) =>
			Object.values(pathItem),
		);
		expect(operations).not.toHaveLength(0);
		for (const operation of operations) {
			expect(operation.responses).toMatchObject({
				'4XX': {
					content: {
						'application/json': { schema: { $ref: '#/components/schemas/ErrorBody' } },
					},
				},
				'5XX': {
					content: {
						'application/json': { schema: { $ref: '#/components/schemas/ErrorBody' } },
					},
				},
			});
		}
	});

	it('gives a route the error responses even when it lists none', () => {
		expect(probe.swagger()).toMatchObject({
			paths: { '/things/{id}': { get: { responses: { '4XX': {}, '5XX': {} } } } },
		});
	});

	it('leaves responses open, so a client checking against it accepts fields added later', async () => {
		// The API as a later version might answer, with fields this document doesn't list.
		const url = 'https://example.com/';
		const family = { id: 'plurality', name: 'Plurality voting', url, methods: 2 };
		const ballotType = { id: 'single-choice', name: 'Single choice', url, version: 1 };
		const source = { id: 'doe-2020', citation: 'Doe, J. (2020). Votes.', year: 2020 };
		const criterion = { id: 'c', name: 'C', url, limit: 'one' };
		const votingMethod = {
			id: 'plurality',
			name: 'Plurality',
			family,
			ballotType,
			elects: 'one',
			criteria: [{ criterion, passes: true, sources: [source], since: 2 }],
			specVersions: [
				{
					specVersion: 1,
					counted: true,
					url,
					parameters: [{ id: 'marked', name: 'Marked', kind: 'set', unit: 'options' }],
					supersededBy: 2,
				},
			],
			aliases: ['First past the post'],
		};
		const page = { items: [votingMethod], nextCursor: null, total: 1 };
		const rules = { method: 'plurality', specVersion: 1, parameters: {}, note: 'New.' };
		const licence = { name: 'A licence', url, version: 2 };
		const scenario = {
			id: 'outing',
			name: 'Outing',
			shows: 'A majority.',
			explanation: 'One of one.',
			sources: [source],
			dataset: {
				goldenDataset: 'outing',
				url,
				credit: 'Doe',
				licence,
				changes: 'None.',
				year: 2020,
			},
			ballotSets: [
				{
					id: 'all',
					description: 'Every ballot.',
					comparison: {
						rules: [rules],
						options: ['Zoo'],
						ballots: ['Zoo'],
						lotOrder: ['Zoo'],
						seats: 1,
					},
					counts: [{ method: 'plurality', specVersion: 1, elected: ['Zoo'], rounds: 1 }],
					note: 'New.',
				},
			],
			level: 'Introductory',
		};
		const gone = {
			error: { code: 'not_found', message: 'Gone.', requestId: 'r1' },
			retry: false,
		};
		const later = Fastify();
		later.get('/v1/methods', () => page);
		later.get('/v1/scenarios/:id', () => scenario);
		later.setNotFoundHandler((_request, reply) => reply.code(404).send(gone));
		await using api = checked(later, document);
		const pageResponse = await api.inject({ method: 'GET', url: '/v1/methods' });
		expect(pageResponse.json()).toEqual(page);
		const scenarioUrl = '/v1/scenarios/outing';
		const scenarioResponse = await api.inject({ method: 'GET', url: scenarioUrl });
		expect(scenarioResponse.json()).toEqual(scenario);
		const goneResponse = await api.inject({ method: 'GET', url: '/v1/nope' });
		expect(goneResponse.json()).toEqual(gone);
	});
});

// /health is outside the contract, so these tests inject into the app itself: test-app.ts would reject a success the document doesn't show.
describe('GET /health', () => {
	it('answers while the API is up', async () => {
		const response = await app.inject({ method: 'GET', url: '/health' });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ status: 'ok' });
	});

	it('is not part of the contract', () => {
		expect(Object.keys(document.paths)).not.toContain('/health');
	});

	it('accepts any query string, being outside the API', async () => {
		const response = await app.inject({ method: 'GET', url: '/health?ts=1' });
		expect(response.statusCode).toBe(200);
	});

	it("isn't logged, unlike other routes", async () => {
		const logs = collecting();
		await using api = await buildApp({ logger: { level: 'info', stream: logs.stream } });
		await api.inject({ method: 'GET', url: '/health' });
		expect(logs.text()).toBe('');
		await api.inject({ method: 'GET', url: '/v1/methods' });
		expect(logs.text()).toContain('/v1/methods');
	});
});

/** A comparison that takes a worker a moment to count. */
const smallComparison = {
	rules: [polls['plurality/1'].rules],
	options,
	ballots: polls['plurality/1'].ballots,
	lotOrder,
};

/**
Serves the API on a real connection, and sends it comparisons. No address has limits, since on a slow machine the largest comparisons would use up one's counting time before the rest arrived, and those would be refused.
@param largest - How many times to send the largest comparison it takes, all at once.
@param small - How many times to send a small one, all at once, after those.
@returns The app, its address, and each answer's status, once a route is handling each comparison.
*/
async function serveComparing(largest: number, small = 0) {
	const served = await buildApp({}, { limits: noAddressLimits });
	onTestFinished(() => served.close());
	const address = await served.listen({ host: '127.0.0.1', port: 0 });
	const send = async (times: number, body: string): Promise<Promise<number>[]> => {
		// Fastify says so on this channel as a route's handler starts, which asks for the count at once.
		const started = Promise.withResolvers<undefined>();
		let handling = 0;
		const onStart = (): void => {
			handling += 1;
			if (handling === times) {
				started.resolve(undefined);
			}
		};
		const channel = 'tracing:fastify.request.handler:start';
		subscribe(channel, onStart);
		onTestFinished(() => {
			unsubscribe(channel, onStart);
		});
		const statuses = Array.from({ length: times }, async () => {
			const { status } = await fetch(`${address}/v1/compare`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body,
			});
			return status;
		});
		await started.promise;
		return statuses;
	};
	const statuses = await send(largest, largestComparison());
	if (small > 0) {
		statuses.push(...(await send(small, JSON.stringify(smallComparison))));
	}
	return { served, address, statuses };
}

/**
Opens a connection to an app, and sends the start of a request that never ends.
@param served - The app, which listens.
@param start - What to send.
@returns Everything the app sends until it closes the connection.
*/
async function stall(served: FastifyInstance, start: string): Promise<string> {
	const { port } = served.server.address() as AddressInfo;
	const socket = connect(port, '127.0.0.1');
	socket.write(start);
	const chunks: Buffer[] = [];
	for await (const chunk of socket) {
		chunks.push(chunk as Buffer);
	}
	return Buffer.concat(chunks).toString();
}

const halfHeaders = 'POST /v1/tally HTTP/1.1\r\nHost: x\r\n';
const halfBody = `${halfHeaders}Content-Type: application/json\r\nContent-Length: 50\r\n\r\n{"rules":`;

describe('a request that stalls', () => {
	it('is a 408 once it has had its time to arrive, in its headers or in its body', async () => {
		const served = await buildApp();
		onTestFinished(() => served.close());
		expect(served.server).toMatchObject({ requestTimeout: 30_000, headersTimeout: 30_000 });
		// Shorter than a spec should wait for, but for how often Node checks, which is fixed as the server is made.
		served.server.requestTimeout = 100;
		served.server.headersTimeout = 100;
		await served.listen({ host: '127.0.0.1', port: 0 });
		const answers = await Promise.all([stall(served, halfHeaders), stall(served, halfBody)]);
		for (const answered of answers) {
			expect(answered).toMatch(/^HTTP\/1\.1 408 /v);
			expect(answered).toContain('The request took too long to arrive.');
		}
	}, 15_000);

	it("doesn't keep the app from closing for longer than it takes to stop", async () => {
		const served = await buildApp();
		await served.listen({ host: '127.0.0.1', port: 0 });
		const arrived = once(served.server, 'request');
		const stalled = stall(served, halfBody);
		await arrived;
		// The app's own timers, but not those that Node keeps for its connections.
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		onTestFinished(() => {
			vi.useRealTimers();
		});
		const closed = served.close();
		await vi.advanceTimersByTimeAsync(stopTime);
		await expect(closed).resolves.toBeUndefined();
		await expect(stalled).resolves.toBe('');
	});
});

describe('an answer that nobody reads', () => {
	it('is given up, with its connection, once nothing has moved for long enough', async () => {
		const served = await buildApp();
		onTestFinished(() => served.close());
		await served.listen({ host: '127.0.0.1', port: 0 });
		expect(served.server.timeout).toBe(120_000);
		const connected = once(served.server, 'connection') as Promise<[Socket]>;
		const reader = connect((served.server.address() as AddressInfo).port, '127.0.0.1');
		onTestFinished(() => {
			reader.destroy();
		});
		// Control characters, which JSON writes as six bytes each, make the largest answer: more than a connection holds unread. Windows takes an answer whole all the same, however large it is, and holds back only what follows, so it's asked for three times.
		const names = named(50).map((name) => '\u{1}'.repeat(97).concat(name.padStart(3, '0')));
		const { rules } = polls['schulze/1'];
		const body = JSON.stringify({
			rules,
			options: names,
			ballots: [names, names.toReversed()],
			lotOrder: names,
		});
		reader.pause();
		const request = `POST /v1/tally HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${String(Buffer.byteLength(body))}\r\n\r\n${body}`;
		reader.write(request.repeat(3));
		const [held] = await connected;
		await vi.waitFor(
			() => {
				expect(held.bytesWritten).toBeGreaterThan(1_000_000);
			},
			{ timeout: 10_000 },
		);
		// A spec shouldn't wait for the server's own timeout. It's shortened only now that an answer is on its way, so that it doesn't matter how long the count took.
		held.setTimeout(1000);
		await expect(once(held, 'close')).resolves.toBeDefined();
	}, 15_000);
});

describe('counting', () => {
	it('answers a whole class that asks at the same moment, from one address', async () => {
		const school = await buildApp();
		onTestFinished(() => school.close());
		const { rules, ballots } = polls['schulze/1'];
		const payload = { rules, options, ballots, lotOrder };
		const statuses = await Promise.all(
			Array.from({ length: 30 }, async () => {
				const { statusCode } = await school.inject({
					method: 'POST',
					url: '/v1/tally',
					payload,
				});
				return statusCode;
			}),
		);
		expect(new Set(statuses)).toStrictEqual(new Set([200]));
	});

	it('leaves /health answering, over and over, while the largest comparison is counted', async () => {
		const { address, statuses } = await serveComparing(1);
		const counting = { isOver: false };
		const counted = (async () => {
			const answers = await Promise.all(statuses);
			counting.isOver = true;
			return answers;
		})();
		let answered = 0;
		while (!counting.isOver) {
			const { status } = await fetch(`${address}/health`);
			expect(status).toBe(200);
			answered += 1;
		}
		await expect(counted).resolves.toStrictEqual([200]);
		// Had the count held the API up, /health would have answered once it ended.
		expect(answered).toBeGreaterThan(10);
	}, 30_000);

	it('leaves another address a turn when one address has filled the workers and the queue', async () => {
		// Large comparisons keep the workers busy while small ones, which the API reads in a moment, fill the queue.
		const { served, statuses } = await serveComparing(
			countingLimits.workers,
			countingLimits.queue,
		);
		const settled: number[] = [];
		for (const status of statuses) {
			void (async () => {
				settled.push(await status);
			})();
		}
		const { statusCode } = await served.inject({
			method: 'POST',
			url: '/v1/compare',
			remoteAddress: '192.0.2.2',
			payload: smallComparison,
		});
		expect(statusCode).toBe(200);
		// It waited for a worker, but not for all that was waiting already.
		expect(settled.length).toBeLessThan(countingLimits.queue / 2);
	}, 30_000);

	it('finishes as the app closes, if it has started, and is refused if it still waits', async () => {
		const { served, statuses } = await serveComparing(countingLimits.workers + 1);
		await served.close();
		const answers = await Promise.all(statuses);
		expect(answers.toSorted((a, b) => a - b)).toStrictEqual([200, 200, 503]);
	}, 30_000);
});

describe('the limits on each address', () => {
	it('hold for every route under /v1 together, each address by itself, and never for /health', async () => {
		const limited = await buildApp();
		onTestFinished(() => limited.close());
		const ask = async (url: string, remoteAddress: string) => {
			const { statusCode } = await limited.inject({ url, remoteAddress });
			return statusCode;
		};
		const statuses = [];
		for (let request = 0; request < addressLimits.requests; request += 1) {
			statuses.push(await ask('/v1/methods', '192.0.2.1'));
		}
		expect(new Set(statuses)).toStrictEqual(new Set([200]));
		const refused = await limited.inject({
			method: 'POST',
			url: '/v1/tally',
			remoteAddress: '192.0.2.1',
			payload: {},
		});
		expect(refused.statusCode).toBe(429);
		expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
		expect(refused.json()).toStrictEqual({
			error: {
				code: 'rate_limited',
				message: 'An address may make 120 requests a minute.',
			},
		});
		await expect(ask('/health', '192.0.2.1')).resolves.toBe(200);
		await expect(ask('/v1/methods', '192.0.2.2')).resolves.toBe(200);
	});

	it("hold for a route that doesn't exist, before its body is read, and for a method /health doesn't have", async () => {
		const limited = await buildApp({}, { limits: { ...addressLimits, requests: 2 } });
		onTestFinished(() => limited.close());
		const statuses = [];
		for (const url of ['/nowhere', '/health', '/nowhere', '/v1/methods']) {
			const { statusCode } = await limited.inject({
				method: 'POST',
				url,
				headers: { 'content-type': 'application/json' },
				// Not JSON, so reading it is a 400.
				payload: '{',
			});
			statuses.push(statusCode);
		}
		expect(statuses).toStrictEqual([400, 400, 429, 429]);
	});

	it('include the time its counts take and the answers it is sent', async () => {
		const payload = JSON.parse(largestComparison()) as Readonly<Record<string, unknown>>;
		for (const limit of [{ counting: 1 }, { answers: 1 }]) {
			const limits = { ...addressLimits, ...limit };
			await using api = await testApp({}, { limits });
			const count = { method: 'POST', url: '/v1/compare', payload } as const;
			const first = await api.inject(count);
			const second = await api.inject(count);
			expect([first.statusCode, second.statusCode]).toStrictEqual([200, 429]);
		}
	}, 30_000);
});

describe('a page on another site', () => {
	const origin = 'https://school.example';

	it('is told, when its browser asks, that it may call any route under /v1, for a day', async () => {
		const response = await app.inject({
			method: 'OPTIONS',
			url: '/v1/tally',
			headers: {
				origin,
				'access-control-request-method': 'POST',
				'access-control-request-headers': 'content-type',
			},
		});
		expect(response.statusCode).toBe(204);
		expect(response.headers).toMatchObject({
			'access-control-allow-origin': '*',
			'access-control-allow-methods': 'GET, HEAD, POST',
			'access-control-allow-headers': 'Content-Type',
			'access-control-max-age': '86400',
		});
		expect(response.headers).not.toHaveProperty('access-control-allow-credentials');
	});

	it('can read every kind of answer, with when to try again', async () => {
		const limited = await buildApp({}, { limits: { ...addressLimits, requests: 4 } });
		onTestFinished(() => limited.close());
		const { rules, ballots } = polls['plurality/1'];
		const payload = { rules, options, ballots, lotOrder };
		const requests = [
			{ method: 'GET', url: '/v1/methods' },
			{ method: 'POST', url: '/v1/tally', payload },
			{ method: 'POST', url: '/v1/tally', payload: {} },
			{ method: 'POST', url: '/v1/tally', payload: 'x'.repeat(600_000) },
			{ method: 'GET', url: '/v1/methods' },
		] as const;
		const statuses = [];
		for (const request of requests) {
			const response = await limited.inject({
				...request,
				headers: { origin, 'content-type': 'application/json' },
			});
			statuses.push(response.statusCode);
			expect(response.headers).toMatchObject({
				'access-control-allow-origin': '*',
				'access-control-expose-headers': 'Retry-After',
			});
		}
		expect(statuses).toStrictEqual([200, 200, 400, 413, 429]);
	});

	it('can read that a route does not exist', async () => {
		const response = await app.inject({ url: '/v1/nope', headers: { origin } });
		expect(response.statusCode).toBe(404);
		expect(response.headers).toHaveProperty('access-control-allow-origin', '*');
	});
});

function probeDocument(): Document {
	return probe.swagger() as unknown as Document;
}

describe('a shared schema with a URL $id', () => {
	const report = { events: [{ kind: 'counted' }] };

	it('is named in the OpenAPI document by its path, as is each of its $defs', () => {
		expect(Object.keys(probeDocument().components.schemas)).toEqual(
			expect.arrayContaining(['ErrorBody', 'test.1', 'test.1-Event', 'test.filter.1']),
		);
	});

	it('resolves in the OpenAPI document with Ajv2020, from a body and a response', () => {
		const checker = contractChecker(probeDocument());
		const operation = ['paths', '/reports', 'post'];
		const media = ['content', 'application/json', 'schema'];
		expect(isValidIn(checker, report, ...operation, 'requestBody', ...media)).toBe(true);
		expect(isValidIn(checker, report, ...operation, 'responses', '200', ...media)).toBe(true);
	});

	it('gives the OpenAPI document its properties as query parameters', () => {
		expect(probeDocument().paths['/reports']?.post?.parameters).toEqual([
			expect.objectContaining({ in: 'query', name: 'kind' }),
		]);
	});
});

/** Builds the app with what `add` gives it, then gets it ready, to see whether it would start. */
async function starting(
	add: (building: Awaited<ReturnType<typeof buildApp>>) => void,
): Promise<void> {
	await using building = await buildApp();
	add(building);
	await building.ready();
}

// schema-rules.spec.ts tests each rule. These check that buildApp installs its module, with a rule from each place one is checked: as a part of a route compiles, as a route is added, and once the app has loaded, which is where the shared schemas of a plugin without routes are checked.
describe('the schema rules (docs/api-conventions.md)', () => {
	it('stop the app starting when a request holds an open object', async () => {
		await expect(
			starting((building) => {
				building.post(
					'/open',
					{
						schema: {
							...documented,
							body: Type.Object({ name: Type.String({ description: 'A name.' }) }),
						},
					},
					() => ({}),
				);
			}),
		).rejects.toThrow(
			"POST /open breaks the schema rules (docs/api-conventions.md):\n- body is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		);
	});

	it('stop the app starting when a write of the API declares no body', async () => {
		await expect(
			starting((building) => {
				building.post('/v1/bare', { schema: documented }, () => ({}));
			}),
		).rejects.toThrow(
			'POST /v1/bare breaks the schema rules (docs/api-conventions.md):\n- It has no body schema. A write that takes nothing declares a closed {}.',
		);
	});

	it("check every plugin's shared schemas", async () => {
		await expect(
			starting((building) => {
				for (const type of ['string', 'integer']) {
					void building.register((plugin, _options, done) => {
						plugin.addSchema({ $id: 'Thing', type, description: 'A thing.' });
						done();
					});
				}
			}),
		).rejects.toThrow('Two different schemas have the $id Thing.');
	});
});

// schema-rules.spec.ts tests how a request is validated, and errors.spec.ts how a failure is answered. These check the two together, through buildApp, where the path in details comes from the validators' own failure.
describe('a request that fails its schema', () => {
	// The field is misspelt on purpose.
	// cspell:ignore nmae
	it.each([
		[
			"a body field it doesn't list",
			{
				method: 'POST',
				url: '/echo',
				payload: { count: 5, name: 'A', tags: [], note: null, nmae: 'typo' },
			},
			{ path: '/body/nmae', message: 'must NOT have additional properties' },
		],
		[
			"a body field named __proto__, which the API's own JSON parser keeps for the schema to refuse",
			{
				method: 'POST',
				url: '/echo',
				headers: { 'content-type': 'application/json' },
				payload: '{"count":5,"name":"A","tags":[],"note":null,"__proto__":{"count":6}}',
			},
			{ path: '/body/__proto__', message: 'must NOT have additional properties' },
		],
		[
			'a header it requires, named in lowercase',
			{ method: 'GET', url: '/keyed' },
			{
				path: '/headers/idempotency-key',
				message: "must have required property 'idempotency-key'",
			},
		],
	] as const)('is an invalid_request naming %s', async (_, request, detail) => {
		const response = await checkedProbe.inject(request);
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: {
				code: 'invalid_request',
				message: 'The request does not match its schema.',
				details: [detail],
			},
		});
	});
});

// json-body.spec.ts tests the API's JSON parser. This checks that buildApp installs it.
describe('a JSON body that repeats a member name', () => {
	it('is an invalid_request pointing at it, not one that keeps the last', async () => {
		const response = await checkedProbe.inject({
			method: 'POST',
			url: '/echo',
			headers: { 'content-type': 'application/json' },
			payload: '{"count":5,"name":"A","tags":[],"note":null,"count":6}',
		});
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: {
				code: 'invalid_request',
				message: "The request body isn't I-JSON (RFC 7493).",
				details: [
					{
						path: '/body/count',
						message: 'Its object already has a member of this name.',
					},
				],
			},
		});
	});
});

// errors.spec.ts tests how each error is answered. These check that buildApp installs its module: the handlers, and the options Fastify takes when an app is created, which arrive together, so one of them shows they all did. Each answer is also serialised by the error response the route's schema gained.
describe('an error', () => {
	it('from an unknown route is a not_found in the common body', async () => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url: '/v1/nope' });
		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({
			error: { code: 'not_found', message: 'No route for GET /v1/nope.' },
		});
	});

	it('thrown by a route is a 500 internal in the common body', async () => {
		const response = await checkedProbe.inject({ method: 'GET', url: '/boom' });
		expect(response.statusCode).toBe(500);
		expect(response.json()).toEqual({
			error: { code: 'internal', message: 'Something went wrong.' },
		});
	});

	it('found before routing, such as a malformed URL, is answered in the common body', async () => {
		const response = await checkedProbe.inject({ method: 'GET', url: '/things/%zz' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({ error: { code: 'invalid_request' } });
	});
});
