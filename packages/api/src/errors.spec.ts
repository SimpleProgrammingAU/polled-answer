// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Every way an error reaches the client, tested against a bare Fastify that answers errors with this module and has one route. app.spec.ts checks that buildApp installs it.

import { once } from 'node:events';
import { connect, Socket, type AddressInfo } from 'node:net';
import { PassThrough, Writable } from 'node:stream';

import { createError } from '@fastify/error';
import { Ajv2020 } from 'ajv/dist/2020.js';
import Fastify, {
	errorCodes,
	type FastifyInstance,
	type FastifyReply,
	type FastifyRequest,
	type FastifySchema,
	type FastifySchemaValidationError,
} from 'fastify';
import { Type } from 'typebox';
import { describe, expect, it, vi } from 'vitest';

import {
	ApiError,
	ErrorBody,
	errorHandlers,
	errorOptions,
	maxDetails,
	type ErrorCode,
} from './errors.ts';

const ajv = new Ajv2020();
const isErrorBody = ajv.compile(ErrorBody);

/** Checks that a body is in the common error body. */
function expectErrorBody(body: unknown): void {
	expect(isErrorBody(body), JSON.stringify(isErrorBody.errors)).toBe(true);
}

/** What the one route does. */
type Handler = (request: FastifyRequest, reply: FastifyReply) => unknown;

function throwing(error: unknown): Handler {
	return () => {
		throw error;
	};
}

/** A log entry, as pino writes it. */
interface LogLine {
	readonly level: number;
	readonly msg: string;
	readonly err?: { readonly message: string };
	readonly reason?: string;
	readonly schemaPaths?: readonly string[];
}

/** A log entry, with only what the tests check: its level, its message, its error's message, its reason when nothing was thrown, and the places in the schemas a request failed. */
interface LogEntry {
	readonly level: number;
	readonly msg: string;
	readonly err: string | undefined;
	readonly reason: string | undefined;
	readonly schemaPaths: readonly string[] | undefined;
}

function entryOf(line: string): LogEntry {
	const { level, msg, err, reason, schemaPaths } = JSON.parse(line) as LogLine;
	return { level, msg, err: err?.message, reason, schemaPaths };
}

// pino's levels.
const levels = { info: 30, error: 50 } as const;

/**
Builds a bare Fastify that answers errors with this module, with its info-level logs collected. Its one route, `POST /things/:id`, does what `handle` says.
@param handle - What the route does. By default it throws, since the test doesn't expect it to run.
@returns The app, its logs so far, as entries and as text, and a way to close it.
*/
async function bareApp(
	handle: Handler = throwing(new Error('The route was not expected to run.')),
) {
	const logged: string[] = [];
	const stream = new Writable({
		write: (chunk: Buffer, _encoding, done) => {
			logged.push(chunk.toString());
			done();
		},
	});
	const app = Fastify({ ...errorOptions, logger: { level: 'info', stream } });
	await app.register(errorHandlers);
	app.post('/things/:id', (request, reply) => handle(request, reply));
	return {
		app,
		logs: (): LogEntry[] => logged.map((line) => entryOf(line)),
		logText: () => logged.join(''),
		[Symbol.asyncDispose]: async () => {
			await app.close();
		},
	};
}

/** Throws `thrown` from the route, and returns the answer, once it's checked to be in the common error body. */
async function answer(thrown: unknown) {
	await using bare = await bareApp(throwing(thrown));
	const response = await bare.app.inject({ method: 'POST', url: '/things/1' });
	const body: unknown = response.json();
	expectErrorBody(body);
	return { status: response.statusCode, body };
}

/** Listens on a free loopback port, for a test that needs a real connection. */
async function listen(app: FastifyInstance): Promise<number> {
	await app.listen({ host: '127.0.0.1', port: 0 });
	return (app.server.address() as AddressInfo).port;
}

/** Reads everything the server sends until it closes the connection. */
async function readAll(socket: Socket): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of socket) {
		chunks.push(chunk as Buffer);
	}
	return Buffer.concat(chunks).toString();
}

