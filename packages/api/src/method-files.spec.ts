// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
	fixedParameterErrors,
	readBallotTypesFile,
	readCatalogueEntry,
	readFamilyFile,
	readReferencesFile,
	readScenarioFile,
	readSpecVersionFile,
	type FileReader,
	type FileReading,
	type Parameter,
} from './method-files.ts';

const file = 'docs/methods/file.json';

// The URL that Node loads one of this package's modules from.
function urlOf(name: string): string {
	return pathToFileURL(path.join(import.meta.dirname, name)).href;
}

// Reads a file that holds a value.
function reading<Contents>(read: FileReader<Contents>, value: unknown): FileReading<Contents> {
	return read(file, JSON.stringify(value));
}

// What's wrong with a file that holds a value, without the file's path, which each message starts with.
function problemsWith(read: FileReader<unknown>, value: unknown): string[] {
	const { problems = [] } = reading(read, value);
	expect(problems.filter((problem) => !problem.startsWith(`${file}: `))).toEqual([]);
	return problems.map((problem) => problem.slice(`${file}: `.length));
}

const marked: Parameter = { id: 'marked', name: 'Options marked', kind: 'count' };
const equalRankings: Parameter = { id: 'equalRankings', name: 'Equal rankings', kind: 'boolean' };

// A ballot type, named after its identifier, that takes these parameters.
function ballotType(id: string, ...parameters: string[]) {
	return { id, name: id, parameters };
}

