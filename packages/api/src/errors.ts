// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The API's error body, and every way the API answers an error in it (docs/api-conventions.md, "Errors"): thrown while handling a request, rejected by Fastify before routing, a route that doesn't exist, and a request too malformed to parse. Node answers a few requests itself, without the body, such as one with no Host header. The body has the same shape as SPAU's APIs' so spau-api-polls can pass it straight through, but the code is Polled Answer's own (ADR 0007).

import type { ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

import { FastifyError } from '@fastify/error';
import type {
	ConnectionError,
	FastifyBaseLogger,
	FastifyInstance,
	FastifyReply,
	FastifyRequest,
	FastifySchemaValidationError,
	FastifyServerOptions,
} from 'fastify';
import fastifyPlugin from 'fastify-plugin';
import { Type, type Static } from 'typebox';

import { escapeToken } from './json-pointer.ts';

/**
The error codes the API sends. Clients treat any other code by its HTTP status or, inside a 200, as a failure of the one thing it's given for.
@since 0.1.0
*/
export const ErrorCode = Type.Enum([
	'invalid_request',
	'unauthenticated',
	'forbidden',
	'not_found',
	'conflict',
	'idempotency_key_reused',
	'rate_limited',
	'internal',
	'unavailable',
]);

/**
A value {@link ErrorCode} accepts.
@since 0.1.0
*/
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
	unavailable: 503,
};

// Response schemas leave their objects open, so a field added later doesn't fail a client that validates against an older document.

/**
One place where a request failed its schema, in the `details` of an `invalid_request`.
@since 0.1.0
*/
export const ErrorDetail = Type.Object({
	/** A JSON Pointer to the part of the request that failed. */
	path: Type.String({
		description:
			'A JSON Pointer into the request, starting with the part that failed: `body`, `querystring`, `params` or `headers`.',
	}),
	/** What was wrong there, for a person to read. */
	message: Type.String({ description: 'What was wrong there, for a person to read.' }),
});

/**
A value {@link ErrorDetail} accepts.
@since 0.1.0
*/
export type ErrorDetail = Static<typeof ErrorDetail>;

/**
The most `details` an error body holds. A route that finds more sends the first this many, so that a small request can't get a very large answer.
@since 0.2.0
*/
export const maxDetails = 20;

// What `details` holds, up to its limit.
const detailsDescription = `Where the request is wrong. Only on \`invalid_request\`: the first place it fails its schema, or each mistake a route finds in it, such as every rule a ballot breaks, up to ${String(maxDetails)}.`;

const ErrorContent = Type.Object(
	{
		/** Which error it is, for the client to branch on: one of {@link ErrorCode}'s, for now. */
		code: Type.String({
			description:
				"Stable and machine-readable, in snake_case. Clients branch on this, never on `message`, and treat a code they don't know by its HTTP status or, inside a 200, as a failure of the one thing it's given for.",
			examples: ErrorCode.enum,
		}),
		/** What went wrong, for a person to read. */
		message: Type.String({ description: 'For a person to read. Free to change.' }),
		/** Where the request is wrong, on an `invalid_request`. */
		details: Type.Optional(
			Type.Array(ErrorDetail, {
				maxItems: maxDetails,
				description: detailsDescription,
			}),
		),
	},
	{ description: 'What went wrong.' },
);

/**
The body of every error response: `{ "error": { "code", "message", "details"? } }`.
@since 0.1.0
*/
export const ErrorBody = Type.Object(
	{
		/** The error itself. */
		error: ErrorContent,
	},
	{ $id: 'ErrorBody', description: 'The body of every error response.' },
);

/**
A value {@link ErrorBody} accepts.
@since 0.1.0
*/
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

// The error responses every route can give, which errorHandlers adds to each route's schema.
const errorResponses = {
	/** For a request the API rejects. */
	'4xx': errorResponse(
		'The request was rejected. On a 429, `Retry-After` says in how many seconds to try again.',
	),
	/** For a failure in the API itself. */
	'5xx': errorResponse(
		'Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again.',
	),
};

// Whether a status says that the API failed, rather than that the client did.
function isFailure(status: number): boolean {
	return status >= 500;
}