/** Splits a reply into its status line, such as `HTTP/1.1 400 Bad Request`, and its JSON body. */
function parseReply(reply: string): { statusLine: string; body: unknown } {
	const [head = '', body = ''] = reply.split('\r\n\r\n', 2);
	return { statusLine: head.split('\r\n', 1)[0] ?? '', body: JSON.parse(body) };
}

/** Sends raw bytes, which no HTTP client would, and reads the reply. */
async function sendRaw(
	request: string,
	port: number,
): Promise<{ statusLine: string; body: unknown }> {
	const socket = connect(port, '127.0.0.1');
	socket.write(request);
	return parseReply(await readAll(socket));
}

function emptyPost(url: string): string {
	return `POST ${url} HTTP/1.1\r\nHost: x\r\nContent-Length: 0\r\n\r\n`;
}

const malformedRequest = 'GET / HTTP/1.1\r\nHost: x\r\nNot a header\r\n\r\n';

describe('ApiError', () => {
	it('carries its code, message and cause', () => {
		const cause = new Error('underlying');
		const thrown = new ApiError('conflict', 'Already exists.', { cause });
		expect(thrown).toBeInstanceOf(Error);
		expect(thrown.name).toBe('ApiError');
		expect(thrown.code).toBe('conflict');
		expect(thrown.message).toBe('Already exists.');
		expect(thrown.cause).toBe(cause);
	});

	it('carries details, but not among its own fields, which the logs write', () => {
		const details = [{ path: '/body/ballots/0', message: 'It ranks no option.' }];
		const thrown = new ApiError('invalid_request', 'The ballots cannot be counted.', {
			details,
		});
		expect(thrown.details).toBe(details);
		expect(Object.keys(thrown)).not.toContain('details');
		expect(JSON.stringify(thrown)).not.toContain('ballots/0');
	});
});

