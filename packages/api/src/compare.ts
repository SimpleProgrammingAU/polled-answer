// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The sandbox's `POST /compare`, which counts one set of ballots under each of several rules, so that a difference between the results comes from the rules: the ballots are the same, every voting method counts their ballot type, and every count breaks its ties with the same lot order. Nothing is stored. It gives each result without its trace, which can be far larger: `POST /tally` gives one, for the same rules, ballots and lot order.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import {
	count,
	countedSpecVersions,
	InvalidBallotError,
	type BallotTypeId,
	type CountInput,
} from '@polledanswer/engine';
import type { Result } from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Type } from 'typebox';

import { ApiError, errorContentOf, type ErrorBody, type ErrorDetail } from './errors.ts';
import { sandboxLimits } from './limits.ts';
import { drawLotOrder } from './lot-order.ts';
import {
	ballotReference,
	limitsNote,
	LotOrder,
	Options,
	refusalOf,
	rulesReference,
	type Rules,
} from './sandbox.ts';

// The ballot type each voting method counts, the same for each of its spec versions.
const ballotTypes = new Map<string, BallotTypeId>(
	countedSpecVersions.map(({ method, ballotType }) => [method, ballotType]),
);

/** What `POST /compare` takes: what `POST /tally` does, with a list of rules. */
const CompareRequest = Type.Object(
	{
		/** The rules to count under, one count for each. */
		rules: Type.Array(rulesReference, {
			minItems: 1,
			maxItems: sandboxLimits.rules,
			description:
				'The rules to count under, one count for each, in the order the answer gives them. Every voting method must count the same ballot type. One may appear more than once, such as with other parameters.',
		}),
		/** The options to elect from. */
		options: Options,
		/** The ballots to count. */
		ballots: Type.Array(ballotReference, {
			maxItems: sandboxLimits.ballots,
			description:
				'The ballots, in any order, which every count counts. Rules under which one is invalid get an error in place of a result. None at all is counted too, and the lot order decides.',
		}),
		/** The lot order that breaks every count's ties. */
		lotOrder: Type.Optional(LotOrder),
	},
	{ additionalProperties: false },
);

// A count's result, as trace schema v1 defines it, and why there's none, as every error response holds it.
const resultReference = Type.Unsafe<Result>(Type.Ref(`${traceSchema.$id}#/$defs/Result`));
const errorReference = Type.Unsafe<ErrorBody['error']>(Type.Ref('ErrorBody#/properties/error'));

// Which count an entry of the answer is, whether it has a result or an error.
const identity = {
	/** The voting method's identifier. */
	method: Type.String({
		description: "The voting method's identifier, as its rules in the request give it.",
	}),
	/** The spec version counted under. */
	specVersion: Type.Integer({
		description: 'The spec version counted under, as its rules in the request give it.',
	}),
};

/** A count that gives a result. */
const CountWithResult = Type.Object(
	{
		...identity,
		/** What the count gives. */
		result: resultReference,
	},
	{ description: 'A count, with its result.' },
);

/** A count that can't be made, because a ballot is invalid under its rules. */
const CountWithError = Type.Object(
	{
		...identity,
		/** Why the ballots can't be counted. */
		error: errorReference,
	},
	{
		description:
			"A count that can't be made, because a ballot is invalid under its rules, with the `error` that `POST /v1/tally` would answer with for them.",
	},
);

/** What `POST /compare` answers with. */
const CompareResponse = Type.Object(
	{
		/** Each count, in the order the request gives the rules. */
		counts: Type.Array(Type.Union([CountWithResult, CountWithError]), {
			description:
				'Each count, in the order the request gives the rules, with its `result` or, when a ballot is invalid under its rules, an `error`.',
		}),
		/** The lot order every count used. */
		lotOrder: Type.Array(Type.String(), {
			description:
				'The lot order every count broke its ties with: the one the request gave, or the one drawn for it. `POST /v1/tally`, given it and the rules of one count, gives the trace that explains its result.',
		}),
	},
	{ description: 'The counts, side by side, and the lot order they share.' },
);