/**
What an {@link ApiError} takes besides its code and message.
@since 0.2.0
*/
export interface ApiErrorOptions extends ErrorOptions {
	/** Where the request is wrong, for an `invalid_request`. The client gets them, but the logs never do, since they can quote what the request holds. */
	readonly details?: readonly ErrorDetail[];
	/** In how many seconds to try again, a whole number, for a `rate_limited` or an `unavailable`. The client gets it as `Retry-After`. */
	readonly retryAfter?: number;
	/** Whether something is wrong with the API, so that the log records the error as one. By default, it is when the code's status is 500 or more, which an API that's only busy also answers with. */
	readonly isFault?: boolean;
}

/**
A failure to report to the client, such as an unknown cursor.

Thrown, its code decides its status, so the two always agree with the conventions. Anything thrown that isn't an `ApiError` is a bug, and the client only learns that something went wrong. Its message is logged, so it never quotes the request: what was wrong with it goes in `details`, which aren't. A route that answers for several things at once sends one for each that failed inside a 200 instead, with {@link errorContentOf}, which sets no status and logs nothing.
@example
```ts no-run
throw new ApiError('invalid_request', 'No such cursor.');
```
@since 0.1.0
*/
export class ApiError extends Error {
	// Private, since the logs write an error's own fields, and these can quote the request.
	readonly #details: readonly ErrorDetail[] | undefined;
	/** Always `ApiError`, so that logs name the class. */
	override readonly name = 'ApiError';
	/** The `error.code` the client receives, which also sets the HTTP status when the error is thrown. */
	readonly code: ErrorCode;
	/**
	In how many seconds the client should try again, if it should.
	@since 0.2.0
	*/
	readonly retryAfter: number | undefined;
	/**
	Whether something is wrong with the API, so that the log records the error as one.
	@since 0.2.0
	*/
	readonly isFault: boolean;

	/**
	Creates the error, for a route handler to throw.
	@param code - The `error.code`, which also sets the HTTP status when the error is thrown.
	@param message - The `error.message`. The client reads it, and the logs record it, so it names nothing internal and quotes nothing from the request.
	@param options - A `cause`, for the logs, the `details` of an `invalid_request`, for the client alone, when to try again, and whether something is wrong with the API.
	*/
	constructor(code: ErrorCode, message: string, options?: ApiErrorOptions) {
		super(message, options);
		this.code = code;
		this.#details = options?.details;
		this.retryAfter = options?.retryAfter;
		this.isFault = options?.isFault ?? isFailure(statuses[code]);
	}

	/**
	Where the request is wrong, for the client, as `error.details`. A getter, so that the logs, which write an error's own fields, leave them out.
	@returns The details, or nothing when the error has none.
	@since 0.2.0
	*/
	get details(): readonly ErrorDetail[] | undefined {
		return this.#details;
	}
}

/**
Builds an error body.
@param code - What went wrong, for the client to branch on.
@param message - What went wrong, for a person to read.
@param details - Where the request failed its schema, for an `invalid_request`.
@returns The body, ready to send.
*/
function errorBody(code: ErrorCode, message: string, details?: readonly ErrorDetail[]): ErrorBody {
	return {
		error:
			details === undefined
				? { code, message }
				: { code, message, details: details.slice(0, maxDetails) },
	};
}

/**
What an {@link ApiError} tells the client, as an {@link ErrorBody} holds it, for a route that answers for several things at once, where one can fail and the rest not.
@param error - The error, as a route that answers for that one thing would throw it.
@returns The `error` that the route would be answered with, with at most {@link maxDetails} details.
@example
```ts
const { code } = errorContentOf(new ApiError('invalid_request', 'A ballot is invalid.')); // 'invalid_request'
```
@since 0.2.0
*/
export function errorContentOf({ code, message, details }: ApiError): ErrorBody['error'] {
	return errorBody(code, message, details).error;
}

/** What Fastify throws when a request fails its schema. */
interface ValidationFailure {
	readonly validation: readonly FastifySchemaValidationError[];
	readonly validationContext?: string;
}

function isValidationFailure(error: unknown): error is ValidationFailure {
	return Error.isError(error) && 'validation' in error && Array.isArray(error.validation);
}

