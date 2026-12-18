// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Every schema rule, tested against a bare Fastify that applies the rules with this module and holds only the routes and shared schemas each test gives it. app.spec.ts checks that buildApp installs it.

import Fastify, {
	type FastifyInstance,
	type FastifySchema,
	type LightMyRequestResponse,
} from 'fastify';
import { Type } from 'typebox';
import { describe, expect, it } from 'vitest';

import { componentName, dialect, schemaRuleOptions, schemaRules } from './schema-rules.ts';

// Every property, shared schema, $defs entry and response needs a description, and every route a summary and a description, so the tests' schemas have them unless a test is about one. Each route gets a copy of `documented`, never the object itself: Fastify marks a route's schema once it has read it, and skips reading one that's marked, which a spread of a marked object would be, so Fastify's query alias, among others, would go unread.
const described = { description: 'For a test.' } as const;
const documented = { summary: 'A test route', description: 'A route the tests add.' } as const;

const Name = Type.String({ description: 'A name.' });
const Closed = Type.Object({ name: Name }, { ...described, additionalProperties: false });
const Open = Type.Object({ name: Name }, described);

const traceId = 'https://polledanswer.com/schemas/test/1';

const open = (place: string): string =>
	`${place} is an object without additionalProperties: false, so it would accept fields it doesn't list.`;

const missing = (place: string, reference: string): string =>
	`${place} refers to ${reference}, which doesn't exist. A $ref is a JSON Pointer fragment, such as #/$defs/Event, or a shared schema's whole $id.`;

const undescribed = (place: string): string =>
	`${place} has no description. Describe every property, or make it a $ref to a schema that has one.`;

const tuple = (place: string): string =>
	`${place} is a tuple. The response serialiser can't write one, so use an object (ADR 0009).`;

/** What a test adds to a bare app: routes, shared schemas and plugins. */
type Adding = (app: FastifyInstance) => void;

/** A bare Fastify that applies the schema rules with this module, with no swagger, no error handlers and no routes. */
async function bareApp(): Promise<FastifyInstance> {
	const app = Fastify(schemaRuleOptions());
	await app.register(schemaRules);
	return app;
}

/** Builds a bare app with what `add` gives it, then gets it ready, to see whether it would start. */
async function starting(add: Adding): Promise<void> {
	await using app = await bareApp();
	add(app);
	await app.ready();
}

/** What `ready` reports broken in the app `add` builds, one line each, without the headings it lists them under. Empty when the app starts. Anything else that stops it starting, such as an error from Ajv, is thrown. */
async function brokenBy(add: Adding): Promise<string[]> {
	try {
		await starting(add);
		return [];
	} catch (error) {
		const { message } = error as Error;
		if (!message.includes('the schema rules (docs/api-conventions.md):')) {
			throw error;
		}
		return message
			.split('\n')
			.filter((line) => line.startsWith('- '))
			.map((line) => line.slice('- '.length));
	}
}

/** What breaks the schema rules in a documented `POST /things` with these schemas, beside these shared schemas. */
async function routeBreaks(
	schema: FastifySchema,
	shared: readonly object[] = [],
): Promise<string[]> {
	return brokenBy((app) => {
		for (const sharedSchema of shared) {
			app.addSchema(sharedSchema);
		}
		app.post('/things', { schema: { ...documented, ...schema } }, () => ({}));
	});
}

/** Registers a plugin, which is a context of its own, that adds these shared schemas. */
function inPlugin(app: FastifyInstance, ...schemas: readonly object[]): void {
	void app.register((plugin, _options, done) => {
		for (const schema of schemas) {
			plugin.addSchema(schema);
		}
		done();
	});
}

/** What breaks the schema rules in an app that holds these shared schemas, and no routes. */
async function sharedBreak(...schemas: readonly object[]): Promise<string[]> {
	return brokenBy((app) => {
		for (const schema of schemas) {
			app.addSchema(schema);
		}
	});
}

/** A bare app with the routes `add` gives it, ready for requests. It's closed if it won't start. */
async function serving(add: Adding): Promise<FastifyInstance> {
	const app = await bareApp();
	try {
		add(app);
		await app.ready();
		return app;
	} catch (error) {
		await app.close();
		throw error;
	}
}

/** The status a bare app answers a `GET` to `url` with. */
async function statusOf(
	app: FastifyInstance,
	url: string,
	headers: Readonly<Record<string, string>> = {},
): Promise<number> {
	const response = await app.inject({ method: 'GET', url, headers });
	return response.statusCode;
}

/** Why Fastify rejected a request, in its own error body, which a bare app answers with. */
function rejection(response: LightMyRequestResponse): { status: number; message: string } {
	return { status: response.statusCode, message: response.json<{ message: string }>().message };
}

