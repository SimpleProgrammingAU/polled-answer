// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The sandbox's `POST /chances`, which says how much a result depended on the lot order: for each option, the share of all possible lot orders under which a count of the same ballots, under the same rules, elects it. Nothing is stored. The request is what `POST /tally` takes, but for the lot order, since the answer is about every one of them.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

import type { SandboxOptions } from './counter.ts';
import { sampleSizes, sandboxLimits, smallPoll } from './limits.ts';
import { ballotReference, limitsNote, Options, rulesReference } from './sandbox.ts';

/** What `POST /chances` takes: what `POST /tally` does, but for the lot order. */
const ChancesRequest = Type.Object(
	{
		/** The rules to count under. */
		rules: rulesReference,
		/** The options to elect from. */
		options: Options,
		/** The ballots to count. */
		ballots: Type.Array(ballotReference, {
			maxItems: sandboxLimits.ballots,
			description:
				'The ballots, each valid under the rules, in any order. With none at all, every option ties, and the lot order alone decides.',
		}),
	},
	{ additionalProperties: false },
);

/** What `POST /chances` answers with. */
const ChancesResponse = Type.Object(
	{
		/** The version of the tally engine that counted the ballots. */
		engineVersion: Type.String({
			description: 'The version of the tally engine that counted the ballots.',
		}),
		/** Every option's chance. */
		chances: Type.Record(
			Type.String(),
			Type.String({ pattern: '^(?:0|[1-9][0-9]*)/[1-9][0-9]*$' }),
			{
				description:
					"Every option's chance, by its identifier: the share of lot orders under which it's elected, to any seat, as a fraction in lowest terms, such as `1/3`. It's `1/1` for an option that every lot order elects, and `0/1` for one that none does. So they add up to how many options a count elects. When `exact` is false, they're shares of the lot orders tried, so `1/1` means only that none of those went another way.",
			},
		),
		/** Whether the chances are over every possible lot order. */
		exact: Type.Boolean({
			description:
				'Whether the chances are over every possible lot order. When false, they are over a sample of them, and `lotOrders` says how many.',
		}),
		/** How many lot orders were tried. */
		lotOrders: Type.Optional(
			Type.Integer({
				minimum: 1,
				description:
					'How many lot orders were tried, when that was only a sample of them. Left out when the chances are exact.',
			}),
		),
	},
	{
		description:
			"Each option's chance. It says how much the result depended on the lot order, and nothing about how the voters might have voted, so it isn't a margin of error.",
	},
);

/**
`POST /chances`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the route to. It must hold the sandbox's shared schemas.
@param options - What counts for it.
@param done - Called once the route is added.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
app.addSchema({ $id: 'Rules', type: 'object' });
app.addSchema({ $id: 'Ballot', type: ['string', 'array', 'object'] });
await app.register(chances, { prefix: '/v1', counter: () => Promise.reject(new Error('Nothing counts here.')) });
```
@since 0.3.0
*/
export const chances: FastifyPluginCallbackTypebox<SandboxOptions> = (app, { counter }, done) => {
	app.post(
		'/chances',
		{
			schema: {
				summary: 'Show how much a result depended on the lot order',
				description: `Gives each option's chance: the share of all possible lot orders under which a count of the ballots, under the rules given, elects it. A lot order breaks the ties that the rules leave, so where one decided which option was elected, another could have elected another. Nothing is stored. The chances are exact wherever that takes few enough counts, and an exact chance of \`1/1\` means that every lot order elects the option. Where it would take too many, such as when many options tie to be excluded, they come from a sample of ${String(sampleSizes.small)} lot orders, or ${String(sampleSizes.large)} for a poll of more than ${String(smallPoll.options)} options or ${String(smallPoll.ballots)} ballots, and \`exact\` is false. A chance of \`1/1\` then means only that none of those went another way. The sample is always the same for the same options, so the same request always gets the same answer. It takes no \`lotOrder\`: \`POST /v1/tally\` counts under one. A request that can't be counted is refused as \`POST /v1/tally\` refuses it. ${limitsNote}`,
				body: ChancesRequest,
				response: { 200: ChancesResponse },
			},
		},
		(request, reply) => counter('countChances', request.body, reply),
	);
	done();
};