/**
Leaves out what Ajv reports beside the one failure a person needs. Where a schema lets a value be one of several things, as `anyOf` and `oneOf` do, Ajv reports each alternative's failure before the union's own, and they contradict each other, so the value fails once, where it stands. Where a schema limits an object's member names, as `propertyNames` does, Ajv reports what's wrong with the name, then that a name is wrong, which adds nothing.
@param failures - What Ajv reported, in its order.
@returns The failures, without those inside a union that failed, or of `propertyNames` itself.
*/
function withoutRepeats(
	failures: readonly FastifySchemaValidationError[],
): readonly FastifySchemaValidationError[] {
	const unions = failures
		.filter(({ keyword }) => keyword === 'anyOf' || keyword === 'oneOf')
		.map(({ schemaPath }) => `${schemaPath}/`);
	return failures.filter(
		({ keyword, schemaPath }) =>
			keyword !== 'propertyNames' && unions.every((union) => !schemaPath.startsWith(union)),
	);
}

// Where in a schema a failure of one of an object's member names is, rather than of a value.
const inPropertyNames = /\/propertyNames\/[^\/]+$/v;

/**
What was wrong where a request failed its schema, for a person to read. Ajv reports a member's name that a schema refuses at the object holding it, in the words it uses for a value, so this says that it's a name.
@param failure - What Ajv reported.
@returns Ajv's message, such as `must be >= 1`, or `has a member whose name must NOT have more than 100 characters`.
*/
function messageOf({ message = 'is invalid', schemaPath }: FastifySchemaValidationError): string {
	return inPropertyNames.test(schemaPath) ? `has a member whose name ${message}` : message;
}

