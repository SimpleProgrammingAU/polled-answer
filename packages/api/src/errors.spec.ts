// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { errorBody, HttpError, toErrorResponse } from './errors.ts';

describe('errorBody', () => {
	it('nests code and message under error', () => {
		expect(errorBody('not_found', 'No such thing.')).toEqual({
			error: { code: 'not_found', message: 'No such thing.' },
		});
	});

	it('adds details when given them', () => {
		expect(
			errorBody('invalid_request', 'Bad.', [
				{ path: '/body/name', message: 'must be string' },
			]),
		).toEqual({
			error: {
				code: 'invalid_request',
				message: 'Bad.',
				details: [{ path: '/body/name', message: 'must be string' }],
			},
		});
	});
});

describe('HttpError', () => {
	it('carries its status, code, message and cause', () => {
		const cause = new Error('underlying');
		const error = new HttpError(409, 'conflict', 'Already exists.', { cause });
		expect(error).toBeInstanceOf(Error);
		expect(error.name).toBe('HttpError');
		expect(error.status).toBe(409);
		expect(error.code).toBe('conflict');
		expect(error.message).toBe('Already exists.');
		expect(error.cause).toBe(cause);
	});
});

describe('toErrorResponse', () => {
	it('answers an HttpError with its own status, code and message', () => {
		expect(toErrorResponse(new HttpError(409, 'conflict', 'Already exists.'))).toEqual({
			status: 409,
			body: errorBody('conflict', 'Already exists.'),
		});
	});

	it('lists each schema failure, naming a missing or unexpected property', () => {
		const failure = Object.assign(new Error('querystring/limit must be >= 1'), {
			statusCode: 400,
			validationContext: 'body',
			validation: [
				{
					keyword: 'minimum',
					instancePath: '/votes/0',
					schemaPath: '#/minimum',
					params: { limit: 1 },
					message: 'must be >= 1',
				},
				{
					keyword: 'required',
					instancePath: '/votes/1',
					schemaPath: '#/required',
					params: { missingProperty: 'option' },
					message: "must have required property 'option'",
				},
				{
					keyword: 'additionalProperties',
					instancePath: '',
					schemaPath: '#/additionalProperties',
					params: { additionalProperty: 'extra' },
				},
			],
		});
		expect(toErrorResponse(failure)).toEqual({
			status: 400,
			body: errorBody('invalid_request', 'The request does not match its schema.', [
				{ path: '/body/votes/0', message: 'must be >= 1' },
				{ path: '/body/votes/1/option', message: "must have required property 'option'" },
				{ path: '/body/extra', message: 'is invalid' },
			]),
		});
	});

	it('names the request when a failure has no context', () => {
		const failure = Object.assign(new Error('invalid'), {
			validation: [{ keyword: 'type', instancePath: '', schemaPath: '#/type', params: {} }],
		});
		expect(toErrorResponse(failure).body.error.details).toEqual([
			{ path: '/request', message: 'is invalid' },
		]);
	});

	it("keeps the status of Fastify's other rejections of malformed requests", () => {
		const unsupported = Object.assign(new Error('Unsupported Media Type: text/plain'), {
			statusCode: 415,
		});
		expect(toErrorResponse(unsupported)).toEqual({
			status: 415,
			body: errorBody('invalid_request', 'Unsupported Media Type: text/plain'),
		});
	});

	it.each([
		['an unexpected error', new Error('connection refused to 10.0.0.5')],
		[
			'an error with a server status',
			Object.assign(new Error('upstream'), { statusCode: 503 }),
		],
		[
			'an error with a non-numeric status',
			Object.assign(new Error('odd'), { statusCode: '400' }),
		],
		['something that is not an error', 'a string'],
	])('answers %s with a generic 500', (_, error) => {
		expect(toErrorResponse(error)).toEqual({
			status: 500,
			body: errorBody('internal', 'Something went wrong.'),
		});
	});
});
