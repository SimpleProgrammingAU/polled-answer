// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The parameter format's kinds, and the form of each one's values (docs/methods/README.md, "The parameter format"). The sandbox takes a poll's parameters in it, and method-files.ts checks the files that define or fix one.

import { Type, type Static, type TSchema } from 'typebox';

/**
What values a parameter takes: one of the parameter format's kinds, whose rules docs/methods/README.md, "The parameter format", gives.
@since 0.2.0
*/
export const ParameterKind = Type.Enum(['boolean', 'count', 'range', 'labels', 'size'], {
	description:
		'What values the parameter takes. Each kind\'s rules are in docs/methods/README.md, "The parameter format".',
});

/**
A value {@link ParameterKind} accepts.
@since 0.2.0
*/
export type ParameterKind = Static<typeof ParameterKind>;

// One end of a count: a safe integer of at least 1, or "all", the poll's number of options.
const countEnd = Type.Union(
	[Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), Type.Literal('all')],
	{ description: 'A safe integer of at least 1, or `"all"`, the number of options.' },
);

// One end of a range: a safe integer.
const rangeEnd = Type.Integer({
	minimum: Number.MIN_SAFE_INTEGER,
	maximum: Number.MAX_SAFE_INTEGER,
	description: 'A safe integer.',
});

/**
Each kind's values, as a schema. A schema can't say everything that a kind's rules do, such as that a range's `min` is less than its `max`.
@since 0.3.0
*/
export const parameterValues = {
	/** `true` or `false`. */
	boolean: Type.Boolean({ description: '`true` or `false`.' }),
	/** How many of the poll's options, at least and at most. */
	count: Type.Object(
		{
			/** The fewest. */
			min: countEnd,
			/** The most. */
			max: countEnd,
		},
		{
			additionalProperties: false,
			description:
				"How many of the poll's options, at least and at most. An integer larger than the number of options stands for the number of options, and read that way, `min` is no more than `max`.",
		},
	),
	/** The lowest and the highest of a range of integers. */
	range: Type.Object(
		{
			/** The lowest. */
			min: rangeEnd,
			/** The highest. */
			max: rangeEnd,
		},
		{
			additionalProperties: false,
			description: 'Two safe integers, with `min` less than `max`.',
		},
	),
	/** Strings, in an order that the parameter gives a meaning to. */
	labels: Type.Array(Type.String({ minLength: 1 }), {
		minItems: 2,
		uniqueItems: true,
		description:
			'Two or more strings, all different and none empty, in an order that the parameter gives a meaning to.',
	}),
	/** A number of things, such as seats. */
	size: Type.Integer({
		minimum: 1,
		maximum: Number.MAX_SAFE_INTEGER,
		description: 'A safe integer of at least 1, such as a number of seats.',
	}),
} as const satisfies Readonly<Record<ParameterKind, TSchema>>;

/**
A `count` parameter's value, as {@link parameterValues} has it.
@since 0.2.0
*/
export type CountValue = Static<typeof parameterValues.count>;

/**
A `range` parameter's value, as {@link parameterValues} has it.
@since 0.2.0
*/
export type RangeValue = Static<typeof parameterValues.range>;
