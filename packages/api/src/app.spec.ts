// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Contract tests: the committed openapi.json must match the routes, and real responses must match the committed openapi.json.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Writable } from 'node:stream';

import { Ajv2020 } from 'ajv/dist/2020.js';
import { afterAll, describe, expect, it } from 'vitest';

import { buildApp } from './app.ts';

const document: unknown = JSON.parse(
	await readFile(path.resolve(import.meta.dirname, '..', 'openapi.json'), 'utf8'),
);

const ajv = new Ajv2020({ strict: false });
ajv.addSchema(document as object, 'openapi');

function pointer(...segments: string[]): string {
	return segments.map((segment) => segment.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');
}

/** Checks a body against the committed document's schema at `segments`. */
function isValidAgainst(body: unknown, ...segments: string[]): boolean {
	const validate = ajv.compile({ $ref: `openapi#/${pointer(...segments)}` });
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

const app = await buildApp();
await app.ready();

afterAll(async () => {
	await app.close();
});

describe('openapi.json', () => {
	it('is what the routes generate (run `pnpm gen:openapi` if not)', () => {
		expect(app.swagger()).toEqual(document);
	});
});

describe('GET /health', () => {
	it('answers while the API is up', async () => {
		const response = await app.inject({ method: 'GET', url: '/health' });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ status: 'ok' });
	});

	it('is not part of the contract', () => {
		expect(Object.keys((document as { paths: object }).paths)).not.toContain('/health');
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

	it('rejects a cursor, since it never issues one', async () => {
		const response = await app.inject({ method: 'GET', url: '/v1/methods?cursor=abc' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: { code: 'invalid_request', message: 'No such cursor.' },
		});
		expect(isValidAgainst(response.json(), ...methodsResponse('4XX'))).toBe(true);
	});
});

describe('an unknown route', () => {
	it('is a not_found in the common error body', async () => {
		const response = await app.inject({ method: 'GET', url: '/v1/nope' });
		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({
			error: { code: 'not_found', message: 'No route for GET /v1/nope.' },
		});
		expect(isValidAgainst(response.json(), 'components', 'schemas', 'ErrorBody')).toBe(true);
	});
});

describe('an unexpected error', () => {
	it('is a generic internal error, logged in full', async () => {
		const logged: string[] = [];
		const stream = new Writable({
			write: (chunk: Buffer, _encoding, done) => {
				logged.push(chunk.toString());
				done();
			},
		});
		const failing = await buildApp({ logger: { level: 'error', stream } });
		failing.get('/v1/boom', () => {
			throw new Error('connection refused to 10.0.0.5');
		});

		const response = await failing.inject({ method: 'GET', url: '/v1/boom' });
		await failing.close();

		expect(response.statusCode).toBe(500);
		expect(response.json()).toEqual({
			error: { code: 'internal', message: 'Something went wrong.' },
		});
		expect(response.body).not.toContain('10.0.0.5');
		expect(logged.join('')).toContain('connection refused to 10.0.0.5');
	});
});
