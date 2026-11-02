// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// For specs alone, never the app: the API, or an app a spec builds, with every response it gives checked against an OpenAPI document, as a client checking it would (docs/api-conventions.md, "Schemas and the OpenAPI document"). A route's spec injects through testApp, so no response it sees goes unchecked.

import ajvFormats from 'ajv-formats';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';

import openapi from '../openapi.json' with { type: 'json' };
import { buildApp } from './app.ts';
import { escapeToken } from './json-pointer.ts';

/** The parts of an OpenAPI document the check reads. Ajv reads the rest, such as the schemas a `$ref` names. */
export interface OpenApiDocument {
	/** Each path's operations, by lowercase method, such as `get`. */
	readonly paths: Readonly<
		Record<
			string,
			Readonly<
				Record<
					string,
					{
						/** The operation's responses, by status, by range such as `4XX`, or as `default`. */
						readonly responses: Readonly<
							Record<
								string,
								{
									/** What the response means, which OpenAPI requires. */
									readonly description: string;
									/** The response's body, by media type. Left out when it has none. */
									readonly content?: unknown;
								}
							>
						>;
					}
				>
			>
		>
	>;
}

/** An app whose every response is checked against an OpenAPI document. Disposing it closes the app. */
export interface TestApp extends AsyncDisposable {
	/**
	Injects a request, as Fastify's `inject` does, and checks the response against the document.
	@param request - The request, as `inject` takes it.
	@returns The response, or a rejection when it breaks the document, naming how.
	*/
	inject(request: InjectOptions): Promise<LightMyRequestResponse>;
}

/** What checks responses against one document. */
interface Checker {
	/** The document. */
	readonly document: OpenApiDocument;
	/** An Ajv2020 that holds the document, to check bodies against the schemas in it. */
	readonly ajv: Ajv2020;
}

// The name the document is added to Ajv under, which each pointer into it starts with.
const documentId = 'openapi';

/**
Builds what checks responses against a document.
@param document - The OpenAPI document.
@returns The checker, which checks formats such as `date-time` as well as types.
*/
function checkerFor(document: OpenApiDocument): Checker {
	// Not strict, since the document's own fields, such as `paths`, aren't JSON Schema keywords.
	const ajv = new Ajv2020({ strict: false });
	ajvFormats.default(ajv);
	ajv.addSchema(document, documentId);
	return { document, ajv };
}

// A path template as a pattern, in which each `{name}` matches whatever the request has there, up to the next `/`.
function patternOf(template: string): RegExp {
	const literals = template.split(/\{[^\}]*\}/v).map((literal) => RegExp.escape(literal));
	return new RegExp(`^${literals.join(String.raw`[^\/]+`)}$`, 'v');
}

function parameterCount(template: string): number {
	return template.split('{').length - 1;
}

/** An operation a request reaches. */
interface Operation {
	/** The operation, to name in a failure, such as `GET /v1/things/{id}`. */
	readonly name: string;
	/** Where it is in the document, one reference token each. */
	readonly tokens: readonly string[];
	/** Its responses, by status, range or `default`. */
	readonly responses: OpenApiDocument['paths'][string][string]['responses'];
}

/**
Finds the operation a request reaches, as OpenAPI says a client does: by its path, preferring a concrete path to a templated one, and then by its method.
@param document - The OpenAPI document.
@param method - The request's method, such as `GET`.
@param pathname - The request's path, without its query.
@returns The operation, or nothing when the document has none for the request.
*/
function operationFor(
	document: OpenApiDocument,
	method: string,
	pathname: string,
): Operation | undefined {
	const path = Object.keys(document.paths)
		.filter((template) => patternOf(template).test(pathname))
		.toSorted((a, b) => parameterCount(a) - parameterCount(b))
		.at(0);
	if (path === undefined) {
		return undefined;
	}
	const key = method.toLowerCase();
	const operation = document.paths[path]?.[key];
	if (operation === undefined) {
		return undefined;
	}
	return {
		name: `${method} ${path}`,
		tokens: ['paths', path, key],
		responses: operation.responses,
	};
}

// The keys a response with this status can be documented under, from the most specific.
function responseKeys(status: number): string[] {
	return [String(status), `${String(Math.trunc(status / 100))}XX`, 'default'];
}

