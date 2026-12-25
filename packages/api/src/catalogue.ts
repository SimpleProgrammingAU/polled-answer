// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The method catalogue, as `GET /methods` serves it: each voting method's catalogue entry and its spec versions together. `pnpm gen:catalogue` writes it to ../catalogue.json from docs/methods/ (scripts/lib/catalogue.ts), all but which spec versions the engine counts, which votingMethodsCounted adds, so that it's always true of the engine that's running.

import type { CountedSpecVersion } from '@polledanswer/engine';
import { Type, type Static } from 'typebox';

import { ParameterKind } from './parameter-format.ts';

/**
Something with an identifier, a name and somewhere to read about it, such as a family.
@param what - What it is, such as `family`, for the descriptions.
@param description - What it is to the voting method, for the schema's description.
@returns Its schema.
*/
function named(what: string, description: string) {
	return Type.Object(
		{
			/** Its identifier. */
			id: Type.String({ description: `The ${what}'s identifier.` }),
			/** Its name. */
			name: Type.String({ description: `The ${what}'s name, for a person to read.` }),
			/**
			Where to read about it.
			@since 0.3.0
			*/
			url: Type.String({ description: `Where to read about the ${what}.` }),
		},
		{ description },
	);
}

/**
A work that supports a claim, written out, and where in it.
@since 0.2.0
*/
export const Source = Type.Object(
	{
		/** The reference's identifier. */
		id: Type.String({ description: "The work's identifier, such as `schulze-2011`." }),
		/** The work, as a reference list gives it. */
		citation: Type.String({
			description: 'The work, as a reference list in APA 7 style gives it, in plain text.',
		}),
		/** Where to read the work. */
		url: Type.Optional(
			Type.String({ description: 'Where to read it. Left out when nowhere is known.' }),
		),
		/** Where in the work the claim is made. */
		at: Type.Optional(
			Type.String({
				description:
					'Where in the work the claim is made, such as `p. 52`, `Section 4.2` or `Table 3`. Left out when no one place makes it.',
			}),
		),
	},
	{ $id: 'Source', description: 'A work that supports a claim, and where in it.' },
);

/**
A value {@link Source} accepts.
@since 0.2.0
*/
export type Source = Static<typeof Source>;

/**
A reference to the shared {@link Source}.
@since 0.2.0
*/
export const sourceReference = Type.Unsafe<Source>(Type.Ref('Source'));

// The works that support a claim: at least one.
const sources = Type.Array(sourceReference, { description: 'The works that say so.' });

/**
Whether a voting method passes a voting criterion, and who says so.
@since 0.2.0
*/
export const ListedCriterion = Type.Object(
	{
		/** The voting criterion. */
		criterion: named('voting criterion', 'The voting criterion.'),
		/** Whether the voting method passes it. */
		passes: Type.Boolean({
			description: 'Whether the voting method passes it, so `false` when it fails it.',
		}),
		/** The works that say so. */
		sources,
	},
	{ description: 'Whether the voting method passes a voting criterion.' },
);

/**
Whether a voting method that elects several is proportional, and who says so.
@since 0.2.0
*/
export const ListedProportionality = Type.Object(
	{
		/** Whether it's proportional. */
		value: Type.Boolean({
			description:
				'Whether every group of voters large enough to fill a share of the seats, who back the same options above the others, wins about that share.',
		}),
		/** The works that say so. */
		sources,
	},
	{ description: "Whether it's proportional. Left out for a voting method that elects one." },
);

/**
A parameter that a poll sets.
@since 0.2.0
*/
export const PollParameter = Type.Object(
	{
		/** Its identifier, which is its name in a poll's rules. */
		id: Type.String({
			description: "Its identifier: its member's name in the `parameters` of a poll's rules.",
		}),
		/** Its name. */
		name: Type.String({ description: 'Its name, for a person to read.' }),
		/** What values it takes: one of {@link ParameterKind}'s, for now. */
		kind: Type.String({
			description:
				"What values it takes, which docs/methods/README.md, \"The parameter format\", gives for each kind. A kind may be added, so a client that doesn't know one can't offer the parameter's values.",
			examples: ParameterKind.enum,
		}),
	},
	{ description: 'A parameter that a poll sets.' },
);

// The values a spec version fixes some of its ballot type's parameters at, by the parameter's identifier.
const FixedParameters = Type.Record(Type.String(), Type.Unknown(), {
	description:
		"The values it fixes some of its ballot type's parameters at, by the parameter's identifier, in the form a poll's value takes. A poll's rules don't hold these. Left out when it fixes none.",
});

