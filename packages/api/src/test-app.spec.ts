// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The check test-app.ts gives every response, tested against bare Fastify apps and a small document, so that it doesn't depend on buildApp. methods.spec.ts and app.spec.ts check the API through it.

import Fastify, { type FastifyReply, type FastifyRequest, type HTTPMethods } from 'fastify';
import { describe, expect, it } from 'vitest';

import { checked, type TestApp } from './test-app.ts';

/** A response whose body is JSON with this schema. */
function json(schema: object) {
	return { description: 'A response.', content: { 'application/json': { schema } } };
}

const errorBody = json({ $ref: '#/components/schemas/ErrorBody' });

const Thing = {
	type: 'object',
	properties: { id: { type: 'string' } },
	required: ['id'],
};

const Mine = {
	type: 'object',
	properties: { id: { type: 'string' }, since: { type: 'string', format: 'date-time' } },
	required: ['id', 'since'],
};

// A thing by its id, the caller's own thing at a concrete path beside it, a removal answered without a body, and a report that isn't JSON.
const document = {
	paths: {
		'/things/{id}': { get: { responses: { 200: json(Thing), '4XX': errorBody } } },
		'/things/mine': { get: { responses: { 200: json(Mine), default: errorBody } } },
		'/gone': { delete: { responses: { 202: { description: 'Removed.' } } } },
		'/report': {
			get: {
				responses: {
					200: {
						description: 'A report.',
						content: { 'text/csv': { schema: { type: 'string' } } },
					},
				},
			},
		},
	},
	components: {
		schemas: {
			ErrorBody: {
				type: 'object',
				properties: {
					error: {
						type: 'object',
						properties: { code: { type: 'string' }, message: { type: 'string' } },
						required: ['code', 'message'],
					},
				},
				required: ['error'],
			},
		},
	},
};

const notFound = { error: { code: 'not_found', message: 'No such thing.' } };

/** What the one route does. */
type Handler = (request: FastifyRequest, reply: FastifyReply) => unknown;

/** A bare Fastify, checked against the document, whose one route answers as `handle` says. */
function answering(method: HTTPMethods, url: string, handle: Handler): TestApp {
	const app = Fastify();
	app.route({ method, url, handler: handle });
	return checked(app, document);
}

/** A handler that answers with this status and body. */
function answer(status: number, body?: unknown): Handler {
	return (_request, reply) => reply.code(status).send(body);
}

describe('a checked response', () => {
	it('passes when its operation documents its status, and its body matches', async () => {
		await using api = answering('GET', '/things/:id', (request) => request.params);
		const response = await api.inject({ method: 'GET', url: '/things/t1?verbose=1' });
		expect(response.json()).toEqual({ id: 't1' });
	});

	it.each([
		['range', '/things/:id', '/things/t1', 404],
		['default', '/things/mine', '/things/mine', 500],
	])(
		'passes when its operation documents its status by its %s',
		async (_, route, url, status) => {
			await using api = answering('GET', route, answer(status, notFound));
			const response = await api.inject({ method: 'GET', url });
			expect(response.statusCode).toBe(status);
		},
	);

	it('passes without a body when its response documents none', async () => {
		await using api = answering('DELETE', '/gone', answer(202));
		const response = await api.inject({ method: 'DELETE', url: '/gone' });
		expect(response.body).toBe('');
	});

	it('is checked against a concrete path before a templated one', async () => {
		await using api = answering('GET', '/things/:id', (request) => request.params);
		await expect(api.inject({ method: 'GET', url: '/things/mine' })).rejects.toHaveProperty(
			'message',
			"GET /things/mine answered 200, which the OpenAPI document doesn't allow. Its body breaks GET /things/mine's 200 response:\n  - body must have required property 'since'",
		);
	});

	it('checks formats, such as RFC 3339 times', async () => {
		let since = 'next tuesday';
		await using api = answering('GET', '/things/mine', () => ({ id: 'mine', since }));
		await expect(api.inject({ method: 'GET', url: '/things/mine' })).rejects.toHaveProperty(
			'message',
			`GET /things/mine answered 200, which the OpenAPI document doesn't allow. Its body breaks GET /things/mine's 200 response:\n  - body/since must match format "date-time"`,
		);
		since = '2026-10-17T00:58:13Z';
		const response = await api.inject({ method: 'GET', url: '/things/mine' });
		expect(response.json()).toEqual({ id: 'mine', since });
	});

	it.each([
		[
			'a status its operation documents nowhere',
			'GET',
			'/things/:id',
			answer(201, { id: 't1' }),
			'/things/t1',
			"GET /things/t1 answered 201, which the OpenAPI document doesn't allow. GET /things/{id} documents no 201 response, nor its range, nor a default.",
		],
		[
			'a body that is not JSON where JSON is documented',
			'GET',
			'/things/:id',
			(_request: FastifyRequest, reply: FastifyReply) => reply.type('text/plain').send('t1'),
			'/things/t1',
			"GET /things/t1 answered 200, which the OpenAPI document doesn't allow. GET /things/{id}'s 200 response is JSON, but the response's Content-Type is text/plain.",
		],
		[
			'a body where its response documents none',
			'DELETE',
			'/gone',
			answer(202, { isGone: true }),
			'/gone',
			"DELETE /gone answered 202, which the OpenAPI document doesn't allow. DELETE /gone's 202 response has no body, but the response has one.",
		],
		[
			'a body its response documents in a format other than JSON',
			'GET',
			'/report',
			answer(200, { rows: [] }),
			'/report',
			"GET /report answered 200, which the OpenAPI document doesn't allow. GET /report's 200 response has no JSON schema to check the body against.",
		],
		[
			'a success from a path the document lacks',
			'GET',
			'/nope',
			answer(200, {}),
			'/nope',
			"GET /nope answered 200, which the OpenAPI document doesn't allow. The document has no GET /nope. Run `pnpm gen:openapi` if it's a new route. A route hidden from the document can't be checked.",
		],
		[
			'a success from a method the document lacks',
			'POST',
			'/things/:id',
			answer(200, { id: 't1' }),
			'/things/t1',
			"POST /things/t1 answered 200, which the OpenAPI document doesn't allow. The document has no POST /things/t1. Run `pnpm gen:openapi` if it's a new route. A route hidden from the document can't be checked.",
		],
	] as const)('rejects %s', async (_, method, route, handle, url, message) => {
		await using api = answering(method, route, handle);
		await expect(api.inject({ method, url })).rejects.toHaveProperty('message', message);
	});

	it('checks an error from a request the document has no operation for against ErrorBody', async () => {
		await using api = answering('GET', '/nope', answer(404, notFound));
		const response = await api.inject({ method: 'GET', url: '/nope' });
		expect(response.json()).toEqual(notFound);
		// Fastify's own body for a route it doesn't have isn't one: its `error` is the status's reason phrase.
		await expect(api.inject({ method: 'GET', url: '/elsewhere' })).rejects.toHaveProperty(
			'message',
			"GET /elsewhere answered 404, which the OpenAPI document doesn't allow. Its body breaks ErrorBody:\n  - body/error must be object",
		);
	});

	it('closes its app when disposed', async () => {
		const app = Fastify();
		let isClosed = false;
		app.addHook('onClose', () => {
			isClosed = true;
		});
		{
			await using _api = checked(app, document);
		}
		expect(isClosed).toBe(true);
	});
});