describe('componentName', () => {
	it('keeps a plain $id as it is', () => {
		expect(componentName('ErrorBody')).toBe('ErrorBody');
	});

	it("names a URL $id by its path after the prefix, with '/' as '.'", () => {
		expect(componentName('https://polledanswer.com/schemas/trace/1')).toBe('trace.1');
	});

	it.each([
		['a URL anywhere else', 'https://example.com/schemas/trace/1'],
		["a character OpenAPI doesn't allow", 'Error Body'],
		['nothing after the prefix', 'https://polledanswer.com/schemas/'],
	])('refuses %s', (_, id) => {
		expect(() => componentName(id)).toThrow(`${id} can't name a component`);
	});
});

describe("a request's schemas", () => {
	it('may hold closed objects, unions of them, arrays of them and closed maps', async () => {
		const body = Type.Object(
			{
				inner: Closed,
				either: Type.Union([Closed, Type.Null()], described),
				scores: Type.Record(Type.String(), Type.Integer(), {
					...described,
					additionalProperties: false,
				}),
				list: Type.Array(Closed, described),
			},
			{ additionalProperties: false },
		);
		const params = Type.Object({ id: Name }, { additionalProperties: false });
		const querystring = Type.Object({}, { additionalProperties: false });
		expect(await routeBreaks({ body, querystring, params })).toEqual([]);
	});

	it.each([
		['the body', { body: Open }, 'body'],
		['the query string', { querystring: Open }, 'querystring'],
		['the path parameters', { params: Open }, 'params'],
		[
			'a nested object',
			{ body: Type.Object({ inner: Open }, { additionalProperties: false }) },
			'body#/properties/inner',
		],
		['a map', { body: Type.Record(Type.String(), Type.Integer()) }, 'body'],
		['a union member', { body: Type.Union([Closed, Open]) }, 'body#/anyOf/1'],
		['an object that may be null', { body: { type: ['object', 'null'] } }, 'body'],
	])('may not hold an open object in %s', async (_, schema, place) => {
		expect(await routeBreaks(schema)).toEqual([open(place)]);
	});

	it.each([
		['Type.Unknown', Type.Unknown(described)],
		['Type.Any', Type.Any(described)],
		['a schema without a type', { description: 'Anything.' }],
	])('may not have a field that accepts any value, from %s', async (_, field) => {
		const body = Type.Object({ field }, { additionalProperties: false });
		expect(await routeBreaks({ body })).toEqual([
			'body#/properties/field accepts any value. Give it a type.',
		]);
	});

	it('may not have a field of true, which accepts any value and has no description', async () => {
		const body = { type: 'object', properties: { field: true }, additionalProperties: false };
		expect(await routeBreaks({ body })).toEqual([
			undescribed('body#/properties/field'),
			'body#/properties/field accepts any value. Give it a type.',
		]);
	});

	it.each([
		['no items', { ...described, type: 'array' }],
		['only contains', { ...described, type: 'array', contains: { type: 'string' } }],
	])('may not have an array whose items could be any value, with %s', async (_, field) => {
		const body = Type.Object({ field }, { additionalProperties: false });
		expect(await routeBreaks({ body })).toEqual([
			'body#/properties/field is an array without items, so its items could be any value.',
		]);
	});

	it('may not use allOf, from Type.Intersect', async () => {
		const body = Type.Intersect([Closed, Closed], { unevaluatedProperties: false });
		expect(await routeBreaks({ body })).toEqual([
			"body uses unevaluatedProperties, which isn't in the part of JSON Schema the API keeps to (ADR 0009).",
			'body uses allOf. A request object is one flat object, so compose it with Type.Interface.',
		]);
	});

	it('may hold an object composed with Type.Interface', async () => {
		const age = Type.Integer(described);
		const body = Type.Interface([Closed], { age }, { additionalProperties: false });
		expect(await routeBreaks({ body })).toEqual([]);
	});

	it('leave tests alone, such as an if that names only the field it checks, undescribed', async () => {
		const body = {
			type: 'object',
			properties: {
				kind: { ...described, type: 'string' },
				size: { ...described, type: 'integer' },
			},
			additionalProperties: false,
			if: { type: 'object', properties: { kind: { const: 'big' } } },
			else: { type: 'object', required: ['size'] },
			not: { type: 'object', properties: { size: { type: 'integer', minimum: 100 } } },
		};
		expect(await routeBreaks({ body })).toEqual([]);
	});

	it('leave headers open', async () => {
		const Traced = Type.Object({ 'X-Trace': Type.String(described) });
		expect(await routeBreaks({ headers: Type.Intersect([Open, Traced]) })).toEqual([]);
	});

	it('may not refer to a shared schema for the headers, whose names are lowercased before they are checked', async () => {
		expect(
			await routeBreaks({ headers: Type.Ref('Keyed') }, [{ ...Open, $id: 'Keyed' }]),
		).toEqual([
			"headers refers to Keyed. A header schema is written in full, because its header names are lowercased before it's checked, which a $ref would escape.",
		]);
	});
});

