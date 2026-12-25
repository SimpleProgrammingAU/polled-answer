// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the sandbox's routes share: the schemas of what they count. `POST /tally` counts ballots under one poll's rules (tally.ts), `POST /compare` the same ballots under each of several (compare.ts), and `POST /chances` under one poll's rules, for how much the result depended on the lot order (chances.ts). Each takes what the engine's `count` does, so a path in the engine's input is a path in the request's body, but for the rules, which `POST /compare` lists, and the lot order, which `POST /chances` doesn't take.

import { countedSpecVersions } from '@polledanswer/engine';
import { Type, type Static, type TSchema } from 'typebox';

import { requestLimits, sandboxLimits } from './limits.ts';
import { parameterValues } from './parameter-format.ts';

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
			parameterValues.count,
			'How many options a ballot marks, as `min` and `max`, each a safe integer of at least 1 or `"all"`. Every ballot type but single choice takes it.',
		),
		/** Whether a ranked ballot may rank options equally. */
		equalRankings: parameter(
			parameterValues.boolean,
			'Whether a ranked ballot may rank options equally, in a group, unless its spec version fixes it.',
		),
		/** A scored ballot's lowest and highest scores. */
		scale: parameter(
			parameterValues.range,
			"A scored ballot's lowest score, `min`, and its highest, `max`: two safe integers, with `min` less than `max`.",
		),
		/** How many seats the poll fills. */
		seats: parameter(
			parameterValues.size,
			'How many seats the poll fills, under a voting method that elects several, such as `au-stv-senate`.',
		),
	},
	{
		additionalProperties: false,
		description:
			"The poll's parameters (docs/methods/README.md, \"The parameter format\"): each of its ballot type's that its spec version doesn't fix, and each its spec version adds, and no others.",
	},
);

/**
A poll's rules: what its count follows. A shared schema, which a route refers to with {@link rulesReference}.
@since 0.2.0
*/
export const Rules = Type.Object(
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
		$id: 'Rules',
		additionalProperties: false,
		description:
			'The rules to count under: the voting method, its spec version and its parameters.',
	},
);

/**
A value {@link Rules} accepts.
@since 0.2.0
*/
export type Rules = Static<typeof Rules>;

// The longest an option's identifier is, wherever a request holds one.
const identifierLength = { maxLength: sandboxLimits.identifierLength };

/**
A ballot, checked only for its shape, its size and what an array's entries are, so that the engine, which checks the rest ballot by ballot, gives its clearer messages. A scored ballot's values are any number or string, so the engine judges each score, and a grade once a spec version counts graded ballots. A list of types fails once, where the value stands. A shared schema, which a route refers to with {@link ballotReference}.
@since 0.2.0
*/
export const Ballot = Type.Unsafe<unknown>({
	$id: 'Ballot',
	type: ['string', 'array', 'object'],
	...identifierLength,
	maxItems: sandboxLimits.options,
	items: {
		type: ['string', 'array'],
		...identifierLength,
		maxItems: sandboxLimits.options,
		items: { type: 'string', ...identifierLength },
	},
	maxProperties: sandboxLimits.options,
	propertyNames: { type: 'string', ...identifierLength },
	patternProperties: { '^': { type: ['number', 'string'], ...identifierLength } },
	additionalProperties: false,
	description:
		"A ballot, in its voting method's ballot type (docs/methods/ballot-types/1.md): for single choice, an option's identifier; for multi-choice, an array of them; for ranked, an array of them, most preferred first, in which a group of options ranked equally is an array of two or more; and for scored, an object of scores, by option. The schema checks only this much, and the engine the rest.",
});

/**
A reference to the shared {@link Rules}.
@since 0.2.0
*/
export const rulesReference = Type.Unsafe<Rules>(Type.Ref('Rules'));

/**
A reference to the shared {@link Ballot}.
@since 0.2.0
*/
export const ballotReference = Type.Unsafe<unknown>(Type.Ref('Ballot'));

/**
What each route's description ends with, since a body's size is the one limit its schema can't give.
@since 0.2.0
*/
export const limitsNote = `The body is at most ${String(requestLimits.bodyLimit / 1024)} KB, and the schema gives the most of everything in it.`;

/**
The options to elect from, as a request gives them.
@since 0.2.0
*/
export const Options = Type.Array(Type.String(identifierLength), {
	maxItems: sandboxLimits.options,
	description:
		"The options, each named by its identifier, a string that isn't empty, once, in the order a trace lists totals in.",
});

/**
A lot order, as a request gives one.
@since 0.2.0
*/
export const LotOrder = Type.Array(Type.String(identifierLength), {
	maxItems: sandboxLimits.options,
	description:
		'Every option, once, in the order that breaks the ties the rules leave, as tie-break framework version 1 says. Left out, one is drawn at random, and the answer gives it.',
});