describe('an error thrown by a route', () => {
	// The table in docs/api-conventions.md, "Errors".
	it.each<[ErrorCode, number]>([
		['invalid_request', 400],
		['unauthenticated', 401],
		['forbidden', 403],
		['not_found', 404],
		['conflict', 409],
		['idempotency_key_reused', 422],
		['rate_limited', 429],
		['internal', 500],
		['unavailable', 503],
	])('is answered, as an ApiError with code %s, with status %i', async (code, status) => {
		await expect(answer(new ApiError(code, 'Explained.'))).resolves.toEqual({
			status,
			body: { error: { code, message: 'Explained.' } },
		});
	});

	it('is answered, as an ApiError that says when to try again, with Retry-After', async () => {
		await using bare = await bareApp(
			throwing(new ApiError('unavailable', 'Busy.', { retryAfter: 5 })),
		);
		const response = await bare.app.inject({ method: 'POST', url: '/things/1' });
		expect(response.headers).toHaveProperty('retry-after', '5');
	});

	it('is answered, as an ApiError that says nothing of when to try again, without Retry-After', async () => {
		await using bare = await bareApp(throwing(new ApiError('conflict', 'Already exists.')));
		const response = await bare.app.inject({ method: 'POST', url: '/things/1' });
		expect(response.headers).not.toHaveProperty('retry-after');
	});

	it('is answered, as an ApiError with details, with the details', async () => {
		const details = [{ path: '/body/ballots/2/alice', message: 'It is above the scale.' }];
		await expect(
			answer(new ApiError('invalid_request', 'Cannot be counted.', { details })),
		).resolves.toEqual({
			status: 400,
			body: { error: { code: 'invalid_request', message: 'Cannot be counted.', details } },
		});
	});

	it(`sends the first ${String(maxDetails)} details, and no more`, async () => {
		const paths = Array.from(
			{ length: maxDetails + 5 },
			(_, index) => `/ballots/${String(index)}`,
		);
		const details = paths.map((path) => ({ path, message: 'It repeats an option.' }));
		await expect(
			answer(new ApiError('invalid_request', 'Cannot be counted.', { details })),
		).resolves.toMatchObject({
			body: { error: { details: details.slice(0, maxDetails) } },
		});
	});

	function failing(...validation: FastifySchemaValidationError[]) {
		return Object.assign(new Error('the request does not match'), {
			statusCode: 400,
			validationContext: 'body',
			validation,
		});
	}

	it.each<[string, FastifySchemaValidationError, { path: string; message: string }]>([
		[
			'a failing value',
			{
				keyword: 'minimum',
				instancePath: '/votes/0',
				schemaPath: '#/minimum',
				params: { limit: 1 },
				message: 'must be >= 1',
			},
			{ path: '/body/votes/0', message: 'must be >= 1' },
		],
		[
			'a missing property',
			{
				keyword: 'required',
				instancePath: '/votes/1',
				schemaPath: '#/required',
				params: { missingProperty: 'option' },
				message: "must have required property 'option'",
			},
			{ path: '/body/votes/1/option', message: "must have required property 'option'" },
		],
		[
			'an unexpected property, escaping its name',
			{
				keyword: 'additionalProperties',
				instancePath: '/a~1b',
				schemaPath: '#/additionalProperties',
				params: { additionalProperty: 'c/d~e' },
				message: 'must NOT have additional properties',
			},
			{ path: '/body/a~1b/c~1d~0e', message: 'must NOT have additional properties' },
		],
		[
			'a failure without a message',
			{ keyword: 'type', instancePath: '/name', schemaPath: '#/type', params: {} },
			{ path: '/body/name', message: 'is invalid' },
		],
	])(
		'is answered, as a schema failure on %s, with an invalid_request naming it',
		async (_, failure, detail) => {
			await expect(answer(failing(failure))).resolves.toEqual({
				status: 400,
				body: {
					error: {
						code: 'invalid_request',
						message: 'The request does not match its schema.',
						details: [detail],
					},
				},
			});
		},
	);

	it.each(['anyOf', 'oneOf'])(
		'is answered, as a schema failure in an %s, with one detail, where the value stands',
		async (keyword) => {
			const alternative = (index: number, message: string): FastifySchemaValidationError => {
				return {
					keyword: 'type',
					instancePath: '/marked/min',
					schemaPath: `#/properties/marked/properties/min/${keyword}/${String(index)}/type`,
					params: {},
					message,
				};
			};
			const union: FastifySchemaValidationError = {
				keyword,
				instancePath: '/marked/min',
				schemaPath: `#/properties/marked/properties/min/${keyword}`,
				params: {},
				message: `must match a schema in ${keyword}`,
			};
			// A failure elsewhere, whose schema path starts the same, stays.
			const beside: FastifySchemaValidationError = {
				keyword: 'type',
				instancePath: '/marked/minimum',
				schemaPath: `#/properties/marked/properties/min${keyword}/type`,
				params: {},
				message: 'must be integer',
			};
			const failure = failing(
				alternative(0, 'must be integer'),
				alternative(1, 'must be string'),
				union,
				beside,
			);
			await expect(answer(failure)).resolves.toMatchObject({
				body: {
					error: {
						details: [
							{
								path: '/body/marked/min',
								message: `must match a schema in ${keyword}`,
							},
							{ path: '/body/marked/minimum', message: 'must be integer' },
						],
					},
				},
			});
		},
	);

	it("is answered, as a schema failure on a member's name, with one detail, at the object that holds it", async () => {
		const failure = failing(
			{
				keyword: 'maxLength',
				instancePath: '/ballots/0',
				schemaPath: 'Ballot/propertyNames/maxLength',
				params: { limit: 100 },
				message: 'must NOT have more than 100 characters',
			},
			{
				keyword: 'propertyNames',
				instancePath: '/ballots/0',
				schemaPath: 'Ballot/propertyNames',
				params: { propertyName: 'alice' },
				message: 'property name must be valid',
			},
		);
		await expect(answer(failure)).resolves.toMatchObject({
			body: {
				error: {
					details: [
						{
							path: '/body/ballots/0',
							message:
								'has a member whose name must NOT have more than 100 characters',
						},
					],
				},
			},
		});
	});

	it('names the request when a schema failure has no context', async () => {
		const failure = Object.assign(new Error('invalid'), {
			validation: [{ keyword: 'type', instancePath: '', schemaPath: '#/type', params: {} }],
		});
		await expect(answer(failure)).resolves.toMatchObject({
			body: { error: { details: [{ path: '/request', message: 'is invalid' }] } },
		});
	});

	// A plugin, such as one that checks who the caller is, rejects with a status alone.
	it.each<[number, ErrorCode]>([
		[401, 'unauthenticated'],
		[403, 'forbidden'],
		[404, 'not_found'],
		[409, 'conflict'],
		[429, 'rate_limited'],
		[422, 'invalid_request'],
		[418, 'invalid_request'],
	])('is answered, as a rejection with status %i, with %s', async (status, code) => {
		const Rejection = createError('FST_PLUGIN', 'Rejected.', status);
		await expect(answer(new Rejection())).resolves.toEqual({
			status,
			body: { error: { code, message: 'Rejected.' } },
		});
	});

	const NoStatusError = createError('FST_TEST', 'No status.', 0);

	it.each([
		['an unexpected error', new Error('connection refused to 10.0.0.5')],
		[
			'an error from elsewhere with a client status',
			Object.assign(new Error('GET http://10.0.0.5/polls/7 responded 404'), {
				statusCode: 404,
			}),
		],
		[
			'a Fastify error with a server status',
			new errorCodes.FST_ERR_FAILED_ERROR_SERIALIZATION('a', 'b'),
		],
		['a Fastify error with no status', new NoStatusError()],
		['something that is not an error', 'a string'],
		['null, which a request that is still arriving has errored with', null],
	])('is answered, as %s, with a generic 500', async (_, thrown) => {
		await expect(answer(thrown)).resolves.toEqual({
			status: 500,
			body: { error: { code: 'internal', message: 'Something went wrong.' } },
		});
	});
});