describe('every schema', () => {
	it('may leave a response object open', async () => {
		expect(await routeBreaks({ response: { 200: Open } })).toEqual([]);
	});

	it.each([
		['Type.Tuple', Type.Tuple([Type.String()], described)],
		['prefixItems', { ...described, type: 'array', prefixItems: [{ type: 'string' }] }],
		['additionalItems', { ...described, type: 'array', additionalItems: false }],
	])('may not be a tuple, from %s', async (_, schema) => {
		expect(await routeBreaks({ response: { 200: schema } })).toEqual([tuple('response 200')]);
	});

	it('may not put anything beside a $ref, even a description', async () => {
		const response = { 200: Type.Ref('Thing', { description: 'A thing.' }) };
		expect(await routeBreaks({ response }, [{ ...Open, $id: 'Thing' }])).toEqual([
			'response 200 puts description beside its $ref. Nothing may sit beside a $ref, because the response serialiser and the OpenAPI document both ignore it (ADR 0009).',
		]);
	});

	it('keeps to the keywords both dialects agree on', async () => {
		const schema = {
			...described,
			type: 'object',
			properties: { a: { ...described, $dynamicRef: '#meta' } },
		};
		expect(await routeBreaks({ response: { 200: schema } })).toEqual([
			"response 200#/properties/a uses $dynamicRef, which isn't in the part of JSON Schema the API keeps to (ADR 0009).",
		]);
	});

	it.each(['$defs', '$id', '$schema'])(
		'may not have %s outside the root of a shared schema',
		async (keyword) => {
			const schema = { ...described, type: 'object', [keyword]: {} };
			expect(await routeBreaks({ response: { 200: schema } })).toEqual([
				`response 200 has ${keyword}, which only the root of a shared schema may have.`,
			]);
		},
	);
});

describe('a $ref', () => {
	const Thing = { ...Open, $id: 'Thing' };
	const Tree = {
		...described,
		$id: 'Tree',
		type: 'object',
		properties: { children: { ...described, type: 'array', items: { $ref: 'Tree' } } },
		additionalProperties: false,
	};
	const Pair = {
		...described,
		$id: 'Pair',
		type: 'object',
		properties: { left: { $ref: 'Tree' }, right: { $ref: '#/properties/left' } },
		additionalProperties: false,
	};
	const Spaced = {
		...described,
		$id: 'Spaced',
		type: 'object',
		properties: { 'a b': Open, 'b/c~d': Open },
		additionalProperties: false,
	};

	it('in a request takes it the request rules, into the shared schema it names', async () => {
		expect(await routeBreaks({ body: Type.Ref('Thing') }, [Thing])).toEqual([open('Thing')]);
	});

	it("in a request takes them into a shared schema's $defs", async () => {
		const trace = {
			...described,
			$id: traceId,
			$schema: dialect,
			type: 'object',
			properties: { event: { $ref: '#/$defs/Event' } },
			additionalProperties: false,
			$defs: { Event: Open },
		};
		expect(await routeBreaks({ body: Type.Ref(traceId) }, [trace])).toEqual([
			open(`${traceId}#/$defs/Event`),
		]);
	});

	it('is followed within a schema, and not again where a schema refers to itself', async () => {
		expect(await routeBreaks({ body: Type.Ref('Pair') }, [Tree, Pair])).toEqual([]);
	});

	it('to a shared schema named after a part of a route is followed as any other', async () => {
		const params = { ...Open, $id: 'params' };
		expect(await routeBreaks({ params: Type.Ref('params') }, [params])).toEqual([
			open('params'),
		]);
	});

	it('in a response leaves the shared schema it names to the shared schemas check', async () => {
		const schema = { body: Closed, response: { 200: Type.Ref('Thing') } };
		expect(await routeBreaks(schema, [Thing])).toEqual([]);
	});

	it('within a route schema is followed', async () => {
		const body = {
			type: 'object',
			properties: {
				a: { $ref: '#/properties/b' },
				'b/c': { ...described, type: 'string' },
				b: Open,
			},
			additionalProperties: false,
		};
		expect(await routeBreaks({ body })).toEqual([open('body#/properties/b')]);
	});

	it.each([
		['an unknown schema', 'Nope'],
		['a missing pointer', 'Thing#/properties/nope'],
		['a pointer through a value that holds no schemas', 'Thing#/properties/name/type/0'],
		['an anchor', 'Thing#name'],
		['a fragment that is not valid percent-encoding', 'Thing#/properties/%zz'],
	])('is reported when it names %s', async (_, reference) => {
		expect(await routeBreaks({ response: { 200: Type.Ref(reference) } }, [Thing])).toEqual([
			missing('response 200', reference),
		]);
	});

	it.each([
		['percent-encoded', 'Spaced#/properties/a%20b', 'Spaced#/properties/a b'],
		['escaped with ~0 and ~1', 'Spaced#/properties/b~1c~0d', 'Spaced#/properties/b~1c~0d'],
	])('reads a pointer %s', async (_, reference, place) => {
		expect(await routeBreaks({ body: Type.Ref(reference) }, [Spaced])).toEqual([open(place)]);
	});
});

