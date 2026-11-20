// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import {
	ballotTypesDirectoryViolations,
	ballotTypesViolations,
	type DirectoryEntry,
} from './methods.ts';

const directory = 'docs/methods/ballot-types';

// The JSON for ballot types with these identifiers and names, which take no parameters.
function json(...ballotTypes: [id: string, name: string][]): string {
	return JSON.stringify({
		parameters: [],
		ballotTypes: ballotTypes.map(([id, name]) => ({ id, name, parameters: [] })),
	});
}

// A page with a title, then these lines.
function page(...lines: string[]): string {
	return ['# Ballot types, version 1', '', ...lines].join('\n');
}

// The violations in version 1 of the ballot types, with these files.
function violations(jsonText: string | undefined, pageText: string | undefined): string[] {
	return ballotTypesViolations(directory, '1', jsonText, pageText);
}

const missingJson =
	'docs/methods/ballot-types/1.json is missing. Each version of the ballot types lists its ballot types there, beside its page.';
const missingPage =
	'docs/methods/ballot-types/1.md is missing. Each version of the ballot types has a page beside its JSON.';
const schemaError =
	'docs/methods/ballot-types/1.json: file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"';

describe('ballotTypesViolations', () => {
	it.each([
		['a heading for each ballot type', page('## Ranked', '', '## Scored')],
		[
			'headings among others, in the same order',
			page('## About', '', '## Ranked', '', '## Ballots', '', '## Scored'),
		],
		['a heading underlined with dashes', page('Ranked', '------', '', '## Scored')],
	])('accepts %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked'], ['scored', 'Scored']), text)).toEqual([]);
	});

	it('rejects headings in another order from the JSON’s', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				page('## Scored', '', '## Ranked', '', '## Graded'),
			),
		).toEqual([
			'docs/methods/ballot-types/1.md has the ballot types\' headings in the order "Scored", "Ranked", "Graded", but docs/methods/ballot-types/1.json lists them as "Ranked", "Scored", "Graded". The page follows the JSON\'s order.',
		]);
	});

	it('rejects a file that isn’t JSON', () => {
		expect(violations('{ "ballotTypes": [', page())).toEqual([
			expect.stringMatching(
				/^docs\/methods\/ballot-types\/1\.json isn't valid JSON: SyntaxError: /v,
			),
		]);
	});

	it('rejects a file that breaks the schema, naming each problem', () => {
		expect(violations(json(['Ranked', 'Ranked']), page('## Ranked'))).toEqual([schemaError]);
	});

	it('rejects a repeated identifier', () => {
		expect(
			violations(json(['ranked', 'Ranked'], ['ranked', 'Ranked again']), page('## Ranked')),
		).toEqual([
			'docs/methods/ballot-types/1.json: file/ballotTypes/1/id repeats "ranked", from file/ballotTypes/0/id.',
		]);
	});

	it.each([
		['a missing JSON file', undefined, page('## Ranked'), [missingJson]],
		['a missing page', json(['ranked', 'Ranked']), undefined, [missingPage]],
		['both files missing', undefined, undefined, [missingJson, missingPage]],
		[
			'a file that breaks the schema, and a missing page',
			json(['Ranked', 'Ranked']),
			undefined,
			[schemaError, missingPage],
		],
	])('rejects %s, reporting every problem at once', (_, jsonText, pageText, expected) => {
		expect(violations(jsonText, pageText)).toEqual(expected);
	});

	it.each([
		['no heading', page('Ranked ballots are lists.')],
		['a heading in other words', page('## Ranked ballots')],
		['a heading in another case', page('## ranked')],
		['a heading at another level', page('### Ranked')],
		['a heading in a code span', page('## `Ranked`')],
		['a heading inside a code block', page('```md', '## Ranked', '```')],
	])('rejects %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked']), text)).toEqual([
			'docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.',
		]);
	});

	it('names each ballot type without a heading', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				page('## Scored'),
			),
		).toHaveLength(2);
	});
});

// An entry in the directory: a file, unless it says otherwise.
function entry(name: string, isFile = true): DirectoryEntry {
	return { name, isFile: () => isFile };
}

// Reads files from a map of their names to their text.
function reader(files: Readonly<Record<string, string>>): (name: string) => string | undefined {
	return (name) => files[name];
}

describe('ballotTypesDirectoryViolations', () => {
	it('accepts a version with both its files', () => {
		const files = { '1.json': json(['ranked', 'Ranked']), '1.md': page('## Ranked') };
		expect(
			ballotTypesDirectoryViolations(
				directory,
				[entry('1.json'), entry('1.md')],
				reader(files),
			),
		).toEqual([]);
	});

	it.each([
		['a README', entry('README.md')],
		['a merge tool’s leftover', entry('1_BASE_1234.md')],
		['a version with a leading zero', entry('01.md')],
		['a version that isn’t a number', entry('draft.json')],
		['a version 0', entry('0.json')],
		['another kind of file', entry('1.yaml')],
		['a directory named as a version’s file', entry('2.json', false)],
	])('reports %s', (_, stray) => {
		expect(ballotTypesDirectoryViolations(directory, [stray], reader({}))).toEqual([
			`docs/methods/ballot-types/${stray.name} isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1.`,
		]);
	});

	it('reports a version with only its page', () => {
		const read = reader({ '1.md': page() });
		expect(ballotTypesDirectoryViolations(directory, [entry('1.md')], read)).toEqual([
			missingJson,
		]);
	});

	it('checks versions in order, after the files that aren’t a version’s', () => {
		const entries = [entry('10.md'), entry('notes.txt'), entry('2.md')];
		const read = reader({ '10.md': page(), '2.md': page() });
		expect(ballotTypesDirectoryViolations(directory, entries, read)).toEqual([
			expect.stringMatching(/^docs\/methods\/ballot-types\/notes\.txt /v),
			expect.stringMatching(/^docs\/methods\/ballot-types\/2\.json is missing/v),
			expect.stringMatching(/^docs\/methods\/ballot-types\/10\.json is missing/v),
		]);
	});
});
