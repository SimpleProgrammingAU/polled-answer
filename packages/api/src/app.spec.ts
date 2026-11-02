// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Contract tests: the committed openapi.json must match the routes, and real responses must match the committed openapi.json.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { Validator } from '@seriousme/openapi-schema-validator';
import ajvFormats from 'ajv-formats';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { Type } from 'typebox';
import { afterAll, describe, expect, it } from 'vitest';

import { buildApp } from './app.ts';
import { escapeToken } from './json-pointer.ts';
import { dialect } from './schema-rules.ts';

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
							Record<string, { readonly description?: string }>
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
	await readFile(path.resolve(import.meta.dirname, '..', 'openapi.json'), 'utf8'),
) as Document;

/** An Ajv2020 that checks bodies against a document, as a client would. */
function contractChecker(of: unknown): Ajv2020 {
	const checker = new Ajv2020({ strict: false });
	ajvFormats.default(checker);
	checker.addSchema(of as object, 'openapi');
	return checker;
}

const ajv = contractChecker(document);

function pointer(...segments: string[]): string {
	return segments.map((segment) => escapeToken(segment)).join('/');
}

/** Checks a body against the committed document's schema at `segments`. */
function isValidAgainst(body: unknown, ...segments: string[]): boolean {
	return isValidIn(ajv, body, ...segments);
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

function methodsResponse(status: string): string[] {
	return [
		'paths',
		'/v1/methods',
		'get',
		'responses',
		status,
		'content',
		'application/json',
		'schema',
	];
}

const errorBodySchema = ['components', 'schemas', 'ErrorBody'];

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

	it('leaves responses open, so a client checking against it accepts fields added later', () => {
		expect(
			isValidAgainst({ items: [], nextCursor: null, total: 0 }, ...methodsResponse('200')),
		).toBe(true);
		expect(
			isValidAgainst(
				{ items: [{ id: 'm1', name: 'Plurality' }], nextCursor: null },
				...methodsResponse('200'),
			),
		).toBe(true);
		expect(
			isValidAgainst(
				{ error: { code: 'internal', message: 'Oops.', requestId: 'r1' }, retry: true },
				...errorBodySchema,
			),
		).toBe(true);
	});
});

describe('the contract checks', () => {
	it('check formats, such as RFC 3339 times', () => {
		expect(ajv.validate({ type: 'string', format: 'date-time' }, 'next tuesday')).toBe(false);
		expect(ajv.validate({ type: 'string', format: 'date-time' }, '2026-10-17T00:58:13Z')).toBe(
			true,
		);
	});
});

describe('GET /health', () => {
	it('answers while the API is up', async () => {
		const response = await app.inject({ method: 'GET', url: '/health' });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ status: 'ok' });
	});

	it('is not part of the contract', () => {
		expect(Object.keys(document.paths)).not.toContain('/health');
	});
});

describe('GET /v1/methods', () => {
	it('answers with an empty last page', async () => {
		const response = await app.inject({ method: 'GET', url: '/v1/methods?limit=10' });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ items: [], nextCursor: null });
		expect(isValidAgainst(response.json(), ...methodsResponse('200'))).toBe(true);
	});

	it.each([
		['/v1/methods?limit=0', '/querystring/limit', 'must be >= 1'],
		['/v1/methods?limit=101', '/querystring/limit', 'must be <= 100'],
		['/v1/methods?limit=ten', '/querystring/limit', 'must be integer'],
		['/v1/methods?page=2', '/querystring/page', 'must NOT have additional properties'],
		['/v1/methods?a%2Fb=1', '/querystring/a~1b', 'must NOT have additional properties'],
		['/v1/methods?a~b=1', '/querystring/a~0b', 'must NOT have additional properties'],
	])('rejects %s, naming what failed', async (url, failedPath, message) => {
		const response = await app.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: {
				code: 'invalid_request',
				message: 'The request does not match its schema.',
				details: [{ path: failedPath, message }],
			},
		});
		expect(isValidAgainst(response.json(), ...methodsResponse('4XX'))).toBe(true);
	});

	it('names only the first failure', async () => {
		const response = await app.inject({ method: 'GET', url: '/v1/methods?limit=0&page=2' });
		expect(response.statusCode).toBe(400);
		expect(response.json<{ error: { details: unknown[] } }>().error.details).toHaveLength(1);
	});

	it('rejects a cursor, since it never issues one', async () => {
		const response = await app.inject({ method: 'GET', url: '/v1/methods?cursor=abc' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: { code: 'invalid_request', message: 'No such cursor.' },
		});
		expect(isValidAgainst(response.json(), ...methodsResponse('4XX'))).toBe(true);
	});
});

