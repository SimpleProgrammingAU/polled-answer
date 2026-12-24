// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// `GET /methods`, the method catalogue. It serves ../catalogue.json, which is made from docs/methods/ (catalogue.ts), so the API's image needs nothing from there.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { countedSpecVersions } from '@polledanswer/engine';

import catalogue from '../catalogue.json' with { type: 'json' };
import { VotingMethod, votingMethodsCounted, type CatalogueMethod } from './catalogue.ts';
import { pageOf, PageQuery, pagesOf } from './pagination.ts';

// The file's type is what TypeScript infers from its values, whose `elects` is any string. `pnpm check:methods` holds the file to what catalogue.ts describes.
const pageFor = pagesOf(
	votingMethodsCounted(catalogue as readonly CatalogueMethod[], countedSpecVersions),
	({ id }) => id,
);

/**
`GET /methods`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the route to. It must hold the shared schema of what the catalogue cites.
@param _options - Unused: the plugin takes no options.
@param done - Called once the route is added.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
app.addSchema({ $id: 'Source', type: 'object' });
await app.register(methods, { prefix: '/v1' });
```
*/
export const methods: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.get(
		'/methods',
		{
			schema: {
				summary: 'List the voting methods',
				description:
					"The method catalogue: every voting method Polled Answer describes, with its method family, its ballot type, the voting criteria it passes and fails, and its spec versions. A spec version that the engine counts can be given to the sandbox, with the `parameters` it lists. A voting method with no spec version yet is listed too. Each family, ballot type, voting criterion and spec version has a `url`, where a person can read about it. In order of the voting methods' identifiers, by character code.",
				querystring: PageQuery,
				response: { 200: pageOf(VotingMethod, 'One page of voting methods.') },
			},
		},
		(request) => pageFor(request.query),
	);
	done();
};
