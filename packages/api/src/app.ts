// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

import { SerializerSelector } from '@fastify/fast-json-stringify-compiler';
import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import ajvFormats from 'ajv-formats';
import { Ajv2020, type AnySchema, type Options, type ValidateFunction } from 'ajv/dist/2020.js';
import Fastify, {
	type ConnectionError,
	type FastifyInstance,
	type FastifyReply,
	type FastifyRequest,
	type FastifySchema,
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
	partViolations,
	routeViolations,
	sharedSchemaCheck,
	type SharedSchemaCheck,
} from './schema-rules.ts';

// Fastify's own options for Ajv (@fastify/ajv-compiler), but where a schema sets additionalProperties: false, an unlisted property is rejected rather than silently dropped. Validation stops at the first failure, so a crafted request can't make it do more work.
const ajvOptions = {
	coerceTypes: 'array',
	useDefaults: true,
	removeAdditional: false,
	addUsedSchema: false,
	allErrors: false,
} as const satisfies Options;

type ExternalSchemas = Readonly<Record<string, AnySchema>>;

/** Fastify's factory for an app's validators, which it calls with a context's shared schemas. Each validator it returns is given a route's definition, although Ajv's types call it the schema. */
type ValidatorFactory = (
	externalSchemas: ExternalSchemas,
) => (schema: AnySchema) => ValidateFunction;

/** Fastify's factory for an app's response serialisers, which it calls with a context's shared schemas. */
type SerialiserFactory = ReturnType<typeof SerializerSelector>;

function rulesBroken(heading: string, violations: readonly string[]): Error | undefined {
	return violations.length === 0
		? undefined
		: new Error(
				`${heading} (docs/api-conventions.md):\n${violations.map((violation) => `- ${violation}`).join('\n')}`,
			);
}

/**
Throws when there are violations of the schema rules.
@param heading - What broke them, which the error's message starts with.
@param violations - What's wrong, one line each.
@throws An {@link Error} when there are any violations, listing them under `heading`.
*/
function failOn(heading: string, violations: readonly string[]): void {
	const error = rulesBroken(heading, violations);
	if (error !== undefined) {
		throw error;
	}
}

const sharedRulesBroken = "The app's shared schemas break the schema rules";

function routeRulesBroken(definition: { readonly method: string; readonly url: string }): string {
	return `${definition.method} ${definition.url} breaks the schema rules`;
}

/**
Builds an Ajv for JSON Schema 2020-12 (ADR 0009), holding the app's shared schemas. Fastify's own compiler only speaks draft-07.
@param externalSchemas - The shared schemas, by `$id`.
@param options - How Ajv validates, such as whether it converts types.
@returns The Ajv, with ajv-formats' formats added.
*/
function buildAjv(externalSchemas: ExternalSchemas, options: Options): Ajv2020 {
	const ajv = new Ajv2020(options);
	ajvFormats.default(ajv);
	for (const schema of Object.values(externalSchemas)) {
		ajv.addSchema(schema);
	}
	return ajv;
}

/**
Lowercases the header names a schema lists in `properties` and `required`, wherever they appear in it. Node lowercases the name of every header it receives, and Fastify only does this for its own validator.
@param schema - A header schema, or any part of one.
@returns A copy, with the names lowercased.
*/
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
Builds the factory for one app's validators. For each set of shared schemas, it builds one Ajv instance that converts types, for the query string, path parameters and headers, which always arrive as text, and one that doesn't, for JSON bodies, so a body's `"5"` or `null` is never accepted as the integer a schema asks for. It builds them once per set, as Fastify's own compiler does.

