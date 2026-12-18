// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// For specs alone, never the app: the API, or an app a spec builds, with every response it gives checked against an OpenAPI document, as a client checking it would (docs/api-conventions.md, "Schemas and the OpenAPI document"). A route's spec injects through testApp, so no response it sees goes unchecked.

import ajvFormats from 'ajv-formats';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';

import openapi from '../openapi.json' with { type: 'json' };
import { buildApp, type AppOptions, type SpecOptions } from './app.ts';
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
									/** The response's body, by media type, such as `application/json`. Left out when it has none. */
									readonly content?: Readonly<Record<string, unknown>>;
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

/** One of the document's paths, as a pattern a request's path can match. */
interface PathPattern {
	/** The path, as the document names it, such as `/v1/things/{id}`. */
	readonly template: string;
	/** The pattern, in which each `{name}` matches whatever the request has there, up to the next `/`, even nothing, as Fastify's router does. */
	readonly pattern: RegExp;
}

/** What checks responses against one document. */
interface Checker {
	/** The document. */
	readonly document: OpenApiDocument;
	/** Its paths, concrete ones before templated ones, so a request matches the most concrete path first, as OpenAPI says. */
	readonly paths: readonly PathPattern[];
	/** An Ajv2020 that holds the document, to check bodies against the schemas in it. */
	readonly ajv: Ajv2020;
}

// The name the document is added to Ajv under, which each pointer into it starts with.
const documentId = 'openapi';

const json = 'application/json';

function parameterCount(template: string): number {
	return template.split('{').length - 1;
}

function patternOf(template: string): PathPattern {
	const literals = template.split(/\{[^\}]*\}/v).map((literal) => RegExp.escape(literal));
	return { template, pattern: new RegExp(`^${literals.join(String.raw`[^\/]*`)}$`, 'v') };
}

