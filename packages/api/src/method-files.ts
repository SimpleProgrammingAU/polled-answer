// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The shapes of the machine-readable files in docs/methods/, which hold only values (ADR 0012). Only the ballot types' `<n>.json` has one yet. `pnpm check:methods` checks the files against them, and phase 4's `GET /methods` will read the files.

import { Ajv2020, type DefinedError } from 'ajv/dist/2020.js';
import { Type, type Static } from 'typebox';

import { escapeToken } from './json-pointer.ts';

// A name, for a person to read, with no space at either end, so that a heading repeating it can match it exactly.
const Name = Type.String({
	pattern: String.raw`^\S(?:.*\S)?$`,
	description: 'For a person to read, with no space at either end.',
});

// A parameter's identifier: camelCase, since it's a field in a poll's parameter values (docs/api-conventions.md, "Resources and fields").
const ParameterId = Type.String({
	pattern: '^[a-z][a-zA-Z0-9]*$',
	description: "camelCase, since it's a field in a poll's parameter values.",
});

/** What values a parameter takes: one of the parameter format's kinds, whose rules docs/methods/README.md, "The parameter format", gives. */
export const ParameterKind = Type.Enum(['boolean', 'count', 'range', 'labels'], {
	description:
		'What values the parameter takes. Each kind\'s rules are in docs/methods/README.md, "The parameter format".',
});

/** A value {@link ParameterKind} accepts. */
export type ParameterKind = Static<typeof ParameterKind>;

/** A parameter that a ballot type or a voting method takes, in the parameter format. */
export const Parameter = Type.Object(
	{
		/** Its identifier, which is camelCase. */
		id: ParameterId,
		/** Its name, for a person to read. */
		name: Name,
		/** What values it takes. */
		kind: ParameterKind,
	},
	{
		additionalProperties: false,
		description: 'A parameter that a ballot type or a voting method takes.',
	},
);

/** A value {@link Parameter} accepts. */
export type Parameter = Static<typeof Parameter>;

/** One ballot type, in a version of the ballot types. */
export const BallotType = Type.Object(
	{
		/** Its identifier, which catalogue entries name: lowercase kebab-case (docs/methods/README.md, "Identifiers"). */
		id: Type.String({
			pattern: '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$',
			description: 'Lowercase kebab-case. Catalogue entries name the ballot type by it.',
		}),
		/** Its name, which its section's heading repeats. */
		name: Name,
		/** The identifiers of the parameters it takes, which a voting method fixes or leaves to the poll. */
		parameters: Type.Array(ParameterId, {
			description:
				"The identifiers of the parameters it takes, from the file's `parameters`. A voting method fixes each or leaves it to the poll.",
		}),
	},
	{ additionalProperties: false, description: 'One ballot type.' },
);

/** A value {@link BallotType} accepts. */
export type BallotType = Static<typeof BallotType>;

/** A version of the ballot types' machine-readable parts: `docs/methods/ballot-types/<n>.json`. */
export const BallotTypesFile = Type.Object(
	{
		/** Every parameter that a ballot type takes, defined once. */
		parameters: Type.Array(Parameter, {
			description: 'Every parameter that a ballot type takes, defined once.',
		}),
		/** The ballot types, in the order their page defines them. */
		ballotTypes: Type.Array(BallotType, {
			minItems: 1,
			description: 'The ballot types, in the order their page defines them.',
		}),
	},
	{
		additionalProperties: false,
		description: "A version of the ballot types' machine-readable parts.",
	},
);

/** A value {@link BallotTypesFile} accepts. */
export type BallotTypesFile = Static<typeof BallotTypesFile>;

const ajv = new Ajv2020({ allErrors: true });
const validate = ajv.compile<BallotTypesFile>(BallotTypesFile);

/**
Whether a value has {@link BallotTypesFile}'s shape. {@link ballotTypesFileErrors} checks more than the shape, and says what's wrong.
@param value - The value, such as a file's contents, parsed.
@returns Whether it has the shape.
@example
```ts
isBallotTypesFile({ parameters: [], ballotTypes: [{ id: 'single-choice', name: 'Single choice', parameters: [] }] }); // true
```
*/
export function isBallotTypesFile(value: unknown): value is BallotTypesFile {
	return validate(value);
}