The shared schemas, and each route part as it compiles, are checked against the schema rules first, so a broken rule is reported rather than whatever Ajv makes of it.
@param checkShared - The app's check of its shared schemas.
@returns The factory, for Fastify's `schemaController`.
*/
function validatorFactory(checkShared: SharedSchemaCheck): ValidatorFactory {
	const built = new Map<string, ReturnType<ValidatorFactory>>();
	return (externalSchemas) => {
		const key = JSON.stringify(externalSchemas);
		const existing = built.get(key);
		if (existing !== undefined) {
			return existing;
		}
		failOn(sharedRulesBroken, checkShared(externalSchemas));
		const converting = buildAjv(externalSchemas, ajvOptions);
		const exact = buildAjv(externalSchemas, { ...ajvOptions, coerceTypes: false });
		const compile: ReturnType<ValidatorFactory> = (schema) => {
			const definition = schema as Parameters<FastifySchemaCompiler<unknown>>[0];
			const part = String(definition.httpPart);
			const kind = part === 'headers' ? 'headers' : 'request';
			failOn(
				routeRulesBroken(definition),
				partViolations(definition.schema, { label: part, kind }, externalSchemas),
			);
			switch (part) {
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
		built.set(key, compile);
		return compile;
	};
}

/**
Builds the factory for one app's response serialisers, which are Fastify's own, after checking the shared schemas and each response's schema against the schema rules.
@param checkShared - The app's check of its shared schemas.
@returns The factory, for Fastify's `schemaController`.
*/
function serialiserFactory(checkShared: SharedSchemaCheck): SerialiserFactory {
	const buildSerialiser = SerializerSelector();
	return (externalSchemas, options) => {
		const shared = externalSchemas as ExternalSchemas;
		failOn(sharedRulesBroken, checkShared(shared));
		const compile = buildSerialiser(externalSchemas, options);
		return (definition) => {
			const part = { label: `response ${definition.httpStatus}`, kind: 'response' } as const;
			failOn(routeRulesBroken(definition), partViolations(definition.schema, part, shared));
			return compile(definition);
		};
	};
}

// The client hung up before all of its request arrived. Nothing failed here, and nobody is left to read the answer.
const cutOff: ErrorResponse = {
	status: 400,
	body: errorBody('invalid_request', 'The request ended before all of it arrived.'),
};

/**
Answers anything thrown while handling a request, or rejected by Fastify before routing.
@param error - Whatever was thrown.
@param request - The request it was thrown for.
@param reply - The reply to answer with.
*/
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
Answers a request too malformed for Fastify to parse, such as a broken header line, with the common error body. Fastify calls it with the app as `this`.
@param error - What Node's HTTP parser rejected the request with.
@param socket - The connection the request came on.
*/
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

// The API's own routes, whose shape the conventions fix. Others, such as /health or a plugin's, keep Fastify's defaults.
const contractPrefix = '/v1/';

// A route of the API's that declares no query string accepts none, so a misspelt parameter fails loudly instead of being ignored.
const noQuery = Type.Object({}, { additionalProperties: false });

// Methods whose requests carry a body. A route of the API's for one must say what its body is, if only a closed {}.
const writes: ReadonlySet<HTTPMethods> = new Set(['POST', 'PUT', 'PATCH']);

/**
Declares the document's dialect after its OpenAPI version. `@fastify/swagger` drops `jsonSchemaDialect` from its `openapi` option.
@typeParam Document - The document's type, which the result keeps.
@param document - The OpenAPI document.
@returns A copy, with `jsonSchemaDialect` after `openapi`.
*/
function withDialect<Document extends { readonly openapi?: string }>(document: Document): Document {
	return { openapi: document.openapi, jsonSchemaDialect: dialect, ...document };
}

/**
Fills in a route's schemas as it registers (docs/api-conventions.md). Every route can answer with the error body, so no route has to remember to say so. A route of the API's that declares no query string gets a closed one, and one for a write must declare its body. A route the OpenAPI document shows must say what the document needs about it.
@param route - The route's options, whose schema this replaces.
@throws An {@link Error} when a route of the API's for a write declares no body, or a route the OpenAPI document shows has no summary, no description, a response with no description, or path parameters with no params schema.
*/
function fillInSchemas(route: Parameters<onRouteHookHandler>[0]): void {
	const schema: FastifySchema & { readonly query?: unknown } = route.schema ?? {};
	const methods = [route.method].flat();
	const isContract = route.url.startsWith(contractPrefix);
	const isBodiless =
		isContract && schema.body === undefined && methods.some((method) => writes.has(method));
	failOn(routeRulesBroken({ method: methods.join(', '), url: route.url }), [
		...(isBodiless
			? ['It has no body schema. A write that takes nothing declares a closed {}.']
			: []),
		...routeViolations(route),
	]);
	const { response } = schema;
	route.schema = {
		...schema,
		...(isContract &&
			schema.querystring === undefined &&
			schema.query === undefined && { querystring: noQuery }),
		response:
			typeof response === 'object' && response !== null
				? { ...errorResponses, ...response }
				: errorResponses,
	};
}

/** Fastify's options that callers may set. The rest decide how requests are validated, errors answered and the app closed, which the conventions fix. */
export type AppOptions = Omit<
	FastifyServerOptions,
	'ajv' | 'schemaController' | 'frameworkErrors' | 'clientErrorHandler' | 'return503OnClosing'
>;

/**
Builds the API, ready to `listen` or `inject` into.

The app holds every route to the schema rules (docs/api-conventions.md): adding a route throws when it's one of the API's for a write with no body, or the OpenAPI document shows it without a summary or another description it needs, and `ready` fails when any other rule is broken.
@param options - Fastify's options, such as its logger.
@returns The app, with its plugins loaded.
@throws An {@link Error}, by rejecting, when one of the API's own routes is a write with no body schema, or lacks a description the OpenAPI document needs, which only a bug in the API can cause. Any other broken schema rule fails `ready` instead, which `listen` and `inject` call.
@example
```ts no-run
const app = await buildApp({ logger: true });
await app.listen({ port: 3000 });
```
*/
export async function buildApp(options: AppOptions = {}) {
	const checkShared = sharedSchemaCheck();
	const app = Fastify({
		...options,
		schemaController: {
			compilersFactory: {
				buildValidator: validatorFactory(checkShared),
				buildSerializer: serialiserFactory(checkShared),
			},
		},
		frameworkErrors: sendError,
		clientErrorHandler: sendConnectionError,
		// While the app closes, a request arriving on a connection that's already open is answered as usual, and the connection then closes. Fastify would answer it with a 503 in a body of its own.
		return503OnClosing: false,
	}).withTypeProvider<TypeBoxTypeProvider>();

	// Every context's shared schemas, including plugins', for a last check once the app is ready, since only the contexts with routes have their schemas compiled.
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

	app.addHook('onRoute', fillInSchemas);
	app.addHook('onReady', (done) => {
		const violations = contexts.flatMap((context) => checkShared(context.getSchemas()));
		done(rulesBroken(sharedRulesBroken, violations));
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
