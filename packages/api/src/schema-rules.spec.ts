// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Type } from 'typebox';
import { describe, expect, it } from 'vitest';

import {
	componentName,
	dialect,
	partViolations,
	routeViolations,
	sharedSchemaCheck,
	type SharedSchemas,
} from './schema-rules.ts';

// Every property, shared schema and $defs entry needs a description, so each test's schemas have one unless the test is about it.
const described = { description: 'For a test.' } as const;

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

/** A route's schemas, as Fastify compiles them part by part. */
interface Parts {
	readonly body?: unknown;
	readonly querystring?: unknown;
	readonly params?: unknown;
	readonly headers?: unknown;
	readonly response?: Readonly<Record<string, unknown>>;
}

/** Checks each part of a route, as Fastify's compilers do. */
function check(parts: Parts, shared: SharedSchemas = {}): string[] {
	const violations: string[] = [];
	for (const label of ['body', 'querystring', 'params'] as const) {
		if (parts[label] !== undefined) {
			violations.push(...partViolations(parts[label], { label, kind: 'request' }, shared));
		}
	}
	if (parts.headers !== undefined) {
		const part = { label: 'headers', kind: 'headers' } as const;
		violations.push(...partViolations(parts.headers, part, shared));
	}
	if (parts.response !== undefined) {
		const responses = Object.entries(parts.response);
		for (const [status, schema] of responses) {
			const part = { label: `response ${status}`, kind: 'response' } as const;
			violations.push(...partViolations(schema, part, shared));
		}
	}
	return violations;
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

describe('partViolations, in a request', () => {
	it('accepts closed objects, unions of them, arrays of them and closed maps', () => {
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
		expect(check({ body, querystring, params })).toEqual([]);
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
	])('rejects an open object in %s', (_, parts, place) => {
		expect(check(parts)).toEqual([open(place)]);
	});

	it.each([
		['Type.Unknown', Type.Unknown(described)],
		['Type.Any', Type.Any(described)],
		['a schema without a type', { description: 'Anything.' }],
	])('rejects a field that accepts any value, from %s', (_, field) => {
		expect(check({ body: Type.Object({ field }, { additionalProperties: false }) })).toEqual([
			'body#/properties/field accepts any value. Give it a type.',
		]);
	});

	it('rejects a field of true, which accepts any value and has no description', () => {
		const body = { type: 'object', properties: { field: true }, additionalProperties: false };
		expect(check({ body })).toEqual([
			undescribed('body#/properties/field'),
			'body#/properties/field accepts any value. Give it a type.',
		]);
	});

	it.each([
		['no items', { ...described, type: 'array' }],
		['only contains', { ...described, type: 'array', contains: { type: 'string' } }],
	])('rejects an array whose items could be any value, with %s', (_, field) => {
		expect(check({ body: Type.Object({ field }, { additionalProperties: false }) })).toEqual([
			'body#/properties/field is an array without items, so its items could be any value.',
		]);
	});

	it('rejects allOf, from Type.Intersect', () => {
		const body = Type.Intersect([Closed, Closed], { unevaluatedProperties: false });
		expect(check({ body })).toEqual([
			"body uses unevaluatedProperties, which isn't in the part of JSON Schema the API keeps to (ADR 0009).",
			'body uses allOf. A request object is one flat object, so compose it with Type.Interface.',
		]);
	});

	it('accepts an object composed with Type.Interface', () => {
		const age = Type.Integer(described);
		const body = Type.Interface([Closed], { age }, { additionalProperties: false });
		expect(check({ body })).toEqual([]);
	});

	it('leaves tests alone, such as an if that names only the field it checks, undescribed', () => {
		expect(
			check({
				body: {
					type: 'object',
					properties: {
						kind: { ...described, type: 'string' },
						size: { ...described, type: 'integer' },
					},
					additionalProperties: false,
					if: { type: 'object', properties: { kind: { const: 'big' } } },
					else: { required: ['size'] },
					not: { properties: { size: { minimum: 100 } } },
				},
			}),
		).toEqual([]);
	});

	it('leaves headers open', () => {
		const Traced = Type.Object({ 'X-Trace': Type.String(described) });
		expect(check({ headers: Type.Intersect([Open, Traced]) })).toEqual([]);
	});

	it('rejects a $ref in headers, whose names are lowercased before they are checked', () => {
		expect(check({ headers: Type.Ref('Keyed') }, { Keyed: Open })).toEqual([
			"headers refers to Keyed. A header schema is written in full, because its header names are lowercased before it's checked, which a $ref would escape.",
		]);
	});
});

describe('partViolations, for every schema', () => {
	it('leaves response objects open', () => {
		expect(check({ response: { 200: Open } })).toEqual([]);
	});

	it.each([
		['Type.Tuple', Type.Tuple([Type.String()])],
		['prefixItems', { type: 'array', prefixItems: [{ type: 'string' }] }],
		['additionalItems', { type: 'array', additionalItems: false }],
	])('rejects a tuple, from %s', (_, schema) => {
		expect(check({ response: { 200: schema } })).toEqual([
			"response 200 is a tuple. The response serialiser can't write one, so use an object (ADR 0009).",
		]);
	});

	it('rejects anything beside a $ref, even a description', () => {
		const response = { 200: Type.Ref('Thing', { description: 'A thing.' }) };
		expect(check({ response }, { Thing: Open })).toEqual([
			'response 200 puts description beside its $ref. Nothing may sit beside a $ref, because the response serialiser and the OpenAPI document both ignore it (ADR 0009).',
		]);
	});

	it('rejects keywords outside the subset both dialects agree on', () => {
		const schema = {
			type: 'object',
			properties: { a: { ...described, $dynamicRef: '#meta' } },
		};
		expect(check({ response: { 200: schema } })).toEqual([
			"response 200#/properties/a uses $dynamicRef, which isn't in the part of JSON Schema the API keeps to (ADR 0009).",
		]);
	});

	it.each(['$defs', '$id', '$schema'])(
		'rejects %s outside the root of a shared schema',
		(keyword) => {
			expect(check({ response: { 200: { type: 'object', [keyword]: {} } } })).toEqual([
				`response 200 has ${keyword}, which only the root of a shared schema may have.`,
			]);
		},
	);
});

describe('partViolations, following $refs', () => {
	const shared = {
		Thing: Open,
		Tree: {
			$id: 'Tree',
			type: 'object',
			properties: { children: { ...described, type: 'array', items: { $ref: 'Tree' } } },
			additionalProperties: false,
		},
		Pair: {
			$id: 'Pair',
			type: 'object',
			properties: { left: { $ref: 'Tree' }, right: { $ref: '#/properties/left' } },
			additionalProperties: false,
		},
		[traceId]: {
			$id: traceId,
			$schema: dialect,
			type: 'object',
			properties: { event: { $ref: '#/$defs/Event' }, round: { $ref: 'round/1' } },
			additionalProperties: false,
			$defs: { Event: Open },
		},
		'https://polledanswer.com/schemas/test/round/1': Open,
		// An $id that is also the name of a part of a route.
		params: { $id: 'params', ...Open },
		Spaced: {
			$id: 'Spaced',
			type: 'object',
			properties: { 'a b': Open, 'b/c~d': Open },
			additionalProperties: false,
		},
	};

	it('applies the request rules to the shared schemas a request refers to', () => {
		expect(check({ body: Type.Ref('Thing') }, shared)).toEqual([open('Thing')]);
	});

	it('follows $defs, but not a $ref relative to a URL $id, which the OpenAPI document cannot resolve', () => {
		expect(check({ body: Type.Ref(traceId) }, shared)).toEqual([
			open(`${traceId}#/$defs/Event`),
			missing(`${traceId}#/properties/round`, 'round/1'),
		]);
	});

	it('follows $refs within a schema, and stops where a schema refers to itself', () => {
		expect(check({ body: Type.Ref('Pair') }, shared)).toEqual([]);
	});

	it('checks a shared schema named after a part of a route, as it would any other', () => {
		expect(check({ params: Type.Ref('params') }, shared)).toEqual([open('params')]);
	});

	it('leaves a shared schema a response refers to for the shared schemas check', () => {
		expect(check({ body: Closed, response: { 200: Type.Ref('Thing') } }, shared)).toEqual([]);
	});

	it('follows a $ref within a route schema', () => {
		expect(
			check({
				body: {
					type: 'object',
					properties: {
						a: { $ref: '#/properties/b' },
						'b/c': { ...described, type: 'string' },
						b: Open,
					},
					additionalProperties: false,
				},
			}),
		).toEqual([open('body#/properties/b')]);
	});

	it.each([
		['an unknown schema', 'Nope'],
		['a missing pointer', 'Thing#/properties/nope'],
		['a pointer through a value that holds no schemas', 'Thing#/properties/name/type/0'],
		['an anchor', 'Thing#name'],
		['a fragment that is not valid percent-encoding', 'Thing#/properties/%zz'],
	])('reports a $ref to %s', (_, reference) => {
		expect(check({ response: { 200: Type.Ref(reference) } }, shared)).toEqual([
			missing('response 200', reference),
		]);
	});

	it.each([
		['percent-encoded', 'Spaced#/properties/a%20b', 'Spaced#/properties/a b'],
		['escaped with ~0 and ~1', 'Spaced#/properties/b~1c~0d', 'Spaced#/properties/b~1c~0d'],
	])('reads a pointer %s', (_, reference, place) => {
		expect(check({ body: Type.Ref(reference) }, shared)).toEqual([open(place)]);
	});
});

describe('partViolations, for descriptions', () => {
	const Vague = Type.Object({ name: Type.String() }, { additionalProperties: false });
	const Inner = Type.Object({ name: Type.String() }, described);
	const Words = Type.Array(Type.String(), described);

	it.each([
		['the body', { body: Vague }, 'body#/properties/name'],
		['the query string', { querystring: Vague }, 'querystring#/properties/name'],
		['the path parameters', { params: Vague }, 'params#/properties/name'],
		['the headers', { headers: Vague }, 'headers#/properties/name'],
		['a response', { response: { 200: Vague } }, 'response 200#/properties/name'],
		[
			'a nested object',
			{
				response: {
					200: Type.Object({ inner: Inner }),
				},
			},
			'response 200#/properties/inner/properties/name',
		],
		[
			'a union member',
			{ response: { 200: Type.Union([Open, Vague]) } },
			'response 200#/anyOf/1/properties/name',
		],
		[
			"an array's items",
			{ response: { 200: Type.Array(Vague) } },
			'response 200#/items/properties/name',
		],
	])('rejects a property without one in %s', (_, parts, place) => {
		expect(check(parts)).toEqual([undescribed(place)]);
	});

	it('rejects one in a shared schema a request refers to, where the request refers to it', () => {
		expect(check({ body: Type.Ref('Vague') }, { Vague: { ...Vague, $id: 'Vague' } })).toEqual([
			undescribed('Vague#/properties/name'),
		]);
	});

	it.each([
		['empty', ''],
		['only white space', ' \n'],
		['not text', 5],
	])('rejects a description that is %s', (_, description) => {
		const response = { 200: Type.Object({ name: { type: 'string', description } }) };
		expect(check({ response })).toEqual([undescribed('response 200#/properties/name')]);
	});

	it.each([
		['a $ref, whose schema carries it', Type.Object({ thing: Type.Ref('Thing') })],
		["an array's items", Type.Object({ list: Words })],
		["a map's values", Type.Record(Type.String(), Type.Integer())],
		['additionalProperties', { type: 'object', additionalProperties: { type: 'integer' } }],
		['a test', { type: 'object', not: { properties: { name: { const: 'x' } } } }],
	])('needs none on %s', (_, schema) => {
		expect(check({ response: { 200: schema } }, { Thing: Open })).toEqual([]);
	});
});

describe('sharedSchemaCheck', () => {
	const trace = {
		...described,
		$id: traceId,
		$schema: dialect,
		type: 'object',
		$defs: { Event: Open },
	};

	it('accepts plain and URL $ids that each name a component of their own', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ ErrorBody: { ...Open, $id: 'ErrorBody' }, [traceId]: trace })).toEqual(
			[],
		);
	});

	it('checks a schema once, however many contexts hold it or copies of it', () => {
		const checkShared = sharedSchemaCheck();
		const broken = { Old: { ...described, $id: 'Old', type: 'object', items: [] } };
		expect(checkShared(broken)).toHaveLength(1);
		expect(checkShared(broken)).toEqual([]);
		expect(checkShared({ Old: { ...broken.Old } })).toEqual([]);
	});

	it('requires a URL $id to declare its dialect', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ [traceId]: { ...described, $id: traceId, type: 'object' } })).toEqual([
			`${traceId} must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('rejects any other dialect', () => {
		const checkShared = sharedSchemaCheck();
		const Old = {
			...described,
			$id: 'Old',
			$schema: 'https://json-schema.org/draft/2019-09/schema',
		};
		expect(checkShared({ Old: { ...Old, type: 'string' } })).toEqual([
			`Old must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('rejects an $id that cannot name a component', () => {
		const checkShared = sharedSchemaCheck();
		const id = 'https://example.com/schemas/trace/1';
		expect(
			checkShared({ [id]: { ...described, $id: id, $schema: dialect, type: 'object' } }),
		).toEqual([
			`${id} can't name a component in the OpenAPI document. A shared schema's $id is a name made of letters, digits, '.', '-' and '_', or a URL under https://polledanswer.com/schemas/ (ADR 0010).`,
		]);
	});

	it('rejects two $ids that would share a name, even in different contexts', () => {
		const checkShared = sharedSchemaCheck();
		const other = 'https://polledanswer.com/schemas/x/1';
		const schema = { ...described, $schema: dialect, type: 'string' };
		expect(checkShared({ [other]: { ...schema, $id: other } })).toEqual([]);
		expect(checkShared({ 'x.1': { ...schema, $id: 'x.1' } })).toEqual([
			`${other} and x.1 would both be named x.1 in the OpenAPI document.`,
		]);
	});

	it('rejects two different schemas with one $id, from different contexts', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ Thing: { ...described, $id: 'Thing', type: 'string' } })).toEqual([]);
		expect(checkShared({ Thing: { ...described, $id: 'Thing', type: 'integer' } })).toEqual([
			'Two different schemas have the $id Thing.',
		]);
	});

	it('rejects a $defs entry whose hoisted name another schema has', () => {
		const checkShared = sharedSchemaCheck();
		const named = { ...described, $id: 'test.1-Event', type: 'string' };
		expect(checkShared({ [traceId]: trace, 'test.1-Event': named })).toEqual([
			`${traceId}#/$defs/Event and test.1-Event would both be named test.1-Event in the OpenAPI document.`,
		]);
	});

	it('rejects a $defs key that cannot name a component', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ [traceId]: { ...trace, $defs: { 'An event': Open } } })).toEqual([
			`${traceId}#/$defs/An event can't name a component in the OpenAPI document. A $defs key is made of letters, digits, '.', '-' and '_'.`,
		]);
	});

	it('applies the rules for every schema, in $defs too, but not those for requests', () => {
		const checkShared = sharedSchemaCheck();
		const Event = { ...described, type: 'object', $defs: {} };
		expect(checkShared({ [traceId]: { ...trace, items: [], $defs: { Event } } })).toEqual([
			`${traceId} is a tuple. The response serialiser can't write one, so use an object (ADR 0009).`,
			`${traceId}#/$defs/Event has $defs, which only the root of a shared schema may have.`,
		]);
	});

	it.each([
		['a shared schema', { Thing: { $id: 'Thing', type: 'string' } }, 'Thing'],
		[
			'one of its $defs',
			{ [traceId]: { ...trace, $defs: { Event: { type: 'string' } } } },
			`${traceId}#/$defs/Event`,
		],
		[
			'one of its $defs whose key a JSON Pointer escapes',
			{ [traceId]: { ...trace, $defs: { 'a~b': { type: 'string' } } } },
			`${traceId}#/$defs/a~0b`,
		],
	])('requires a description on %s, for its component', (_, schemas, owner) => {
		const checkShared = sharedSchemaCheck();
		const violations = checkShared(schemas);
		expect(violations).toContain(
			`${owner} has no description, which its component in the OpenAPI document needs.`,
		);
	});

	it('takes a $defs entry that is a $ref as described by what it names', () => {
		const checkShared = sharedSchemaCheck();
		const Alias = { $ref: '#/$defs/Event' };
		expect(checkShared({ [traceId]: { ...trace, $defs: { Event: Open, Alias } } })).toEqual([]);
	});

	it('requires a description on each property, in $defs too', () => {
		const checkShared = sharedSchemaCheck();
		const Event = Type.Object({ name: Type.String() }, described);
		expect(checkShared({ [traceId]: { ...trace, $defs: { Event } } })).toEqual([
			undescribed(`${traceId}#/$defs/Event/properties/name`),
		]);
	});

	it('reports a $ref to nothing, even in a schema no route refers to', () => {
		const checkShared = sharedSchemaCheck();
		const A = { ...described, $id: 'A', type: 'object', properties: { b: { $ref: 'Nope' } } };
		expect(checkShared({ A })).toEqual([missing('A#/properties/b', 'Nope')]);
	});
});

