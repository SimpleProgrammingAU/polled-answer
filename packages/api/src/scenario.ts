// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A scenario, as `GET /scenarios` and `GET /scenarios/{scenarioId}` serve it: ballots that show a phenomenon of voting methods, and what each voting method elects from them. `pnpm gen:scenarios` writes the scenarios to ../scenarios.json from docs/methods/scenarios/ (scripts/lib/scenarios.ts), with each different ballot written once, and servedScenario writes every ballot out, as the sandbox takes them.

import { Type, type Static } from 'typebox';

import { sourceReference } from './catalogue.ts';
import type { BallotGroup, ScenarioBallotSet, ScenarioFile } from './method-files.ts';

// The responses leave their objects open, as every response does, so none of method-files.ts's schemas, which are closed, is served.

const Licence = Type.Object(
	{
		/** The licence's name. */
		name: Type.String({ description: "The licence's name." }),
		/** Where to read it. */
		url: Type.String({ description: 'Where to read it.' }),
		/** The notice it asks every copy to carry. */
		notice: Type.Optional(
			Type.String({
				description:
					'The notice it asks every copy to carry, so show it wherever the ballots are. Left out when it asks for none.',
			}),
		),
	},
	{ description: 'The terms the ballots are under.' },
);

/**
Where a real election's ballots come from, which both of the scenarios' routes give.
@since 0.2.0
*/
export const Dataset = Type.Object(
	{
		/** The golden dataset's identifier. */
		goldenDataset: Type.String({
			description: "The golden dataset's identifier, from docs/methods/datasets.md.",
		}),
		/** Where the original ballots are. */
		url: Type.String({ description: 'Where the original ballots are.' }),
		/** Who to credit for them. */
		credit: Type.String({ description: 'Who to credit for them.' }),
		/** The terms they're under. */
		licence: Licence,
		/** How the ballots here differ from the original, who changed them, and when. */
		changes: Type.String({
			description:
				'How the ballots here differ from the original, who changed them, and when.',
		}),
	},
	{
		$id: 'Dataset',
		description:
			"Where the ballots come from, and on what terms, when they're a real election's. Left out when they were written for the scenario.",
	},
);

// What the list gives of a scenario: everything but its ballot sets.
const listed = {
	/** Its identifier. */
	id: Type.String({
		description:
			'Its identifier, such as `spoiler-effect`, which never changes, so a page can link to it.',
	}),
	/** Its name. */
	name: Type.String({ description: 'Its name, for a person to read.' }),
	/** Who's voting and on what, without what it shows. */
	scene: Type.Optional(
		Type.String({
			description:
				"Who's voting and on what, in a sentence or two, to read before the ballots are counted, since it gives nothing away of what the scenario shows. Left out when it hasn't been written yet.",
		}),
	),
	/** What it shows, in a sentence. */
	shows: Type.String({ description: 'What it shows, in a sentence.' }),
	/** How its ballots show it. */
	explanation: Type.String({
		description: 'How its ballots show it, in a paragraph of plain text.',
	}),
	/** The works that describe what it shows, or that its ballots come from. */
	sources: Type.Array(sourceReference, {
		description: 'The works that describe what it shows, or that its ballots come from.',
	}),
	/** Where its ballots come from, when they're a real election's. */
	dataset: Type.Optional(Type.Unsafe<Static<typeof Dataset>>(Type.Ref('Dataset'))),
};

/**
A scenario, as the list gives it, without its ballot sets.
@since 0.2.0
*/
export const ListedScenario = Type.Object(listed, {
	description: 'A scenario, without its ballot sets.',
});

const ComparisonRules = Type.Object(
	{
		/** The voting method's identifier. */
		method: Type.String({ description: "The voting method's identifier." }),
		/** The spec version to count under. */
		specVersion: Type.Integer({ description: 'The spec version to count under.' }),
		/** The poll's parameters. */
		parameters: Type.Record(Type.String(), Type.Unknown(), {
			description: "The poll's parameters, by their identifiers.",
		}),
	},
	{ description: 'One set of rules, as the sandbox takes them.' },
);

/**
The body of a request to `POST /compare`.
@since 0.2.0
*/
export const Comparison = Type.Object(
	{
		/** The rules to count under. */
		rules: Type.Array(ComparisonRules, { description: 'The rules to count under.' }),
		/** The options to elect from. */
		options: Type.Array(Type.String(), { description: 'The options to elect from.' }),
		/** The ballots, one by one. */
		ballots: Type.Array(Type.Unknown(), {
			description: 'The ballots, one by one, each as the sandbox takes it.',
		}),
		/** Every option, in the order that breaks ties. */
		lotOrder: Type.Array(Type.String(), {
			description: 'The lot order that breaks the ties the rules leave.',
		}),
	},
	{
		description:
			'The body to send to `POST /v1/compare`, as it is, to count the ballots under every one of the rules. With one of them as its `rules`, in place of the list, it goes to `POST /v1/tally`, which gives the trace that explains the result, and, without the `lotOrder` too, to `POST /v1/chances`, which says how much the result depended on it.',
	},
);

