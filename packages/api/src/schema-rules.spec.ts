// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Type } from 'typebox';
import { describe, expect, it } from 'vitest';

import {
	componentName,
	dialect,
	partViolations,
	sharedSchemaCheck,
	type SharedSchemas,
} from './schema-rules.ts';

const Closed = Type.Object({ name: Type.String() }, { additionalProperties: false });
const Open = Type.Object({ name: Type.String() });

const traceId = 'https://polledanswer.com/schemas/test/1';

const open = (place: string): string =>
	`${place} is an object without additionalProperties: false, so it would accept fields it doesn't list.`;

const missing = (place: string, reference: string): string =>
	`${place} refers to ${reference}, which doesn't exist. A $ref is a JSON Pointer fragment, such as #/$defs/Event, or a shared schema's whole $id.`;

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
		['Type.Unknown', Type.Unknown()],
		['Type.Any', Type.Any()],
		['true', true],
		['a schema without a type', { description: 'Anything.' }],
	])('rejects a field that accepts any value, from %s', (_, field) => {
		expect(check({ body: Type.Object({ field }, { additionalProperties: false }) })).toEqual([
			'body#/properties/field accepts any value. Give it a type.',
		]);
	});

	it.each([
		['no items', { type: 'array' }],
		['only contains', { type: 'array', contains: { type: 'string' } }],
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
		const schema = { type: 'object', properties: { a: { $dynamicRef: '#meta' } } };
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
						'b/c': { type: 'string' },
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

describe('sharedSchemaCheck', () => {
	const trace = { $id: traceId, $schema: dialect, type: 'object', $defs: { Event: Open } };

	it('accepts plain and URL $ids that each name a component of their own', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ ErrorBody: { ...Open, $id: 'ErrorBody' }, [traceId]: trace })).toEqual(
			[],
		);
	});

	it('checks a schema once, however many contexts hold it or copies of it', () => {
		const checkShared = sharedSchemaCheck();
		const broken = { Old: { $id: 'Old', type: 'object', items: [] } };
		expect(checkShared(broken)).toHaveLength(1);
		expect(checkShared(broken)).toEqual([]);
		expect(checkShared({ Old: { ...broken.Old } })).toEqual([]);
	});

	it('requires a URL $id to declare its dialect', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ [traceId]: { $id: traceId, type: 'object' } })).toEqual([
			`${traceId} must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('rejects any other dialect', () => {
		const checkShared = sharedSchemaCheck();
		const Old = { $id: 'Old', $schema: 'https://json-schema.org/draft/2019-09/schema' };
		expect(checkShared({ Old: { ...Old, type: 'string' } })).toEqual([
			`Old must declare "$schema": "${dialect}" (ADR 0009).`,
		]);
	});

	it('rejects an $id that cannot name a component', () => {
		const checkShared = sharedSchemaCheck();
		const id = 'https://example.com/schemas/trace/1';
		expect(checkShared({ [id]: { $id: id, $schema: dialect, type: 'object' } })).toEqual([
			`${id} can't name a component in the OpenAPI document. A shared schema's $id is a name made of letters, digits, '.', '-' and '_', or a URL under https://polledanswer.com/schemas/ (ADR 0010).`,
		]);
	});

	it('rejects two $ids that would share a name, even in different contexts', () => {
		const checkShared = sharedSchemaCheck();
		const other = 'https://polledanswer.com/schemas/x/1';
		expect(checkShared({ [other]: { $id: other, $schema: dialect, type: 'string' } })).toEqual(
			[],
		);
		expect(checkShared({ 'x.1': { $id: 'x.1', type: 'string' } })).toEqual([
			`${other} and x.1 would both be named x.1 in the OpenAPI document.`,
		]);
	});

	it('rejects two different schemas with one $id, from different contexts', () => {
		const checkShared = sharedSchemaCheck();
		expect(checkShared({ Thing: { $id: 'Thing', type: 'string' } })).toEqual([]);
		expect(checkShared({ Thing: { $id: 'Thing', type: 'integer' } })).toEqual([
			'Two different schemas have the $id Thing.',
		]);
	});

	it('rejects a $defs entry whose hoisted name another schema has', () => {
		const checkShared = sharedSchemaCheck();
		const named = { $id: 'test.1-Event', type: 'string' };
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
		const Event = { type: 'object', $defs: {} };
		expect(checkShared({ [traceId]: { ...trace, items: [], $defs: { Event } } })).toEqual([
			`${traceId} is a tuple. The response serialiser can't write one, so use an object (ADR 0009).`,
			`${traceId}#/$defs/Event has $defs, which only the root of a shared schema may have.`,
		]);
	});

	it('reports a $ref to nothing, even in a schema no route refers to', () => {
		const checkShared = sharedSchemaCheck();
		const A = { $id: 'A', type: 'object', properties: { b: { $ref: 'Nope' } } };
		expect(checkShared({ A })).toEqual([missing('A#/properties/b', 'Nope')]);
	});
});