describe('a request body', () => {
	const valid = { count: 5, name: 'Ada', tags: ['a'], note: null };

	it('is accepted as sent when it matches its schema', async () => {
		const response = await probe.inject({ method: 'POST', url: '/echo', payload: valid });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual(valid);
	});

	// The field is misspelt on purpose.
	// cspell:ignore nmae
	it("is rejected when it has a field its schema doesn't list, such as a misspelt one", async () => {
		const response = await probe.inject({
			method: 'POST',
			url: '/echo',
			payload: { ...valid, nmae: 'typo' },
		});
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: {
				code: 'invalid_request',
				message: 'The request does not match its schema.',
				details: [{ path: '/body/nmae', message: 'must NOT have additional properties' }],
			},
		});
	});

	it('of a write that takes nothing is a closed {}, which an absent body is not', async () => {
		const responses = await Promise.all([
			probe.inject({ method: 'POST', url: '/empty', payload: {} }),
			probe.inject({ method: 'POST', url: '/empty', payload: { a: 1 } }),
			probe.inject({ method: 'POST', url: '/empty' }),
		]);
		expect(responses.map((response) => response.statusCode)).toEqual([200, 400, 400]);
	});

	it.each([
		['a string for an integer', { count: '5' }, '/body/count'],
		['true for an integer', { count: true }, '/body/count'],
		['null for an integer', { count: null }, '/body/count'],
		['a number for a string', { name: 7 }, '/body/name'],
		['a string for an array', { tags: 'a' }, '/body/tags'],
	])('is rejected, not converted, when it has %s', async (_, change, failedPath) => {
		const response = await probe.inject({
			method: 'POST',
			url: '/echo',
			payload: { ...valid, ...change },
		});
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: { code: 'invalid_request', details: [{ path: failedPath }] },
		});
		expect(isValidAgainst(response.json(), ...errorBodySchema)).toBe(true);
	});
});