function detail(context: string | undefined, failure: FastifySchemaValidationError): ErrorDetail {
	// Ajv reports a missing or unexpected property against the object holding it, so name the property too. Ajv has already escaped instancePath.
	const property = failure.params.missingProperty ?? failure.params.additionalProperty;
	const pointer =
		typeof property === 'string'
			? `${failure.instancePath}/${escapeToken(property)}`
			: failure.instancePath;
	return { path: `/${context ?? 'request'}${pointer}`, message: messageOf(failure) };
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

const schemaFailureMessage = 'The request does not match its schema.';

/** A response for a thrown error. */
interface ErrorResponse {
	/** The HTTP status to answer with. */
	readonly status: number;
	/** The error body to send. */
	readonly body: ErrorBody;
	/** The `Retry-After` to send, in seconds, if any. */
	readonly retryAfter?: number | undefined;
	/** Whether something is wrong with the API, for the log. By default, it is when the status is 500 or more. */
	readonly isFault?: boolean;
}

/**
Builds a response with the status the table gives its code.
@param code - What went wrong, for the client to branch on.
@param message - What went wrong, for a person to read.
@param details - Where the request failed its schema, for an `invalid_request`.
@returns The response.
*/
function withCode(
	code: ErrorCode,
	message: string,
	details?: readonly ErrorDetail[],
): ErrorResponse {
	return { status: statuses[code], body: errorBody(code, message, details) };
}

/**
Builds a response for a rejection that brings its own status, from Node, Fastify or a plugin, with the code the table gives that status.
@param status - The rejection's HTTP status.
@param message - What went wrong, for a person to read.
@returns The response.
*/
function withStatus(status: number, message: string): ErrorResponse {
	return { status, body: errorBody(codeFor(status), message) };
}

/**
Turns anything thrown while handling a request into a response.

- An {@link ApiError} is answered with its code's status, its code and its message, and its `Retry-After`, if it has one.
- A request that fails its schema is an `invalid_request`, with `details`, where a value that could be one of several things fails once.
- Fastify's own 4xx rejections, such as a body that isn't valid JSON, keep their status, with the code for it.
- Anything else is a 500 `internal`, with a generic message, because its own message may name internals. The caller logs it.
@param error - Whatever was thrown.
@returns The status and body to answer with.
*/
function toErrorResponse(error: unknown): ErrorResponse {
	if (error instanceof ApiError) {
		const { code, message, details, retryAfter, isFault } = error;
		return { ...withCode(code, message, details), retryAfter, isFault };
	}
	if (isValidationFailure(error)) {
		return withCode(
			'invalid_request',
			schemaFailureMessage,
			withoutRepeats(error.validation).map((failure) =>
				detail(error.validationContext, failure),
			),
		);
	}
	return isFastifyRejection(error)
		? withStatus(error.statusCode, error.message)
		: withCode('internal', 'Something went wrong.');
}

/** What the log records of an error the API answered. */
type LogFields =
	| {
			/** The error, logged in full. */
			readonly err: unknown;
	  }
	| {
			/** Why, when nothing was thrown, or the error would quote the request. */
			readonly reason: string;
			/** Where in its schemas a request failed, such as `body#/properties/ballots/type`, or `body Ballot/type` in a shared schema, which says what failed without what the request held there. */
			readonly schemaPaths?: readonly string[];
	  };

/**
What the log records of an error thrown while handling a request: the error itself, unless it's the request failing its schema. Ajv's failures name where the request failed, and its message repeats them, and a place in a request, such as a scored ballot's member, can be something the request holds, such as an option's identifier. So only the places in the schemas are recorded.
@param error - Whatever was thrown.
@returns The fields to log it with.
*/
function logFields(error: unknown): LogFields {
	return isValidationFailure(error)
		? {
				reason: schemaFailureMessage,
				schemaPaths: error.validation.map(({ schemaPath }) =>
					// Ajv starts a place in the part's own schema with `#`, and one in a shared schema with its `$id`.
					[error.validationContext ?? 'request', schemaPath].join(
						schemaPath.startsWith('#') ? '' : ' ',
					),
				),
			}
		: { err: error };
}

/**
Logs an error the API answered. One that says something is wrong with the API is logged as an error. Any other, such as a rejection of what the client sent, is only worth noting.
@param log - The request's logger, or the app's for a connection.
@param isFault - Whether something is wrong with the API.
@param subject - What was answered: a request, or a connection Fastify couldn't read one from.
@param fields - What went wrong: `err`, the error, or `reason`, when nothing was thrown or the error would quote the request, with the `schemaPaths` a request failed.
*/
function logAnswered(
	log: FastifyBaseLogger,
	isFault: boolean,
	subject: 'request' | 'connection',
	fields: LogFields,
): void {
	if (isFault) {
		log.error(fields, `${subject} failed`);
	} else {
		log.info(fields, `${subject} rejected`);
	}
}

/**
Logs an error response to a request, then sends it.
@param response - The status and body to answer with.
@param fields - What went wrong, for the log.
@param request - The request being answered.
@param reply - The reply to answer with.
*/
function answer(
	{ status, body, retryAfter, isFault = isFailure(status) }: ErrorResponse,
	fields: LogFields,
	request: FastifyRequest,
	reply: FastifyReply,
): void {
	logAnswered(request.log, isFault, 'request', fields);
	if (retryAfter !== undefined) {
		void reply.header('retry-after', retryAfter);
	}
	void reply.code(status).send(body);
}

/**
Whether an error is Node's own, from the client hanging up before all of its request arrived. The request is destroyed with it, so it's what the request errored with. Anything else the request was destroyed with, such as a failure writing its body somewhere, is the API's own.
@param error - Whatever was thrown.
@param request - The request it was thrown for.
@returns Whether the client cut the request off.
*/
function isCutOff(error: unknown, request: FastifyRequest): boolean {
	return (
		request.raw.errored === error &&
		Error.isError(error) &&
		'code' in error &&
		error.code === 'ECONNRESET'
	);
}

/**
Answers anything thrown while handling a request, or rejected by Fastify before routing.
@param error - Whatever was thrown.
@param request - The request it was thrown for.
@param reply - The reply to answer with.
*/
function sendError(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
	// Nothing failed here when the client hung up, and nobody is left to read the answer.
	const response = isCutOff(error, request)
		? withCode('invalid_request', 'The request ended before all of it arrived.')
		: toErrorResponse(error);
	answer(response, logFields(error), request, reply);
}

interface ConnectionRejection {
	readonly status: number;
	readonly reason: string;
	readonly message: string;
}

// The statuses Node itself answers these with, by the code of Node's error, and their reason phrases as RFC 9110 gives them. A Map, so that no code finds a property every object has.
const connectionRejections: ReadonlyMap<string, ConnectionRejection> = new Map([
	[
		'HPE_HEADER_OVERFLOW',
		{
			status: 431,
			reason: 'Request Header Fields Too Large',
			message: "The request's headers are too large.",
		},
	],
	[
		'HPE_CHUNK_EXTENSIONS_OVERFLOW',
		{
			status: 413,
			reason: 'Content Too Large',
			message: "The request body's chunk extensions are too large.",
		},
	],
	[
		'ERR_HTTP_REQUEST_TIMEOUT',
		{
			status: 408,
			reason: 'Request Timeout',
			message: 'The request took too long to arrive.',
		},
	],
]);

const malformed: ConnectionRejection = {
	status: 400,
	reason: 'Bad Request',
	message: 'The request is not valid HTTP.',
};

/**
Whether a response on the socket has begun, so that anything else written would land in it. Node's own handler checks the same, through the same undocumented property.
@param socket - The connection.
@returns Whether a response on it has begun.
*/
function isAnswering(socket: Socket): boolean {
	const { _httpMessage: response } = socket as Socket & {
		readonly _httpMessage?: ServerResponse | null;
	};
	return response?.headersSent === true;
}

/**
Copies Node's parse error without the bytes it couldn't parse. They hold the request's headers, credentials included, and would make a log line larger than the request.
@param error - What Node's HTTP parser rejected the request with.
@returns The same error, but for its `rawPacket`.
*/
function withoutRawPacket(error: ConnectionError): Error {
	// Copied by descriptor, since the message and stack aren't enumerable. V8's stack reads the error it belongs to, so the copy holds its value instead.
	const { rawPacket: _rawPacket, ...descriptors } = Object.getOwnPropertyDescriptors(error);
	return Object.create(Object.getPrototypeOf(error) as object, {
		...descriptors,
		stack: { value: error.stack },
	}) as Error;
}

/**
Answers a request too malformed for Fastify to parse, such as a broken header line, with the common error body. Fastify calls it with the app as `this`.
@param error - What Node's HTTP parser rejected the request with.
@param socket - The connection the request came on.
*/
function sendConnectionError(this: FastifyInstance, error: ConnectionError, socket: Socket): void {
	// A reset connection has nobody left to answer.
	if (error.code !== 'ECONNRESET') {
		const { status, reason, message } = connectionRejections.get(error.code) ?? malformed;
		logAnswered(this.log, isFailure(status), 'connection', { err: withoutRawPacket(error) });
		if (socket.writable && !isAnswering(socket)) {
			const body = JSON.stringify(withStatus(status, message).body);
			socket.write(
				`HTTP/1.1 ${String(status)} ${reason}\r\nContent-Type: application/json\r\nContent-Length: ${String(Buffer.byteLength(body))}\r\nConnection: close\r\n\r\n${body}`,
			);
		}
	}
	socket.destroy(error);
}

/**
The options for answering errors that Fastify takes only when an app is created. `buildApp` passes them, and its callers can't.
@since 0.1.0
*/
export const errorOptions = {
	/** Answers a request that Fastify rejects before routing it, such as one with a malformed URL. */
	frameworkErrors: sendError,
	/** Answers a request too malformed for Fastify to parse. */
	clientErrorHandler: sendConnectionError,
	/** While the app closes, a request arriving on a connection that's already open is answered as usual, and the connection then closes. Fastify would answer it with a 503 in a body of its own. */
	return503OnClosing: false,
} as const satisfies Partial<FastifyServerOptions>;

/**
Answers anything thrown while an app handles a request, and a request for a route it doesn't have. It also adds {@link ErrorBody} to the app's shared schemas, and the 4xx and 5xx responses in it to each route added after it, so that no route has to remember them. It sets the app's own handlers and hooks, rather than those of a context of its own.
@example
```ts
import Fastify from 'fastify';
const app = Fastify(errorOptions);
await app.register(errorHandlers);
```
@since 0.1.0
*/
export const errorHandlers = fastifyPlugin(
	(app, _options, done) => {
		app.addSchema(ErrorBody);
		// A route that gives its own 4xx or 5xx response keeps it.
		app.addHook('onRoute', (route) => {
			const { response } = route.schema ?? {};
			route.schema = {
				...route.schema,
				response:
					typeof response === 'object' && response !== null
						? { ...errorResponses, ...response }
						: errorResponses,
			};
		});
		app.setErrorHandler(sendError);
		// Answered rather than thrown, so that a request for a route that doesn't exist, which scanners send by the thousand, costs no stack trace and reaches no onError hook.
		app.setNotFoundHandler((request, reply) => {
			const reason = `No route for ${request.method} ${request.url}.`;
			answer(withCode('not_found', reason), { reason }, request, reply);
		});
		done();
	},
	{ name: 'errors' },
);
