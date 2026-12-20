// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The shapes of the machine-readable files in docs/methods/, which hold only values (ADR 0012): the ballot types' `<n>.json`, each family's `<family>.json`, each voting method's catalogue entry, `method.json`, and its spec versions' `<n>.json`, the reference list, `references.json`, and each scenario's `<scenario>.json`. `pnpm check:methods` checks the files against them, `pnpm gen:catalogue` makes what `GET /methods` serves from them (catalogue.ts), and `pnpm gen:scenarios` what `GET /scenarios` does (scenario.ts).

import { isDeepStrictEqual } from 'node:util';

import { Ajv2020, type DefinedError, type ValidateFunction } from 'ajv/dist/2020.js';
import { Type, type Static, type TSchema } from 'typebox';

import { escapeToken } from './json-pointer.ts';

// Text with no space at either end, so that a heading repeating it can match it exactly.
const textPattern = String.raw`^\S(?:.*\S)?$`;

/** The pattern of every identifier in docs/methods/ but a parameter's: lowercase kebab-case, as docs/methods/README.md, "Identifiers", has it. */
export const identifierPattern = '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$';

/**
A string for a person to read, with no space at either end.
@param description - What it holds, for the schema's description.
@returns Its schema.
*/
function text(description: string) {
	return Type.String({ pattern: textPattern, description });
}

/**
A lowercase kebab-case identifier, such as a family's or a reference's.
@param description - What it identifies, for the schema's description.
@returns Its schema.
*/
function identifier(description: string) {
	return Type.String({ pattern: identifierPattern, description });
}

// A name, for a person to read, with no space at either end, so that a heading repeating it can match it exactly.
const Name = text('For a person to read, with no space at either end.');

// A parameter's identifier: camelCase, since it's a field in a poll's parameter values (docs/api-conventions.md, "Resources and fields").
const ParameterId = Type.String({
	pattern: '^[a-z][a-zA-Z0-9]*$',
	description: "camelCase, since it's a field in a poll's parameter values.",
});