describe('a query string', () => {
	it.each([
		['on a route of the API that declares none', '/v1/things/1?x=1', '/querystring/x'],
		["declared under Fastify's query alias", '/v1/aliased?b=1', '/querystring/b'],
	])("is rejected when it has a parameter it doesn't list, %s", async (_, url, failedPath) => {
		const response = await probe.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: {
				code: 'invalid_request',
				details: [{ path: failedPath, message: 'must NOT have additional properties' }],
			},
		});
	});

	it.each([
		['/health?ts=1', app],
		['/things/1?x=1', probe],
	])('is left alone at %s, outside the API', async (url, of) => {
		const response = await of.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(200);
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

	it('validates the requests that refer to it', async () => {
		const response = await probe.inject({
			method: 'POST',
			url: '/reports?kind=counted',
			payload: report,
		});
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual(report);
	});

	it.each([
		[
			"a field its $defs entry doesn't list",
			'/reports',
			{ events: [{ kind: 'counted', extra: 1 }] },
			'/body/events/0/extra',
		],
		[
			"a query parameter it doesn't list",
			'/reports?nope=1',
			{ events: [] },
			'/querystring/nope',
		],
	])('rejects a request with %s', async (_, url, payload, failedPath) => {
		const response = await probe.inject({ method: 'POST', url, payload });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: {
				details: [{ path: failedPath, message: 'must NOT have additional properties' }],
			},
		});
	});

	it.each([
		['/health?ts=1', app],
		['/things/1?x=1', probe],
	])('is left alone at %s, outside the API', async (url, of) => {
		const response = await of.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(200);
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

	it('stop the app starting when a route the OpenAPI document shows has no summary, description or params', async () => {
		await expect(
			starting((building) => {
				building.get('/v1/things/:id', () => ({}));
			}),
		).rejects.toThrow(
			'GET /v1/things/:id breaks the schema rules (docs/api-conventions.md):\n- It has no summary.\n- It has no description.\n- Its path has parameters, but it has no params schema to describe them.',
		);
	});

	it('stop the app starting when a response has no description', async () => {
		await expect(
			starting((building) => {
				building.get(
					'/told',
					{ schema: { ...documented, response: { 200: Type.Object({}) } } },
					() => ({}),
				);
			}),
		).rejects.toThrow(
			'GET /told breaks the schema rules (docs/api-conventions.md):\n- Its response 200 has no description.',
		);
	});

	it('leave a hidden route to describe itself or not', async () => {
		await expect(
			starting((building) => {
				building.get('/hidden/:id', { schema: { hide: true } }, () => ({}));
			}),
		).resolves.toBeUndefined();
	});

	it('stop the app starting when a property has no description', async () => {
		await expect(
			starting((building) => {
				building.post(
					'/vague',
					{
						schema: {
							...documented,
							body: Type.Object(
								{ name: Type.String() },
								{ additionalProperties: false },
							),
						},
					},
					() => ({}),
				);
			}),
		).rejects.toThrow(
			'POST /vague breaks the schema rules (docs/api-conventions.md):\n- body#/properties/name has no description. Describe every property, or make it a $ref to a schema that has one.',
		);
	});

	it('let a property be a $ref, which takes its description from the schema it names', async () => {
		await expect(
			starting((building) => {
				building.addSchema({ ...EchoBody, $id: 'Echo' });
				building.post(
					'/wrapped',
					{
						schema: {
							...documented,
							body: Type.Object(
								{ echo: Type.Ref('Echo') },
								{ additionalProperties: false },
							),
						},
					},
					() => ({}),
				);
			}),
		).resolves.toBeUndefined();
	});

	it.each([
		[
			'has no description',
			{ $id: 'Vague', type: 'string' },
			'Vague has no description, which its component in the OpenAPI document needs.',
		],
		[
			'has a property without one, which a body refers to',
			{
				$id: 'Vague',
				description: 'A vague thing.',
				type: 'object',
				properties: { name: { type: 'string' } },
				additionalProperties: false,
			},
			'Vague#/properties/name has no description. Describe every property, or make it a $ref to a schema that has one.',
		],
	])('stop the app starting when a shared schema %s', async (_, schema, violation) => {
		await expect(
			starting((building) => {
				building.addSchema(schema);
				building.post(
					'/vague',
					{ schema: { ...documented, body: Type.Ref('Vague') } },
					() => ({}),
				);
			}),
		).rejects.toThrow(
			`The app's shared schemas break the schema rules (docs/api-conventions.md):\n- ${violation}`,
		);
	});

	it('leave a write outside the API to declare its body or not', async () => {
		await expect(
			starting((building) => {
				building.post('/hook', { schema: documented }, () => ({}));
			}),
		).resolves.toBeUndefined();
	});

	it('stop the app starting when a response is a tuple', async () => {
		await expect(
			starting((building) => {
				building.get(
					'/pair',
					{
						schema: {
							...documented,
							response: {
								200: Type.Tuple([Type.String()], { description: 'A pair.' }),
							},
						},
					},
					(): [string] => ['a'],
				);
			}),
		).rejects.toThrow(
			"GET /pair breaks the schema rules (docs/api-conventions.md):\n- response 200 is a tuple. The response serialiser can't write one, so use an object (ADR 0009).",
		);
	});

	it('stop the app starting when a header schema refers to a shared schema', async () => {
		await expect(
			starting((building) => {
				building.addSchema({
					...IdempotencyKey,
					$id: 'Keyed',
					description: 'A keyed request.',
				});
				building.get(
					'/keyed',
					{ schema: { ...documented, headers: Type.Ref('Keyed') } },
					() => ({}),
				);
			}),
		).rejects.toThrow(
			"GET /keyed breaks the schema rules (docs/api-conventions.md):\n- headers refers to Keyed. A header schema is written in full, because its header names are lowercased before it's checked, which a $ref would escape.",
		);
	});

	it.each([
		[
			'a URL $id that declares no dialect',
			{
				$id: 'https://polledanswer.com/schemas/test/2',
				type: 'string',
				description: 'A test.',
			},
			'https://polledanswer.com/schemas/test/2',
		],
		[
			'another dialect, before Ajv refuses it',
			{
				$id: 'Old',
				$schema: 'https://json-schema.org/draft/2019-09/schema',
				type: 'string',
				description: 'A test.',
			},
			'Old',
		],
	])('stop the app starting when a shared schema has %s', async (_, schema, id) => {
		await expect(
			starting((building) => {
				building.addSchema(schema);
			}),
		).rejects.toThrow(
			`The app's shared schemas break the schema rules (docs/api-conventions.md):\n- ${id} must declare "$schema": "${dialect}" (ADR 0009).`,
		);
	});

	it('let a route refer to a shared schema added after it', async () => {
		await expect(
			starting((building) => {
				building.post(
					'/later',
					{ schema: { ...documented, body: Type.Ref('Later') } },
					() => ({}),
				);
				building.addSchema({ ...EchoBody, $id: 'Later' });
			}),
		).resolves.toBeUndefined();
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

	it("follow a route's $refs into the shared schemas its plugin holds", async () => {
		await expect(
			starting((building) => {
				void building.register((plugin, _options, done) => {
					plugin.addSchema({ ...EchoBody, $id: 'Thing' });
					plugin.post(
						'/things',
						{ schema: { ...documented, body: Type.Ref('Thing') } },
						() => ({}),
					);
					done();
				});
			}),
		).resolves.toBeUndefined();
	});
});

describe('a header schema', () => {
	it.each(['/keyed', '/keyed-and-traced'])(
		'at %s finds a header it names however the client capitalises it',
		async (url) => {
			const response = await probe.inject({
				method: 'GET',
				url,
				headers: { 'IDEMPOTENCY-key': 'k1' },
			});
			expect(response.statusCode).toBe(200);
		},
	);

	it('rejects a request without a header it requires, naming the header in lowercase', async () => {
		const response = await probe.inject({ method: 'GET', url: '/keyed' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({
			error: { code: 'invalid_request', details: [{ path: '/headers/idempotency-key' }] },
		});
	});
});

// errors.spec.ts tests how each error is answered. These check that buildApp installs its module: the handlers, and the options Fastify takes when an app is created, which arrive together, so one of them shows they all did. Each answer is also serialised by the error response the route's schema gained.
describe('an error', () => {
	it('from an unknown route is a not_found in the common body', async () => {
		const response = await app.inject({ method: 'GET', url: '/v1/nope' });
		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({
			error: { code: 'not_found', message: 'No route for GET /v1/nope.' },
		});
		expect(isValidAgainst(response.json(), ...errorBodySchema)).toBe(true);
	});

	it('thrown by a route is a 500 internal in the common body', async () => {
		const response = await probe.inject({ method: 'GET', url: '/boom' });
		expect(response.statusCode).toBe(500);
		expect(response.json()).toEqual({
			error: { code: 'internal', message: 'Something went wrong.' },
		});
		expect(isValidAgainst(response.json(), ...errorBodySchema)).toBe(true);
	});

	it('found before routing, such as a malformed URL, is answered in the common body', async () => {
		const response = await probe.inject({ method: 'GET', url: '/things/%zz' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toMatchObject({ error: { code: 'invalid_request' } });
		expect(isValidAgainst(response.json(), ...errorBodySchema)).toBe(true);
	});
});
