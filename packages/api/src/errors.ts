// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The API's error body, and how anything thrown while handling a request becomes one (docs/api-conventions.md, "Errors"). The body has the same shape as SPAU's APIs' so spau-api-polls can pass it straight through, but the code is Polled Answer's own (ADR 0007).

import { FastifyError } from '@fastify/error';
import type { FastifySchemaValidationError } from 'fastify';
import { Type, type Static } from 'typebox';

import { escapeToken } from './json-pointer.ts';

/** The error codes the API sends. Clients treat any other code by its HTTP status. */
export const ErrorCode = Type.Enum([
	'invalid_request',
	'unauthenticated',
	'forbidden',
	'not_found',
	'conflict',
	'idempotency_key_reused',
	'rate_limited',
	'internal',
]);

/** A value {@link ErrorCode} accepts. */
export type ErrorCode = Static<typeof ErrorCode>;

/** The status each code is sent with, as docs/api-conventions.md tabulates them. */
const statuses: Readonly<Record<ErrorCode, number>> = {
	invalid_request: 400,
	unauthenticated: 401,
	forbidden: 403,
	not_found: 404,
	conflict: 409,
	idempotency_key_reused: 422,
	rate_limited: 429,
	internal: 500,
};

// Response schemas leave their objects open, so a field added later doesn't fail a client that validates against an older document.

/** One place where a request failed its schema, in the `details` of an `invalid_request`. */
export const ErrorDetail = Type.Object({
	/** A JSON Pointer to the part of the request that failed. */
	path: Type.String({
		description:
			'A JSON Pointer into the request, starting with the part that failed: `body`, `querystring`, `params` or `headers`.',
	}),
	/** What was wrong there, for a person to read. */
	message: Type.String({ description: 'What was wrong there, for a person to read.' }),
});

/** A value {@link ErrorDetail} accepts. */
export type ErrorDetail = Static<typeof ErrorDetail>;

const ErrorContent = Type.Object(
	{
		/** Which error it is, for the client to branch on: one of {@link ErrorCode}'s, for now. */
		code: Type.String({
			description:
				"Stable and machine-readable, in snake_case. Clients branch on this, never on `message`, and treat a code they don't know by its HTTP status.",
			examples: ErrorCode.enum,
		}),
		/** What went wrong, for a person to read. */
		message: Type.String({ description: 'For a person to read. Free to change.' }),
		/** Where the request failed its schema, on an `invalid_request`. */
		details: Type.Optional(
			Type.Array(ErrorDetail, {
				description:
					'Where the request failed its schema. Only on `invalid_request`, and for now only the first failure found.',
			}),
		),
	},
	{ description: 'What went wrong.' },
);

/** The body of every error response: `{ "error": { "code", "message", "details"? } }`. */
export const ErrorBody = Type.Object(
	{
		/** The error itself. */
		error: ErrorContent,
	},
	{ $id: 'ErrorBody', description: 'The body of every error response.' },
);

/** A value {@link ErrorBody} accepts. */
export type ErrorBody = Static<typeof ErrorBody>;

/**
An error response, described beside its schema rather than beside the `$ref`, where nothing may sit (ADR 0009).
@param description - What the response means, for the OpenAPI document.
@returns The response, whose body is the shared {@link ErrorBody}.
*/
function errorResponse(description: string) {
	return {
		/** What the response means. */
		description,
		/** The response's body, by media type. */
		content: {
			/** The error body, as JSON. */
			'application/json': {
				/** A reference to the shared {@link ErrorBody} schema. */
				schema: Type.Ref('ErrorBody'),
			},
		},
	};
}

/** The error responses every route can give. `buildApp` adds them to each route's schema. */
export const errorResponses = {
	/** For a request the API rejects. */
	'4xx': errorResponse('The request was rejected.'),
	/** For a failure in the API itself. */
	'5xx': errorResponse('Something went wrong in the API.'),
};

/**
A failure to report to the client, such as an unknown cursor.

Its code decides its status, so the two always agree with the conventions. Anything thrown that isn't an `ApiError` is a bug, and the client only learns that something went wrong.
@example
```ts no-run
throw new ApiError('invalid_request', 'No such cursor.');
```
*/
export class ApiError extends Error {
	/** Always `ApiError`, so that logs name the class. */
	override readonly name = 'ApiError';
	/** The `error.code` the client receives, which also sets the HTTP status. */
	readonly code: ErrorCode;

