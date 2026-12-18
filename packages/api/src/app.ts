// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import swagger from '@fastify/swagger';
import type {
	FastifyPluginCallbackTypebox,
	TypeBoxTypeProvider,
} from '@fastify/type-provider-typebox';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import Fastify, { type FastifyServerOptions } from 'fastify';

import manifest from '../package.json' with { type: 'json' };
import { compare } from './compare.ts';
import { errorHandlers, errorOptions } from './errors.ts';
import { jsonBodies } from './json-body.ts';
import { requestLimits } from './limits.ts';
import { methods } from './methods.ts';
import { Ballot, Rules } from './sandbox.ts';
import {
	componentReference,
	contractPath,
	dialect,
	schemaRuleOptions,
	schemaRules,
} from './schema-rules.ts';
import { tally } from './tally.ts';

/**
Declares the document's dialect after its OpenAPI version. `@fastify/swagger` drops `jsonSchemaDialect` from its `openapi` option.
@typeParam Document - The document's type, which the result keeps.
@param document - The OpenAPI document.
@returns A copy, with `jsonSchemaDialect` after `openapi`.
*/
function withDialect<Document extends { readonly openapi?: string }>(document: Document): Document {
	return { openapi: document.openapi, jsonSchemaDialect: dialect, ...document };
}

// The API's routes, which buildApp registers under /v1. A new route is a module of its own, listed here, with a spec that injects through test-app.ts.
const routes: readonly FastifyPluginCallbackTypebox[] = [methods, tally, compare];

/** Fastify's options that callers may set. The rest decide how requests are validated, limited and answered with errors, and how the app closes, which the conventions fix. */
export type AppOptions = Omit<
	FastifyServerOptions,
	| 'ajv'
	| keyof ReturnType<typeof schemaRuleOptions>
	| keyof typeof errorOptions
	| keyof typeof requestLimits
>;

/**
Builds the API, ready to `listen` or `inject` into, with each of its routes registered under `/v1`.

The app holds every route to the schema rules (docs/api-conventions.md): `ready`, which `listen` and `inject` call, rejects when one is broken, naming what broke it.
@param options - Fastify's options, such as its logger.
@returns The app, with its plugins loaded.
@example
```ts no-run
const app = await buildApp({ logger: true });
await app.listen({ port: 3000 });
```
*/
export async function buildApp(options: AppOptions = {}) {
	const app = Fastify({
		...options,
		...errorOptions,
		...requestLimits,
		...schemaRuleOptions(),
	}).withTypeProvider<TypeBoxTypeProvider>();

	// First, so that it sees every route as it was written, and every plugin.
	await app.register(schemaRules);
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
		refResolver: { buildLocalReference: componentReference },
		// The app only builds OpenAPI documents, never Swagger 2.0 ones.
		transformObject: (document) => {
			return withDialect(
				(document as Extract<typeof document, { openapiObject: unknown }>).openapiObject,
			);
		},
	});
	await app.register(errorHandlers);
	await app.register(jsonBodies);

	// The shared schemas the routes refer to: the rules and the ballots the sandbox takes, and trace schema v1, for its answers.
	app.addSchema(Rules);
	app.addSchema(Ballot);
	app.addSchema(traceSchema);

	app.get('/health', { schema: { hide: true } }, () => ({ status: 'ok' }));
	for (const route of routes) {
		await app.register(route, { prefix: contractPath });
	}

	return app;
}