describe('readBallotTypesFile', () => {
	it.each([
		['one ballot type without parameters', [], [ballotType('single-choice')]],
		[
			'every kind of parameter',
			[
				marked,
				equalRankings,
				{ id: 'scale', name: 'Scale', kind: 'range' },
				{ id: 'grades', name: 'Grades', kind: 'labels' },
			],
			[ballotType('ranked', 'marked', 'equalRankings', 'scale', 'grades')],
		],
		[
			'two ballot types that take the same parameter',
			[marked],
			[ballotType('multi-choice', 'marked'), ballotType('scored', 'marked')],
		],
		['an identifier with digits', [], [ballotType('ranked-2')]],
		['a one-letter name', [], [{ id: 'ranked', name: 'R', parameters: [] }]],
	])('accepts %s', (_, parameters, ballotTypes) => {
		const contents = { parameters, ballotTypes };
		expect(reading(readBallotTypesFile, contents)).toEqual({ contents });
	});

	it.each([
		['nothing', null, ['file must be object']],
		['no lists', {}, ['file/parameters is missing.', 'file/ballotTypes is missing.']],
		[
			'no ballot types',
			{ parameters: [], ballotTypes: [] },
			['file/ballotTypes must NOT have fewer than 1 items'],
		],
		[
			'a field the file doesn’t have',
			{ parameters: [], ballotTypes: [ballotType('ranked')], version: 1 },
			["file/version isn't a field the schema allows."],
		],
		[
			'a field whose name a pointer escapes',
			{ parameters: [], ballotTypes: [ballotType('ranked')], 'a/b~c': 1 },
			["file/a~1b~0c isn't a field the schema allows."],
		],
		[
			'a field a ballot type doesn’t have',
			{
				parameters: [],
				ballotTypes: [{ ...ballotType('ranked'), aliases: ['preferential'] }],
			},
			["file/ballotTypes/0/aliases isn't a field the schema allows."],
		],
		[
			'a field a parameter doesn’t have',
			{
				parameters: [{ ...marked, description: 'How many.' }],
				ballotTypes: [ballotType('ranked', 'marked')],
			},
			["file/parameters/0/description isn't a field the schema allows."],
		],
		[
			'a ballot type without parameters',
			{ parameters: [], ballotTypes: [{ id: 'ranked', name: 'Ranked' }] },
			['file/ballotTypes/0/parameters is missing.'],
		],
		[
			'a kind the format doesn’t have',
			{
				parameters: [{ ...marked, kind: 'number' }],
				ballotTypes: [ballotType('scored', 'marked')],
			},
			['file/parameters/0/kind must be equal to one of the allowed values'],
		],
		[
			'a parameter defined in a ballot type, rather than named',
			{
				parameters: [marked],
				ballotTypes: [{ ...ballotType('ranked'), parameters: [marked] }],
			},
			['file/ballotTypes/0/parameters/0 must be string'],
		],
	])('rejects %s', (_, contents, errors) => {
		expect(problemsWith(readBallotTypesFile, contents)).toEqual(errors);
	});

	it.each([
		'Ranked',
		'multi_choice',
		'multiChoice',
		'-ranked',
		'ranked-',
		'multi--choice',
		'2-round',
		'',
	])('rejects the ballot type identifier "%s"', (id) => {
		expect(
			problemsWith(readBallotTypesFile, { parameters: [], ballotTypes: [ballotType(id)] }),
		).toContain('file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"');
	});

	it.each(['Marked', 'equal-rankings', 'equal_rankings', '2marked', ''])(
		'rejects the parameter identifier "%s", where it’s defined and where it’s named',
		(id) => {
			expect(
				problemsWith(readBallotTypesFile, {
					parameters: [{ ...marked, id }],
					ballotTypes: [ballotType('ranked', id)],
				}),
			).toEqual([
				'file/parameters/0/id must match pattern "^[a-z][a-zA-Z0-9]*$"',
				'file/ballotTypes/0/parameters/0 must match pattern "^[a-z][a-zA-Z0-9]*$"',
			]);
		},
	);

	it.each(['', ' ', ' Ranked', 'Ranked '])('rejects the name "%s"', (name) => {
		expect(
			problemsWith(readBallotTypesFile, {
				parameters: [],
				ballotTypes: [{ id: 'ranked', name, parameters: [] }],
			}),
		).toEqual([String.raw`file/ballotTypes/0/name must match pattern "^\S(?:.*\S)?$"`]);
	});

	it('reports every problem with the shape at once', () => {
		expect(
			problemsWith(readBallotTypesFile, {
				parameters: [{ ...marked, kind: 'number' }],
				ballotTypes: [{ id: 'Ranked', name: ' ', parameters: ['marked'] }],
			}),
		).toHaveLength(3);
	});

	it.each([
		[
			'ballot type identifier',
			{
				parameters: [],
				ballotTypes: [
					ballotType('ranked'),
					ballotType('scored'),
					{ ...ballotType('ranked'), name: 'Ranked again' },
				],
			},
			'file/ballotTypes/2/id repeats "ranked", from file/ballotTypes/0/id.',
		],
		[
			'ballot type name',
			{
				parameters: [],
				ballotTypes: [
					{ id: 'ranked', name: 'Ranked', parameters: [] },
					{ id: 'ranked-full', name: 'Ranked', parameters: [] },
				],
			},
			'file/ballotTypes/1/name repeats "Ranked", from file/ballotTypes/0/name.',
		],
		[
			'parameter identifier',
			{
				parameters: [marked, { ...marked, kind: 'range' }],
				ballotTypes: [ballotType('scored', 'marked')],
			},
			'file/parameters/1/id repeats "marked", from file/parameters/0/id.',
		],
		[
			'parameter in a ballot type',
			{ parameters: [marked], ballotTypes: [ballotType('scored', 'marked', 'marked')] },
			'file/ballotTypes/0/parameters/1 repeats "marked", from file/ballotTypes/0/parameters/0.',
		],
	])('rejects a repeated %s, after its first appearance', (_, contents, error) => {
		expect(problemsWith(readBallotTypesFile, contents)).toEqual([error]);
	});

	it('rejects a parameter that a ballot type takes but the file doesn’t define', () => {
		expect(
			problemsWith(readBallotTypesFile, {
				parameters: [marked],
				ballotTypes: [
					ballotType('single-choice'),
					ballotType('ranked', 'marked', 'equalRankings'),
				],
			}),
		).toEqual([
			'file/ballotTypes/1/parameters/1 names "equalRankings", which file/parameters doesn\'t define.',
		]);
	});

	it('rejects a parameter that the file defines but no ballot type takes', () => {
		expect(
			problemsWith(readBallotTypesFile, {
				parameters: [marked, equalRankings],
				ballotTypes: [ballotType('multi-choice', 'marked')],
			}),
		).toEqual(['file/parameters/1 defines "equalRankings", which no ballot type takes.']);
	});
});