/**
Checks a response's body against the JSON schema at a place in the document.
@param checker - What checks against the document.
@param response - What the app answered.
@param where - What described the body, to name in a failure.
@param tokens - Where its schema is in the document, one reference token each.
@returns What's wrong, or nothing when the body matches.
*/
function jsonProblem(
	checker: Checker,
	response: LightMyRequestResponse,
	where: string,
	tokens: readonly string[],
): string | undefined {
	const validate = checker.ajv.getSchema(
		`${documentId}#/${tokens.map((token) => escapeToken(token)).join('/')}`,
	);
	if (validate === undefined) {
		return `${where} has no JSON schema to check the body against.`;
	}
	const contentType = String(response.headers['content-type']);
	if (!/^application\/json\s*(?:;|$)/iv.test(contentType)) {
		return `${where} is JSON, but the response's Content-Type is ${contentType}.`;
	}
	if (validate(response.json())) {
		return undefined;
	}
	const errors = checker.ajv.errorsText(validate.errors, {
		dataVar: 'body',
		separator: '\n  - ',
	});
	return `Its body breaks ${where}:\n  - ${errors}`;
}

/**
Checks a response against the operation its request reaches, or, for an error from a request that reaches none, against the `ErrorBody` every error has.
@param checker - What checks against the document.
@param response - What the app answered.
@returns What's wrong, or nothing when the response matches.
*/
function problemWith(checker: Checker, response: LightMyRequestResponse): string | undefined {
	const method = String(response.raw.req.method);
	const { pathname } = new URL(String(response.raw.req.url), 'http://localhost');
	const operation = operationFor(checker.document, method, pathname);
	if (operation === undefined) {
		return response.statusCode >= 400
			? jsonProblem(checker, response, 'ErrorBody', ['components', 'schemas', 'ErrorBody'])
			: `The document has no ${method} ${pathname}. Run \`pnpm gen:openapi\` if it's a new route. A route hidden from the document can't be checked.`;
	}
	const key = responseKeys(response.statusCode).find((candidate) =>
		Object.hasOwn(operation.responses, candidate),
	);
	if (key === undefined) {
		return `${operation.name} documents no ${String(response.statusCode)} response, nor its range, nor a default.`;
	}
	const where = `${operation.name}'s ${key} response`;
	if (operation.responses[key]?.content === undefined) {
		return response.body === '' ? undefined : `${where} has no body, but the response has one.`;
	}
	return jsonProblem(checker, response, where, [
		...operation.tokens,
		'responses',
		key,
		'content',
		'application/json',
		'schema',
	]);
}

/**
Wraps an app, so that each response it gives is checked.
@param app - The app to inject requests into.
@param checker - What checks its responses.
@returns The wrapped app.
*/
function checking(app: FastifyInstance, checker: Checker): TestApp {
	return {
		inject: async (request) => {
			const response = await app.inject(request);
			const problem = problemWith(checker, response);
			if (problem !== undefined) {
				const { method, url } = response.raw.req;
				throw new Error(
					`${String(method)} ${String(url)} answered ${String(response.statusCode)}, which the OpenAPI document doesn't allow. ${problem}`,
				);
			}
			return response;
		},
		[Symbol.asyncDispose]: async () => {
			await app.close();
		},
	};
}

// The committed document, which clients get, with the checker for it built once.
const committed = checkerFor(openapi);

/**
Builds the API, as `buildApp` does, for a route's spec, with every response it gives checked against the committed `openapi.json`: errors too, and errors from routes it doesn't have against `ErrorBody`.
@returns The API, which `inject` takes requests to. Disposing it closes it.
@example
```ts
await using api = await testApp();
const { statusCode } = await api.inject({ method: 'GET', url: '/v1/methods' }); // 200
```
*/
export async function testApp(): Promise<TestApp> {
	return checking(await buildApp(), committed);
}

/**
Checks every response an app a spec builds itself gives against a document, as {@link testApp} does for the API.
@param app - The app, such as a bare Fastify with routes a spec adds.
@param document - The OpenAPI document to check against, such as the app's own from `swagger()`.
@returns The app, which `inject` takes requests to. Disposing it closes the app.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
app.get('/ping', () => ({ pong: true }));
const document = {
	paths: {
		'/ping': {
			get: {
				responses: {
					200: {
						description: 'Pong.',
						content: { 'application/json': { schema: { type: 'object' } } },
					},
				},
			},
		},
	},
};
await using api = checked(app, document);
const { statusCode } = await api.inject({ method: 'GET', url: '/ping' }); // 200
```
*/
export function checked(app: FastifyInstance, document: OpenApiDocument): TestApp {
	return checking(app, checkerFor(document));
}
