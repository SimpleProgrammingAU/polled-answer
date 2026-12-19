// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The API's JSON parser, tested against a bare Fastify that answers errors with errors.ts and has one route, which sends back what it parsed as `JSON.stringify` writes it. app.spec.ts checks that buildApp installs it.

import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';

import { errorHandlers, errorOptions } from './errors.ts';
import { jsonBodies } from './json-body.ts';

/** What the route sends back: the body it parsed, written as JSON, and whether its prototype is still an object's. */
interface Echo {
	readonly written: string;
	readonly hasObjectPrototype: boolean;
}

async function parsing(): Promise<FastifyInstance> {
	const app = Fastify(errorOptions);
	await app.register(errorHandlers);
	await app.register(jsonBodies);
	app.post('/echo', (request): Echo => {
		return {
			written: JSON.stringify(request.body),
			hasObjectPrototype:
				typeof request.body !== 'object' ||
				request.body === null ||
				Array.isArray(request.body) ||
				Object.getPrototypeOf(request.body) === Object.prototype,
		};
	});
	return app;
}

async function post(
	payload: string,
	contentType = 'application/json',
): Promise<{ readonly status: number; readonly body: unknown }> {
	await using app = await parsing();
	const response = await app.inject({
		method: 'POST',
		url: '/echo',
		headers: { 'content-type': contentType },
		payload,
	});
	return { status: response.statusCode, body: response.json() };
}