const felsenthal = {
	id: 'felsenthal-2012',
	type: 'chapter',
	authors: [{ family: 'Felsenthal', given: 'Dan S.' }],
	year: 2012,
	title: 'Review of paradoxes afflicting procedures for electing a single candidate',
	editors: [
		{ family: 'Felsenthal', given: 'Dan S.' },
		{ family: 'Machover', given: 'Moshé' },
	],
	// eslint-disable-next-line local/avoided-terms -- Quotes the book's title as published.
	containerTitle: 'Electoral systems: Paradoxes, assumptions, and procedures',
	pages: '19–91',
	publisher: 'Springer',
	doi: '10.1007/978-3-642-20441-8_3',
};
const schulze = {
	id: 'schulze-2011',
	type: 'article',
	authors: [{ family: 'Schulze', given: 'Markus' }],
	year: 2011,
	title: 'A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method',
	containerTitle: 'Social Choice and Welfare',
	volume: '36',
	issue: '2',
	pages: '267–303',
	doi: '10.1007/s00355-010-0475-4',
};
const pukelsheim = {
	id: 'pukelsheim-2017',
	type: 'book',
	authors: [{ family: 'Pukelsheim', given: 'Friedrich' }],
	year: 2017,
	title: 'Proportional representation: Apportionment methods and their applications',
	edition: 2,
	publisher: 'Springer',
};
const act = {
	id: 'electoral-act-1918',
	type: 'legislation',
	title: 'Commonwealth Electoral Act 1918',
	jurisdiction: 'Cth',
	version: 'Compilation No. 79',
	url: 'https://www.legislation.gov.au/C1918A00027/latest',
};
const aec = {
	id: 'aec-counting',
	type: 'webpage',
	title: 'Counting the votes',
	publisher: 'Australian Electoral Commission',
	accessed: '2026-11-21',
	url: 'https://www.aec.gov.au/',
};

