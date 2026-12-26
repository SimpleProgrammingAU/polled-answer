// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import cors, { type FastifyCorsOptions } from '@fastify/cors';
import swagger from '@fastify/swagger';
import type {
	FastifyPluginCallbackTypebox,
	TypeBoxTypeProvider,
} from '@fastify/type-provider-typebox';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import Fastify, { type FastifyServerOptions } from 'fastify';

import manifest from '../package.json' with { type: 'json' };
import {
	AddressBudgets,
	addressLimiter,
	allowancesOf,
	type AddressLimits,
} from './address-budgets.ts';
import { Source } from './catalogue.ts';
import { chances } from './chances.ts';
import { compare } from './compare.ts';
import { counterWith, type CountingTasks, type SandboxOptions } from './counter.ts';
import { errorHandlers, errorOptions } from './errors.ts';
import { jsonBodies } from './json-body.ts';
import { addressLimits, arrivalChecks, countingLimits, requestLimits, stopTime } from './limits.ts';
import { methods } from './methods.ts';
import { Ballot, Rules } from './sandbox.ts';
import { Dataset } from './scenario.ts';
import { scenarios } from './scenarios.ts';
import {
	componentReference,
	contractPath,
	dialect,
	schemaRuleOptions,
	schemaRules,
} from './schema-rules.ts';
import { tally } from './tally.ts';
import { WorkerPool } from './worker-pool.ts';

/**
Declares the document's dialect after its OpenAPI version. `@fastify/swagger` drops `jsonSchemaDialect` from its `openapi` option.
@typeParam Document - The document's type, which the result keeps.
@param document - The OpenAPI document.
@returns A copy, with `jsonSchemaDialect` after `openapi`.
*/
function withDialect<Document extends { readonly openapi?: string }>(document: Document): Document {
	return { openapi: document.openapi, jsonSchemaDialect: dialect, ...document };
}

// Where the API says that it's up, for monitoring, which no limit may turn away.
const health = '/health';

// The API's routes, which buildApp registers under /v1. A new route is a module of its own, listed here, with a spec that injects through test-app.ts.
const routes: readonly FastifyPluginCallbackTypebox<SandboxOptions>[] = [
	methods,
	scenarios,
	tally,
	compare,
	chances,
];

// Lets a page on any site call the API from a browser (docs/api-conventions.md, "Calling from a browser"), without the browser's cookies or any other credentials, which the API doesn't use. Phase 5's polls will have callers to protect, and decide for themselves.
const crossOrigin = {
	origin: '*',
	methods: ['GET', 'HEAD', 'POST'],
	allowedHeaders: ['Content-Type'],
	// The one header a page can't otherwise read that the API's answers use.
	exposedHeaders: ['Retry-After'],
	// How long a browser may go without asking again, in seconds: a day, though some stop at two hours.
	maxAge: 86_400,
	// Otherwise the plugin refuses an OPTIONS request that isn't a browser's in a body of its own.
	strictPreflight: false,
} as const satisfies FastifyCorsOptions;

/**
Fastify's options that callers may set. The rest decide how requests are validated, limited and answered with errors, and how the app closes, which the conventions fix.
@since 0.1.0
*/
export type AppOptions = Omit<
	FastifyServerOptions,
	| 'ajv'
	| keyof ReturnType<typeof schemaRuleOptions>
	| keyof typeof errorOptions
	| keyof typeof requestLimits
>;

/**
What specs change about the API, and nothing else does.
@since 0.2.0
*/
export interface SpecOptions {
	/** The module each of the sandbox's workers runs, such as one that fails as a bug in the engine would. By default, the one that counts. */
	readonly countWorker?: URL;
	/** What one address may use in a minute, such as without limit. By default, what `limits.ts` gives. */
	readonly limits?: AddressLimits;
}

/**
Builds the API, ready to `listen` or `inject` into, with each of its routes registered under `/v1`.

The app holds every route to the schema rules (docs/api-conventions.md): `ready`, which `listen` and `inject` call, rejects when one is broken, naming what broke it.
@param options - Fastify's options, such as its logger.
@param specOptions - What a spec changes.
@returns The app, with its plugins loaded. Closing it lets the sandbox's running counts finish, and refuses those still waiting.
@example
```ts no-run
const app = await buildApp({ logger: true });
await app.listen({ port: 3000 });
```
@since 0.1.0
*/
export async function buildApp(
	options: AppOptions = {},
	{
		countWorker = new URL('count-worker.ts', import.meta.url),
		limits = addressLimits,
	}: SpecOptions = {},
) {
	const app = Fastify({
		...options,
		...errorOptions,
		...requestLimits,
		http: arrivalChecks,
		...schemaRuleOptions(),
	}).withTypeProvider<TypeBoxTypeProvider>();

	const allowances = allowancesOf(limits);

	// First, so that it sees every route as it was written, and every plugin.
	await app.register(schemaRules);
	await app.register(swagger, {
		openapi: {
			openapi: '3.1.0',
			info: {
				title: 'Polled Answer API',
				version: manifest.version,
				description: `Polls whose results their audience can recompute and verify. See docs/api-conventions.md. In a minute, an address may ${allowances.requests}, ${allowances.counting} and ${allowances.answers}. Past that, it gets a 429 whose \`Retry-After\` says in how many seconds to try again.`,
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
	const budgets = new AddressBudgets(limits);
	await app.register(jsonBodies, { addressOf: (request) => budgets.addressOf(request) });

	// The shared schemas the routes refer to: the works the catalogue and the scenarios cite, where a real election's ballots come from, the rules and the ballots the sandbox takes, and trace schema v1, for its answers.
	app.addSchema(Source);
	app.addSchema(Dataset);
	app.addSchema(Rules);
	app.addSchema(Ballot);
	app.addSchema(traceSchema);

	// For every route, one that doesn't exist included. CORS comes first, so that a page can read that its address has reached a limit.
	await app.register(cors, crossOrigin);
	await app.register(addressLimiter, { budgets, except: health });

	// No worker starts until there's something to count.
	const pool = new WorkerPool<CountingTasks>(countWorker, countingLimits);
	app.addHook('preClose', async () => {
		setTimeout(() => {
			app.server.closeAllConnections();
		}, stopTime).unref();
		await pool.close();
	});
	const counter = counterWith(pool, budgets);

	// Docker asks every 30 seconds, which would fill the log with lines that say nothing, so only what goes wrong is logged.
	app.get(health, { logLevel: 'warn', schema: { hide: true } }, () => ({ status: 'ok' }));
	for (const route of routes) {
		await app.register(route, { prefix: contractPath, counter });
	}

	return app;
}