/**
Builds what checks responses against a document.
@param document - The OpenAPI document.
@returns The checker, which checks formats such as `date-time` as well as types.
*/
function checkerFor(document: OpenApiDocument): Checker {
	const paths = Object.keys(document.paths)
		.toSorted((a, b) => parameterCount(a) - parameterCount(b))
		.map((template) => patternOf(template));
	// Not strict, since the document's own fields, such as `paths`, aren't JSON Schema keywords.
	const ajv = new Ajv2020({ strict: false });
	ajvFormats.default(ajv);
	ajv.addSchema(document, documentId);
	return { document, paths, ajv };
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
Finds the operation a request reaches: the most concrete of the paths it matches that has its method. That's the route Fastify picks too, since its router finds a route by its method first, so `POST /things/mine` reaches `POST /things/{id}` even beside `GET /things/mine`.
@param checker - What checks against the document.
@param method - The request's method, such as `GET`.
@param pathname - The request's path, without its query.
@returns The operation, or nothing when the document has none for the request.
*/
function operationFor(checker: Checker, method: string, pathname: string): Operation | undefined {
	const key = method.toLowerCase();
	for (const { template, pattern } of checker.paths) {
		const operation = checker.document.paths[template]?.[key];
		if (operation !== undefined && pattern.test(pathname)) {
			return {
				name: `${method} ${template}`,
				tokens: ['paths', template, key],
				responses: operation.responses,
			};
		}
	}
	return undefined;
}

// The keys a response with this status can be documented under, from the most specific.
function responseKeys(status: number): string[] {
	return [String(status), `${String(Math.trunc(status / 100))}XX`, 'default'];
}

// A Content-Type's media type, without its parameters, such as `; charset=utf-8`.
function mediaTypeOf(contentType: string): string {
	return contentType.replace(/;.*$/sv, '').trim().toLowerCase();
}

// A body parsed as JSON, or nothing when it isn't JSON.
function parsed(body: string): { readonly value: unknown } | undefined {
	try {
		return { value: JSON.parse(body) as unknown };
	} catch {
		return undefined;
	}
}

/**
Checks that a response has no body.
@param response - What the app answered.
@param where - What said it has none, to name in a failure.
@returns What's wrong, or nothing when the body is empty.
*/
function emptyProblem(response: LightMyRequestResponse, where: string): string | undefined {
	return response.body === '' ? undefined : `${where} has no body, but the response has one.`;
}

/**
Checks a response's body as JSON against the schema at a place in the document.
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
	const contentType = String(response.headers['content-type']);
	if (mediaTypeOf(contentType) !== json) {
		return `${where} is ${json}, but the response's Content-Type is ${contentType}.`;
	}
	const body = parsed(response.body);
	if (body === undefined) {
		return `${where} is ${json}, but the response's body isn't JSON.`;
	}
	const validate = checker.ajv.getSchema(
		`${documentId}#/${tokens.map((token) => escapeToken(token)).join('/')}`,
	);
	if (validate === undefined) {
		return `${where} has no schema to check the body against.`;
	}
	if (validate(body.value)) {
		return undefined;
	}
	const errors = checker.ajv.errorsText(validate.errors, {
		dataVar: 'body',
		separator: '\n  - ',
	});
	return `Its body breaks ${where}:\n  - ${errors}`;
}

/**
Checks a response's body against the media types a documented response gives it. Only a JSON body is checked against its schema.
@param checker - What checks against the document.
@param response - What the app answered.
@param where - The documented response, to name in a failure.
@param tokens - Where it is in the document, one reference token each.
@param content - Its body's schema, by media type.
@returns What's wrong, or nothing when the body matches.
*/
function contentProblem(
	checker: Checker,
	response: LightMyRequestResponse,
	where: string,
	tokens: readonly string[],
	content: Readonly<Record<string, unknown>>,
): string | undefined {
	const contentType = String(response.headers['content-type']);
	const mediaType = mediaTypeOf(contentType);
	if (!Object.hasOwn(content, mediaType)) {
		return `${where} is ${Object.keys(content).join(' or ')}, but the response's Content-Type is ${contentType}.`;
	}
	return mediaType === json
		? jsonProblem(checker, response, where, [...tokens, 'content', json, 'schema'])
		: undefined;
}

/**
Checks a response against the operation its request reaches, or, for an error from a request that reaches none, against the `ErrorBody` every error has. Fastify answers `HEAD` for each `GET` route, as the `GET` but without its body, so a `HEAD`'s status is checked against the `GET` operation. Its body isn't checked: Node never sends one, though `inject` can show one.
@param checker - What checks against the document.
@param response - What the app answered.
@returns What's wrong, or nothing when the response matches.
*/
function problemWith(checker: Checker, response: LightMyRequestResponse): string | undefined {
	const requested = String(response.raw.req.method);
	const isHead = requested === 'HEAD';
	const method = isHead ? 'GET' : requested;
	// Cut at the query, rather than parsed as a URL, which would read a path starting `//` as a host.
	const pathname = String(response.raw.req.url).replace(/\?.*$/sv, '');
	const operation = operationFor(checker, method, pathname);
	if (operation === undefined) {
		if (response.statusCode < 400) {
			return `The document has no ${method} ${pathname}. Run \`pnpm gen:openapi\` if it's a new route. A route hidden from the document can't be checked.`;
		}
		return isHead
			? undefined
			: jsonProblem(checker, response, 'ErrorBody', ['components', 'schemas', 'ErrorBody']);
	}
	const key = responseKeys(response.statusCode).find((candidate) =>
		Object.hasOwn(operation.responses, candidate),
	);
	if (key === undefined) {
		return `${operation.name} documents no ${String(response.statusCode)} response, nor its range, nor a default.`;
	}
	if (isHead) {
		return undefined;
	}
	const where = `${operation.name}'s ${key} response`;
	const content = operation.responses[key]?.content;
	return content === undefined
		? emptyProblem(response, where)
		: contentProblem(
				checker,
				response,
				where,
				[...operation.tokens, 'responses', key],
				content,
			);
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

// No limits on each address, since every request a spec makes comes from the same one, and a property's spec makes hundreds.
const limits = {
	requests: Infinity,
	counting: Infinity,
	answers: Infinity,
};

/**
Builds the API, as `buildApp` does but without its limits on each address, for a route's spec, with every response it gives checked against the committed `openapi.json`: errors too, and errors from routes it doesn't have against `ErrorBody`.
@param options - Fastify's options, as `buildApp` takes them, such as a logger whose lines a spec reads.
@param specOptions - What the spec changes about the API, as `buildApp` takes it.
@returns The API, which `inject` takes requests to. Disposing it closes it.
@example
```ts
await using api = await testApp();
const { statusCode } = await api.inject({ method: 'GET', url: '/v1/methods' }); // 200
```
*/
export async function testApp(
	options: AppOptions = {},
	specOptions: SpecOptions = {},
): Promise<TestApp> {
	return checking(await buildApp(options, { limits, ...specOptions }), committed);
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