describe('readReferencesFile', () => {
	it('accepts every kind of reference, with and without its optional fields', () => {
		const { accessed: _, ...unread } = aec;
		const { edition: __, ...firstEdition } = pukelsheim;
		const contents = {
			references: [
				felsenthal,
				schulze,
				pukelsheim,
				act,
				aec,
				{ ...unread, id: 'aec-unread', authors: [{ family: 'Condorcet' }], year: 2024 },
				{ ...firstEdition, id: 'pukelsheim-2014', year: 2014 },
			],
		};
		expect(reading(readReferencesFile, contents)).toEqual({ contents });
	});

	it.each([
		['nothing', null, ['file must be object']],
		[
			'a list that isn’t one',
			{ references: 'felsenthal-2012' },
			['file/references must be array'],
		],
		['no list', {}, ['file/references is missing.']],
		['no references', { references: [] }, ['file/references must NOT have fewer than 1 items']],
		[
			'a field the file doesn’t have',
			{ references: [aec], sorted: true },
			["file/sorted isn't a field the schema allows."],
		],
		[
			'a reference that isn’t an object',
			{ references: [aec, 'aec'] },
			['file/references/1 must be object'],
		],
		[
			'a reference without a type',
			{ references: [{ id: 'aec' }] },
			['file/references/0/type is missing.'],
		],
		[
			'a type the list doesn’t have',
			{ references: [{ ...aec, type: 'podcast' }] },
			['file/references/0/type must be equal to one of the allowed values'],
		],
		[
			'a field missing for its type',
			{ references: [aec, { ...schulze, pages: undefined }] },
			['file/references/1/pages is missing.'],
		],
		[
			'a field another type has, but its type doesn’t',
			{ references: [{ ...pukelsheim, editors: felsenthal.editors }] },
			["file/references/0/editors isn't a field the schema allows."],
		],
		[
			'a DOI written as a URL',
			{ references: [{ ...schulze, doi: 'https://doi.org/10.1007/s00355-010-0475-4' }] },
			[String.raw`file/references/0/doi must match pattern "^10\.\d{4,9}/[^\s<>]+$"`],
		],
		[
			'a URL that isn’t https',
			// eslint-disable-next-line unicorn/prefer-https -- The URL is http to show that it's rejected.
			{ references: [{ ...act, url: 'http://www.legislation.gov.au/' }] },
			[String.raw`file/references/0/url must match pattern "^https://[^\s<>]+$"`],
		],
		[
			'a DOI with angle brackets, which would end its link',
			{
				references: [
					{
						...schulze,
						doi: '10.1002/1099-1255(199709)12:5<533::JAE460>3.0.CO;2-E',
					},
				],
			},
			[String.raw`file/references/0/doi must match pattern "^10\.\d{4,9}/[^\s<>]+$"`],
		],
		[
			'a URL with angle brackets',
			{ references: [{ ...act, url: 'https://example.com/<x>' }] },
			[String.raw`file/references/0/url must match pattern "^https://[^\s<>]+$"`],
		],
		[
			'a first edition, which goes unsaid',
			{ references: [{ ...pukelsheim, edition: 1 }] },
			['file/references/0/edition must be >= 2'],
		],
		[
			'a book without authors',
			{ references: [{ ...pukelsheim, authors: [] }] },
			['file/references/0/authors must NOT have fewer than 1 items'],
		],
		[
			'an author with a field a person doesn’t have',
			{ references: [{ ...schulze, authors: [{ name: 'Markus Schulze' }] }] },
			[
				'file/references/0/authors/0/family is missing.',
				"file/references/0/authors/0/name isn't a field the schema allows.",
			],
		],
		[
			'a date read that isn’t written as one',
			{ references: [{ ...aec, accessed: '21 November 2026' }] },
			[String.raw`file/references/0/accessed must match pattern "^\d{4}-\d{2}-\d{2}$"`],
		],
	])('rejects %s', (_, contents, errors) => {
		expect(problemsWith(readReferencesFile, contents)).toEqual(errors);
	});

	it.each(['2026-02-30', '2026-13-01', '2025-02-29'])(
		'rejects %s as the date a webpage was read',
		(accessed) => {
			expect(
				problemsWith(readReferencesFile, { references: [{ ...aec, accessed }] }),
			).toEqual([
				`file/references/0/accessed is "${accessed}", which isn't a date the calendar has.`,
			]);
		},
	);

	it('rejects a repeated identifier, after its first appearance', () => {
		expect(
			problemsWith(readReferencesFile, {
				references: [schulze, aec, { ...felsenthal, id: aec.id }],
			}),
		).toEqual(['file/references/2/id repeats "aec-counting", from file/references/1/id.']);
	});

	it.each(['Felsenthal-2012', 'felsenthal_2012', 'felsenthal 2012', '2012', ''])(
		'rejects the identifier "%s"',
		(id) => {
			expect(problemsWith(readReferencesFile, { references: [{ ...aec, id }] })).toEqual([
				'file/references/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"',
			]);
		},
	);
});

describe('readFamilyFile', () => {
	it('accepts a name', () => {
		const contents = { name: 'Single transferable vote' };
		expect(reading(readFamilyFile, contents)).toEqual({ contents });
	});

	it.each([
		['no name', {}, ['file/name is missing.']],
		[
			'a name with a space at its end',
			{ name: 'Condorcet ' },
			[String.raw`file/name must match pattern "^\S(?:.*\S)?$"`],
		],
		[
			'its voting methods',
			{ name: 'Condorcet', methods: [] },
			["file/methods isn't a field the schema allows."],
		],
	])('rejects %s', (_, contents, errors) => {
		expect(problemsWith(readFamilyFile, contents)).toEqual(errors);
	});
});