it('fails, rather than blaming the client, when the API destroys the request with an error of its own', async () => {
	// As a pipeline from the request does when writing its body somewhere fails. Only a real request records what it was destroyed with.
	const failure = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
	await using bare = await bareApp((request) => {
		request.raw.destroy(failure);
		throw failure;
	});
	const socket = connect(await listen(bare.app), '127.0.0.1');
	socket.write(emptyPost('/things/1'));
	await readAll(socket);

	expect(bare.logs()).toContainEqual({
		level: levels.error,
		msg: 'request failed',
		err: 'ENOSPC: no space left on device',
	});
});

describe("Fastify's own rejections", () => {
	it.each([
		['a body that is not valid JSON', 'application/json', '{', 400],
		['an empty JSON body', 'application/json', '', 400],
		['a body over the size limit', 'application/json', `"${'a'.repeat(1_048_576)}"`, 413],
		['a body in a format it cannot parse', 'application/xml', '<count/>', 415],
	])('answer %s with an invalid_request and its own status', async (_, type, payload, status) => {
		await using bare = await bareApp();
		const response = await bare.app.inject({
			method: 'POST',
			url: '/things/1',
			headers: { 'content-type': type },
			payload,
		});
		expect(response.statusCode).toBe(status);
		expect(response.json()).toMatchObject({ error: { code: 'invalid_request' } });
		expectErrorBody(response.json());
	});

	it.each([
		['a malformed URL', '/things/%zz', 400],
		['a path parameter over the length limit', `/things/${'a'.repeat(101)}`, 414],
	])('answer %s, found before routing, in the common body', async (_, url, status) => {
		await using bare = await bareApp();
		const response = await bare.app.inject({ method: 'POST', url });
		expect(response.statusCode).toBe(status);
		expect(response.json()).toMatchObject({ error: { code: 'invalid_request' } });
		expectErrorBody(response.json());
	});
});