describe('a description', () => {
	const Vague = Type.Object({ name: Type.String() }, { additionalProperties: false });
	const VagueResponse = Type.Object({ name: Type.String() }, described);
	const Inner = Type.Object({ name: Type.String() }, described);
	const Words = Type.Array(Type.String(), described);
	const Thing = { ...Open, $id: 'Thing' };

	it.each([
		['the body', { body: Vague }, 'body#/properties/name'],
		['the query string', { querystring: Vague }, 'querystring#/properties/name'],
		['the path parameters', { params: Vague }, 'params#/properties/name'],
		['the headers', { headers: Vague }, 'headers#/properties/name'],
		['a response', { response: { 200: VagueResponse } }, 'response 200#/properties/name'],
		[
			'a nested object',
			{ response: { 200: Type.Object({ inner: Inner }, described) } },
			'response 200#/properties/inner/properties/name',
		],
		[
			'a union member',
			{ response: { 200: Type.Union([Open, Vague], described) } },
			'response 200#/anyOf/1/properties/name',
		],
		[
			"an array's items",
			{ response: { 200: Type.Array(Vague, described) } },
			'response 200#/items/properties/name',
		],
	])('is needed on each property in %s', async (_, schema, place) => {
		expect(await routeBreaks(schema)).toEqual([undescribed(place)]);
	});

	it.each([
		['empty', ''],
		['only white space', ' \n'],
		['not text', 5],
	])('is missing when it is %s', async (_, description) => {
		const schema = Type.Object({ name: { type: 'string', description } }, described);
		expect(await routeBreaks({ response: { 200: schema } })).toEqual([
			undescribed('response 200#/properties/name'),
		]);
	});

	it.each([
		['a $ref, whose schema carries it', Type.Object({ thing: Type.Ref('Thing') }, described)],
		["an array's items", Type.Object({ list: Words }, described)],
		["a map's values", Type.Record(Type.String(), Type.Integer(), described)],
		[
			'additionalProperties',
			{ ...described, type: 'object', additionalProperties: { type: 'integer' } },
		],
		['a test', { ...described, type: 'object', not: { properties: { name: { const: 'x' } } } }],
	])('is needed on none of %s', async (_, schema) => {
		expect(await routeBreaks({ response: { 200: schema } }, [Thing])).toEqual([]);
	});
});