	/**
	Creates the error, for a route handler to throw.
	@param code - The `error.code`, which also sets the HTTP status.
	@param message - The `error.message`. The client reads it, so it names nothing internal.
	@param options - A `cause`, for the logs.
	*/
	constructor(code: ErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.code = code;
	}
}

/**
Builds an error body.
@param code - What went wrong, for the client to branch on.
@param message - What went wrong, for a person to read.
@param details - Where the request failed its schema, for an `invalid_request`.
@returns The body, ready to send.
@example
```ts
errorBody('not_found', 'No such poll.'); // { error: { code: 'not_found', message: 'No such poll.' } }
```
*/
export function errorBody(
	code: ErrorCode,
	message: string,
	details?: readonly ErrorDetail[],
): ErrorBody {
	return {
		error: details === undefined ? { code, message } : { code, message, details: [...details] },
	};
}

/** What Fastify throws when a request fails its schema. */
interface ValidationFailure {
	readonly validation: readonly FastifySchemaValidationError[];
	readonly validationContext?: string;
}

function isValidationFailure(error: unknown): error is ValidationFailure {
	return Error.isError(error) && 'validation' in error && Array.isArray(error.validation);
}

function detail(context: string | undefined, failure: FastifySchemaValidationError): ErrorDetail {
	// Ajv reports a missing or unexpected property against the object holding it, so name the property too. Ajv has already escaped instancePath.
	const property = failure.params.missingProperty ?? failure.params.additionalProperty;
	const pointer =
		typeof property === 'string'
			? `${failure.instancePath}/${escapeToken(property)}`
			: failure.instancePath;
	return { path: `/${context ?? 'request'}${pointer}`, message: failure.message ?? 'is invalid' };
}

/**
Whether an error is Fastify's own rejection of a request, such as a body that isn't valid JSON, or a plugin's built the same way. Fastify builds its errors without calling Error, so Error.isError is false for them. Only these errors are trusted to carry a status and a message fit for the client.
@param error - Whatever was thrown.
@returns Whether it's such a rejection, with a 4xx status.
*/
function isFastifyRejection(error: unknown): error is FastifyError & { statusCode: number } {
	return (
		error instanceof FastifyError &&
		error.statusCode !== undefined &&
		error.statusCode >= 400 &&
		error.statusCode < 500
	);
}

/**
Picks the code for a rejection's status: the code sent with that status, or `invalid_request` for a status without one. Never `idempotency_key_reused`, which is for a reused key alone.
@param status - The rejection's HTTP status.
@returns The code to send with it.
*/
function codeFor(status: number): ErrorCode {
	const code = ErrorCode.enum.find(
		(candidate) => statuses[candidate] === status && candidate !== 'idempotency_key_reused',
	);
	return code ?? 'invalid_request';
}

/** A response for a thrown error. */
export interface ErrorResponse {
	/** The HTTP status to answer with. */
	readonly status: number;
	/** The error body to send. */
	readonly body: ErrorBody;
}

/**
Turns anything thrown while handling a request into a response.

- An {@link ApiError} is answered with its code's status, its code and its message.
- A request that fails its schema is a 400 `invalid_request`, with `details`.
- Fastify's own 4xx rejections, such as a body that isn't valid JSON, keep their status, with the code for it.
- Anything else is a 500 `internal`, with a generic message, because its own message may name internals. The caller logs it.
@param error - Whatever was thrown.
@returns The status and body to answer with.
@example
```ts
const { status } = toErrorResponse(new ApiError('not_found', 'No such poll.')); // 404
```
*/
export function toErrorResponse(error: unknown): ErrorResponse {
	if (error instanceof ApiError) {
		return { status: statuses[error.code], body: errorBody(error.code, error.message) };
	}
	if (isValidationFailure(error)) {
		return {
			status: 400,
			body: errorBody(
				'invalid_request',
				'The request does not match its schema.',
				error.validation.map((failure) => detail(error.validationContext, failure)),
			),
		};
	}
	return isFastifyRejection(error)
		? { status: error.statusCode, body: errorBody(codeFor(error.statusCode), error.message) }
		: { status: 500, body: errorBody('internal', 'Something went wrong.') };
}