/** What values a parameter takes: one of the parameter format's kinds, whose rules docs/methods/README.md, "The parameter format", gives. */
export const ParameterKind = Type.Enum(['boolean', 'count', 'range', 'labels', 'size'], {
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

/** A `boolean` parameter's value, in the parameter format. */
export const BooleanValue = Type.Boolean({ description: '`true` or `false`.' });

// One end of a count: a safe integer of at least 1, or "all", the poll's number of options.
const countEnd = Type.Union(
	[Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), Type.Literal('all')],
	{ description: 'A safe integer of at least 1, or `"all"`, the number of options.' },
);

/** A `count` parameter's value, in the parameter format: how many of the poll's options, at least and at most. */
export const CountValue = Type.Object(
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
);

/** A value {@link CountValue} accepts. */
export type CountValue = Static<typeof CountValue>;

// One end of a range: a safe integer.
const rangeEnd = Type.Integer({
	minimum: Number.MIN_SAFE_INTEGER,
	maximum: Number.MAX_SAFE_INTEGER,
	description: 'A safe integer.',
});

/** A `range` parameter's value, in the parameter format. */
export const RangeValue = Type.Object(
	{
		/** The lowest. */
		min: rangeEnd,
		/** The highest. */
		max: rangeEnd,
	},
	{ additionalProperties: false, description: 'Two safe integers, with `min` less than `max`.' },
);

/** A value {@link RangeValue} accepts. */
export type RangeValue = Static<typeof RangeValue>;

/** A `labels` parameter's value, in the parameter format. */
export const LabelsValue = Type.Array(Type.String({ minLength: 1 }), {
	minItems: 2,
	uniqueItems: true,
	description:
		'Two or more strings, all different and none empty, in an order that the parameter gives a meaning to.',
});

/** A `size` parameter's value, in the parameter format. */
export const SizeValue = Type.Integer({
	minimum: 1,
	maximum: Number.MAX_SAFE_INTEGER,
	description: 'A safe integer of at least 1, such as a number of seats.',
});

/** One ballot type, in a version of the ballot types. */
export const BallotType = Type.Object(
	{
		/** Its identifier, which catalogue entries name: lowercase kebab-case (docs/methods/README.md, "Identifiers"). */
		id: identifier('Lowercase kebab-case. Catalogue entries name the ballot type by it.'),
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

/** A person who wrote or edited a work that a reference cites. */
export const Person = Type.Object(
	{
		/** Their family name, as the work gives it. */
		family: text('Their family name, as the work gives it.'),
		/** Their given names or initials, which the reference list shortens to initials. Left out for someone known by one name. */
		given: Type.Optional(
			text(
				'Their given names or initials, which the reference list shortens to initials. Left out for someone known by one name.',
			),
		),
	},
	{ additionalProperties: false, description: 'A person who wrote or edited a work.' },
);

/** A value {@link Person} accepts. */
export type Person = Static<typeof Person>;

/**
A list of people, in the order the work gives them.
@param description - Who they are, for the schema's description.
@returns Its schema.
*/
function people(description: string) {
	return Type.Array(Person, { minItems: 1, description });
}

// The fields every reference has.
const referenceId = identifier(
	'Lowercase kebab-case, such as `zwicker-2016`. Catalogue entries cite the reference by it, and pages link to it as `references.md#<id>`.',
);
const year = Type.Integer({ minimum: 1, maximum: 9999, description: 'The year it was published.' });
const title = text('Its title, in the case the reference list gives it.');
const doi = Type.String({
	pattern: String.raw`^10\.\d{4,9}/[^\s<>]+$`,
	description:
		'Its DOI, without `https://doi.org/`, such as `10.1007/978-3-642-20441-8_3`, with no `<` or `>`, which would end its link.',
});
const url = Type.String({
	pattern: String.raw`^https://[^\s<>]+$`,
	description: 'Where to read it: an https URL, with no `<` or `>`, which would end its link.',
});
const edition = Type.Integer({
	minimum: 2,
	description: "Its edition, when it isn't the first.",
});

/** A reference to a journal article. */
export const ArticleReference = Type.Object(
	{
		/** Its identifier. */
		id: referenceId,
		/** What kind of work it is. */
		type: Type.Literal('article', { description: 'A journal article.' }),
		/** Its authors. */
		authors: people('Its authors.'),
		/** The year it was published. */
		year,
		/** Its title. */
		title,
		/** The journal's name. */
		containerTitle: text("The journal's name."),
		/** The journal's volume, if it numbers its volumes. */
		volume: Type.Optional(text("The journal's volume, if it numbers its volumes.")),
		/** The journal's issue, if it numbers its issues. */
		issue: Type.Optional(text("The journal's issue, if it numbers its issues.")),
		/** Its pages, such as `267–303`. */
		pages: text('Its pages, such as `267–303`.'),
		/** Its DOI, if it has one. */
		doi: Type.Optional(doi),
		/** Where to read it, if it has no DOI. */
		url: Type.Optional(url),
	},
	{ additionalProperties: false, description: 'A journal article.' },
);

/** A reference to a chapter in an edited book. */
export const ChapterReference = Type.Object(
	{
		/** Its identifier. */
		id: referenceId,
		/** What kind of work it is. */
		type: Type.Literal('chapter', { description: 'A chapter in an edited book.' }),
		/** The chapter's authors. */
		authors: people("The chapter's authors."),
		/** The year the book was published. */
		year,
		/** The chapter's title. */
		title,
		/** The book's editors. */
		editors: people("The book's editors."),
		/** The book's title. */
		containerTitle: text("The book's title."),
		/** The book's edition, when it isn't the first. */
		edition: Type.Optional(edition),
		/** The chapter's pages in the book, such as `19–91`. */
		pages: text("The chapter's pages in the book, such as `19–91`."),
		/** The book's publisher. */
		publisher: text("The book's publisher."),
		/** The chapter's DOI, if it has one. */
		doi: Type.Optional(doi),
		/** Where to read it, if it has no DOI. */
		url: Type.Optional(url),
	},
	{ additionalProperties: false, description: 'A chapter in an edited book.' },
);

/** A reference to a book. */
export const BookReference = Type.Object(
	{
		/** Its identifier. */
		id: referenceId,
		/** What kind of work it is. */
		type: Type.Literal('book', { description: 'A book.' }),
		/** Its authors. */
		authors: people('Its authors.'),
		/** The year it was published. */
		year,
		/** Its title. */
		title,
		/** Its edition, when it isn't the first. */
		edition: Type.Optional(edition),
		/** Its publisher. */
		publisher: text('Its publisher.'),
		/** Its DOI, if it has one. */
		doi: Type.Optional(doi),
		/** Where to read it, if it has no DOI. */
		url: Type.Optional(url),
	},
	{ additionalProperties: false, description: 'A book.' },
);

/** A reference to an Act, or another piece of legislation. */
export const LegislationReference = Type.Object(
	{
		/** Its identifier. */
		id: referenceId,
		/** What kind of work it is. */
		type: Type.Literal('legislation', {
			description: 'An Act, or another piece of legislation.',
		}),
		/** Its title, with its year, such as `Commonwealth Electoral Act 1918`. */
		title: text('Its title, with its year, such as `Commonwealth Electoral Act 1918`.'),
		/** Its jurisdiction, abbreviated as Australian citations do, such as `Cth` or `Tas`. */
		jurisdiction: text(
			'Its jurisdiction, abbreviated as Australian citations do, such as `Cth` or `Tas`.',
		),
		/** The version it cites, such as `Compilation No. 79`, when it cites one. */
		version: Type.Optional(
			text('The version it cites, such as `Compilation No. 79`, when it cites one.'),
		),
		/** Where to read it. */
		url,
	},
	{ additionalProperties: false, description: 'An Act, or another piece of legislation.' },
);

/** A reference to a page on a website. */
export const WebpageReference = Type.Object(
	{
		/** Its identifier. */
		id: referenceId,
		/** What kind of work it is. */
		type: Type.Literal('webpage', { description: 'A page on a website.' }),
		/** Its authors, when it names any. Otherwise its publisher is its author. */
		authors: Type.Optional(
			people('Its authors, when it names any. Otherwise its publisher is its author.'),
		),
		/** The year it was published, when it gives one. */
		year: Type.Optional(year),
		/** Its title. */
		title,
		/** The website's name, or the organisation that publishes it. */
		publisher: text("The website's name, or the organisation that publishes it."),
		/** When it was read, as `YYYY-MM-DD`, for a page whose content changes. */
		accessed: Type.Optional(
			Type.String({
				pattern: String.raw`^\d{4}-\d{2}-\d{2}$`,
				description: 'When it was read, as `YYYY-MM-DD`, for a page whose content changes.',
			}),
		),
		/** Where to read it. */
		url,
	},
	{ additionalProperties: false, description: 'A page on a website.' },
);

// Each kind of reference, by its `type`.
const referenceKinds = {
	article: ArticleReference,
	chapter: ChapterReference,
	book: BookReference,
	legislation: LegislationReference,
	webpage: WebpageReference,
} as const;

/** A work that the method specs, catalogue entries and scenarios cite, in fields that the reference list renders in APA 7 style. Its `type` says which fields it has. */
export const Reference = Type.Union(
	[ArticleReference, ChapterReference, BookReference, LegislationReference, WebpageReference],
	{
		description: 'A work that the method specs, catalogue entries and scenarios cite.',
	},
);

/** A value {@link Reference} accepts. */
export type Reference = Static<typeof Reference>;

/** The reference list: `docs/methods/references.json`. */
export const ReferencesFile = Type.Object(
	{
		/** Every work that a method spec, catalogue entry or scenario cites, each once. */
		references: Type.Array(Reference, {
			minItems: 1,
			description:
				'Every work that a method spec, catalogue entry or scenario cites, each once.',
		}),
	},
	{ additionalProperties: false, description: 'The reference list.' },
);

/** A value {@link ReferencesFile} accepts. */
export type ReferencesFile = Static<typeof ReferencesFile>;

/** A citation of a reference, by its identifier, at a place in the work when the claim sits in one. */
export const Citation = Type.Object(
	{
		/** The reference's identifier, from the reference list. */
		reference: identifier("The reference's identifier, from the reference list."),
		/** Where in the work, in APA's forms, such as `p. 52`, `pp. 52–53`, `Section 4.2` or `Table 3`. */
		at: Type.Optional(
			text(
				"Where in the work, in APA's forms, such as `p. 52`, `pp. 52–53` or `Section 4.2`.",
			),
		),
	},
	{ additionalProperties: false, description: 'A citation of a reference.' },
);

/** A value {@link Citation} accepts. */
export type Citation = Static<typeof Citation>;

// The citations that support a claim: at least one.
const sources = Type.Array(Citation, {
	minItems: 1,
	description: 'The citations that support it.',
});

/** A family's machine-readable parts: `docs/methods/families/<family>.json`. */
export const FamilyFile = Type.Object(
	{
		/** Its name, which its page's title repeats. */
		name: Name,
	},
	{ additionalProperties: false, description: "A family's machine-readable parts." },
);

/** A value {@link FamilyFile} accepts. */
export type FamilyFile = Static<typeof FamilyFile>;

/** Whether a voting method passes a voting criterion, with the sources that say so. */
export const CriterionVerdict = Type.Object(
	{
		/** The voting criterion's identifier, from `criteria.md`. */
		criterion: identifier("The voting criterion's identifier, from `criteria.md`."),
		/** Whether the voting method passes it. */
		passes: Type.Boolean({ description: 'Whether the voting method passes it.' }),
		/** The citations that say so. */
		sources,
	},
	{
		additionalProperties: false,
		description: 'Whether a voting method passes a voting criterion.',
	},
);

/** A value {@link CriterionVerdict} accepts. */
export type CriterionVerdict = Static<typeof CriterionVerdict>;

/** Whether a voting method that elects several is proportional, with the sources that say so. */
export const Proportionality = Type.Object(
	{
		/** Whether it's proportional, as docs/methods/README.md, "A catalogue entry", means it. */
		value: Type.Boolean({
			description:
				'Whether it\'s proportional, as docs/methods/README.md, "A catalogue entry", means it.',
		}),
		/** The citations that say so. */
		sources,
	},
	{
		additionalProperties: false,
		description: 'Whether a voting method that elects several is proportional.',
	},
);

/** A value {@link Proportionality} accepts. */
export type Proportionality = Static<typeof Proportionality>;

/** A voting method's catalogue entry: `docs/methods/specs/<method>/method.json`. */
export const CatalogueEntry = Type.Object(
	{
		/** Its name, which its spec versions' titles repeat. */
		name: Name,
		/** Its family's identifier. */
		family: identifier("Its family's identifier."),
		/** The identifier of the ballot type it counts. */
		ballotType: identifier('The identifier of the ballot type it counts.'),
		/** Whether it fills one seat or several. Under a party-list method, one option can win several. */
		elects: Type.Enum(['one', 'several'], {
			description:
				'Whether it fills one seat or several. Under a party-list method, one option can win several.',
		}),
		/** Whether it's proportional: only for a voting method that elects several. */
		proportional: Type.Optional(Proportionality),
		/** The voting criteria it passes and fails. */
		criteria: Type.Array(CriterionVerdict, {
			description: 'The voting criteria it passes and fails.',
		}),
		/** The parameters it's expected to add to its ballot type's, until its first spec version defines them. */
		expectedParameters: Type.Optional(
			Type.Array(Parameter, {
				description:
					"The parameters it's expected to add to its ballot type's, until its first spec version defines them.",
			}),
		),
	},
	{ additionalProperties: false, description: "A voting method's catalogue entry." },
);

/** A value {@link CatalogueEntry} accepts. */
export type CatalogueEntry = Static<typeof CatalogueEntry>;

/** A place in a voting method's count where options can tie, which a spec version declares (docs/methods/tie-breaks/1.md, "Tie-break points"). */
export const TieBreakPoint = Type.Object(
	{
		/** Its identifier: the id GitHub gives its `###` heading under `## Tie-break points`, in the spec version's page. */
		id: identifier(
			"The id GitHub gives its ### heading under ## Tie-break points, in the spec version's page.",
		),
	},
	{
		additionalProperties: false,
		description: "A place in a voting method's count where options can tie.",
	},
);

/** A value {@link TieBreakPoint} accepts. */
export type TieBreakPoint = Static<typeof TieBreakPoint>;

// A value a spec version fixes one of its ballot type's parameters at, which only the parameter's kind can check.
const fixedValue = Type.Unknown({
	description:
		"In the form of the parameter's kind, which the version of the ballot types gives.",
});

/** A spec version's machine-readable parts, which a poll freezes with it: `docs/methods/specs/<method>/<n>.json`. */
export const SpecVersionFile = Type.Object(
	{
		/** The version of the ballot types it relies on. */
		ballotTypesVersion: Type.Integer({
			minimum: 1,
			description: 'The version of the ballot types it relies on.',
		}),
		/** The version of the tie-break framework it relies on. */
		tieBreaksVersion: Type.Integer({
			minimum: 1,
			description: 'The version of the tie-break framework it relies on.',
		}),
		/** The parameters a poll sets, besides its ballot type's, such as the number of seats. */
		parameters: Type.Array(Parameter, {
			description:
				"The parameters a poll sets, besides its ballot type's, such as the number of seats.",
		}),
		/** The values it fixes some of its ballot type's parameters at, by the parameter's identifier, when it fixes any. A poll sets each of the ballot type's parameters that isn't here. */
		fixedParameters: Type.Optional(
			Type.Record(ParameterId, fixedValue, {
				minProperties: 1,
				additionalProperties: false,
				description:
					"The values it fixes some of its ballot type's parameters at, by the parameter's identifier. A poll sets each of the ballot type's parameters that isn't here. Left out when it fixes none.",
			}),
		),
		/** Its tie-break points, each defined under a heading in its page. */
		tieBreakPoints: Type.Array(TieBreakPoint, {
			description: 'Its tie-break points, each defined under a heading in its page.',
		}),
	},
	{
		additionalProperties: false,
		description: "A spec version's machine-readable parts, which a poll freezes with it.",
	},
);

/** A value {@link SpecVersionFile} accepts. */
export type SpecVersionFile = Static<typeof SpecVersionFile>;

/** A ballot set's rules, as the sandbox takes them. The scenarios' tests count under them, so the engine checks the rest. */
export const ScenarioRules = Type.Object(
	{
		/** The voting method's identifier. */
		method: identifier("The voting method's identifier."),
		/** The spec version of the voting method to count under. */
		specVersion: Type.Integer({
			minimum: 1,
			description: 'The spec version of the voting method to count under.',
		}),
		/** The parameters a poll sets under it, by their identifiers, in the form of each one's kind. */
		parameters: Type.Record(ParameterId, Type.Unknown(), {
			additionalProperties: false,
			description:
				"The parameters a poll sets under it, by their identifiers, in the form of each one's kind.",
		}),
	},
	{ additionalProperties: false, description: 'The rules to count a ballot set under.' },
);

/** A value {@link ScenarioRules} accepts. */
export type ScenarioRules = Static<typeof ScenarioRules>;

/** What a ballot set's ballots elect under one set of rules. */
export const ScenarioCount = Type.Object(
	{
		/** The rules to count under. */
		rules: ScenarioRules,
		/** The options they elect, in the order the result gives them. */
		elected: Type.Array(Type.String(), {
			minItems: 1,
			description: 'The options they elect, in the order the result gives them.',
		}),
	},
	{
		additionalProperties: false,
		description: "What a ballot set's ballots elect under one set of rules.",
	},
);

/** Ballots that are all the same, written once. */
export const BallotGroup = Type.Object(
	{
		/** How many of the ballots there are. */
		count: Type.Integer({ minimum: 1, description: 'How many of the ballots there are.' }),
		/** The ballot, in the shape its ballot type gives (docs/methods/ballot-types/1.md). */
		ballot: Type.Unsafe<unknown>({
			type: ['string', 'array', 'object'],
			description:
				'The ballot, in the shape its ballot type gives (docs/methods/ballot-types/1.md).',
		}),
	},
	{ additionalProperties: false, description: 'Ballots that are all the same, written once.' },
);

/** A value {@link BallotGroup} accepts. */
export type BallotGroup = Static<typeof BallotGroup>;

/** Ballots that are counted together, with their options and lot order, and what each set of rules elects from them. */
export const ScenarioBallotSet = Type.Object(
	{
		/** Its identifier, which no other ballot set of the scenario has. */
		id: identifier('Its identifier, which no other ballot set of the scenario has.'),
		/** What the ballots are, and how they differ from the scenario's other ballot sets. */
		description: text(
			"What the ballots are, and how they differ from the scenario's other ballot sets.",
		),
		/** The options to elect from. */
		options: Type.Array(Type.String({ minLength: 1 }), {
			minItems: 1,
			description: 'The options to elect from.',
		}),
		/** Every option, in the order that breaks the ties the rules leave. */
		lotOrder: Type.Array(Type.String({ minLength: 1 }), {
			minItems: 1,
			description: 'Every option, in the order that breaks the ties the rules leave.',
		}),
		/** The ballots, with those that are the same grouped. */
		ballots: Type.Array(BallotGroup, {
			minItems: 1,
			description: 'The ballots, with those that are the same grouped.',
		}),
		/** The rules to count the ballots under, with what each elects. */
		counts: Type.Array(ScenarioCount, {
			minItems: 1,
			description: 'The rules to count the ballots under, with what each elects.',
		}),
	},
	{
		additionalProperties: false,
		description:
			'Ballots that are counted together, with their options and lot order, and what each set of rules elects from them.',
	},
);

/** A value {@link ScenarioBallotSet} accepts. */
export type ScenarioBallotSet = Static<typeof ScenarioBallotSet>;

/** The terms a golden dataset's ballots are under. */
export const DatasetLicence = Type.Object(
	{
		/** The licence's name. */
		name: text("The licence's name."),
		/** Where to read it. */
		url,
		/** The notice it asks every copy to carry, when it asks for one. */
		notice: Type.Optional(
			text('The notice it asks every copy to carry, when it asks for one.'),
		),
	},
	{ additionalProperties: false, description: "The terms a golden dataset's ballots are under." },
);

/** Where a real election's ballots come from, and on what terms. */
export const ScenarioDataset = Type.Object(
	{
		/** The golden dataset's identifier, from `datasets.md`. */
		goldenDataset: identifier("The golden dataset's identifier, from `datasets.md`."),
		/** Where the original ballots are. */
		url,
		/** Who to credit for them. */
		credit: text('Who to credit for them.'),
		/** The terms they're under. */
		licence: DatasetLicence,
		/** How the scenario's ballots differ from the original, who changed them, and when. */
		changes: text(
			"How the scenario's ballots differ from the original, who changed them, and when.",
		),
	},
	{
		additionalProperties: false,
		description: "Where a real election's ballots come from, and on what terms.",
	},
);

/** A scenario: `docs/methods/scenarios/<scenario>.json`. */
export const ScenarioFile = Type.Object(
	{
		/** Its name. */
		name: Name,
		/** What it shows, in a sentence. */
		shows: text('What it shows, in a sentence.'),
		/** How its ballots show it, in a paragraph of plain text. */
		explanation: text('How its ballots show it, in a paragraph of plain text.'),
		/** The citations that support it. */
		sources,
		/** Where its ballots come from, when they're a golden dataset's. */
		dataset: Type.Optional(ScenarioDataset),
		/** Its ballot sets. */
		ballotSets: Type.Array(ScenarioBallotSet, {
			minItems: 1,
			description: 'Its ballot sets.',
		}),
	},
	{ additionalProperties: false, description: 'A scenario.' },
);

/** A value {@link ScenarioFile} accepts. */
export type ScenarioFile = Static<typeof ScenarioFile>;

// A ballot is a string, an array or an object, by its ballot type, which Ajv's strict mode otherwise refuses.
const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true });

/**
Compiles a schema, once, for checking values against it.
@typeParam Schema - The schema's type, which gives the type of the values it accepts.
@param schema - One of this module's TypeBox schemas.
@returns The function that checks a value, and narrows its type when it passes.
@throws An {@link Error} from Ajv when it can't compile the schema, which would be a mistake in this module.
*/
function compile<Schema extends TSchema>(schema: Schema): ValidateFunction<Static<Schema>> {
	return ajv.compile<Static<Schema>>(schema);
}

const validateBallotTypes = compile(BallotTypesFile);
const validateReferences = compile(ReferencesFile);
const validateFamily = compile(FamilyFile);
const validateEntry = compile(CatalogueEntry);
const validateSpecVersion = compile(SpecVersionFile);
const validateScenario = compile(ScenarioFile);
const validateBoolean = compile(BooleanValue);
const validateCount = compile(CountValue);
const validateRange = compile(RangeValue);
const validateLabels = compile(LabelsValue);
const validateSize = compile(SizeValue);
const validateByType = new Map(
	Object.entries(referenceKinds).map(([type, schema]) => [type, compile(schema)]),
);

// A reference with only its `type` checked, and any other fields allowed.
const ListedReference = Type.Object(
	{
		/** Which kind of reference it is. */
		type: Type.Enum(Object.keys(referenceKinds), {
			description: 'Which kind of reference it is.',
		}),
	},
	{ description: 'A reference, with only its `type` checked.' },
);

// The reference list's shape with each reference's own fields left out, so that a reference's errors come from the kind its `type` names, rather than from every kind.
const validateReferenceList = compile(
	Type.Object(
		{
			/** The references, each with only its `type` checked. */
			references: Type.Array(ListedReference, {
				minItems: 1,
				description: 'The references, each with only its `type` checked.',
			}),
		},
		{ additionalProperties: false, description: 'The reference list.' },
	),
);

/**
Says what's wrong with a value, against the schema, naming the field that's extra or missing where there is one.
@param error - One of Ajv's errors.
@param at - A JSON Pointer, from `file`, to the value that was checked.
@returns The message, starting with a JSON Pointer to the place from `file`.
*/
function schemaError(error: DefinedError, at = ''): string {
	const place = `file${at}${error.instancePath}`;
	switch (error.keyword) {
		case 'additionalProperties': {
			return `${place}/${escapeToken(error.params.additionalProperty)} isn't a field the schema allows.`;
		}
		case 'required': {
			return `${place}/${escapeToken(error.params.missingProperty)} is missing.`;
		}
		default: {
			return `${place} ${String(error.message)}`;
		}
	}
}

/**
Checks a value against a compiled schema.
@param validate - The function {@link compile} gave for the schema.
@param value - What to check, such as a file's contents, parsed.
@param at - A JSON Pointer, from `file`, to the value.
@returns A message for each problem, or none.
*/
function schemaErrors(validate: ValidateFunction, value: unknown, at = ''): string[] {
	// Ajv sets `errors` whenever a value fails, and reads them as the errors of the keywords it defines, as its docs advise for reading their params.
	return validate(value)
		? []
		: (validate.errors as DefinedError[]).map((error) => schemaError(error, at));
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
Finds the ballots that a ballot set writes more than once, rather than with how many there are of them. An object's scores are compared in any order, and an array's options in theirs.
@param groups - Each ballot, with how many there are of it.
@param pointer - A JSON Pointer to the groups, for the messages.
@returns A message for each ballot after its first appearance, or none.
*/
function repeatedBallotErrors(groups: readonly BallotGroup[], pointer: string): string[] {
	return groups.flatMap(({ ballot }, index) => {
		const first = groups.findIndex((group) => isDeepStrictEqual(group.ballot, ballot));
		return first === index
			? []
			: [
					`${pointer}/${String(index)}/ballot is the same as ${pointer}/${String(first)}/ballot. Write it once, with how many there are of it.`,
				];
	});
}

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
	return validateBallotTypes(value);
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
		return schemaErrors(validateBallotTypes, file);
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

/**
Whether a value has {@link ReferencesFile}'s shape. {@link referencesFileErrors} checks more than the shape, and says what's wrong.
@param value - The value, such as a file's contents, parsed.
@returns Whether it has the shape.
@example
```ts
isReferencesFile({ references: [{ id: 'aec', type: 'webpage', title: 'Counting the votes', publisher: 'Australian Electoral Commission', url: 'https://www.aec.gov.au/' }] }); // true
```
*/
export function isReferencesFile(value: unknown): value is ReferencesFile {
	return validateReferences(value);
}

/**
Checks each reference in a reference list that fails its shape against the kind its `type` names, so the messages speak to that kind alone.
@param file - The file's contents, parsed, which don't have the shape.
@returns A message for each problem, or none.
*/
function referenceShapeErrors(file: unknown): string[] {
	const listed =
		typeof file === 'object' && file !== null && 'references' in file ? file.references : [];
	const references: readonly unknown[] = Array.isArray(listed) ? listed : [];
	return [
		...schemaErrors(validateReferenceList, file),
		...references.flatMap((reference, index) => {
			const kind =
				typeof reference === 'object' && reference !== null && 'type' in reference
					? validateByType.get(String(reference.type))
					: undefined;
			return kind === undefined
				? []
				: schemaErrors(kind, reference, `/references/${String(index)}`);
		}),
	];
}

/**
Whether a date written as `YYYY-MM-DD` is one the calendar has.
@param date - Four digits, two and two, separated by hyphens.
@returns Whether it's a real date, so not 2026-02-30.
*/
function isRealDate(date: string): boolean {
	try {
		Temporal.PlainDate.from(date, { overflow: 'reject' });
		return true;
	} catch {
		return false;
	}
}

/**
Checks the reference list, as parsed from its JSON. It must have {@link ReferencesFile}'s shape, and each reference is checked against the fields its `type` gives it. No two references share an identifier, and each date a webpage was read is a real one.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
referencesFileErrors({ references: [{ id: 'aec', type: 'webpage', title: 'Counting the votes', url: 'https://www.aec.gov.au/' }] }); // ['file/references/0/publisher is missing.']
```
*/
export function referencesFileErrors(file: unknown): string[] {
	if (!isReferencesFile(file)) {
		return referenceShapeErrors(file);
	}
	return [
		...repeatedValueErrors(
			file.references.map(({ id }) => id),
			(index) => `file/references/${String(index)}/id`,
		),
		...file.references.flatMap((reference, index) => {
			return reference.type === 'webpage' &&
				reference.accessed !== undefined &&
				!isRealDate(reference.accessed)
				? [
						`file/references/${String(index)}/accessed is "${reference.accessed}", which isn't a date the calendar has.`,
					]
				: [];
		}),
	];
}

/**
Checks a family's machine-readable parts, as parsed from its JSON. It must have {@link FamilyFile}'s shape.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
familyFileErrors({ name: 'Condorcet', methods: ['schulze'] }); // ["file/methods isn't a field the schema allows."]
```
*/
export function familyFileErrors(file: unknown): string[] {
	return schemaErrors(validateFamily, file);
}

/**
Whether a value has {@link FamilyFile}'s shape.
@param value - The value, such as a file's contents, parsed.
@returns Whether it has the shape.
@example
```ts
isFamilyFile({ name: 'Condorcet' }); // true
```
*/
export function isFamilyFile(value: unknown): value is FamilyFile {
	return validateFamily(value);
}

/**
Whether a value has {@link CatalogueEntry}'s shape. {@link catalogueEntryErrors} checks more than the shape, and says what's wrong.
@param value - The value, such as a file's contents, parsed.
@returns Whether it has the shape.
@example
```ts
isCatalogueEntry({ name: 'Plurality', family: 'plurality', ballotType: 'single-choice', elects: 'one', criteria: [] }); // true
```
*/
export function isCatalogueEntry(value: unknown): value is CatalogueEntry {
	return validateEntry(value);
}

/**
Checks a voting method's catalogue entry, as parsed from its JSON. It must have {@link CatalogueEntry}'s shape. It says whether it's proportional exactly when it elects several, and lists no voting criterion and no expected parameter twice.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
catalogueEntryErrors({ name: 'Block voting', family: 'plurality', ballotType: 'multi-choice', elects: 'several', criteria: [] }); // ["file/proportional is missing. A voting method that elects several says whether it's proportional."]
```
*/
export function catalogueEntryErrors(file: unknown): string[] {
	if (!isCatalogueEntry(file)) {
		return schemaErrors(validateEntry, file);
	}
	const missingProportional =
		file.elects === 'several' && file.proportional === undefined
			? [
					"file/proportional is missing. A voting method that elects several says whether it's proportional.",
				]
			: [];
	const extraProportional =
		file.elects === 'one' && file.proportional !== undefined
			? [
					"file/proportional isn't allowed. Only a voting method that elects several can be proportional.",
				]
			: [];
	return [
		...missingProportional,
		...extraProportional,
		...repeatedValueErrors(
			file.criteria.map(({ criterion }) => criterion),
			(index) => `file/criteria/${String(index)}/criterion`,
		),
		...repeatedValueErrors(
			(file.expectedParameters ?? []).map(({ id }) => id),
			(index) => `file/expectedParameters/${String(index)}/id`,
		),
	];
}

/**
Whether a value has {@link SpecVersionFile}'s shape. {@link specVersionFileErrors} checks more than the shape, and says what's wrong.
@param value - The value, such as a file's contents, parsed.
@returns Whether it has the shape.
@example
```ts
isSpecVersionFile({ ballotTypesVersion: 1, tieBreaksVersion: 1, parameters: [], tieBreakPoints: [{ id: 'tie-for-first' }] }); // true
```
*/
export function isSpecVersionFile(value: unknown): value is SpecVersionFile {
	return validateSpecVersion(value);
}

/**
Checks a spec version's machine-readable parts, as parsed from its JSON. It must have {@link SpecVersionFile}'s shape. It defines no parameter and declares no tie-break point twice, and it fixes none of its own parameters, which a poll sets. The rest of what it fixes depends on the version of the ballot types it names, which the file alone doesn't hold: whether its ballot type takes each parameter it fixes, which `pnpm check:methods` checks, and whether each value suits the parameter's kind, which {@link fixedParameterErrors} checks.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
specVersionFileErrors({ ballotTypesVersion: 1, tieBreaksVersion: 1, parameters: [], tieBreakPoints: [{ id: 'tie-for-first' }, { id: 'tie-for-first' }] }); // ['file/tieBreakPoints/1/id repeats "tie-for-first", from file/tieBreakPoints/0/id.']
```
*/
export function specVersionFileErrors(file: unknown): string[] {
	if (!isSpecVersionFile(file)) {
		return schemaErrors(validateSpecVersion, file);
	}
	const own = new Set(file.parameters.map(({ id }) => id));
	return [
		...repeatedValueErrors(
			file.parameters.map(({ id }) => id),
			(index) => `file/parameters/${String(index)}/id`,
		),
		...Object.keys(file.fixedParameters ?? {})
			.filter((id) => own.has(id))
			.map(
				(id) =>
					`file/fixedParameters/${id} fixes "${id}", one of the spec version's own parameters. It fixes only its ballot type's parameters, and a poll sets each of its own.`,
			),
		...repeatedValueErrors(
			file.tieBreakPoints.map(({ id }) => id),
			(index) => `file/tieBreakPoints/${String(index)}/id`,
		),
	];
}

/**
Checks a value against one kind's schema, then against the rules that schema can't express.
@typeParam Value - What the schema accepts.
@param validate - The kind's compiled schema.
@param value - What to check, such as the value a spec version fixes a parameter at.
@param at - A JSON Pointer, from `file`, to the value.
@param rules - Says what's wrong with a value the schema accepts, or nothing.
@returns A message for each problem, or none.
*/
function kindErrors<Value>(
	validate: ValidateFunction<Value>,
	value: unknown,
	at: string,
	rules: (accepted: Value) => string[] = () => [],
): string[] {
	return validate(value) ? rules(value) : schemaErrors(validate, value, at);
}

/**
Checks that a fixed count suits every poll, whatever its number of options. An integer larger than the number of options stands for the number of options, so a `max` that's an integer is less than `min` in every poll with more options than it, when `min` is `"all"` or a larger integer.
@param count - The count, which has its kind's shape.
@param at - A JSON Pointer, from `file`, to the count.
@returns A message when some poll's `min` would be greater than its `max`, or none.
*/
function fixedCountErrors({ min, max }: CountValue, at: string): string[] {
	return max !== 'all' && (min === 'all' || min > max)
		? [
				`file${at} has a min of ${JSON.stringify(min)} and a max of ${String(max)}, so in a poll with more than ${String(max)} options its min would be greater than its max. A value a spec version fixes suits every poll.`,
			]
		: [];
}

/**
Checks that a range's `min` is less than its `max`, which its schema can't express.
@param range - The range, which has its kind's shape.
@param at - A JSON Pointer, from `file`, to the range.
@returns A message when it isn't, or none.
*/
function rangeErrors({ min, max }: RangeValue, at: string): string[] {
	return min < max
		? []
		: [
				`file${at} has a min of ${String(min)} and a max of ${String(max)}, but a range's min is less than its max.`,
			];
}

/**
Checks the value a spec version fixes one of its ballot type's parameters at, in its `fixedParameters` (docs/methods/README.md, "A spec version"). It has the form of the parameter's kind and meets the kind's rules, in every poll whatever its number of options, since every poll counted under the spec version takes it.
@param kind - The parameter's kind, which the version of the ballot types gives.
@param value - The value, from the spec version's JSON.
@param at - A JSON Pointer, from `file`, to the value, such as `/fixedParameters/marked`.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
fixedParameterErrors('count', { min: 'all', max: 3 }, '/fixedParameters/marked'); // ['file/fixedParameters/marked has a min of "all" and a max of 3, so in a poll with more than 3 options its min would be greater than its max. A value a spec version fixes suits every poll.']
```
*/
export function fixedParameterErrors(kind: ParameterKind, value: unknown, at: string): string[] {
	switch (kind) {
		case 'boolean': {
			return kindErrors(validateBoolean, value, at);
		}
		case 'count': {
			return kindErrors(validateCount, value, at, (count) => fixedCountErrors(count, at));
		}
		case 'range': {
			return kindErrors(validateRange, value, at, (range) => rangeErrors(range, at));
		}
		case 'labels': {
			return kindErrors(validateLabels, value, at);
		}
		case 'size': {
			return kindErrors(validateSize, value, at);
		}
	}
}

/**
Whether a value has {@link ScenarioFile}'s shape. {@link scenarioFileErrors} checks more than the shape, and says what's wrong.
@param value - The value, such as a file's contents, parsed.
@returns Whether it has the shape.
@example
```ts
const isScenario = isScenarioFile({ name: 'Spoiler effect' }); // false
```
*/
export function isScenarioFile(value: unknown): value is ScenarioFile {
	return validateScenario(value);
}

/**
Checks a scenario, as parsed from its JSON. It must have {@link ScenarioFile}'s shape, no two of its ballot sets share an identifier, and each of them writes each different ballot once. The scenarios' tests check the rest, by counting them.
@param file - The file's contents, parsed.
@returns A message for each problem, each starting with a JSON Pointer to it from `file`, or none.
@example
```ts
const ballotSet = { id: 'ranked', description: 'One.', options: ['alice'], lotOrder: ['alice'], ballots: [{ count: 1, ballot: ['alice'] }], counts: [{ rules: { method: 'borda', specVersion: 1, parameters: {} }, elected: ['alice'] }] };
const scenario = { name: 'One option', shows: 'It wins.', explanation: 'It always wins.', sources: [{ reference: 'pacuit-2019' }], ballotSets: [ballotSet, ballotSet] };
scenarioFileErrors(scenario); // ['file/ballotSets/1/id repeats "ranked", from file/ballotSets/0/id.']
```
*/
export function scenarioFileErrors(file: unknown): string[] {
	if (!isScenarioFile(file)) {
		return schemaErrors(validateScenario, file);
	}
	return [
		...repeatedValueErrors(
			file.ballotSets.map(({ id }) => id),
			(index) => `file/ballotSets/${String(index)}/id`,
		),
		...file.ballotSets.flatMap(({ ballots }, index) =>
			repeatedBallotErrors(ballots, `file/ballotSets/${String(index)}/ballots`),
		),
	];
}
