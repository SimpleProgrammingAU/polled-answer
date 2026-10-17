// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The voting method catalogue. Its voting methods are specified in phase 2 and built in phase 4, so until then the list is always empty, but its query, page and errors already follow the conventions.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

import { errorResponses, HttpError } from './errors.ts';
import { pageOf, PageQuery } from './pagination.ts';

/** `GET /methods`, to be registered under `/v1`. */
export const methods: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.get(
		'/methods',
		{
			schema: {
				summary: 'List the voting methods',
				description: 'Always empty until phase 4 adds the voting methods.',
				querystring: PageQuery,
				response: {
					200: pageOf(
						Type.Never({ description: 'A voting method, defined in phase 4.' }),
						'One page of voting methods.',
					),
					...errorResponses,
				},
			},
		},
		(request) => {
			if (request.query.cursor !== undefined) {
				throw new HttpError(400, 'invalid_request', 'No such cursor.');
			}
			return { items: [], nextCursor: null };
		},
	);
	done();
};