/**
Checks that every voting method counts the same ballot type. The ballots can't show that one doesn't: `['alice', 'bob']` is valid as a multi-choice ballot and as a ranked one, and means something different as each, so counts under both would differ for a reason that has nothing to do with their rules.
@param rules - The request's rules.
@throws An {@link ApiError}, an `invalid_request`, when they don't, at each voting method that counts another ballot type than the first does.
*/
function checkBallotTypes(rules: readonly Rules[]): void {
	const counted = rules.map(({ method }) => ({ method, ballotType: ballotTypes.get(method) }));
	const first = counted[0];
	const details: ErrorDetail[] = [];
	for (const [index, { method, ballotType }] of counted.entries()) {
		if (ballotType !== first?.ballotType) {
			details.push({
				path: `/body/rules/${String(index)}/method`,
				message: `${method} counts ${String(ballotType)} ballots, but ${String(first?.method)} counts ${String(first?.ballotType)} ones.`,
			});
		}
	}
	if (details.length > 0) {
		throw new ApiError(
			'invalid_request',
			'Every voting method in a comparison must count the same ballot type.',
			{ details },
		);
	}
}

/** What every count of a comparison shares: all of the engine's input but the rules. */
interface SharedInput {
	readonly options: readonly string[];
	readonly ballots: readonly unknown[];
	readonly lotOrder: readonly string[];
}

/**
Counts the ballots under one of the request's rules.
@param rules - The voting method, spec version and parameters to count under.
@param rulesAt - Where the request's body holds them, such as `/rules/1`.
@param shared - The options, ballots and lot order, which every count shares.
@returns The count's result, or, when a ballot is invalid under the rules, the error that `POST /tally` would answer with.
@throws An {@link ApiError}, an `invalid_request`, when the mistake is in the rules, the options or the lot order, whatever the ballots are.
@throws An {@link Error} of any other kind, as the engine throws it, which only a bug does.
*/
function countUnder(rules: Rules, rulesAt: string, shared: SharedInput) {
	const { method, specVersion } = rules;
	try {
		// The schema checks the request's shape, and the engine everything else, such as whether the spec version takes each parameter.
		const { result } = count({ rules, ...shared } as CountInput);
		return { method, specVersion, result };
	} catch (error) {
		const refusal = refusalOf(error, rulesAt);
		if (error instanceof InvalidBallotError) {
			return { method, specVersion, error: errorContentOf(refusal) };
		}
		throw refusal;
	}
}

/**
`POST /compare`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the route to. It must hold the sandbox's shared schemas, `ErrorBody`, and trace schema v1, which the answer refers to.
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
app.addSchema({ $id: 'ErrorBody', type: 'object', properties: { error: { type: 'object' } } });
await app.register(compare, { prefix: '/v1' });
```
*/
export const compare: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.post(
		'/compare',
		{
			schema: {
				summary: 'Compare voting methods in the sandbox',
				description: `Counts the same ballots under each of the rules given, as if they were a poll's, and answers with each result, side by side. Nothing is stored. Every count uses the same lot order, so a difference between two results comes from their rules, never from chance. Each result is the one \`POST /v1/tally\` gives for the same rules, ballots and lot order, which also gives the trace that explains it. Every voting method must count the same ballot type, such as ranked ballots. When a ballot is invalid under some of the rules, such as one that ranks options equally under \`instant-runoff\`, those counts have an \`error\` in place of a \`result\`, and the rest are still answered: the status is 200 even when every count has an error. Any other mistake is an \`invalid_request\` for the whole request, such as a parameter that a spec version doesn't take, or a ballot in the shape of no ballot type, such as a number. ${limitsNote}`,
				body: CompareRequest,
				response: { 200: CompareResponse },
			},
		},
		(request) => {
			const { rules, options, ballots } = request.body;
			checkBallotTypes(rules);
			const lotOrder = request.body.lotOrder ?? drawLotOrder(options);
			const shared = { options, ballots, lotOrder };
			const counts = rules.map((each, index) =>
				countUnder(each, `/rules/${String(index)}`, shared),
			);
			return { counts, lotOrder };
		},
	);
	done();
};
