// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { createError } from '@fastify/error';
import { errorCodes, type FastifySchemaValidationError } from 'fastify';
import { describe, expect, it } from 'vitest';

import { ApiError, errorBody, toErrorResponse, type ErrorCode } from './errors.ts';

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

describe('ApiError', () => {
	it('carries its code, message and cause', () => {
		const cause = new Error('underlying');
		const error = new ApiError('conflict', 'Already exists.', { cause });
		expect(error).toBeInstanceOf(Error);
		expect(error.name).toBe('ApiError');
		expect(error.code).toBe('conflict');
		expect(error.message).toBe('Already exists.');
		expect(error.cause).toBe(cause);
	});
});

describe('toErrorResponse', () => {
	const StatuslessError = createError('FST_TEST', 'No status.', 0);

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
	])('answers an ApiError with code %s with status %i', (code, status) => {
		expect(toErrorResponse(new ApiError(code, 'Explained.'))).toEqual({
			status,
			body: errorBody(code, 'Explained.'),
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
	])('answers a schema failure on %s with an invalid_request naming it', (_, failure, detail) => {
		expect(toErrorResponse(failing(failure))).toEqual({
			status: 400,
			body: errorBody('invalid_request', 'The request does not match its schema.', [detail]),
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

	it.each([
		['a body that is not valid JSON', new errorCodes.FST_ERR_CTP_INVALID_JSON_BODY(), 400],
		['a body that is too large', new errorCodes.FST_ERR_CTP_BODY_TOO_LARGE(), 413],
		[
			'a body in a format it cannot parse',
			new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE('application/xml'),
			415,
		],
	])("keeps the status of Fastify's rejection of %s", (_, error, status) => {
		expect(toErrorResponse(error)).toEqual({
			status,
			body: errorBody('invalid_request', error.message),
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
	])('codes a rejection with status %i as %s', (status, code) => {
		const Rejection = createError('FST_PLUGIN', 'Rejected.', status);
		expect(toErrorResponse(new Rejection())).toEqual({
			status,
			body: errorBody(code, 'Rejected.'),
		});
	});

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
		['a Fastify error with no status', new StatuslessError()],
		['something that is not an error', 'a string'],
	])('answers %s with a generic 500', (_, error) => {
		expect(toErrorResponse(error)).toEqual({
			status: 500,
			body: errorBody('internal', 'Something went wrong.'),
		});
	});
});
