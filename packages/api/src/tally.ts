// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The sandbox's `POST /tally`, which counts the ballots a request gives it, under the rules it gives, as if they were a poll's, and answers with the result and the trace that explains it. Nothing is stored. The request is what the engine's `count` takes, so a path in the engine's input is the same path in the request's body.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { count, type Count, type CountInput } from '@polledanswer/engine';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Type } from 'typebox';

import { sandboxLimits } from './limits.ts';
import { drawLotOrder } from './lot-order.ts';
import {
	ballotReference,
	limitsNote,
	LotOrder,
	Options,
	refusalOf,
	rulesReference,
} from './sandbox.ts';

/** What `POST /tally` takes: what the engine's `count` takes, with the lot order optional. */
const TallyRequest = Type.Object(
	{
		/** The rules to count under. */
		rules: rulesReference,
		/** The options to elect from. */
		options: Options,
		/** The ballots to count. */
		ballots: Type.Array(ballotReference, {
			maxItems: sandboxLimits.ballots,
			description:
				'The ballots, each valid under the rules, in any order. None at all is counted too, and the lot order decides.',
		}),
		/** The lot order that breaks the count's ties. */
		lotOrder: Type.Optional(LotOrder),
	},
	{ additionalProperties: false },
);

/** What `POST /tally` answers with. */
const TallyResponse = Type.Object(
	{
		/** What the count gives. */
		result: Type.Ref(`${traceSchema.$id}#/$defs/Result`),
		/** How the count reached its result. */
		trace: Type.Ref(traceSchema.$id),
		/** The lot order the count used. */
		lotOrder: Type.Array(Type.String(), {
			description:
				'The lot order the count broke its ties with: the one the request gave, or the one drawn for it.',
		}),
	},
	{ description: 'The count: its result, the trace that explains it, and its lot order.' },
);

/**
`POST /tally`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the route to. It must hold the sandbox's shared schemas, and trace schema v1, which the answer refers to.
@param _options - Unused: the plugin takes no options.
@param done - Called once the route is added.
@example
```ts
import Fastify from 'fastify';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
const app = Fastify();
app.addSchema(traceSchema);
app.addSchema({ $id: 'Rules', type: 'object' });
app.addSchema({ $id: 'Ballot', type: ['string', 'array', 'object'] });
await app.register(tally, { prefix: '/v1' });
```
*/
export const tally: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.post(
		'/tally',
		{
			schema: {
				summary: 'Count ballots in the sandbox',
				description: `Counts the ballots under the rules given, as if they were a poll's, and answers with the result and the trace that explains it, in trace schema v1. Nothing is stored. The same request, with the same lot order, always gets the same answer. A request that can't be counted, such as one with an invalid ballot or a parameter its spec version doesn't take, is an \`invalid_request\` whose \`details\` say where: for an invalid ballot, each rule it breaks, and for anything else, the first mistake found. A ballot whose shape the schema refuses, such as a number, is reported before the engine checks the ballots in order. ${limitsNote}`,
				body: TallyRequest,
				response: { 200: TallyResponse },
			},
		},
		(request) => {
			const { rules, options, ballots } = request.body;
			const lotOrder = request.body.lotOrder ?? drawLotOrder(options);
			// The schema checks the request's shape, and the engine everything else, such as whether the spec version takes each parameter.
			const input = { rules, options, ballots, lotOrder } as CountInput;
			let counted: Count;
			try {
				counted = count(input);
			} catch (error) {
				throw refusalOf(error);
			}
			return { ...counted, lotOrder };
		},
	);
	done();
};
