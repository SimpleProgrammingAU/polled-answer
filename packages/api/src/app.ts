// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Socket } from 'node:net';

import { AjvCompiler } from '@fastify/ajv-compiler';
import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import Fastify, {
	type ConnectionError,
	type FastifyReply,
	type FastifyRequest,
	type FastifySchemaCompiler,
	type FastifyServerOptions,
} from 'fastify';

import manifest from '../package.json' with { type: 'json' };
import { ErrorBody, errorBody, errorResponses, toErrorResponse } from './errors.ts';
import { methods } from './methods.ts';

const buildAjvValidator = AjvCompiler();

// Where a schema sets additionalProperties: false, reject an unlisted property rather than silently dropping it, as Fastify does by default.
const ajvOptions = { removeAdditional: false } as const;

/**
Builds Fastify's validators: one Ajv instance that converts types, for the query string, path parameters and headers, which always arrive as text, and one that doesn't, for JSON bodies, so a body's `"5"` or `null` is never accepted as the integer a schema asks for.
*/
const buildValidator: typeof buildAjvValidator = (externalSchemas) => {
	const converting = buildAjvValidator(externalSchemas, { customOptions: ajvOptions });
	const exact = buildAjvValidator(externalSchemas, {
		customOptions: { ...ajvOptions, coerceTypes: false },
	});
	return (schema, meta) => {
		// Fastify passes each route's definition here, although Ajv's types call it the schema.
		const { httpPart } = schema as Parameters<FastifySchemaCompiler<unknown>>[0];
		return (httpPart === 'body' ? exact : converting)(schema, meta);
	};
};

/** Answers anything thrown while handling a request, or rejected by Fastify before routing. */
function sendError(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
	const { status, body } = toErrorResponse(error);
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

const connectionErrors: Readonly<Record<string, ConnectionErrorReply>> = {
	HPE_HEADER_OVERFLOW: {
		status: '431 Request Header Fields Too Large',
		message: "The request's headers are too large.",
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

/** Answers a request too malformed for Fastify to parse, such as a broken header line, with the common error body. */
function sendConnectionError(error: ConnectionError, socket: Socket): void {
	// A reset connection has nobody left to answer.
	if (error.code !== 'ECONNRESET' && socket.writable) {
		const { status, message } = connectionErrors[error.code] ?? malformed;
		const body = JSON.stringify(errorBody('invalid_request', message));
		socket.write(
			`HTTP/1.1 ${status}\r\nContent-Type: application/json\r\nContent-Length: ${String(Buffer.byteLength(body))}\r\nConnection: close\r\n\r\n${body}`,
		);
	}
	socket.destroy(error);
}

/** Fastify's options that callers may set. The rest decide how requests are validated and errors answered, which the conventions fix. */
export type AppOptions = Omit<
	FastifyServerOptions,
	'ajv' | 'schemaController' | 'frameworkErrors' | 'clientErrorHandler'
>;

/**
Builds the API, ready to `listen` or `inject` into.
@param options - Fastify's options, such as its logger.
@returns The app, with its plugins loaded.
*/
export async function buildApp(options: AppOptions = {}) {
	const app = Fastify({
		...options,
		schemaController: { compilersFactory: { buildValidator } },
		frameworkErrors: sendError,
		clientErrorHandler: sendConnectionError,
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
