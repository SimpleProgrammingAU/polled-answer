// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import swagger from '@fastify/swagger';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import Fastify, { type FastifyServerOptions } from 'fastify';

import manifest from '../package.json' with { type: 'json' };
import { ErrorBody, errorBody, toErrorResponse } from './errors.ts';
import { methods } from './methods.ts';

/**
Builds the API, ready to `listen` or `inject` into.
@param options - Fastify's options, such as its logger.
@returns The app, with its plugins loaded.
*/
export async function buildApp(options: FastifyServerOptions = {}) {
	const app = Fastify({
		...options,
		// Fastify's default strips properties a schema doesn't list. The conventions reject them.
		ajv: { customOptions: { removeAdditional: false } },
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
		// Shared schemas keep their `$id`, which Fastify requires them to have, as their name under
		// components.schemas.
		refResolver: { buildLocalReference: (json) => json.$id as string },
	});
	app.addSchema(ErrorBody);

	app.setErrorHandler((error, request, reply) => {
		const { status, body } = toErrorResponse(error);
		if (status >= 500) {
			request.log.error({ err: error }, 'request failed');
		}
		return reply.code(status).send(body);
	});
	app.setNotFoundHandler((request, reply) => {
		return reply
			.code(404)
			.send(errorBody('not_found', `No route for ${request.method} ${request.url}.`));
	});

	app.get('/health', { schema: { hide: true } }, () => ({ status: 'ok' }));
	await app.register(methods, { prefix: '/v1' });

	return app;
}