/**
A spec version of a voting method.
@since 0.2.0
*/
export const ListedSpecVersion = Type.Object(
	{
		/** Its number, from 1. */
		specVersion: Type.Integer({
			description: "Its number, from 1, as a poll's rules give it.",
		}),
		/** Whether the engine counts it. */
		counted: Type.Boolean({
			description:
				"Whether the engine counts it, so that the sandbox takes it in a poll's rules.",
		}),
		/**
		Where to read it.
		@since 0.3.0
		*/
		url: Type.String({ description: 'Where to read it.' }),
		/** The parameters a poll sets: its ballot type's, less those the spec version fixes, then the spec version's own. */
		parameters: Type.Array(PollParameter, {
			description:
				"The parameters a poll sets, each of which the `parameters` of its rules hold: its ballot type's that the spec version doesn't fix, then those the spec version adds.",
		}),
		/** The values the spec version fixes some of its ballot type's parameters at. */
		fixedParameters: Type.Optional(FixedParameters),
	},
	{ description: 'A spec version, which says exactly how the voting method counts.' },
);

/**
A value {@link ListedSpecVersion} accepts.
@since 0.2.0
*/
export type ListedSpecVersion = Static<typeof ListedSpecVersion>;

/**
A voting method, as the method catalogue lists it.
@since 0.2.0
*/
export const VotingMethod = Type.Object(
	{
		/** Its identifier. */
		id: Type.String({
			description:
				"Its identifier, such as `schulze`, as a poll's rules name it in `method`.",
		}),
		/** Its name. */
		name: Type.String({ description: 'Its name, for a person to read.' }),
		/** Its method family. */
		family: named('method family', 'Its method family, whose counting idea it shares.'),
		/** The ballot type it counts. */
		ballotType: named('ballot type', 'The ballot type it counts.'),
		/** Whether it fills one seat or several. */
		elects: Type.Enum(['one', 'several'], {
			description:
				'Whether it fills one seat or several. Under a party-list method, one option can win several.',
		}),
		/** Whether it's proportional, when it elects several. */
		proportional: Type.Optional(ListedProportionality),
		/** The voting criteria it's known to pass or fail. */
		criteria: Type.Array(ListedCriterion, {
			description:
				"The voting criteria it passes and fails. One that isn't here doesn't apply to it, or has no verdict yet.",
		}),
		/** Its spec versions. */
		specVersions: Type.Array(ListedSpecVersion, {
			description:
				'Its spec versions, the oldest first. Empty when it has none yet, so that nothing counts it.',
		}),
	},
	{ description: 'A voting method.' },
);

/**
A value {@link VotingMethod} accepts.
@since 0.2.0
*/
export type VotingMethod = Static<typeof VotingMethod>;

/**
A spec version in `catalogue.json`, which doesn't say whether the engine counts it.
@since 0.2.0
*/
export type CatalogueSpecVersion = Omit<ListedSpecVersion, 'counted'>;

/**
A voting method in `catalogue.json`.
@since 0.2.0
*/
export type CatalogueMethod = Omit<VotingMethod, 'specVersions'> & {
	/** Its spec versions, the oldest first. */
	readonly specVersions: readonly CatalogueSpecVersion[];
};

/**
Says which spec versions of each voting method the engine counts.
@param catalogue - The voting methods, as `catalogue.json` holds them.
@param counted - Each spec version the engine counts, as its `countedSpecVersions` names them.
@returns The voting methods, in the same order, as `GET /methods` lists them.
@example
```ts
const url = 'https://example.com/';
const method: CatalogueMethod = { id: 'plurality', name: 'Plurality', family: { id: 'plurality', name: 'Plurality voting', url }, ballotType: { id: 'single-choice', name: 'Single choice', url }, elects: 'one', criteria: [], specVersions: [{ specVersion: 1, url, parameters: [] }] };
const [listed] = votingMethodsCounted([method], []);
const isCounted = listed?.specVersions[0]?.counted; // false
```
@since 0.2.0
*/
export function votingMethodsCounted(
	catalogue: readonly CatalogueMethod[],
	counted: readonly Pick<CountedSpecVersion, 'method' | 'specVersion'>[],
): VotingMethod[] {
	return catalogue.map((votingMethod) => {
		return {
			...votingMethod,
			specVersions: votingMethod.specVersions.map(({ specVersion, ...rest }) => {
				return {
					specVersion,
					counted: counted.some(
						(one) => one.method === votingMethod.id && one.specVersion === specVersion,
					),
					...rest,
				};
			}),
		};
	});
}