describe('routeViolations', () => {
	const documented = { summary: 'Get a thing', description: 'Gets a thing by its id.' };
	const params = Type.Object({ id: Name }, { additionalProperties: false });
	const pathViolation = 'Its path has parameters, but it has no params schema to describe them.';

	it('accepts a route with a summary, a description, described responses and params', () => {
		const response = {
			200: Open,
			201: Type.Ref('Thing'),
			202: { description: 'Accepted.', content: { 'application/json': { schema: Open } } },
		};
		const schema = { ...documented, params, response };
		expect(routeViolations({ method: 'GET', url: '/things/:id', schema })).toEqual([]);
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
	])('rejects a route with %s', (_, schema, violation) => {
		expect(routeViolations({ method: 'GET', url: '/things', schema })).toEqual([violation]);
	});

	it.each([
		['a parameter', '/things/:id'],
		['a parameter with a pattern', String.raw`/things/:id(^\d+$)`],
		['a wildcard', '/files/*'],
	])('requires params for a path with %s', (_, url) => {
		expect(routeViolations({ method: 'GET', url, schema: documented })).toEqual([
			pathViolation,
		]);
	});

	it('takes a double colon for a colon, not a parameter', () => {
		expect(
			routeViolations({ method: 'GET', url: '/things::count', schema: documented }),
		).toEqual([]);
	});

	it('reports everything a route without a schema lacks', () => {
		expect(routeViolations({ method: ['GET', 'HEAD'], url: '/things/:id' })).toEqual([
			'It has no summary.',
			'It has no description.',
			pathViolation,
		]);
	});

	it.each([
		['hidden', { method: 'GET', url: '/health/:check', schema: { hide: true } }],
		['for HEAD alone', { method: 'HEAD', url: '/things/:id' }],
	])('leaves alone a route the OpenAPI document does not show, being %s', (_, route) => {
		expect(routeViolations(route)).toEqual([]);
	});
});
