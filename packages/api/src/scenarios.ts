// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// `GET /scenarios`, which lists the scenarios, and `GET /scenarios/{scenarioId}`, which gives one in full. They serve ../scenarios.json, which is made from docs/methods/scenarios/ (scenario.ts), so the API's image needs nothing from there. Unlike a voting method, a scenario has a route of its own, since its ballots can fill a request to the sandbox.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

import stored from '../scenarios.json' with { type: 'json' };
import { ApiError } from './errors.ts';
import { pageOf, PageQuery, pagesOf } from './pagination.ts';
import { ListedScenario, Scenario, servedScenario, type StoredScenario } from './scenario.ts';

// The file's type is what TypeScript infers from its values. `pnpm check:methods` holds the file to what scenario.ts describes.
const served = (stored as readonly StoredScenario[]).map((scenario) => servedScenario(scenario));

const scenarioById = new Map(served.map((scenario) => [scenario.id, scenario]));

// Each without its ballot sets, which the list leaves out.
const pageFor = pagesOf(
	served.map(({ ballotSets: _, ...listed }) => listed),
	({ id }) => id,
);

/** The path parameters of one scenario's route. */
const ScenarioParameters = Type.Object(
	{
		/** The scenario's identifier. */
		scenarioId: Type.String({
			description:
				"The scenario's identifier, as the list gives it, such as `spoiler-effect`.",
		}),
	},
	{ additionalProperties: false },
);

/**
`GET /scenarios` and `GET /scenarios/{scenarioId}`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the routes to. It must hold the shared schemas of what the scenarios cite and where real ballots come from.
@param _options - Unused: the plugin takes no options.
@param done - Called once the routes are added.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
app.addSchema({ $id: 'Source', type: 'object' });
app.addSchema({ $id: 'Dataset', type: 'object' });
await app.register(scenarios, { prefix: '/v1' });
```
@since 0.2.0
*/
export const scenarios: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.get(
		'/scenarios',
		{
			schema: {
				summary: 'List the scenarios',
				description:
					"The scenarios: ballots chosen to show a phenomenon of voting methods, such as the spoiler effect, or taken from a real election. Each is listed with what it shows and its sources, but without its ballots, which `GET /v1/scenarios/{scenarioId}` gives. In order of the scenarios' identifiers, by character code.",
				querystring: PageQuery,
				response: { 200: pageOf(ListedScenario, 'One page of scenarios.') },
			},
		},
		(request) => pageFor(request.query),
	);
	app.get(
		'/scenarios/:scenarioId',
		{
			schema: {
				summary: 'Get a scenario',
				description:
					"One scenario in full, with its ballot sets. Each has a `comparison`, ready to send to `POST /v1/compare` as it is, and says what each voting method elects. An identifier that isn't a scenario's is a `not_found`.",
				params: ScenarioParameters,
				response: { 200: Scenario },
			},
		},
		(request) => {
			const scenario = scenarioById.get(request.params.scenarioId);
			if (scenario === undefined) {
				throw new ApiError('not_found', 'No such scenario.');
			}
			return scenario;
		},
	);
	done();
};
