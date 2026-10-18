// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

import { AjvCompiler } from '@fastify/ajv-compiler';
import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import Fastify, {
	type ConnectionError,
	type FastifyInstance,
	type FastifyReply,
	type FastifyRequest,
	type FastifySchemaCompiler,
	type FastifyServerOptions,
} from 'fastify';

import manifest from '../package.json' with { type: 'json' };
import {
	ErrorBody,
	errorBody,
	errorResponses,
	toErrorResponse,
	type ErrorResponse,
} from './errors.ts';
import { methods } from './methods.ts';

// Where a schema sets additionalProperties: false, reject an unlisted property rather than silently dropping it, as Fastify does by default.
const ajvOptions = { removeAdditional: false } as const;

/** Lowercases the header names a schema lists in `properties` and `required`, wherever they appear in it. Node lowercases the name of every header it receives, and Fastify only does this for its own validator. */
function lowercaseHeaderNames(schema: unknown): unknown {
	if (Array.isArray(schema)) {
		return schema.map((item) => lowercaseHeaderNames(item));
	}
	if (typeof schema !== 'object' || schema === null) {
		return schema;
	}
	return Object.fromEntries(
		Object.entries(schema).map(([keyword, value]: [string, unknown]) => {
			if (keyword === 'properties') {
				const properties = Object.entries(value as Record<string, unknown>).map(
					([name, property]) => [name.toLowerCase(), lowercaseHeaderNames(property)],
				);
				return [keyword, Object.fromEntries(properties)];
			}
			return [
				keyword,
				keyword === 'required'
					? (value as readonly string[]).map((name) => name.toLowerCase())
					: lowercaseHeaderNames(value),
			];
		}),
	);
}

/**
Builds Fastify's validators for one app: one Ajv instance that converts types, for the query string, path parameters and headers, which always arrive as text, and one that doesn't, for JSON bodies, so a body's `"5"` or `null` is never accepted as the integer a schema asks for.
@returns The factory Fastify builds an app's validators with.
*/
function validatorFactory(): ReturnType<typeof AjvCompiler> {
	const buildAjvValidator = AjvCompiler();
	return (externalSchemas) => {
		const converting = buildAjvValidator(externalSchemas, { customOptions: ajvOptions });
		const exact = buildAjvValidator(externalSchemas, {
			customOptions: { ...ajvOptions, coerceTypes: false },
		});
		return (schema, meta) => {
			// Fastify passes each route's definition here, although Ajv's types call it the schema.
			const definition = schema as Parameters<FastifySchemaCompiler<unknown>>[0];
			switch (definition.httpPart) {
				case 'body': {
					return exact(schema, meta);
				}
				case 'headers': {
					return converting(
						{ ...definition, schema: lowercaseHeaderNames(definition.schema) },
						meta,
					);
				}
				default: {
					return converting(schema, meta);
				}
			}
		};
	};
}

// The client hung up before all of its request arrived. Nothing failed here, and nobody is left to read the answer.
const cutOff: ErrorResponse = {
	status: 400,
	body: errorBody('invalid_request', 'The request ended before all of it arrived.'),
};

/** Answers anything thrown while handling a request, or rejected by Fastify before routing. */
function sendError(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
	const { status, body } = request.raw.errored === error ? cutOff : toErrorResponse(error);
	if (status >= 500) {
		request.log.error({ err: error }, 'request failed');
	} else {
		request.log.info({ err: error }, 'request rejected');
	}
	void reply.code(status).send(body);
}

interface ConnectionErrorReply {
	readonly status: string;
	readonly message: string;
}

// The statuses Node itself answers these with.
const connectionErrors: Readonly<Record<string, ConnectionErrorReply>> = {
	HPE_HEADER_OVERFLOW: {
		status: '431 Request Header Fields Too Large',
		message: "The request's headers are too large.",
	},
	HPE_CHUNK_EXTENSIONS_OVERFLOW: {
		status: '413 Content Too Large',
		message: "The request body's chunk extensions are too large.",
	},
	ERR_HTTP_REQUEST_TIMEOUT: {
		status: '408 Request Timeout',
		message: 'The request took too long to arrive.',
	},
};

const malformed: ConnectionErrorReply = {
	status: '400 Bad Request',
	message: 'The request is not valid HTTP.',
};

/** Whether a response on the socket has begun, so that anything else written would land in it. Node's own handler checks the same, through the same undocumented property. */
function isAnswering(socket: Socket): boolean {
	const { _httpMessage: response } = socket as Socket & {
		readonly _httpMessage?: ServerResponse | null;
	};
	return response?.headersSent === true;
}

/** Answers a request too malformed for Fastify to parse, such as a broken header line, with the common error body. Fastify calls it with the app as `this`. */
function sendConnectionError(this: FastifyInstance, error: ConnectionError, socket: Socket): void {
	// A reset connection has nobody left to answer.
	if (error.code !== 'ECONNRESET') {
		this.log.info({ err: error }, 'connection rejected');
		if (socket.writable && !isAnswering(socket)) {
			const { status, message } = connectionErrors[error.code] ?? malformed;
			const body = JSON.stringify(errorBody('invalid_request', message));
			socket.write(
				`HTTP/1.1 ${status}\r\nContent-Type: application/json\r\nContent-Length: ${String(Buffer.byteLength(body))}\r\nConnection: close\r\n\r\n${body}`,
			);
		}
	}
	socket.destroy(error);
}

/** Fastify's options that callers may set. The rest decide how requests are validated, errors answered and the app closed, which the conventions fix. */
export type AppOptions = Omit<
	FastifyServerOptions,
	'ajv' | 'schemaController' | 'frameworkErrors' | 'clientErrorHandler' | 'return503OnClosing'
>;

/**
Builds the API, ready to `listen` or `inject` into.
@param options - Fastify's options, such as its logger.
@returns The app, with its plugins loaded.
*/
export async function buildApp(options: AppOptions = {}) {
	const app = Fastify({
		...options,
		schemaController: { compilersFactory: { buildValidator: validatorFactory() } },
		frameworkErrors: sendError,
		clientErrorHandler: sendConnectionError,
		// While the app closes, a request arriving on a connection that's already open is answered as usual, and the connection then closes. Fastify would answer it with a 503 in a body of its own.
		return503OnClosing: false,
	}).withTypeProvider<TypeBoxTypeProvider>();

	await app.register(swagger, {
		openapi: {
			openapi: '3.1.0',
			info: {
				title: 'Polled Answer API',
				version: manifest.version,
				description:
					'Polls whose results their audience can recompute and verify. See docs/api-conventions.md.',
				license: { name: 'Apache-2.0', identifier: 'Apache-2.0' },
			},
			servers: [{ url: 'https://api.polledanswer.com' }],
		},
		// Shared schemas keep their `$id`, which Fastify requires them to have, as their name under components.schemas.
		refResolver: { buildLocalReference: (json) => json.$id as string },
	});
	app.addSchema(ErrorBody);

	// Every route can answer with the error body, so no route has to remember to say so.
	app.addHook('onRoute', (route) => {
		const response = route.schema?.response;
		route.schema = {
			...route.schema,
			response:
				typeof response === 'object' && response !== null
					? { ...errorResponses, ...response }
					: errorResponses,
		};
	});
	app.setErrorHandler(sendError);
	app.setNotFoundHandler((request, reply) => {
		const message = `No route for ${request.method} ${request.url}.`;
		request.log.info(message);
		return reply.code(404).send(errorBody('not_found', message));
	});

	app.get('/health', { schema: { hide: true } }, () => ({ status: 'ok' }));
	await app.register(methods, { prefix: '/v1' });

	return app;
}
