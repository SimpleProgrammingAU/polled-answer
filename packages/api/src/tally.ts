// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The sandbox: `POST /tally` counts the ballots a request gives it, under the rules it gives, as if they were a poll's, and answers with the result and the trace that explains it. Nothing is stored. The request is what the engine's `count` takes, so a path in the engine's input is the same path in the request's body.

import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import {
	count,
	countedSpecVersions,
	InvalidBallotError,
	InvalidInputError,
	type BallotProblem,
	type Count,
	type CountInput,
} from '@polledanswer/engine';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Type, type Static, type TSchema } from 'typebox';

import { ApiError, type ErrorDetail } from './errors.ts';
import { drawLotOrder } from './lot-order.ts';
import { BooleanValue, CountValue, RangeValue, SizeValue } from './method-files.ts';

// The voting methods the engine counts some spec version of, each once.
const countedMethods = [...new Set(countedSpecVersions.map(({ method }) => method))];

/**
A parameter, with a description of what it means, in place of its kind's.
@typeParam Value - The parameter's kind's schema.
@param kind - The kind's schema, from the parameter format.
@param description - What the parameter means.
@returns The schema, for an optional property.
*/
function parameter<Value extends TSchema>(kind: Value, description: string) {
	return Type.Optional(Type.Unsafe<Static<Value>>({ ...kind, description }));
}

/** The parameters of a poll's rules: those of its ballot type that its spec version doesn't fix, and those its spec version adds, each in the parameter format. */
const Parameters = Type.Object(
	{
		/** How many options a ballot marks. */
		marked: parameter(
			CountValue,
			'How many options a ballot marks, as `min` and `max`, each a safe integer of at least 1 or `"all"`. Every ballot type but single choice takes it.',
		),
		/** Whether a ranked ballot may rank options equally. */
		equalRankings: parameter(
			BooleanValue,
			'Whether a ranked ballot may rank options equally, in a group, unless its spec version fixes it.',
		),
		/** A scored ballot's lowest and highest scores. */
		scale: parameter(
			RangeValue,
			"A scored ballot's lowest score, `min`, and its highest, `max`: two safe integers, with `min` less than `max`.",
		),
		/** How many seats the poll fills. */
		seats: parameter(
			SizeValue,
			'How many seats the poll fills, under a voting method that elects several, such as `au-stv-senate`.',
		),
	},
	{
		additionalProperties: false,
		description:
			"The poll's parameters (docs/methods/README.md, \"The parameter format\"): each of its ballot type's that its spec version doesn't fix, and each its spec version adds, and no others.",
	},
);

/** A poll's rules: what its count follows. */
const Rules = Type.Object(
	{
		/** The voting method's identifier. */
		method: Type.Enum(countedMethods, {
			description:
				"The voting method's identifier, such as `instant-runoff`: one the engine counts.",
		}),
		/** The spec version of the voting method to count under. */
		specVersion: Type.Integer({
			minimum: 1,
			description:
				'The spec version of the voting method to count under: one the engine counts, which may be any of them.',
		}),
		/** The poll's parameters. */
		parameters: Parameters,
	},
	{
		additionalProperties: false,
		description:
			'The rules to count under: the voting method, its spec version and its parameters.',
	},
);

// A ballot, checked here only for its shape and what an array's entries are, so that the engine, which checks the rest ballot by ballot, gives its clearer messages. A scored ballot's values are any number or string, so the engine judges each score, and a grade once a spec version counts graded ballots. A list of types fails once, where the value stands.
const Ballot = Type.Unsafe<unknown>({
	type: ['string', 'array', 'object'],
	items: { type: ['string', 'array'], items: { type: 'string' } },
	patternProperties: { '^': { type: ['number', 'string'] } },
	additionalProperties: false,
	description:
		"A ballot, in its voting method's ballot type (docs/methods/ballot-types/1.md): for single choice, an option's identifier; for multi-choice, an array of them; for ranked, an array of them, most preferred first, in which a group of options ranked equally is an array of two or more; and for scored, an object of scores, by option. The schema checks only this much, and the engine the rest.",
});

// A lot order, as a request gives one.
const LotOrder = Type.Array(Type.String(), {
	description:
		'Every option, once, in the order that breaks the ties the rules leave, as tie-break framework version 1 says. Left out, one is drawn at random, and the answer gives it.',
});

/** What `POST /tally` takes: what the engine's `count` takes, with the lot order optional. */
const TallyRequest = Type.Object(
	{
		/** The rules to count under. */
		rules: Rules,
		/** The options to elect from. */
		options: Type.Array(Type.String(), {
			description:
				"The options, each named by its identifier, a string that isn't empty, once, in the order the trace lists totals in.",
		}),
		/** The ballots to count. */
		ballots: Type.Array(Ballot, {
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
A rule a ballot breaks, as a detail of an `invalid_request`.
@param at - Where the ballot is in the request, such as `/body/ballots/2`.
@param problem - The rule it breaks, and where in the ballot.
@returns The detail, at the place in the ballot.
*/
function detailAt(at: string, { path, message }: BallotProblem): ErrorDetail {
	return { path: `${at}${path}`, message };
}

/**
Turns the engine's refusal of a count into an `invalid_request`, saying where in the request the mistake is: each rule an invalid ballot breaks, or the one mistake in anything else. Any other error is the engine's own, and passes through, to be answered as `internal`.
@param error - What the count threw.
@throws An {@link ApiError}, an `invalid_request`, when the engine refused the request, and `error` itself otherwise.
*/
function refuse(error: unknown): never {
	if (error instanceof InvalidBallotError) {
		const at = `/body${error.path}`;
		const details = error.problems.map((problem) => detailAt(at, problem));
		throw new ApiError('invalid_request', 'A ballot is invalid.', { details });
	}
	if (error instanceof InvalidInputError) {
		const details = [{ path: `/body${error.path}`, message: error.message }];
		throw new ApiError('invalid_request', "The request can't be counted.", { details });
	}
	throw error;
}

/**
`POST /tally`, to be registered under `/v1`.
@param app - The app, or the context within it, to add the route to. It must hold trace schema v1, which the answer refers to.
@param _options - Unused: the plugin takes no options.
@param done - Called once the route is added.
@example
```ts
import Fastify from 'fastify';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
const app = Fastify();
app.addSchema(traceSchema);
await app.register(tally, { prefix: '/v1' });
```
*/
export const tally: FastifyPluginCallbackTypebox = (app, _options, done) => {
	app.post(
		'/tally',
		{
			schema: {
				summary: 'Count ballots in the sandbox',
				description:
					"Counts the ballots under the rules given, as if they were a poll's, and answers with the result and the trace that explains it, in trace schema v1. Nothing is stored. The same request, with the same lot order, always gets the same answer. A request that can't be counted, such as one with an invalid ballot or a parameter its spec version doesn't take, is an `invalid_request` whose `details` say where: for an invalid ballot, each rule it breaks, and for anything else, the first mistake found. A ballot whose shape the schema refuses, such as a number, is reported before the engine checks the ballots in order.",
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
				refuse(error);
			}
			return { ...counted, lotOrder };
		},
	);
	done();
};
