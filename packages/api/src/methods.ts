// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The voting method catalogue. Its voting methods are specified in phase 2 and built in phase 4, so until then the list is always empty, but its query, page and errors already follow the conventions.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

import { ApiError } from './errors.ts';
import { pageOf, PageQuery } from './pagination.ts';

/**
`GET /methods`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the route to.
@param _options - Unused: the plugin takes no options.
@param done - Called once the route is added.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
await app.register(methods, { prefix: '/v1' });
```
*/
export const methods: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.get(
		'/methods',
		{
			schema: {
				summary: 'List the voting methods',
				description: 'Always empty until phase 4 adds the voting methods.',
				querystring: PageQuery,
				response: {
					// Open until phase 4 gives a voting method its fields, so that narrowing it then doesn't fail a client that checks responses against this version.
					200: pageOf(
						Type.Object({}, { description: 'A voting method, defined in phase 4.' }),
						'One page of voting methods.',
					),
				},
			},
		},
		(request) => {
			if (request.query.cursor !== undefined) {
				throw new ApiError('invalid_request', 'No such cursor.');
			}
			return { items: [], nextCursor: null };
		},
	);
	done();
};