describe('a request that is not valid HTTP', () => {
	it.each([
		['a malformed header line', malformedRequest, 'HTTP/1.1 400 Bad Request'],
		[
			'headers that are too large',
			`GET / HTTP/1.1\r\nHost: x\r\nX-Big: ${'a'.repeat(20_000)}\r\n\r\n`,
			'HTTP/1.1 431 Request Header Fields Too Large',
		],
		[
			'chunk extensions that are too large',
			`POST /things/1 HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n2;e=${'a'.repeat(20_000)}\r\n{}\r\n0\r\n\r\n`,
			'HTTP/1.1 413 Content Too Large',
		],
	])('with %s is answered in the common body', async (_, request, statusLine) => {
		await using bare = await bareApp();
		const response = await sendRaw(request, await listen(bare.app));
		expect(response.statusLine).toBe(statusLine);
		expect(response.body).toMatchObject({ error: { code: 'invalid_request' } });
		expectErrorBody(response.body);
	});

	// Node's errors that no raw request here can cause, such as a timeout, reported on a real connection.
	it.each([
		['ERR_HTTP_REQUEST_TIMEOUT', 'HTTP/1.1 408 Request Timeout'],
		['toString', 'HTTP/1.1 400 Bad Request'],
	])('with the code %s is answered with %s', async (code, statusLine) => {
		await using bare = await bareApp();
		const port = await listen(bare.app);
		const accepted = once(bare.app.server, 'connection');
		const client = connect(port, '127.0.0.1');
		const [socket] = (await accepted) as [Socket];
		bare.app.server.emit('clientError', Object.assign(new Error(code), { code }), socket);
		const response = parseReply(await readAll(client));

		expect(response.statusLine).toBe(statusLine);
		expectErrorBody(response.body);
	});

	it('is not answered into a response the connection is already sending', async () => {
		// Sends its first part, then never finishes.
		await using bare = await bareApp((_request, reply) => {
			const stream = new PassThrough();
			stream.write('part1-');
			return reply.type('text/plain').send(stream);
		});
		const socket = connect(await listen(bare.app), '127.0.0.1');
		// Once the response to the first request has begun, send one that isn't valid HTTP on the same connection.
		socket.once('data', () => {
			socket.write(malformedRequest);
		});
		socket.write(emptyPost('/things/1'));
		const received = await readAll(socket);

		expect(received).toMatch(/^HTTP\/1\.1 200 /v);
		expect(received).toContain('part1-');
		expect(received).not.toContain('HTTP/1.1 400');
	});

	it('is not answered once the client has reset the connection', async () => {
		await using bare = await bareApp();
		const socket = new Socket();
		const write = vi.spyOn(socket, 'write');
		const closed = once(socket, 'error');
		bare.app.server.emit(
			'clientError',
			Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
			socket,
		);
		await closed;
		expect(write).not.toHaveBeenCalled();
		expect(socket.destroyed).toBe(true);
	});
});

describe('an unknown route', () => {
	it('is a not_found in the common error body', async () => {
		await using bare = await bareApp();
		const response = await bare.app.inject({ method: 'GET', url: '/nope' });
		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({
			error: { code: 'not_found', message: 'No route for GET /nope.' },
		});
		expectErrorBody(response.json());
	});

	it('is answered rather than thrown, so it reaches no onError hook', async () => {
		await using bare = await bareApp();
		const onError = vi.fn<() => void>();
		bare.app.addHook('onError', (_request, _reply, _error, done) => {
			onError();
			done();
		});
		await bare.app.inject({ method: 'GET', url: '/nope' });

		expect(onError).not.toHaveBeenCalled();
	});
});

/** Adds `GET /things` to a bare Fastify that answers errors with this module, and returns the schema the route ends up with, as it was before Fastify compiled and marked it. */
async function schemaOf(schema?: FastifySchema): Promise<FastifySchema | undefined> {
	await using bare = await bareApp();
	let added: FastifySchema | undefined;
	// Fastify adds a HEAD route for the GET one, which onRoute sees too.
	bare.app.addHook('onRoute', (route) => {
		if (route.method === 'GET') {
			added = structuredClone(route.schema);
		}
	});
	bare.app.get('/things', schema === undefined ? {} : { schema }, () => ({}));
	return added;
}

