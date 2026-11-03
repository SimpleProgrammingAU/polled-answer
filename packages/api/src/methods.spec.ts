// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// GET /v1/methods, through the API as buildApp builds it. testApp checks every response against openapi.json.

import { describe, expect, it } from 'vitest';

import { testApp } from './test-app.ts';

describe('GET /v1/methods', () => {
	it('answers with an empty last page', async () => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url: '/v1/methods?limit=10' });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ items: [], nextCursor: null });
	});

	it.each([
		['/v1/methods?limit=0', '/querystring/limit', 'must be >= 1'],
		['/v1/methods?limit=101', '/querystring/limit', 'must be <= 100'],
		['/v1/methods?limit=ten', '/querystring/limit', 'must be integer'],
		['/v1/methods?page=2', '/querystring/page', 'must NOT have additional properties'],
		['/v1/methods?a%2Fb=1', '/querystring/a~1b', 'must NOT have additional properties'],
		['/v1/methods?a~b=1', '/querystring/a~0b', 'must NOT have additional properties'],
	])('rejects %s, naming what failed', async (url, failedPath, message) => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: {
				code: 'invalid_request',
				message: 'The request does not match its schema.',
				details: [{ path: failedPath, message }],
			},
		});
	});

	it('names only the first failure', async () => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url: '/v1/methods?limit=0&page=2' });
		expect(response.statusCode).toBe(400);
		expect(response.json<{ error: { details: unknown[] } }>().error.details).toHaveLength(1);
	});

	it('rejects a cursor, since it never issues one', async () => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url: '/v1/methods?cursor=abc' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: { code: 'invalid_request', message: 'No such cursor.' },
		});
	});
});