const citation = { reference: 'felsenthal-2012', at: 'p. 52' };
const condorcet = { criterion: 'condorcet-winner', passes: false, sources: [citation] };
const seats: Parameter = { id: 'seats', name: 'Seats', kind: 'size' };
const plurality = {
	name: 'Plurality',
	family: 'plurality',
	ballotType: 'single-choice',
	elects: 'one',
	criteria: [condorcet],
	expectedParameters: [],
};
const senate = {
	name: 'Australian Senate STV',
	family: 'stv',
	ballotType: 'ranked',
	elects: 'several',
	proportional: { value: true, sources: [{ reference: 'tideman-1995' }] },
	criteria: [],
	expectedParameters: [seats],
};

describe('readCatalogueEntry', () => {
	it.each([
		['an entry that elects one', plurality],
		['an entry that elects several', senate],
		[
			'an entry with no expected parameters, as once it has a spec version',
			{ ...senate, expectedParameters: undefined },
		],
	])('accepts %s', (_, entry) => {
		expect(reading(readCatalogueEntry, entry)).toEqual({ contents: entry });
	});

	it.each([
		['nothing', null, ['file must be object']],
		[
			'a field the entry doesn’t have',
			{ ...plurality, condorcetConsistent: false },
			["file/condorcetConsistent isn't a field the schema allows."],
		],
		[
			'a number of winners rather than one or several',
			{ ...plurality, elects: 1 },
			['file/elects must be equal to one of the allowed values'],
		],
		[
			'a number of winners in words',
			{ ...plurality, elects: 'two' },
			['file/elects must be equal to one of the allowed values'],
		],
		[
			'a family that isn’t an identifier',
			{ ...plurality, family: 'Plurality voting' },
			['file/family must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"'],
		],
		[
			'a verdict without sources',
			{ ...plurality, criteria: [{ ...condorcet, sources: [] }] },
			['file/criteria/0/sources must NOT have fewer than 1 items'],
		],
		[
			'a citation with a field a citation doesn’t have',
			{ ...plurality, criteria: [{ ...condorcet, sources: [{ ...citation, page: 52 }] }] },
			["file/criteria/0/sources/0/page isn't a field the schema allows."],
		],
		[
			'an expected parameter of a kind the format doesn’t have',
			{ ...senate, expectedParameters: [{ ...seats, kind: 'integer' }] },
			['file/expectedParameters/0/kind must be equal to one of the allowed values'],
		],
		[
			'an entry that elects several, without saying whether it’s proportional',
			{ ...senate, proportional: undefined },
			[
				"file/proportional is missing. A voting method that elects several says whether it's proportional.",
			],
		],
		[
			'an entry that elects one, saying whether it’s proportional',
			{ ...plurality, proportional: senate.proportional },
			[
				"file/proportional isn't allowed. Only a voting method that elects several can be proportional.",
			],
		],
		[
			'a repeated voting criterion',
			{ ...plurality, criteria: [condorcet, { ...condorcet, passes: true }] },
			[
				'file/criteria/1/criterion repeats "condorcet-winner", from file/criteria/0/criterion.',
			],
		],
		[
			'a repeated expected parameter',
			{ ...senate, expectedParameters: [seats, { ...seats, name: 'Places' }] },
			['file/expectedParameters/1/id repeats "seats", from file/expectedParameters/0/id.'],
		],
	])('rejects %s', (_, entry, errors) => {
		expect(problemsWith(readCatalogueEntry, entry)).toEqual(errors);
	});
});

const specVersion = {
	ballotTypesVersion: 1,
	tieBreaksVersion: 1,
	parameters: [{ id: 'seats', name: 'Seats', kind: 'size' }],
	tieBreakPoints: [{ id: 'tie-for-first' }, { id: 'tie-for-last' }],
};

