// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Type } from 'typebox';
import { describe, expect, it } from 'vitest';

import {
	componentName,
	dialect,
	routeViolations,
	sharedSchemaViolations,
	type RouteSchemas,
} from './schema-rules.ts';

const Closed = Type.Object({ name: Type.String() }, { additionalProperties: false });
const Open = Type.Object({ name: Type.String() });

const traceId = 'https://polledanswer.com/schemas/test/1';

/** Checks a route with no shared schemas to refer to. */
function check(schemas: RouteSchemas): string[] {
	return routeViolations(schemas, {});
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

describe('routeViolations, in a request', () => {
	it('accepts closed objects, unions of them, and maps closed against other keys', () => {
		const body = Type.Object(
			{
				inner: Closed,
				either: Type.Union([Closed, Type.Null()]),
				scores: Type.Record(Type.String(), Type.Integer(), { additionalProperties: false }),
				list: Type.Array(Closed),
			},
			{ additionalProperties: false },
		);
		const params = Type.Object({ id: Type.String() }, { additionalProperties: false });
		const querystring = Type.Object({}, { additionalProperties: false });
		expect(check({ body, querystring, params })).toEqual([]);
	});

	it.each([
		['the body', { body: Open }, 'body'],
		['the query string', { querystring: Open }, 'querystring'],
		["Fastify's query alias", { query: Open }, 'querystring'],
		['the path parameters', { params: Open }, 'params'],
		[
			'a nested object',
			{ body: Type.Object({ inner: Open }, { additionalProperties: false }) },
			'body#/properties/inner',
		],
		['a map', { body: Type.Record(Type.String(), Type.Integer()) }, 'body'],
		['a union member', { body: Type.Union([Closed, Open]) }, 'body#/anyOf/1'],
		['an object that may be null', { body: { type: ['object', 'null'] } }, 'body'],
	])('rejects an open object in %s', (_, schemas, place) => {
		expect(check(schemas)).toEqual([
			`${place} is an object without additionalProperties: false, so it would accept fields it doesn't list.`,
		]);
	});

	it.each([
		['Type.Unknown', Type.Unknown()],
		['Type.Any', Type.Any()],
		['true', true],
		['a schema without a type', { description: 'Anything.' }],
	])('rejects a field that accepts any value, from %s', (_, field) => {
		expect(check({ body: Type.Object({ field }, { additionalProperties: false }) })).toEqual([
			'body#/properties/field accepts any value. Give it a type.',
		]);
	});

	it('rejects allOf, from Type.Intersect', () => {
		expect(
			check({
				body: Type.Intersect([Closed, Closed], { unevaluatedProperties: false }),
			}),
		).toEqual([
			"body uses unevaluatedProperties, which isn't in the part of JSON Schema the API keeps to (ADR 0009).",
			'body uses allOf. A request object is one flat object, so compose it with Type.Interface.',
		]);
	});

	it('accepts an object composed with Type.Interface', () => {
		const age = Type.Integer();
		const body = Type.Interface([Closed], { age }, { additionalProperties: false });
		expect(check({ body })).toEqual([]);
	});

	it('leaves tests alone, such as an if that names only the field it checks', () => {
		expect(
			check({
				body: {
					type: 'object',
					properties: { kind: { type: 'string' }, size: { type: 'integer' } },
					additionalProperties: false,
					if: { type: 'object', properties: { kind: { const: 'big' } } },
					else: { required: ['size'] },
					not: { properties: { size: { minimum: 100 } } },
				},
			}),
		).toEqual([]);
	});

	it('leaves headers open', () => {
		const Traced = Type.Object({ 'X-Trace': Type.String() });
		expect(check({ headers: Type.Intersect([Open, Traced]) })).toEqual([]);
	});

	it('checks each media type of a body given per media type', () => {
		expect(
			check({
				body: {
					content: {
						'application/json': { schema: Open },
						'text/plain': { schema: Type.String() },
						'application/octet-stream': null,
					},
				},
			}),
		).toEqual([
			"body application/json is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		]);
	});
});

describe('routeViolations, for every schema', () => {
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
		expect(
			routeViolations(
				{ response: { 200: Type.Ref('Thing', { description: 'A thing.' }) } },
				{ Thing: Open },
			),
		).toEqual([
			'response 200 puts description beside its $ref. Nothing may sit beside a $ref, because the response serialiser and the OpenAPI document both ignore it (ADR 0009).',
		]);
	});

	it('rejects keywords outside the subset both dialects agree on', () => {
		expect(
			check({
				response: {
					200: { type: 'object', properties: { a: { $dynamicRef: '#meta' } } },
				},
			}),
		).toEqual([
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

	it('checks each media type of a response given per media type', () => {
		expect(
			check({
				response: {
					'4xx': {
						description: 'Rejected.',
						content: { 'application/json': { schema: Type.Tuple([]) } },
					},
				},
			}),
		).toEqual([
			"response 4xx application/json is a tuple. The response serialiser can't write one, so use an object (ADR 0009).",
		]);
	});
});

describe('routeViolations, following $refs', () => {
	const shared = {
		Thing: Open,
		Tree: {
			$id: 'Tree',
			type: 'object',
			properties: { children: { type: 'array', items: { $ref: 'Tree' } } },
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
	};

	it('applies the request rules to the shared schemas a request refers to', () => {
		expect(routeViolations({ body: Type.Ref('Thing') }, shared)).toEqual([
			"Thing is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		]);
	});

	it('follows $defs, and $refs relative to a URL $id', () => {
		expect(routeViolations({ body: Type.Ref(traceId) }, shared)).toEqual([
			`${traceId}#/$defs/Event is an object without additionalProperties: false, so it would accept fields it doesn't list.`,
			"https://polledanswer.com/schemas/test/round/1 is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		]);
	});

	it('follows $refs within a schema, and stops where a schema refers to itself', () => {
		expect(routeViolations({ body: Type.Ref('Pair') }, shared)).toEqual([]);
	});

	it('checks a shared schema by the rules where each $ref reaches it', () => {
		expect(
			routeViolations({ body: Closed, response: { 200: Type.Ref('Thing') } }, shared),
		).toEqual([]);
	});

	it('follows a $ref within a route schema', () => {
		expect(
			check({
				body: {
					type: 'object',
					properties: {
						a: { $ref: '#/properties/b' },
						'b/c': { type: 'string' },
						b: Open,
					},
					additionalProperties: false,
				},
			}),
		).toEqual([
			"body#/properties/b is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		]);
	});

	it.each([
		['an unknown schema', 'Nope'],
		['a missing pointer', 'Thing#/properties/nope'],
		['a pointer through a value that holds no schemas', 'Thing#/properties/name/type/0'],
		['an anchor', 'Thing#name'],
	])('reports a $ref to %s', (_, reference) => {
		expect(routeViolations({ response: { 200: Type.Ref(reference) } }, shared)).toEqual([
			`response 200 refers to ${reference}, which doesn't exist.`,
		]);
	});

	it('reads ~0 and ~1 in a pointer', () => {
		const Odd = { $id: 'Odd', type: 'object', properties: { 'b/c~d': Type.Tuple([]) } };
		expect(
			routeViolations({ response: { 200: Type.Ref('Odd#/properties/b~1c~0d') } }, { Odd }),
		).toEqual([
			"Odd#/properties/b~1c~0d is a tuple. The response serialiser can't write one, so use an object (ADR 0009).",
		]);
	});
});

describe('sharedSchemaViolations', () => {
	const trace = { $id: traceId, $schema: dialect, type: 'object', $defs: { Event: Open } };

	it('accepts plain and URL $ids that each name a component of their own', () => {
		expect(
			sharedSchemaViolations([
				{ ErrorBody: { ...Open, $id: 'ErrorBody' }, [traceId]: trace },
			]),
		).toEqual([]);
	});

	it('counts a schema that several contexts hold once', () => {
		const contexts = { [traceId]: trace };
		expect(sharedSchemaViolations([contexts, { ...contexts }])).toEqual([]);
	});

	it('requires a URL $id to declare its dialect', () => {
		expect(sharedSchemaViolations([{ [traceId]: { $id: traceId, type: 'object' } }])).toEqual([
			`${traceId} must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('rejects any other dialect', () => {
		expect(
			sharedSchemaViolations([
				{
					Old: {
						$id: 'Old',
						$schema: 'https://json-schema.org/draft/2019-09/schema',
						type: 'string',
					},
				},
			]),
		).toEqual([`Old must declare "$schema": "${dialect}" (ADR 0009).`]);
	});

	it('rejects an $id that cannot name a component', () => {
		const id = 'https://example.com/schemas/trace/1';
		expect(
			sharedSchemaViolations([{ [id]: { $id: id, $schema: dialect, type: 'object' } }]),
		).toEqual([
			`${id} can't name a component in the OpenAPI document. A shared schema's $id is a name made of letters, digits, '.', '-' and '_', or a URL under https://polledanswer.com/schemas/ (ADR 0010).`,
		]);
	});

	it('rejects two $ids that would share a name', () => {
		const other = 'https://polledanswer.com/schemas/x/1';
		expect(
			sharedSchemaViolations([
				{
					[other]: { $id: other, $schema: dialect, type: 'string' },
					'x.1': { $id: 'x.1', type: 'string' },
				},
			]),
		).toEqual([`${other} and x.1 would both be named x.1 in the OpenAPI document.`]);
	});

	it('rejects two schemas with one $id, from different contexts', () => {
		expect(
			sharedSchemaViolations([
				{ Thing: { $id: 'Thing', type: 'string' } },
				{ Thing: { $id: 'Thing', type: 'integer' } },
			]),
		).toEqual(['Two different schemas have the $id Thing.']);
	});

	it('rejects a $defs entry whose hoisted name another schema has', () => {
		expect(
			sharedSchemaViolations([
				{ [traceId]: trace, 'test.1-Event': { $id: 'test.1-Event', type: 'string' } },
			]),
		).toEqual([
			`${traceId}#/$defs/Event and test.1-Event would both be named test.1-Event in the OpenAPI document.`,
		]);
	});

	it('rejects a $defs key that cannot name a component', () => {
		expect(
			sharedSchemaViolations([{ [traceId]: { ...trace, $defs: { 'An event': Open } } }]),
		).toEqual([
			`${traceId}#/$defs/An event can't name a component in the OpenAPI document. A $defs key is made of letters, digits, '.', '-' and '_'.`,
		]);
	});

	it('applies the rules for every schema, in $defs too, but not those for requests', () => {
		expect(
			sharedSchemaViolations([
				{
					[traceId]: {
						...trace,
						items: [],
						$defs: { Event: { type: 'object', $defs: {} } },
					},
				},
			]),
		).toEqual([
			`${traceId} is a tuple. The response serialiser can't write one, so use an object (ADR 0009).`,
			`${traceId}#/$defs/Event has $defs, which only the root of a shared schema may have.`,
		]);
	});
});