const ElectedUnder = Type.Object(
	{
		/** The voting method's identifier. */
		method: Type.String({ description: "The voting method's identifier." }),
		/** The spec version counted under. */
		specVersion: Type.Integer({ description: 'The spec version counted under.' }),
		/** The options it elects. */
		elected: Type.Array(Type.String(), {
			description: 'The options it elects, in the order its result gives them.',
		}),
	},
	{ description: 'What one voting method elects.' },
);

/**
A ballot set of a scenario.
@since 0.2.0
*/
export const BallotSet = Type.Object(
	{
		/** Its identifier. */
		id: Type.String({
			description: "Its identifier, which no other of the scenario's ballot sets has.",
		}),
		/** What its ballots are. */
		description: Type.String({
			description:
				"What its ballots are, and how they differ from the scenario's other ballot sets.",
		}),
		/** What to send to `POST /compare`. */
		comparison: Comparison,
		/** What each voting method elects. */
		counts: Type.Array(ElectedUnder, {
			description:
				"What each voting method elects, in the order of the comparison's rules, which is the order `POST /v1/compare` answers in.",
		}),
	},
	{
		description:
			'Ballots that are counted together, with their options and lot order. Neither they nor its identifier ever change.',
	},
);

/**
A value {@link BallotSet} accepts.
@since 0.2.0
*/
export type BallotSet = Static<typeof BallotSet>;

/**
A scenario, in full.
@since 0.2.0
*/
export const Scenario = Type.Object(
	{
		...listed,
		/** Its ballot sets. */
		ballotSets: Type.Array(BallotSet, {
			description:
				'Its ballot sets. It has several when what it shows is the difference between them, such as one with an option and one without it.',
		}),
	},
	{ description: 'A scenario, in full.' },
);

/**
A value {@link Scenario} accepts.
@since 0.2.0
*/
export type Scenario = Static<typeof Scenario>;

/**
A scenario in `scenarios.json`: its file, with its identifier and its sources written out.
@since 0.2.0
*/
export type StoredScenario = Omit<ScenarioFile, 'sources'> & Pick<Scenario, 'id' | 'sources'>;

/**
Writes out every ballot of a ballot set.
@param groups - Each different ballot, with how many there are of it.
@returns The ballots, one by one, with those that are the same side by side.
@example
```ts
ballotsIn([{ count: 2, ballot: 'Zoo' }, { count: 1, ballot: 'Museum' }]); // ['Zoo', 'Zoo', 'Museum']
```
@since 0.2.0
*/
export function ballotsIn(groups: readonly BallotGroup[]): unknown[] {
	return groups.flatMap(({ count, ballot }) => Array.from({ length: count }, () => ballot));
}

/**
Writes out a ballot set as the API serves it.
@param ballotSet - The ballot set, as `scenarios.json` holds it.
@returns Its comparison, with each ballot as many times as there are of it, and what each voting method elects.
*/
function servedBallotSet(ballotSet: ScenarioBallotSet): BallotSet {
	const { id, description, options, lotOrder, ballots, counts } = ballotSet;
	return {
		id,
		description,
		comparison: {
			rules: counts.map(({ rules }) => rules),
			options,
			ballots: ballotsIn(ballots),
			lotOrder,
		},
		counts: counts.map(({ rules, elected }) => {
			const { method, specVersion } = rules;
			return { method, specVersion, elected };
		}),
	};
}

/**
Writes out a scenario as the API serves it.
@param stored - The scenario, as `scenarios.json` holds it.
@returns The scenario, with each ballot set as the sandbox takes it.
@example
```ts
const rules = { method: 'plurality', specVersion: 1, parameters: {} };
const ballots = [{ count: 2, ballot: 'Zoo' }, { count: 1, ballot: 'Museum' }];
const options = ['Museum', 'Zoo'];
const ballotSet = { id: 'all', description: 'Every ballot.', options, lotOrder: options, ballots, counts: [{ rules, elected: ['Zoo'] }] };
const { ballotSets } = servedScenario({ id: 'outing', name: 'Outing', shows: 'A majority.', explanation: 'Two of three win.', sources: [], ballotSets: [ballotSet] });
const sent = ballotSets.map(({ comparison }) => comparison.ballots); // [['Zoo', 'Zoo', 'Museum']]
```
@since 0.2.0
*/
export function servedScenario(stored: StoredScenario): Scenario {
	return { ...stored, ballotSets: stored.ballotSets.map((each) => servedBallotSet(each)) };
}