describe('readSpecVersionFile', () => {
	it.each([
		['a spec version with parameters and tie-break points', specVersion],
		['a spec version with neither', { ...specVersion, parameters: [], tieBreakPoints: [] }],
		[
			'a spec version that fixes a parameter',
			{ ...specVersion, fixedParameters: { equalRankings: false } },
		],
	])('accepts %s', (_, contents) => {
		expect(reading(readSpecVersionFile, contents)).toEqual({ contents });
	});

	it.each([
		['nothing', null, ['file must be object']],
		[
			'a field a spec version doesn’t have',
			{ ...specVersion, ballotType: 'ranked' },
			["file/ballotType isn't a field the schema allows."],
		],
		[
			'a version 0 of the ballot types',
			{ ...specVersion, ballotTypesVersion: 0 },
			['file/ballotTypesVersion must be >= 1'],
		],
		[
			'a version of the tie-break framework that isn’t a whole number',
			{ ...specVersion, tieBreaksVersion: '1' },
			['file/tieBreaksVersion must be integer'],
		],
		[
			'no version of the tie-break framework',
			{ ...specVersion, tieBreaksVersion: undefined },
			['file/tieBreaksVersion is missing.'],
		],
		[
			'no tie-break points',
			{ ...specVersion, tieBreakPoints: undefined },
			['file/tieBreakPoints is missing.'],
		],
		[
			'a tie-break point that isn’t kebab-case',
			{ ...specVersion, tieBreakPoints: [{ id: 'Tie for first' }] },
			['file/tieBreakPoints/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"'],
		],
		[
			'a tie-break point with a field it doesn’t have',
			{ ...specVersion, tieBreakPoints: [{ id: 'tie-for-first', rules: ['lot'] }] },
			["file/tieBreakPoints/0/rules isn't a field the schema allows."],
		],
		[
			'a repeated parameter',
			{ ...specVersion, parameters: [...specVersion.parameters, ...specVersion.parameters] },
			['file/parameters/1/id repeats "seats", from file/parameters/0/id.'],
		],
		[
			'a repeated tie-break point',
			{ ...specVersion, tieBreakPoints: [{ id: 'tie-for-first' }, { id: 'tie-for-first' }] },
			['file/tieBreakPoints/1/id repeats "tie-for-first", from file/tieBreakPoints/0/id.'],
		],
		[
			'fixed parameters that fix none',
			{ ...specVersion, fixedParameters: {} },
			['file/fixedParameters must NOT have fewer than 1 properties'],
		],
		[
			'a fixed parameter whose identifier isn’t camelCase',
			{ ...specVersion, fixedParameters: { 'equal-rankings': false } },
			["file/fixedParameters/equal-rankings isn't a field the schema allows."],
		],
		[
			'a fixed parameter that’s one of its own',
			{ ...specVersion, fixedParameters: { seats: 3 } },
			[
				'file/fixedParameters/seats fixes "seats", one of the spec version\'s own parameters. It fixes only its ballot type\'s parameters, and a poll sets each of its own.',
			],
		],
	])('rejects %s', (_, contents, errors) => {
		expect(problemsWith(readSpecVersionFile, contents)).toEqual(errors);
	});
});

