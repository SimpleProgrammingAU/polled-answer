// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The shapes of the machine-readable files in docs/methods/, which hold only values (ADR 0012). Only the ballot types' `<n>.json` has one yet. `pnpm check:methods` checks the files against them, and phase 4's `GET /methods` will read the files.

import { Ajv2020 } from 'ajv/dist/2020.js';
import { Type, type Static } from 'typebox';

// A name, for a person to read, which a page's heading repeats exactly: no space at either end.
const Name = Type.String({
	pattern: String.raw`^\S(?:.*\S)?$`,
	description: 'For a person to read. A heading that names it repeats it exactly.',
});

/** What values a parameter takes: one of the parameter format's kinds, whose rules docs/methods/README.md, "The parameter format", gives. */
export const ParameterKind = Type.Enum(['boolean', 'count', 'range', 'labels'], {
	description:
		"What values the parameter takes. The parameter format's README gives each kind's rules.",
});

/** A value {@link ParameterKind} accepts. */
export type ParameterKind = Static<typeof ParameterKind>;

/** A parameter that a ballot type or a voting method takes, in the parameter format. */
export const Parameter = Type.Object(
	{
		/** Its identifier: camelCase, since it's a field in a poll's parameter values (docs/api-conventions.md, "Resources and fields"). */
		id: Type.String({
			pattern: '^[a-z][a-zA-Z0-9]*$',
			description: "camelCase, since it's a field in a poll's parameter values.",
		}),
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
		/** The parameters it takes, which a voting method fixes or leaves to the poll. */
		parameters: Type.Array(Parameter, {
			description:
				'The parameters it takes, which a voting method fixes or leaves to the poll.',
		}),
	},
	{ additionalProperties: false, description: 'One ballot type.' },
);

/** A value {@link BallotType} accepts. */
export type BallotType = Static<typeof BallotType>;

/** A version of the ballot types' machine-readable parts: `docs/methods/ballot-types/<n>.json`. */
export const BallotTypesFile = Type.Object(
	{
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
const isBallotTypesFile = ajv.compile<BallotTypesFile>(BallotTypesFile);

/**
Finds the identifiers that a list repeats.
@param ids - The identifiers, in order.
@param at - A JSON Pointer to the list they come from, for the messages.
@returns A message for each identifier after its first appearance, or none.
*/
function repeats(ids: readonly string[], at: string): string[] {
	return ids.flatMap((id, index) => {
		const first = ids.indexOf(id);
		return first === index
			? []
			: [`${at}/${String(index)}/id repeats "${id}", from ${at}/${String(first)}.`];
	});
}

/**
Checks a version of the ballot types' machine-readable parts, as parsed from its JSON. It must have {@link BallotTypesFile}'s shape, no two ballot types may share an identifier, and no ballot type may have two parameters with one identifier.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
ballotTypesFileErrors({ ballotTypes: [{ id: 'Ranked', name: 'Ranked', parameters: [] }] }); // ['file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"']
```
*/
export function ballotTypesFileErrors(file: unknown): string[] {
	if (!isBallotTypesFile(file)) {
		return ajv
			.errorsText(isBallotTypesFile.errors, { dataVar: 'file', separator: '\n' })
			.split('\n');
	}
	return [
		...repeats(
			file.ballotTypes.map(({ id }) => id),
			'file/ballotTypes',
		),
		...file.ballotTypes.flatMap(({ parameters }, index) => {
			return repeats(
				parameters.map(({ id }) => id),
				`file/ballotTypes/${String(index)}/parameters`,
			);
		}),
	];
}