describe('a JSON body', () => {
	it.each([
		['a member named __proto__', '{"__proto__":{"polluted":true},"alice":2}'],
		['a member named constructor, holding prototype', '{"constructor":{"prototype":{"x":1}}}'],
		['a member named __proto__, in an array', '[{"bob":1},{"__proto__":5}]'],
		['a member named __proto__, deep in an object', '{"a":{"b":{"__proto__":null}}}'],
	])('keeps %s as its own member, leaving its prototype alone', async (_, payload) => {
		await expect(post(payload)).resolves.toEqual({
			status: 200,
			body: { written: payload, hasObjectPrototype: true },
		});
		expect(Object.prototype).not.toHaveProperty('polluted');
	});

	it.each([
		['a number', '5'],
		['a string', '"alice"'],
		['null', 'null'],
	])('may be %s, as JSON allows, for the schema to refuse', async (_, payload) => {
		await expect(post(payload)).resolves.toMatchObject({ body: { written: payload } });
	});

	it("is read whatever its media type's parameters, such as its charset", async () => {
		await expect(post('{"alice":1}', 'application/json; charset=utf-8')).resolves.toMatchObject(
			{
				body: { written: '{"alice":1}' },
			},
		);
	});

	it('skips a byte-order mark, as Fastify does', async () => {
		await expect(post('\u{FEFF}{"alice":1}')).resolves.toMatchObject({
			body: { written: '{"alice":1}' },
		});
	});

	it.each([
		['the same object', '{"alice":1,"bob":2}'],
		['different objects', '[{"alice":1},{"alice":2}]'],
		['an object and the object in it', '{"alice":{"alice":1}}'],
		['strings that hold structure', String.raw`{"x":"{\"a\":1,\"a\":2}","y":"],[{,"}`],
		['an escaped quote ending a name', String.raw`{"a\"":1,"a":2}`],
		['an escaped backslash ending a name', String.raw`{"a\\":1,"a":2}`],
		['a surrogate pair, escaped', String.raw`{"\ud83d\ude00":"\ud83d\ude00"}`],
	])('takes member names that differ, in %s', async (_, payload) => {
		await expect(post(payload)).resolves.toMatchObject({ status: 200 });
	});

	it.each([
		['in an object', '{"alice":1,"alice":5}', '/alice'],
		['in a ballot', '{"ballots":[{"alice":1},{"bob":1,"carol":2,"bob":2}]}', '/ballots/1/bob'],
		['written with an escape', String.raw`{"a":1,"\u0061":2}`, '/a'],
		['that a JSON Pointer escapes', '{"a/b~":1,"a/b~":2}', '/a~1b~0'],
		['named __proto__', '{"__proto__":1,"__proto__":2}', '/__proto__'],
		['after a nested object', '{"a":{"b":1,"c":[1,2]},"a":2}', '/a'],
	])(
		'is an invalid_request when it repeats a member name %s, pointing at it',
		async (_, payload, at) => {
			await expect(post(payload)).resolves.toEqual({
				status: 400,
				body: {
					error: {
						code: 'invalid_request',
						message: "The request body isn't I-JSON (RFC 7493).",
						details: [
							{
								path: `/body${at}`,
								message: 'Its object already has a member of this name.',
							},
						],
					},
				},
			});
		},
	);

	it.each([
		['an option', String.raw`{"options":["alice","\ud800"]}`, '/options/1', 'It holds'],
		['the whole body', String.raw`"\udfff"`, '', 'It holds'],
		['a high surrogate after a pair', String.raw`["\ud83d\ude00\ud83d"]`, '/0', 'It holds'],
		['a member name', String.raw`{"alice":1,"\udc00":2}`, '/\u{DC00}', 'Its name holds'],
	])(
		'is an invalid_request when a string, %s, holds a lone surrogate, pointing at it',
		async (_, payload, at, holds) => {
			await expect(post(payload)).resolves.toEqual({
				status: 400,
				body: {
					error: {
						code: 'invalid_request',
						message: "The request body isn't I-JSON (RFC 7493).",
						details: [
							{
								path: `/body${at}`,
								message: `${holds} a lone surrogate, which no UTF-8 can encode.`,
							},
						],
					},
				},
			});
		},
	);

	it.each([
		['arrays', '['.repeat(16) + ']'.repeat(16)],
		['objects', '{"a":'.repeat(15) + '{}' + '}'.repeat(15)],
		['brackets that close before others open', `[${'[[]],'.repeat(50)}[]]`],
		['brackets in a string', `["${'['.repeat(50)}"]`],
		['brackets in a string, after an escaped quote', String.raw`["\"[[[[[[[[[[[[[[[[[[[["]`],
		[
			'brackets in a string that ends in a backslash',
			String.raw`["[[[[[[[[[[\\","[[[[[[[[[["]`,
		],
	])('may nest %s as deep as 16', async (_, payload) => {
		await expect(post(payload)).resolves.toMatchObject({
			status: 200,
			body: { written: payload },
		});
	});

	it.each([
		['arrays', '['.repeat(17) + ']'.repeat(17)],
		['objects', '{"a":'.repeat(16) + '{}' + '}'.repeat(16)],
		[
			'both, after a string ending in an escaped backslash',
			String.raw`["\\",${'[{"a":'.repeat(9)}`,
		],
		['arrays without end, which is not JSON', '['.repeat(100)],
	])('is an invalid_request when it nests %s more deeply', async (_, payload) => {
		await expect(post(payload)).resolves.toEqual({
			status: 400,
			body: {
				error: {
					code: 'invalid_request',
					message: 'The request body nests too deeply.',
					details: [
						{
							path: '/body',
							message: 'It nests arrays and objects more than 16 deep.',
						},
					],
				},
			},
		});
	});

	it('is read in turn with the bodies from other addresses, one at a time, letting other requests go first', async () => {
		const app = Fastify(errorOptions);
		await using _app = app;
		await app.register(errorHandlers);
		await app.register(jsonBodies, { addressOf: ({ ip }) => ip });
		const order: string[] = [];
		app.post('/body', ({ ip }) => {
			order.push(ip);
			return {};
		});
		app.get('/nothing', () => {
			order.push('no body');
			return {};
		});
		const ask = (remoteAddress: string) =>
			app.inject({ method: 'POST', url: '/body', remoteAddress, payload: {} });
		await app.ready();
		const asked = [
			...Array.from({ length: 6 }, () => ask('192.0.2.1')),
			ask('192.0.2.2'),
			app.inject('/nothing'),
		];
		await Promise.all(asked);
		expect(order).toHaveLength(8);
		expect(order.indexOf('192.0.2.2')).toBeLessThanOrEqual(2);
		expect(order.indexOf('no body')).toBeLessThanOrEqual(2);
	});

	it.each([
		['a string of 20 million characters', 'a'],
		['a string of 10 million escapes', String.raw`\n`],
	])('holding %s is read, not too long to scan', async (_, unit) => {
		const long = unit.repeat(20_000_000 / unit.length);
		const app = Fastify({ ...errorOptions, bodyLimit: 64 * 1024 * 1024 });
		await app.register(errorHandlers);
		await app.register(jsonBodies);
		app.post('/length', (request) => ({ length: JSON.stringify(request.body).length }));
		await using _app = app;
		const response = await app.inject({
			method: 'POST',
			url: '/length',
			headers: { 'content-type': 'application/json' },
			payload: `{"x":"${long}","x":1}`,
		});
		expect(response.json()).toMatchObject({
			error: {
				details: [
					{ path: '/body/x', message: 'Its object already has a member of this name.' },
				],
			},
		});
	});

	it.each([
		['empty', '', "Body cannot be empty when content-type is set to 'application/json'"],
		[
			'not JSON',
			'{"alice":1,}',
			"Body is not valid JSON but content-type is set to 'application/json'",
		],
		[
			'cut off inside a string',
			'{"alice":"[[[',
			"Body is not valid JSON but content-type is set to 'application/json'",
		],
	])(
		'is an invalid_request when it is %s, as Fastify answers it',
		async (_, payload, message) => {
			await expect(post(payload)).resolves.toEqual({
				status: 400,
				body: { error: { code: 'invalid_request', message } },
			});
		},
	);
});