describe('fixedParameterErrors', () => {
	it.each([
		['boolean', false],
		['count', { min: 1, max: 'all' }],
		['count', { min: 'all', max: 'all' }],
		['count', { min: 3, max: 'all' }],
		['count', { min: 3, max: 3 }],
		['count', { min: 1, max: Number.MAX_SAFE_INTEGER }],
		['range', { min: -5, max: 5 }],
		['labels', ['Good', 'Poor']],
		['size', 3],
	] as const)('accepts a %s of %j', (kind, value) => {
		expect(fixedParameterErrors(kind, value, '/fixedParameters/x')).toEqual([]);
	});

	it.each([
		['boolean', 'false', ['file/fixedParameters/x must be boolean']],
		[
			'count',
			{ min: 'all', max: 3 },
			[
				'file/fixedParameters/x has a min of "all" and a max of 3, so in a poll with more than 3 options its min would be greater than its max. A value a spec version fixes suits every poll.',
			],
		],
		[
			'count',
			{ min: 5, max: 3 },
			[
				'file/fixedParameters/x has a min of 5 and a max of 3, so in a poll with more than 3 options its min would be greater than its max. A value a spec version fixes suits every poll.',
			],
		],
		[
			'count',
			{ min: 0, max: 'all' },
			[
				'file/fixedParameters/x/min must be >= 1',
				'file/fixedParameters/x/min must be string',
				'file/fixedParameters/x/min must be equal to constant',
				'file/fixedParameters/x/min must match a schema in anyOf',
			],
		],
		[
			'count',
			{ min: 1, max: 'all', step: 1 },
			["file/fixedParameters/x/step isn't a field the schema allows."],
		],
		[
			'range',
			{ min: 5, max: 5 },
			[
				"file/fixedParameters/x has a min of 5 and a max of 5, but a range's min is less than its max.",
			],
		],
		['range', { min: 0.5, max: 5 }, ['file/fixedParameters/x/min must be integer']],
		[
			'range',
			{ min: 0, max: Number.MAX_SAFE_INTEGER + 1 },
			['file/fixedParameters/x/max must be <= 9007199254740991'],
		],
		['labels', ['Good'], ['file/fixedParameters/x must NOT have fewer than 2 items']],
		[
			'labels',
			['Good', 'Good'],
			[
				'file/fixedParameters/x must NOT have duplicate items (items ## 1 and 0 are identical)',
			],
		],
		[
			'labels',
			['', 'Good'],
			['file/fixedParameters/x/0 must NOT have fewer than 1 characters'],
		],
		['size', 0, ['file/fixedParameters/x must be >= 1']],
	] as const)('rejects a %s of %j', (kind, value, errors) => {
		expect(fixedParameterErrors(kind, value, '/fixedParameters/x')).toEqual(errors);
	});
});