describe('the shared schemas', () => {
	const trace = {
		...described,
		$id: traceId,
		$schema: dialect,
		type: 'object',
		$defs: { Event: Open },
	};

	it.each([
		[
			'a body, before Ajv sees them',
			{ body: Type.Ref('Old') },
			{
				...Closed,
				$id: 'Old',
				$schema: 'https://json-schema.org/draft/2019-09/schema',
			},
			`Old must declare "$schema": "${dialect}" (ADR 0009).`,
		],
		[
			'a response, before the response serialiser sees them',
			{ response: { 200: Type.Ref('A') } },
			{ ...described, $id: 'A', type: 'object', properties: { b: { $ref: 'Nope' } } },
			missing('A#/properties/b', 'Nope'),
		],
	])('are checked as %s compiles', async (_, schema, shared, violation) => {
		expect(await routeBreaks(schema, [shared])).toEqual([violation]);
	});

	it('may have plain and URL $ids that each name a component of their own', async () => {
		expect(await sharedBreak({ ...Open, $id: 'ErrorBody' }, trace)).toEqual([]);
	});

	const Old = { ...described, $id: 'Old', type: 'object', items: [] };

	it.each<[string, Adding]>([
		[
			'every context that holds it',
			(app) => {
				app.addSchema(Old);
				inPlugin(app);
				inPlugin(app);
			},
		],
		[
			'copies of it, in contexts of their own',
			(app) => {
				inPlugin(app, { ...Old });
				inPlugin(app, { ...Old });
			},
		],
	])('are each checked once, across %s', async (_, add) => {
		expect(await brokenBy(add)).toEqual([tuple('Old')]);
	});

	it('must declare their dialect, when they have a URL $id', async () => {
		expect(await sharedBreak({ ...described, $id: traceId, type: 'object' })).toEqual([
			`${traceId} must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('may not declare any other dialect', async () => {
		const schema = {
			...described,
			$id: 'Old',
			$schema: 'https://json-schema.org/draft/2019-09/schema',
			type: 'string',
		};
		expect(await sharedBreak(schema)).toEqual([
			`Old must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('may not have an $id that cannot name a component', async () => {
		const id = 'https://example.com/schemas/trace/1';
		expect(
			await sharedBreak({ ...described, $id: id, $schema: dialect, type: 'object' }),
		).toEqual([
			`${id} can't name a component in the OpenAPI document. A shared schema's $id is a name made of letters, digits, '.', '-' and '_', or a URL under https://polledanswer.com/schemas/ (ADR 0010).`,
		]);
	});

	it('may not have two $ids that would share a name, even in different contexts', async () => {
		const other = 'https://polledanswer.com/schemas/x/1';
		const schema = { ...described, $schema: dialect, type: 'string' };
		expect(
			await brokenBy((app) => {
				inPlugin(app, { ...schema, $id: other });
				inPlugin(app, { ...schema, $id: 'x.1' });
			}),
		).toEqual([`${other} and x.1 would both be named x.1 in the OpenAPI document.`]);
	});

	it('may not be two different schemas with one $id, in different contexts', async () => {
		expect(
			await brokenBy((app) => {
				for (const type of ['string', 'integer']) {
					inPlugin(app, { ...described, $id: 'Thing', type });
				}
			}),
		).toEqual(['Two different schemas have the $id Thing.']);
	});

	it('may not have a $defs entry whose hoisted name another schema has', async () => {
		const named = { ...described, $id: 'test.1-Event', type: 'string' };
		expect(await sharedBreak(trace, named)).toEqual([
			`${traceId}#/$defs/Event and test.1-Event would both be named test.1-Event in the OpenAPI document.`,
		]);
	});

	it('may not have a $defs key that cannot name a component', async () => {
		expect(await sharedBreak({ ...trace, $defs: { 'An event': Open } })).toEqual([
			`${traceId}#/$defs/An event can't name a component in the OpenAPI document. A $defs key is made of letters, digits, '.', '-' and '_'.`,
		]);
	});

	it('keep the rules for every schema, in $defs too, but not those for requests', async () => {
		const Event = { ...described, type: 'object', $defs: {} };
		expect(await sharedBreak({ ...trace, items: [], $defs: { Event } })).toEqual([
			tuple(traceId),
			`${traceId}#/$defs/Event has $defs, which only the root of a shared schema may have.`,
		]);
	});

	it.each([
		['a shared schema', { $id: 'Thing', type: 'string' }, 'Thing'],
		[
			'one of its $defs',
			{ ...trace, $defs: { Event: { type: 'string' } } },
			`${traceId}#/$defs/Event`,
		],
		[
			'one of its $defs whose key a JSON Pointer escapes',
			{ ...trace, $defs: { 'a~b': { type: 'string' } } },
			`${traceId}#/$defs/a~0b`,
		],
	])('need a description on %s, for its component', async (_, schema, owner) => {
		expect(await sharedBreak(schema)).toContain(
			`${owner} has no description, which its component in the OpenAPI document needs.`,
		);
	});

	it('take a $defs entry that is a $ref as described by what it names', async () => {
		const Alias = { $ref: '#/$defs/Event' };
		expect(await sharedBreak({ ...trace, $defs: { Event: Open, Alias } })).toEqual([]);
	});

	it('need a description on each property, in $defs too', async () => {
		const Event = Type.Object({ name: Type.String() }, described);
		expect(await sharedBreak({ ...trace, $defs: { Event } })).toEqual([
			undescribed(`${traceId}#/$defs/Event/properties/name`),
		]);
	});

	it('may not refer to nothing, even when no route refers to them', async () => {
		const A = { ...described, $id: 'A', type: 'object', properties: { b: { $ref: 'Nope' } } };
		expect(await sharedBreak(A)).toEqual([missing('A#/properties/b', 'Nope')]);
	});

	it("may not refer relative to a URL $id, which the OpenAPI document can't resolve", async () => {
		const round = 'https://polledanswer.com/schemas/test/round/1';
		const schema = { ...trace, properties: { round: { $ref: 'round/1' } } };
		expect(await sharedBreak(schema, { ...Open, $id: round, $schema: dialect })).toEqual([
			missing(`${traceId}#/properties/round`, 'round/1'),
		]);
	});
});

describe('a route', () => {
	const params = Type.Object({ id: Name }, { additionalProperties: false });
	const pathViolation = 'Its path has parameters, but it has no params schema to describe them.';

	/** What breaks the schema rules in a `GET` route at `url` with this schema, if any. */
	async function getBreaks(url: string, schema?: FastifySchema): Promise<string[]> {
		return brokenBy((app) => {
			app.addSchema({ ...Open, $id: 'Thing' });
			app.get(url, schema === undefined ? {} : { schema: { ...schema } }, () => ({}));
		});
	}

	it('may have a summary, a description, described responses and params', async () => {
		const response = {
			200: Open,
			201: Type.Ref('Thing'),
			202: { description: 'Accepted.', content: { 'application/json': { schema: Open } } },
		};
		expect(await getBreaks('/things/:id', { ...documented, params, response })).toEqual([]);
	});

	it.each([
		['no summary', { description: documented.description }, 'It has no summary.'],
		['a blank summary', { ...documented, summary: ' ' }, 'It has no summary.'],
		['no description', { summary: documented.summary }, 'It has no description.'],
		[
			'a response without a description',
			{ ...documented, response: { 200: Type.Object({}) } },
			'Its response 200 has no description.',
		],
		[
			'a wrapped response without a description',
			{
				...documented,
				response: { 200: { content: { 'application/json': { schema: Open } } } },
			},
			'Its response 200 has no description.',
		],
	])('must say what the OpenAPI document needs, having %s', async (_, schema, violation) => {
		expect(await getBreaks('/things', schema)).toEqual([violation]);
	});

	it.each([
		['a parameter', '/things/:id'],
		['a parameter with a pattern', String.raw`/things/:id(^\d+$)`],
		['a wildcard', '/files/*'],
	])('must declare params for a path with %s', async (_, url) => {
		expect(await getBreaks(url, documented)).toEqual([pathViolation]);
	});

	it('may have a double colon in its path, which is a colon, not a parameter', async () => {
		expect(await getBreaks('/things::count', documented)).toEqual([]);
	});

	it('without a schema is told everything it lacks', async () => {
		await expect(
			starting((app) => {
				app.route({ method: ['GET', 'HEAD'], url: '/things/:id', handler: () => ({}) });
			}),
		).rejects.toHaveProperty(
			'message',
			`GET, HEAD /things/:id breaks the schema rules (docs/api-conventions.md):\n- It has no summary.\n- It has no description.\n- ${pathViolation}`,
		);
	});

	it.each<[string, Adding]>([
		[
			'hidden',
			(app) => {
				app.get('/health/:check', { schema: { hide: true } }, () => ({}));
			},
		],
		[
			'for HEAD alone',
			(app) => {
				app.route({ method: 'HEAD', url: '/things/:id', handler: () => ({}) });
			},
		],
	])("is left alone when the OpenAPI document doesn't show it, being %s", async (_, add) => {
		expect(await brokenBy(add)).toEqual([]);
	});
});

describe("a route of the API's, under /v1/", () => {
	it('accepts no query string when it declares none', async () => {
		await using app = await serving((building) => {
			building.get('/v1/things', { schema: { ...documented } }, () => ({}));
		});
		expect(await statusOf(app, '/v1/things')).toBe(200);
		expect(rejection(await app.inject({ method: 'GET', url: '/v1/things?x=1' }))).toEqual({
			status: 400,
			message: 'querystring must NOT have additional properties',
		});
	});

	it.each(['/v1', '/v1/'])('includes one at %s itself', async (url) => {
		await using app = await serving((building) => {
			void building.register(
				(plugin, _options, done) => {
					plugin.get('/', { schema: { ...documented } }, () => ({}));
					done();
				},
				{ prefix: '/v1' },
			);
		});
		expect(rejection(await app.inject({ method: 'GET', url: `${url}?x=1` }))).toEqual({
			status: 400,
			message: 'querystring must NOT have additional properties',
		});
	});

	it("keeps a query string declared under Fastify's query alias", async () => {
		const query = Type.Object(
			{ a: Type.Optional(Type.String({ description: 'A.' })) },
			{ additionalProperties: false },
		);
		await using app = await serving((building) => {
			building.get('/v1/aliased', { schema: { ...documented, query } }, () => ({}));
		});
		expect(await statusOf(app, '/v1/aliased?a=1')).toBe(200);
		expect(rejection(await app.inject({ method: 'GET', url: '/v1/aliased?b=1' }))).toEqual({
			status: 400,
			message: 'querystring must NOT have additional properties',
		});
	});

	it.each([
		['a POST', 'POST', '/v1/bare'],
		['a PUT', 'PUT', '/v1/bare'],
		['a PATCH', 'PATCH', '/v1/bare'],
		['a POST to /v1 itself', 'POST', '/v1'],
	] as const)('must declare its body, for %s', async (_, method, url) => {
		expect(
			await brokenBy((app) => {
				app.route({ method, url, schema: { ...documented }, handler: () => ({}) });
			}),
		).toEqual(['It has no body schema. A write that takes nothing declares a closed {}.']);
	});

	it('takes a closed {} as the body of a write that takes nothing, which an absent body is not', async () => {
		const body = Type.Object({}, { additionalProperties: false });
		await using app = await serving((building) => {
			building.post('/v1/empty', { schema: { ...documented, body } }, () => ({}));
		});
		const responses = await Promise.all([
			app.inject({ method: 'POST', url: '/v1/empty', payload: {} }),
			app.inject({ method: 'POST', url: '/v1/empty', payload: { a: 1 } }),
			app.inject({ method: 'POST', url: '/v1/empty' }),
		]);
		expect(responses.map((response) => response.statusCode)).toEqual([200, 400, 400]);
	});
});

describe('a route outside the API', () => {
	it('accepts any query string when it declares none', async () => {
		await using app = await serving((building) => {
			building.get('/things', { schema: { ...documented } }, () => ({}));
		});
		expect(await statusOf(app, '/things?x=1')).toBe(200);
	});

	it('may leave a write without a body schema', async () => {
		expect(
			await brokenBy((app) => {
				app.post('/hook', { schema: { ...documented } }, () => ({}));
			}),
		).toEqual([]);
	});
});

describe('a request', () => {
	const EchoBody = Type.Object(
		{
			count: Type.Integer({ description: 'A count.' }),
			name: Type.String({ description: 'A name.' }),
			tags: Type.Array(Type.String(), { description: 'Some tags.' }),
			note: Type.Union([Type.String(), Type.Null()], { description: 'A note, or null.' }),
		},
		{ additionalProperties: false, description: 'What the echo route sends back.' },
	);
	const valid = { count: 5, name: 'Ada', tags: ['a'], note: null };

	/** A bare app whose `POST /echo` sends back the body it's given. */
	async function echoing(): Promise<FastifyInstance> {
		return serving((app) => {
			app.post(
				'/echo',
				{ schema: { ...documented, body: EchoBody } },
				(request) => request.body,
			);
		});
	}

	it('has its body accepted as sent when it matches its schema', async () => {
		await using app = await echoing();
		const response = await app.inject({ method: 'POST', url: '/echo', payload: valid });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual(valid);
	});

	// The field is misspelt on purpose.
	// cspell:ignore nmae
	it("is rejected when its body has a field its schema doesn't list, such as a misspelt one", async () => {
		await using app = await echoing();
		const payload = { ...valid, nmae: 'typo' };
		expect(rejection(await app.inject({ method: 'POST', url: '/echo', payload }))).toEqual({
			status: 400,
			message: 'body must NOT have additional properties',
		});
	});

	it.each([
		['a string for an integer', { count: '5' }, 'body/count must be integer'],
		['true for an integer', { count: true }, 'body/count must be integer'],
		['null for an integer', { count: null }, 'body/count must be integer'],
		['a number for a string', { name: 7 }, 'body/name must be string'],
		['a string for an array', { tags: 'a' }, 'body/tags must be array'],
	])('is rejected, not converted, when its body has %s', async (_, change, message) => {
		await using app = await echoing();
		const payload = { ...valid, ...change };
		expect(rejection(await app.inject({ method: 'POST', url: '/echo', payload }))).toEqual({
			status: 400,
			message,
		});
	});

	it('takes a type that lists several, failing once, where the value stands', async () => {
		const body = Type.Object(
			{
				entry: Type.Unsafe<unknown>({
					type: ['string', 'array'],
					items: { type: 'string' },
					description: 'A string, or an array of them.',
				}),
			},
			{ additionalProperties: false },
		);
		await using app = await serving((building) => {
			building.post(
				'/entries',
				{ schema: { ...documented, body } },
				(request) => request.body,
			);
		});
		for (const entry of ['a', ['a', 'b']]) {
			const response = await app.inject({
				method: 'POST',
				url: '/entries',
				payload: { entry },
			});
			expect(response.json()).toEqual({ entry });
		}
		expect(
			rejection(await app.inject({ method: 'POST', url: '/entries', payload: { entry: 5 } })),
		).toEqual({ status: 400, message: 'body/entry must be string,array' });
	});

	it('has its query string and path parameters converted from text', async () => {
		const params = Type.Object(
			{ id: Type.Integer({ description: 'An id.' }) },
			{ additionalProperties: false },
		);
		const querystring = Type.Object(
			{ isFull: Type.Boolean({ description: 'Whether to send it in full.' }) },
			{ additionalProperties: false },
		);
		await using app = await serving((building) => {
			building.get(
				'/things/:id',
				{ schema: { ...documented, params, querystring } },
				(request) => ({ params: request.params, query: request.query }),
			);
		});
		const response = await app.inject({ method: 'GET', url: '/things/7?isFull=true' });
		expect(response.json()).toEqual({ params: { id: 7 }, query: { isFull: true } });
	});

	describe('with a header schema', () => {
		const IdempotencyKey = Type.Object({
			'Idempotency-Key': Type.String({ examples: ['k1'], description: 'A key.' }),
		});
		const Trace = Type.Object({
			'X-Trace': Type.Optional(Type.String({ description: 'A trace.' })),
		});

		/** A bare app with `GET /keyed`, which needs an Idempotency-Key, and `GET /keyed-and-traced`, which also takes an X-Trace. */
		async function keyed(): Promise<FastifyInstance> {
			return serving((app) => {
				const schema = { ...documented, headers: IdempotencyKey };
				app.get('/keyed', { schema }, () => ({}));
				const intersected = {
					...documented,
					headers: Type.Intersect([IdempotencyKey, Trace]),
				};
				app.get('/keyed-and-traced', { schema: intersected }, () => ({}));
			});
		}

		it.each(['/keyed', '/keyed-and-traced'])(
			'at %s finds a header it names however the client capitalises it',
			async (url) => {
				await using app = await keyed();
				const headers = { 'IDEMPOTENCY-key': 'k1' };
				expect(await statusOf(app, url, headers)).toBe(200);
			},
		);

		it('is rejected without a header it requires, naming the header in lowercase', async () => {
			await using app = await keyed();
			expect(rejection(await app.inject({ method: 'GET', url: '/keyed' }))).toEqual({
				status: 400,
				message: "headers must have required property 'idempotency-key'",
			});
		});
	});

	describe('referring to a shared schema with a URL $id', () => {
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
					properties: {
						kind: { description: 'What kind of event it was.', type: 'string' },
					},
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
		const report = { events: [{ kind: 'counted' }] };

		/** A bare app whose `POST /reports` sends back the report it's given, filtered by its query string. */
		async function reporting(): Promise<FastifyInstance> {
			return serving((app) => {
				app.addSchema(Report);
				app.addSchema(ReportFilter);
				const schema = {
					...documented,
					querystring: Type.Ref(reportFilterId),
					body: Type.Ref(Report.$id),
					response: { 200: Type.Ref(Report.$id) },
				};
				app.post('/reports', { schema }, (request) => request.body);
			});
		}

		it('is validated against it', async () => {
			await using app = await reporting();
			const response = await app.inject({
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
				'body/events/0 must NOT have additional properties',
			],
			[
				"a query parameter it doesn't list",
				'/reports?nope=1',
				{ events: [] },
				'querystring must NOT have additional properties',
			],
		])('is rejected with %s', async (_, url, payload, message) => {
			await using app = await reporting();
			expect(rejection(await app.inject({ method: 'POST', url, payload }))).toEqual({
				status: 400,
				message,
			});
		});
	});
});

describe('an app', () => {
	it('lets a route refer to a shared schema added after it', async () => {
		expect(
			await brokenBy((app) => {
				app.post(
					'/later',
					{ schema: { ...documented, body: Type.Ref('Later') } },
					() => ({}),
				);
				app.addSchema({ ...Closed, $id: 'Later' });
			}),
		).toEqual([]);
	});

	it("follows a route's $refs into the shared schemas its plugin holds", async () => {
		expect(
			await brokenBy((app) => {
				void app.register((plugin, _options, done) => {
					plugin.addSchema({ ...Closed, $id: 'Thing' });
					plugin.post(
						'/things',
						{ schema: { ...documented, body: Type.Ref('Thing') } },
						() => ({}),
					);
					done();
				});
			}),
		).toEqual([]);
	});

	it('that breaks rules as routes are added and once it has loaded fails ready, listing each under what broke it', async () => {
		await expect(
			starting((app) => {
				app.get('/v1/things/:id', () => ({}));
				app.post('/v1/bare', { schema: { ...documented } }, () => ({}));
				// In a context of its own, with no routes, so that only the check once the app has loaded sees it.
				inPlugin(app, { ...described, $id: 'Old', $schema: 'https://example.com/schema' });
			}),
		).rejects.toHaveProperty(
			'message',
			[
				'GET /v1/things/:id breaks the schema rules (docs/api-conventions.md):',
				'- It has no summary.',
				'- It has no description.',
				'- Its path has parameters, but it has no params schema to describe them.',
				'POST /v1/bare breaks the schema rules (docs/api-conventions.md):',
				'- It has no body schema. A write that takes nothing declares a closed {}.',
				"The app's shared schemas break the schema rules (docs/api-conventions.md):",
				`- Old must declare "$schema": "${dialect}" (ADR 0009).`,
			].join('\n'),
		);
	});

	it('that breaks a rule as a schema compiles fails ready with what broke it', async () => {
		await expect(
			starting((app) => {
				app.post('/open', { schema: { ...documented, body: Open } }, () => ({}));
			}),
		).rejects.toHaveProperty(
			'message',
			`Failed building the validation schema for POST: /open, due to error POST /open breaks the schema rules (docs/api-conventions.md):\n- ${open('body')}`,
		);
	});

	it('names a route with several methods the same way, whichever check finds it broken', async () => {
		const route = { method: ['POST', 'PUT'], url: '/open', handler: () => ({}) };
		await expect(
			starting((app) => {
				app.route({ ...route, schema: { ...documented, body: Open } });
			}),
		).rejects.toThrow(
			`POST, PUT /open breaks the schema rules (docs/api-conventions.md):\n- ${open('body')}`,
		);
		await expect(
			starting((app) => {
				app.route(route);
			}),
		).rejects.toThrow(
			'POST, PUT /open breaks the schema rules (docs/api-conventions.md):\n- It has no summary.',
		);
	});

	it("fails ready, rather than crashing, when a plugin's callback adds a route that breaks a rule", async () => {
		await expect(
			starting((app) => {
				void app.register(
					(plugin, _options, done) => {
						plugin.post('/bare', { schema: { ...documented } }, () => ({}));
						done();
					},
					{ prefix: '/v1' },
				);
			}),
		).rejects.toThrow(
			'POST /v1/bare breaks the schema rules (docs/api-conventions.md):\n- It has no body schema.',
		);
	});
});