/** An error response, as the OpenAPI document shows it. */
function errorResponse(description: string) {
	return { description, content: { 'application/json': { schema: { $ref: 'ErrorBody' } } } };
}

const rejected = errorResponse(
	'The request was rejected. On a 429, `Retry-After` says in how many seconds to try again.',
);
const failed = errorResponse(
	'Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again.',
);

describe("a route's error responses", () => {
	it('are given to a route that lists none', async () => {
		expect(await schemaOf()).toEqual({
			response: {
				'4xx': rejected,
				'5xx': failed,
			},
		});
	});

	it("join a route's own responses, which win for the same status", async () => {
		const ok = Type.Object({}, { description: 'Nothing.' });
		const own = Type.Object({}, { description: 'Rejected, its own way.' });
		expect(
			await schemaOf({ summary: 'Get things', response: { 200: ok, '4xx': own } }),
		).toEqual({
			summary: 'Get things',
			response: {
				200: ok,
				'4xx': own,
				'5xx': failed,
			},
		});
	});
});

describe('logging', () => {
	it('records a rejection as info, with why, as it does an unknown route', async () => {
		await using bare = await bareApp(throwing(new ApiError('conflict', 'Already exists.')));
		await bare.app.inject({ method: 'POST', url: '/things/1' });
		await bare.app.inject({ method: 'GET', url: '/nope' });

		expect(bare.logs()).toContainEqual({
			level: levels.info,
			msg: 'request rejected',
			err: 'Already exists.',
		});
		expect(bare.logs()).toContainEqual({
			level: levels.info,
			msg: 'request rejected',
			reason: 'No route for GET /nope.',
		});
	});

	it('records a schema failure by where in the schema it failed, never by what the request holds', async () => {
		const failure = Object.assign(new Error('body/ballots/1/alice-in-secret must be integer'), {
			statusCode: 400,
			validationContext: 'body',
			validation: [
				{
					keyword: 'type',
					instancePath: '/ballots/1/alice-in-secret',
					schemaPath: '#/properties/ballots/items/patternProperties/%5E/type',
					params: { type: 'integer' },
					message: 'must be integer',
				},
			],
		});
		await using bare = await bareApp(throwing(failure));
		const response = await bare.app.inject({ method: 'POST', url: '/things/1' });

		expect(response.body).toContain('alice-in-secret');
		expect(bare.logs()).toContainEqual({
			level: levels.info,
			msg: 'request rejected',
			reason: 'The request does not match its schema.',
			schemaPaths: ['body#/properties/ballots/items/patternProperties/%5E/type'],
		});
		expect(bare.logText()).not.toContain('alice-in-secret');
	});

	it("records a failure in a shared schema by the shared schema's name, after the part of the request", async () => {
		const failure = Object.assign(new Error('body/rules/0/method must be equal to one of …'), {
			statusCode: 400,
			validationContext: 'body',
			validation: [
				{
					keyword: 'enum',
					instancePath: '/rules/0/method',
					schemaPath: 'Rules/properties/method/enum',
					params: { allowedValues: ['borda'] },
					message: 'must be equal to one of the allowed values',
				},
			],
		});
		await using bare = await bareApp(throwing(failure));
		await bare.app.inject({ method: 'POST', url: '/things/1' });

		expect(bare.logs()).toContainEqual({
			level: levels.info,
			msg: 'request rejected',
			reason: 'The request does not match its schema.',
			schemaPaths: ['body Rules/properties/method/enum'],
		});
	});

	it("records an ApiError's message, but never its details", async () => {
		const details = [{ path: '/body/ballots/0/alice-in-secret', message: 'Not an option.' }];
		await using bare = await bareApp(
			throwing(
				new ApiError('invalid_request', 'The ballots cannot be counted.', { details }),
			),
		);
		await bare.app.inject({ method: 'POST', url: '/things/1' });

		expect(bare.logs()).toContainEqual({
			level: levels.info,
			msg: 'request rejected',
			err: 'The ballots cannot be counted.',
		});
		expect(bare.logText()).not.toContain('alice-in-secret');
	});

	it('records an unexpected error in full as an error, but tells the client nothing of it', async () => {
		await using bare = await bareApp(throwing(new Error('connection refused to 10.0.0.5')));
		const response = await bare.app.inject({ method: 'POST', url: '/things/1' });

		expect(response.statusCode).toBe(500);
		expect(response.body).not.toContain('10.0.0.5');
		expect(bare.logs()).toContainEqual({
			level: levels.error,
			msg: 'request failed',
			err: 'connection refused to 10.0.0.5',
		});
	});

	it.each([
		['as an error, when it says nothing more', {}, levels.error, 'request failed'],
		['as info, when nothing is wrong', { isFault: false }, levels.info, 'request rejected'],
	])('records an ApiError with a 5xx status %s', async (_, options, level, logged) => {
		await using bare = await bareApp(throwing(new ApiError('unavailable', 'Busy.', options)));
		await bare.app.inject({ method: 'POST', url: '/things/1' });

		expect(bare.logs()).toContainEqual({ level, msg: logged, err: 'Busy.' });
	});

	it('records a client that hangs up mid-request as a rejection, not a failure', async () => {
		await using bare = await bareApp();
		const messages = () => bare.logs().map(({ msg }) => msg);
		const socket = connect(await listen(bare.app), '127.0.0.1');
		socket.write(
			'POST /things/1 HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"count":',
		);
		await vi.waitFor(() => {
			expect(messages()).toContain('incoming request');
		});
		socket.destroy();
		await vi.waitFor(() => {
			expect(bare.logs()).toContainEqual({
				level: levels.info,
				msg: 'request rejected',
				err: 'aborted',
			});
		});

		expect(messages()).not.toContain('request failed');
	});

	it("records a connection it rejects as info, without the request's bytes", async () => {
		await using bare = await bareApp();
		await sendRaw(
			'GET / HTTP/1.1\r\nHost: x\r\nCookie: session=SECRET\r\nNot a header\r\n\r\n',
			await listen(bare.app),
		);

		expect(bare.logs()).toContainEqual({
			level: levels.info,
			msg: 'connection rejected',
			err: 'Parse Error: Invalid header token',
		});
		expect(bare.logText()).toContain('"stack":"Error: Parse Error: Invalid header token');
		expect(bare.logText()).toContain('HPE_INVALID_HEADER_TOKEN');
		expect(bare.logText()).not.toContain('rawPacket');
	});
});

