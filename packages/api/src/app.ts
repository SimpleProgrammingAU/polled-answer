// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import ajvFormats from 'ajv-formats';
import { Ajv2020, type AnySchema, type Options, type ValidateFunction } from 'ajv/dist/2020.js';
import Fastify, {
	type ConnectionError,
	type FastifyInstance,
	type FastifyReply,
	type FastifyRequest,
	type FastifySchemaCompiler,
	type FastifyServerOptions,
	type HTTPMethods,
	type onRouteHookHandler,
} from 'fastify';
import { Type } from 'typebox';

import manifest from '../package.json' with { type: 'json' };
import {
	ErrorBody,
	errorBody,
	errorResponses,
	toErrorResponse,
	type ErrorResponse,
} from './errors.ts';
import { methods } from './methods.ts';
import {
	componentName,
	dialect,
	routeViolations,
	sharedSchemaViolations,
	type RouteSchemas,
} from './schema-rules.ts';

// Fastify's own options for Ajv (@fastify/ajv-compiler), but where a schema sets additionalProperties: false, an unlisted property is rejected rather than silently dropped. Validation stops at the first failure, so a crafted request can't make it do more work.
const ajvOptions = {
	coerceTypes: 'array',
	useDefaults: true,
	removeAdditional: false,
	addUsedSchema: false,
	allErrors: false,
} as const satisfies Options;

type SharedSchemas = Readonly<Record<string, AnySchema>>;

/** Fastify's factory for an app's validators, which it calls with the app's shared schemas. Each validator it returns is given a route's definition, although Ajv's types call it the schema. */
type ValidatorFactory = (externalSchemas: SharedSchemas) => (schema: AnySchema) => ValidateFunction;

/** An Ajv for JSON Schema 2020-12 (ADR 0009), holding the app's shared schemas. Fastify's own compiler only speaks draft-07. */
function buildAjv(externalSchemas: SharedSchemas, options: Options): Ajv2020 {
	const ajv = new Ajv2020(options);
	ajvFormats.default(ajv);
	for (const schema of Object.values(externalSchemas)) {
		ajv.addSchema(schema);
	}
	return ajv;
}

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
@param externalSchemas - The app's shared schemas.
@returns What Fastify builds each route's validators with.
*/
const buildValidators: ValidatorFactory = (externalSchemas) => {
	const converting = buildAjv(externalSchemas, ajvOptions);
	const exact = buildAjv(externalSchemas, { ...ajvOptions, coerceTypes: false });
	return (schema) => {
		const definition = schema as Parameters<FastifySchemaCompiler<unknown>>[0];
		switch (definition.httpPart) {
			case 'body': {
				return exact.compile(definition.schema as AnySchema);
			}
			case 'headers': {
				return converting.compile(lowercaseHeaderNames(definition.schema) as AnySchema);
			}
			default: {
				return converting.compile(definition.schema as AnySchema);
			}
		}
	};
};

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

// A route that declares no query string accepts none, so a misspelt parameter fails loudly instead of being ignored.
const noQuery = Type.Object({}, { additionalProperties: false });

// Methods whose requests carry a body. A route for one must say what its body is, if only a closed {}.
const writes: ReadonlySet<HTTPMethods> = new Set(['POST', 'PUT', 'PATCH']);

function rulesBroken(heading: string, violations: readonly string[]): Error {
	return new Error(
		`${heading} (docs/api-conventions.md):\n${violations.map((violation) => `- ${violation}`).join('\n')}`,
	);
}

/** Declares the document's dialect after its OpenAPI version. @fastify/swagger drops jsonSchemaDialect from its openapi option. */
function withDialect<Document extends { readonly openapi?: string }>(document: Document): Document {
	return { openapi: document.openapi, jsonSchemaDialect: dialect, ...document };
}

/**
Applies the schema rules to a route as it registers (docs/api-conventions.md). It gives the route the error responses, and a closed query string if it declares none, and refuses it if it breaks a rule. Fastify calls it with the route's context as `this`, whose shared schemas the route can refer to.
@param route - The route's options, whose schema this replaces.
@throws When the route breaks a rule.
*/
function applySchemaRules(this: FastifyInstance, route: Parameters<onRouteHookHandler>[0]): void {
	const schema = route.schema ?? {};
	const methods = [route.method].flat();
	const heading = `${methods.join(', ')} ${route.url} breaks the schema rules`;
	if (schema.body === undefined && methods.some((method) => writes.has(method))) {
		throw rulesBroken(heading, [
			'It has no body schema. A write that takes nothing declares a closed {}.',
		]);
	}
	const { response } = schema;
	const schemas: RouteSchemas = {
		...schema,
		...(schema.querystring === undefined && !('query' in schema) && { querystring: noQuery }),
		// Every route can answer with the error body, so no route has to remember to say so.
		response:
			typeof response === 'object' && response !== null
				? { ...errorResponses, ...response }
				: errorResponses,
	};
	const violations = routeViolations(schemas, this.getSchemas());
	if (violations.length > 0) {
		throw rulesBroken(heading, violations);
	}
	route.schema = schemas;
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
		schemaController: { compilersFactory: { buildValidator: buildValidators } },
		frameworkErrors: sendError,
		clientErrorHandler: sendConnectionError,
		// While the app closes, a request arriving on a connection that's already open is answered as usual, and the connection then closes. Fastify would answer it with a 503 in a body of its own.
		return503OnClosing: false,
	}).withTypeProvider<TypeBoxTypeProvider>();

	// Every context's shared schemas, including plugins', for the check once the app is ready.
	const contexts: FastifyInstance[] = [app];
	app.addHook('onRegister', (instance) => {
		contexts.push(instance);
	});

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
		// Shared schemas are named after their `$id`, which Fastify requires them to have.
		refResolver: { buildLocalReference: (json) => componentName(json.$id as string) },
		// The app only builds OpenAPI documents, never Swagger 2.0 ones.
		transformObject: (document) => {
			return withDialect(
				(document as Extract<typeof document, { openapiObject: unknown }>).openapiObject,
			);
		},
	});
	app.addSchema(ErrorBody);

	app.addHook('onRoute', applySchemaRules);
	app.addHook('onReady', (done) => {
		const violations = sharedSchemaViolations(contexts.map((context) => context.getSchemas()));
		done(
			violations.length > 0
				? rulesBroken("The app's shared schemas break the schema rules", violations)
				: undefined,
		);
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