/**
Says what's wrong with a value, against the schema, naming the field that's extra or missing where there is one.
@param error - One of Ajv's errors.
@returns The message, starting with a JSON Pointer to the place from `file`.
*/
function schemaError(error: DefinedError): string {
	const at = `file${error.instancePath}`;
	switch (error.keyword) {
		case 'additionalProperties': {
			return `${at}/${escapeToken(error.params.additionalProperty)} isn't a field the schema allows.`;
		}
		case 'required': {
			return `${at}/${escapeToken(error.params.missingProperty)} is missing.`;
		}
		default: {
			return `${at} ${String(error.message)}`;
		}
	}
}

/**
Finds the values that a list repeats.
@param values - The values, in order.
@param pointerTo - Gives a JSON Pointer to a value from its index, for the messages.
@returns A message for each value after its first appearance, or none.
*/
function repeatedValueErrors(
	values: readonly string[],
	pointerTo: (index: number) => string,
): string[] {
	return values.flatMap((value, index) => {
		const first = values.indexOf(value);
		return first === index
			? []
			: [`${pointerTo(index)} repeats "${value}", from ${pointerTo(first)}.`];
	});
}

/**
Finds the parameters that a ballot type takes but the file doesn't define, and those the file defines but no ballot type takes.
@param file - The file, which has its shape.
@returns A message for each, or none.
*/
function parameterReferenceErrors(file: BallotTypesFile): string[] {
	const defined = new Set(file.parameters.map(({ id }) => id));
	const taken = new Set(file.ballotTypes.flatMap(({ parameters }) => parameters));
	return [
		...file.ballotTypes.flatMap(({ parameters }, typeIndex) => {
			return parameters.flatMap((id, index) => {
				return defined.has(id)
					? []
					: [
							`file/ballotTypes/${String(typeIndex)}/parameters/${String(index)} names "${id}", which file/parameters doesn't define.`,
						];
			});
		}),
		...file.parameters.flatMap(({ id }, index) => {
			return taken.has(id)
				? []
				: [`file/parameters/${String(index)} defines "${id}", which no ballot type takes.`];
		}),
	];
}

/**
Checks a version of the ballot types' machine-readable parts, as parsed from its JSON. It must have {@link BallotTypesFile}'s shape. Each parameter is defined once, and every ballot type takes only parameters the file defines, each once. Every parameter the file defines is taken by a ballot type, and no two ballot types share an identifier or a name.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
ballotTypesFileErrors({ parameters: [], ballotTypes: [{ id: 'ranked', name: 'Ranked', parameters: ['marked'] }] }); // ['file/ballotTypes/0/parameters/0 names "marked", which file/parameters doesn\'t define.']
```
*/
export function ballotTypesFileErrors(file: unknown): string[] {
	if (!isBallotTypesFile(file)) {
		// Ajv sets `errors` whenever a value fails, and reads them as the errors of the keywords it defines, as its docs advise for reading their params.
		return (validate.errors as DefinedError[]).map((error) => schemaError(error));
	}
	return [
		...repeatedValueErrors(
			file.parameters.map(({ id }) => id),
			(index) => `file/parameters/${String(index)}/id`,
		),
		...repeatedValueErrors(
			file.ballotTypes.map(({ id }) => id),
			(index) => `file/ballotTypes/${String(index)}/id`,
		),
		...repeatedValueErrors(
			file.ballotTypes.map(({ name }) => name),
			(index) => `file/ballotTypes/${String(index)}/name`,
		),
		...file.ballotTypes.flatMap(({ parameters }, typeIndex) => {
			return repeatedValueErrors(
				parameters,
				(index) => `file/ballotTypes/${String(typeIndex)}/parameters/${String(index)}`,
			);
		}),
		...parameterReferenceErrors(file),
	];
}