describe('closing', () => {
	it('answers a request on a connection that is already open as usual, then closes the connection', async () => {
		const steps = new EventTarget();
		const finished = once(steps, 'finish');
		// Closed by the test, since closing is what it tests.
		const bare = await bareApp(async (request) => {
			await finished;
			return { url: request.url };
		});
		bare.app.addHook('preClose', (done) => {
			steps.dispatchEvent(new Event('closing'));
			done();
		});
		const { server } = bare.app;

		// The first request keeps the connection busy, so closing leaves it open for the second.
		const socket = connect(await listen(bare.app), '127.0.0.1');
		const received = readAll(socket);
		let closed: Promise<undefined> | undefined;
		try {
			const firstArrived = once(server, 'request');
			socket.write(emptyPost('/things/1'));
			await firstArrived;
			const closingStarted = once(steps, 'closing');
			closed = bare.app.close();
			await closingStarted;
			const secondArrived = once(server, 'request');
			socket.write(emptyPost('/things/2'));
			await secondArrived;
		} finally {
			// The handlers answer only now, so that the app can close however the steps above end.
			steps.dispatchEvent(new Event('finish'));
			await (closed ?? bare.app.close());
		}
		const replies = await received;
		const [first = '', second = ''] = replies.split(/(?=HTTP\/1\.1 )/v, 2);

		expect(first).toContain('{"url":"/things/1"}');
		expect(second).toMatch(/^HTTP\/1\.1 200 /v);
		expect(second).toMatch(/^connection: close\r$/imv);
		expect(second).toContain('{"url":"/things/2"}');
	});
});