describe('readScenarioFile', () => {
	const ballotSet = {
		id: 'ranked',
		description: 'Every ballot.',
		options: ['Museum', 'Zoo'],
		lotOrder: ['Museum', 'Zoo'],
		ballots: [{ count: 2, ballot: ['Zoo', 'Museum'] }],
		counts: [
			{
				rules: { method: 'borda', specVersion: 1, parameters: { equalRankings: false } },
				elected: ['Zoo'],
			},
		],
	};
	const scenario = {
		name: 'Spoiler effect',
		shows: 'It spoils.',
		explanation: 'One option spoils another.',
		sources: [{ reference: 'pacuit-2019', at: 'Section 3.2' }],
		ballotSets: [ballotSet],
	};
	const dataset = {
		goldenDataset: 'debian-project-leader-election-2006',
		url: 'https://example.com/ballots',
		credit: 'Debian',
		licence: { name: 'A licence', url: 'https://example.com/', notice: 'Keep this.' },
		changes: 'None.',
	};

	it.each([
		['a scenario', scenario],
		['a scenario with a scene', { ...scenario, scene: 'A class chooses an outing.' }],
		['a golden dataset’s', { ...scenario, dataset }],
		['two ballot sets', { ...scenario, ballotSets: [ballotSet, { ...ballotSet, id: 'two' }] }],
		[
			'a ballot of any ballot type’s shape',
			{
				...scenario,
				ballotSets: [
					{
						...ballotSet,
						ballots: [
							{ count: 1, ballot: 'Zoo' },
							{ count: 1, ballot: [['Zoo', 'Museum']] },
							{ count: 1, ballot: { Zoo: 5 } },
						],
					},
				],
			},
		],
	])('accepts %s', (_, contents) => {
		expect(reading(readScenarioFile, contents)).toEqual({ contents });
	});

	it.each([
		['no sources', { sources: [] }, 'file/sources must NOT have fewer than 1 items'],
		['no ballot sets', { ballotSets: [] }, 'file/ballotSets must NOT have fewer than 1 items'],
		['a field of its own', { id: 'spoiler' }, "file/id isn't a field the schema allows."],
		[
			'a ballot set with no ballots',
			{ ballotSets: [{ ...ballotSet, ballots: [] }] },
			'file/ballotSets/0/ballots must NOT have fewer than 1 items',
		],
		[
			'a ballot in the shape of no ballot type',
			{ ballotSets: [{ ...ballotSet, ballots: [{ count: 1, ballot: 5 }] }] },
			'file/ballotSets/0/ballots/0/ballot must be string,array,object',
		],
		[
			'a group of no ballots',
			{ ballotSets: [{ ...ballotSet, ballots: [{ count: 0, ballot: 'Zoo' }] }] },
			'file/ballotSets/0/ballots/0/count must be >= 1',
		],
		[
			'a licence with no link',
			{ dataset: { ...dataset, licence: { name: 'A licence' } } },
			'file/dataset/licence/url is missing.',
		],
		[
			'a ballot written twice',
			{
				ballotSets: [
					{
						...ballotSet,
						ballots: [
							{ count: 2, ballot: { Zoo: 5, Museum: 1 } },
							{ count: 1, ballot: { Zoo: 4, Museum: 1 } },
							{ count: 1, ballot: { Museum: 1, Zoo: 5 } },
						],
					},
				],
			},
			'file/ballotSets/0/ballots/2/ballot is the same as file/ballotSets/0/ballots/0/ballot. Write it once, with how many there are of it.',
		],
		[
			'two ballot sets with one identifier',
			{ ballotSets: [ballotSet, ballotSet] },
			'file/ballotSets/1/id repeats "ranked", from file/ballotSets/0/id.',
		],
	])('rejects %s', (_, change, error) => {
		expect(problemsWith(readScenarioFile, { ...scenario, ...change })).toEqual([error]);
	});
});

describe('every reader', () => {
	it.each([
		['readBallotTypesFile', readBallotTypesFile],
		['readReferencesFile', readReferencesFile],
		['readFamilyFile', readFamilyFile],
		['readCatalogueEntry', readCatalogueEntry],
		['readSpecVersionFile', readSpecVersionFile],
		['readScenarioFile', readScenarioFile],
	] as const)('says that text isn’t JSON: %s', (_, read) => {
		const { contents, problems } = read(file, '{ "name": ');
		expect(contents).toBeUndefined();
		expect(problems).toEqual([
			expect.stringMatching(/^docs\/methods\/file\.json isn't valid JSON: SyntaxError: /v),
		]);
	});
});

// Importing the module compiles every schema in it, which the API would do each time it starts.
describe('the running API', () => {
	// Prints the URL of each module that the API and the sandbox's workers load. A worker's module loads what it imports before it finds that it isn't in a worker.
	const program = `
		import assert from 'node:assert/strict';
		import { registerHooks } from 'node:module';
		registerHooks({
			load(url, context, nextLoad) {
				console.log(url);
				return nextLoad(url, context);
			},
		});
		await import(${JSON.stringify(urlOf('app.ts'))});
		await assert.rejects(import(${JSON.stringify(urlOf('count-worker.ts'))}), {
			message: 'This module runs only in a worker.',
		});
	`;

	it('never loads this module', () => {
		const loaded = execFileSync(process.execPath, ['--input-type=module', '--eval', program], {
			encoding: 'utf8',
		}).split('\n');
		expect(loaded).toEqual(
			expect.arrayContaining([
				urlOf('app.ts'),
				urlOf('counting.ts'),
				urlOf('parameter-format.ts'),
			]),
		);
		expect(loaded).not.toContain(urlOf('method-files.ts'));
	});
});
