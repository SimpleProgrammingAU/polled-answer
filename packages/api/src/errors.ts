// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The one error body the API returns, and the one place a thrown error becomes a response
// (docs/api-conventions.md). The names follow SPAU's api-kit, whose body this matches.

import type { FastifySchemaValidationError } from 'fastify';
import { Type, type Static } from 'typebox';

/** The codes the API answers with, as listed in docs/api-conventions.md. */
export type ErrorCode =
	| 'invalid_request'
	| 'unauthenticated'
	| 'forbidden'
	| 'not_found'
	| 'conflict'
	| 'idempotency_key_reused'
	| 'rate_limited'
	| 'internal';

const ErrorDetail = Type.Object(
	{
		path: Type.String({
			description:
				'A JSON Pointer into the request, starting with the part that failed: `body`, `querystring`, `params` or `headers`.',
		}),
		message: Type.String(),
	},
	{ additionalProperties: false },
);

type ErrorDetail = Static<typeof ErrorDetail>;

const ErrorContent = Type.Object(
	{
		code: Type.String({
			description:
				'Stable and machine-readable, in snake_case. Clients branch on this, never on `message`.',
		}),
		message: Type.String({ description: 'For a person to read. Free to change.' }),
		details: Type.Optional(
			Type.Array(ErrorDetail, {
				description: 'Each part of the request that failed. Only on `invalid_request`.',
			}),
		),
	},
	{ additionalProperties: false },
);

/** The body of every error response: `{ "error": { "code", "message", "details"? } }`. */
export const ErrorBody = Type.Object(
	{ error: ErrorContent },
	{ $id: 'ErrorBody', additionalProperties: false },
);

export type ErrorBody = Static<typeof ErrorBody>;

/** The error responses every route can give, for its `response` schema. */
export const errorResponses = {
	'4xx': Type.Ref('ErrorBody', { description: 'The request was rejected.' }),
	'5xx': Type.Ref('ErrorBody', { description: 'Something went wrong in the API.' }),
};

/**
An error that already knows how it should reach the client.

Throw one from anywhere in a request and {@link toErrorResponse} turns it into the status and body
given here. Anything else that is thrown is a bug, and becomes a generic 500.
*/
export class HttpError extends Error {
	override readonly name: string = 'HttpError';
	/** The HTTP status to answer with. */
	readonly status: number;
	/** The `error.code` clients branch on. */
	readonly code: ErrorCode;

	/**
	@param status - The HTTP status to answer with.
	@param code - The `error.code` clients branch on.
	@param message - The `error.message`. Sent to the client, so it must not leak internals.
	@param options - Standard error options, for a `cause`.
	*/
	constructor(status: number, code: ErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.status = status;
		this.code = code;
	}
}

/**
Builds the common error body.
@param code - The `error.code`.
@param message - The `error.message`.
@param details - The `error.details`, for an `invalid_request` only.
@returns The body.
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
	// A missing or unexpected property is reported against the object holding it, so name it.
	const property = failure.params.missingProperty ?? failure.params.additionalProperty;
	const pointer =
		typeof property === 'string' ? `${failure.instancePath}/${property}` : failure.instancePath;
	return { path: `/${context ?? 'request'}${pointer}`, message: failure.message ?? 'is invalid' };
}

/** A response for a thrown error. */
export interface ErrorResponse {
	readonly status: number;
	readonly body: ErrorBody;
}

/** Fastify's own rejection of a malformed request, such as a body that isn't JSON. */
function clientError(error: unknown): ErrorResponse | undefined {
	if (!Error.isError(error) || !('statusCode' in error) || typeof error.statusCode !== 'number') {
		return undefined;
	}
	return error.statusCode >= 400 && error.statusCode < 500
		? { status: error.statusCode, body: errorBody('invalid_request', error.message) }
		: undefined;
}

/**
Turns anything thrown during a request into a response.

An {@link HttpError} keeps its status, code and message. A request that fails its schema is an
`invalid_request` listing each failure, and Fastify's other rejections of malformed requests keep
their status. Anything else is a generic 500, because its message may name internals; the caller
logs it in full.
@param error - Whatever was thrown.
@returns The status and body to answer with.
*/
export function toErrorResponse(error: unknown): ErrorResponse {
	if (error instanceof HttpError) {
		return { status: error.status, body: errorBody(error.code, error.message) };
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
	return (
		clientError(error) ?? { status: 500, body: errorBody('internal', 'Something went wrong.') }
	);
}
